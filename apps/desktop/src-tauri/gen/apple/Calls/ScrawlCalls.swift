import AVFoundation
import CallKit
import Intents
import LiveKit
import PushKit
import SwiftUI
import UIKit

/// Calls on the iPhone (design/mobile.md 3): iOS cuts the page's microphone when the app leaves the
/// screen, so the phone's own side carries them, with CallKit for the lock screen and the ringing.
/// The page asks the server for a call and hands it here (apps/web/src/calls/phoneRoom.ts); a call
/// answered with the app closed is come into here, and the page is told. src/mobile.rs calls this by
/// its name. All of it runs on the main thread.
@objc(ScrawlCalls) final class ScrawlCalls: NSObject {
    private static let shared = ScrawlCalls()
    private static let relay = "https://push.scrawlwork.com/voip"

    private struct Current {
        let uuid: UUID
        let server: String, chat: String, call: String, title: String
        let video: Bool
        /// What the page got from the server; none for a call that rings here.
        var way: (url: String, token: String)?
        var state = "joining"
        /// Called from here, and rings there.
        var rings = false
        /// CallKit knows it is connected.
        var told = false
        /// One of people, which Recents lists; a room's and a meeting's are not.
        var direct = true
        /// The one called, or who called.
        var who = (id: "", name: "")
        /// Since when it goes on here; the page knows better (`about`).
        var since: Date?
        /// The screen is put away: the page has its strip.
        var away = false
    }

    private var tell: (String) -> Void = { _ in }
    private var current: Current? { didSet { changed() } }
    private var room: Room?
    private var waiting: Task<Void, Never>?
    /// CallKit gave the phone's sound.
    private var sounds = false { didSet { soundCalling() } }
    private var address: String?
    private var followed = false
    private let look = CallLook()
    private var window: UIWindow?
    /// What the person asked for that the page does, from before it listens.
    private var asks: [[String: Any]]? = []
    private let control = CXCallController()
    private let registry = PKPushRegistry(queue: .main)
    private let provider: CXProvider = {
        let how = CXProviderConfiguration()
        how.supportedHandleTypes = [.generic]
        how.maximumCallGroups = 1
        how.maximumCallsPerCallGroup = 1
        how.supportsVideo = true
        return CXProvider(configuration: how)
    }()

    /// Before the app runs: a call can start it, and iOS wants that call told of at once.
    @objc static func start(_ tell: @escaping (NSString) -> Void) {
        shared.tell = { tell($0 as NSString) }
        #if targetEnvironment(simulator)
        shared.sounds = true
        #else
        // CallKit opens and closes the phone's sound; LiveKit uses it only between the two.
        AudioManager.shared.audioSession.isAutomaticConfigurationEnabled = false
        try? AudioManager.shared.setEngineAvailability(.none)
        #endif
        shared.provider.setDelegate(shared, queue: nil)
        shared.registry.delegate = shared
        shared.registry.desiredPushTypes = [.voIP]
        shared.look.act = { shared.act($0) }
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { _ in shared.show() }
        // The camera of a call answered on the lock screen, and its screen, wait for the app.
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in shared.show() }
        shared.followRecents()
    }

    /// One thing asked by the app's page; `done` gets its answer as JSON, or why not.
    @objc static func ask(_ what: NSString, input: NSString, done: @escaping (NSString?, NSString?) -> Void) {
        let given = try? JSONSerialization.jsonObject(with: Data((input as String).utf8), options: .fragmentsAllowed)
        Task { @MainActor in
            do {
                let answer = try await shared.answer(what as String, given)
                done(String(decoding: try JSONSerialization.data(withJSONObject: answer, options: .fragmentsAllowed), as: UTF8.self) as NSString, nil)
            } catch { done(nil, error.localizedDescription as NSString) }
        }
    }

    @MainActor private func answer(_ what: String, _ given: Any?) async throws -> Any {
        switch what {
        case "join":
            guard let given = given as? [String: Any], let server = given["server"] as? String, let chat = given["chat"] as? String, let call = given["call"] as? String,
                  let title = given["title"] as? String, let url = given["url"] as? String, let token = given["token"] as? String else { throw CocoaError(.coderInvalidValue) }
            // One call at a time: the one before goes first.
            if let before = current { try await ask(CXEndCallAction(call: before.uuid)) }
            let uuid = UUID()
            current = Current(uuid: uuid, server: server, chat: chat, call: call, title: title, video: given["video"] as? Bool ?? false, way: (url, token), rings: given["rings"] as? Bool ?? false, direct: given["direct"] as? Bool ?? false, who: (given["who"] as? String ?? "", given["name"] as? String ?? ""))
            inRecents(current?.direct == true)
            let start = CXStartCallAction(call: uuid, handle: Self.handle(server, chat))
            start.isVideo = given["video"] as? Bool ?? false
            do { try await ask(start) } catch {
                current = nil
                throw error
            }
            let update = CXCallUpdate()
            update.localizedCallerName = title
            provider.reportCall(with: uuid, updated: update)
        case "leave":
            if let current { try await ask(CXEndCallAction(call: current.uuid)) }
        case "mic":
            if let current { try await ask(CXSetMutedCallAction(call: current.uuid, muted: given as? Bool == false)) }
        case "show": current?.away = false
        case "hide": current?.away = true
        case "about":
            guard let given = given as? [String: Any], let call = current?.call, given["call"] as? String == call else { break }
            if let since = given["since"] as? Double { current?.since = Date(timeIntervalSince1970: since / 1000) }
            look.unread = given["unread"] as? Int ?? 0
            look.knocking = (given["knocking"] as? [[String: Any]] ?? []).compactMap { each in (each["id"] as? String).map { CallGuest(id: $0, name: each["name"] as? String ?? "") } }
        case "picture":
            if let given = given as? [String: String], let id = given["id"], let data = Data(base64Encoded: given["data"] ?? "") { look.pictures[id] = UIImage(data: data) }
        case "state":
            // The page listens from here on.
            let before = asks ?? []
            asks = nil
            DispatchQueue.main.async { before.forEach(self.page) }
            return said()
        case "address":
            // Where a server rings this phone: with the key its notifications have (ScrawlPush).
            for _ in 0..<20 where address == nil { try await Task.sleep(for: .milliseconds(500)) }
            guard let address else { return NSNull() }
            let key = try PushKey.made()
            return ["endpoint": address, "p256dh": key.key.publicKey.x963Representation.base64EncodedString(), "auth": key.auth.base64EncodedString()]
        default:
            throw CocoaError(.featureUnsupported)
        }
        return NSNull()
    }

    /// Asks CallKit, which has this do it. The simulator has no call screen and its CallKit ends each call at once: there it is done without.
    @MainActor private func ask(_ action: CXCallAction) async throws {
        #if targetEnvironment(simulator)
        switch action {
        case let start as CXStartCallAction: provider(provider, perform: start)
        case let end as CXEndCallAction: provider(provider, perform: end)
        case let mute as CXSetMutedCallAction: provider(provider, perform: mute)
        default: break
        }
        #else
        try await control.request(CXTransaction(action: action))
        #endif
    }

    // ---------- the call ----------

    /// The call as the page shows it, or null.
    private func said() -> Any {
        guard let current else { return NSNull() }
        var people: [[String: Any]] = []
        if let room, room.connectionState != .disconnected {
            let everyone: [Participant] = [room.localParticipant] + Array(room.remoteParticipants.values)
            people = everyone.map { ["identity": $0.identity?.stringValue ?? "", "name": $0.name ?? "", "me": $0 === room.localParticipant, "mic": $0.isMicrophoneEnabled(), "speaking": $0.isSpeaking] }
        }
        return ["server": current.server, "chat": current.chat, "call": current.call, "title": current.title, "video": current.video, "state": current.state, "camera": room?.localParticipant.isCameraEnabled() ?? false, "away": current.away, "people": people]
    }

    /// Asks the page for what it does: opening the chat, starting a call, a guest's answer; or says that the person ended the call.
    private func page(_ ask: [String: Any]) {
        guard asks == nil else { asks?.append(ask); return }
        if let data = try? JSONSerialization.data(withJSONObject: ask) { tell(String(decoding: data, as: UTF8.self)) }
    }

    private func changed() {
        soundCalling()
        show()
        // iOS counts a call from when someone answers; one that rings no one, from coming in.
        if let now = current, now.state == "in", !now.told, !now.rings || room?.remoteParticipants.isEmpty == false {
            current?.told = true
            provider.reportOutgoingCall(with: now.uuid, connectedAt: nil)
            return
        }
        if let data = try? JSONSerialization.data(withJSONObject: said(), options: .fragmentsAllowed) { tell(String(decoding: data, as: UTF8.self)) }
    }

    /// What a caller hears until someone answers, as the page has it on a computer (callStore.ts): one soft tone every five seconds, in the phone's own output.
    private func soundCalling() {
        guard let current, current.rings, current.state == "in", sounds, room?.remoteParticipants.isEmpty == true else {
            waiting?.cancel()
            waiting = nil
            return
        }
        guard waiting == nil else { return }
        // LiveKit's player and not iOS's: AVAudioPlayer beside LiveKit's sound ended the app.
        waiting = Task {
            let file = URL.temporaryDirectory.appending(path: "calling.wav")
            do {
                try Self.tone.write(to: file)
                let sound = try await SoundPlayer.shared.prepare(fileURL: file)
                if !Task.isCancelled { try? await sound.play(options: SoundPlaybackOptions(loop: true, destination: .local)) }
                // Until it is cancelled; a call rings for less.
                try? await Task.sleep(for: .seconds(60))
                await sound.release()
            } catch { NSLog("Scrawl call: no calling tone, %@", "\(error)") }
        }
    }

    /// A WAV of five seconds, the first of them sounding.
    private static let tone: Data = {
        let rate = 16000, all = rate * 5
        var data = Data()
        func put<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        data.append(contentsOf: "RIFF".utf8); put(UInt32(36 + all * 2)); data.append(contentsOf: "WAVEfmt ".utf8)
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate * 2)); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: "data".utf8); put(UInt32(all * 2))
        for index in 0..<all {
            let at = Double(index) / Double(rate), loud = max(0, min(1, at / 0.03, (1 - at) / 0.03))
            put(Int16(sin(2 * .pi * 425 * at) * loud * 6000))
        }
        return data
    }()

    /// Comes into LiveKit's room; the microphone opens once CallKit gives the phone's sound.
    @MainActor private func enter(_ uuid: UUID) async {
        do {
            guard let now = current, now.uuid == uuid else { return }
            let way: (url: String, token: String)
            if let kept = now.way { way = kept } else { way = try await joined(now) }
            guard current?.uuid == uuid else { return }
            // As the page has it (room.ts): 720p at most in three sizes, each taking what its window needs; H.264, which the phone's chip encodes.
            let here = Room(delegate: self, roomOptions: RoomOptions(
                defaultCameraCaptureOptions: CameraCaptureOptions(position: .front),
                defaultVideoPublishOptions: VideoPublishOptions(simulcast: true, preferredCodec: .h264),
                adaptiveStream: true,
                dynacast: true
            ))
            room = here
            try await here.connect(url: way.url, token: way.token)
            guard current?.uuid == uuid, room === here else { return await here.disconnect() }
            try await here.localParticipant.setMicrophone(enabled: true)
            guard current?.uuid == uuid else { return }
            if current?.since == nil { current?.since = .now }
            current?.state = "in"
            if now.video { await camera(true) }
        } catch {
            NSLog("Scrawl call: %@", "\(error)")
            over(uuid, .failed)
        }
    }

    /// The call's own camera; refused in iOS's Settings, the screen says where to allow it.
    @MainActor private func camera(_ on: Bool) async {
        do { try await room?.localParticipant.setCamera(enabled: on) } catch {
            NSLog("Scrawl call: no camera, %@", "\(error)")
            if [.denied, .restricted].contains(AVCaptureDevice.authorizationStatus(for: .video)) { look.cameraRefused = true }
        }
        changed()
    }

    // ---------- its screen ----------

    /// What a button of the screen does.
    private func act(_ act: CallLook.Act) {
        guard let current else { return }
        Task { @MainActor in
            switch act {
            case .hide: self.current?.away = true
            case .mic: try? await ask(CXSetMutedCallAction(call: current.uuid, muted: look.mic))
            case .camera: await camera(!look.camera)
            case .flip: _ = try? await ((room?.localParticipant.firstCameraVideoTrack as? LocalVideoTrack)?.capturer as? CameraCapturer)?.switchCameraPosition()
            case .chat:
                self.current?.away = true
                page(["do": "chat"])
            case .end: try? await ask(CXEndCallAction(call: current.uuid))
            case let .admit(id): page(["do": "admit", "server": current.server, "id": id])
            case let .deny(id): page(["do": "deny", "server": current.server, "id": id])
            }
        }
    }

    /// The screen as the call now is: over the app in a window of its own, gone with the call or put away.
    private func show() {
        guard let current, current.state != "ringing", !current.away else {
            UIApplication.shared.isIdleTimerDisabled = false
            UIDevice.current.isProximityMonitoringEnabled = false
            guard let old = window else { return }
            window = nil
            // Put away it goes down, as the page it uncovers has it below; over, the page says why in its place.
            UIView.animate(withDuration: self.current == nil ? 0 : 0.28, delay: 0, options: .curveEaseIn) { old.transform = CGAffineTransform(translationX: 0, y: old.bounds.height) } completion: { _ in
                old.isHidden = true
                old.rootViewController = nil
            }
            return
        }
        let everyone: [Participant] = room.map { [$0.localParticipant] + $0.remoteParticipants.values.sorted { ($0.joinedAt ?? .distantPast) < ($1.joinedAt ?? .distantPast) } } ?? []
        let connected = current.state == "in"
        look.title = current.title
        look.who = current.who
        look.under = !connected ? "Joining…" : current.rings && everyone.count < 2 ? "Calling…" : nil
        look.since = current.since
        look.group = !current.direct || everyone.count > 2
        look.people = everyone.map { each in
            let camera = each.firstCameraPublication
            return CallPerson(id: each.identity?.stringValue ?? "", name: each.name ?? "", me: each === room?.localParticipant, mic: each.isMicrophoneEnabled(), speaking: each.isSpeaking, camera: camera?.isMuted == false ? camera?.track as? VideoTrack : nil)
        }
        look.screen = everyone.lazy.compactMap { each in each.firstScreenShareVideoTrack.map { (each.name ?? "", $0) } }.first
        look.mic = !connected || room?.localParticipant.isMicrophoneEnabled() == true
        look.camera = connected && room?.localParticipant.isCameraEnabled() == true
        look.output = AVAudioSession.sharedInstance().currentRoute.outputs.first?.portType ?? .builtInReceiver
        // At the ear the screen goes dark, as in any call; otherwise it stays on, and a call at the ear does not end as the phone locks itself.
        UIDevice.current.isProximityMonitoringEnabled = look.output == .builtInReceiver && !look.camera
        UIApplication.shared.isIdleTimerDisabled = true
        guard window == nil, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
        scene.windows.forEach { $0.endEditing(true) }
        let over = UIWindow(windowScene: scene)
        over.overrideUserInterfaceStyle = .dark
        over.windowLevel = .normal + 1
        over.rootViewController = UIHostingController(rootView: CallScreen(look: look))
        // VoiceOver reads the call, not the page under it.
        over.accessibilityViewIsModal = true
        over.isHidden = false
        window = over
    }

    /// Asks the server for the way in as this phone, for a call answered here.
    private func joined(_ call: Current) async throws -> (url: String, token: String) {
        let data = try await post(call, "join")
        guard let answer = try JSONSerialization.jsonObject(with: data) as? [String: Any], let url = answer["url"] as? String, let token = answer["token"] as? String else { throw URLError(.cannotParseResponse) }
        return (url, token)
    }

    /// `what` is done to the call; nothing, and it is read.
    private func post(_ call: Current, _ what: String?) async throws -> Data {
        guard let token = Keychain.signIn(call.server), let url = URL(string: "\(call.server)/api/v1/calls/\(call.call)" + (what.map { "/\($0)" } ?? "")) else { throw URLError(.userAuthenticationRequired) }
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.httpMethod = what == nil ? "GET" : "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, answer) = try await URLSession.shared.data(for: request)
        guard let status = (answer as? HTTPURLResponse)?.statusCode, 200..<300 ~= status else { throw URLError(.badServerResponse) }
        return data
    }

    /// While it rings, whether it still does for this person: answered or said no to on another device, or the caller gave up.
    @MainActor private func watch(_ uuid: UUID) async {
        // As long as the server rings (calls.ts): past it the phone stops by itself, whatever it hears.
        for _ in 0..<23 {
            try? await Task.sleep(for: .seconds(2))
            guard let now = current, now.uuid == uuid, now.state == "ringing" else { return }
            guard let data = try? await post(now, nil), let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
            // Answered here meanwhile, which the server also counts as answered.
            guard current?.uuid == uuid, current?.state == "ringing" else { return }
            switch said["ring"] as? String {
            case "answered": return over(uuid, .answeredElsewhere)
            case "declined": return over(uuid, .declinedElsewhere)
            case "over": return over(uuid, .unanswered)
            default: break
            }
        }
        if current?.uuid == uuid, current?.state == "ringing" { over(uuid, .unanswered) }
    }

    /// The call ended by something other than this phone's person.
    private func over(_ uuid: UUID, _ why: CXCallEndedReason) {
        guard current?.uuid == uuid else { return }
        provider.reportCall(with: uuid, endedAt: nil, reason: why)
        gone()
    }

    private func gone() {
        let here = room
        room = nil
        look.unread = 0
        look.knocking = []
        current = nil
        Task { await here?.disconnect() }
    }
}

// ---------- CallKit ----------

extension ScrawlCalls: CXProviderDelegate {
    func providerDidReset(_: CXProvider) { gone() }

    func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        guard current?.uuid == action.callUUID else { return action.fail() }
        prepare()
        action.fulfill()
        provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: nil)
        Task { @MainActor in await enter(action.callUUID) }
    }

    func provider(_: CXProvider, perform action: CXAnswerCallAction) {
        guard current?.uuid == action.callUUID else { return action.fail() }
        prepare()
        // At once: iOS gives the sound only after it, and ends a call that takes long to say yes.
        action.fulfill()
        current?.state = "joining"
        Task { @MainActor in await enter(action.callUUID) }
    }

    func provider(_: CXProvider, perform action: CXEndCallAction) {
        if let call = current, call.uuid == action.callUUID {
            // Said no while it rang: whoever calls is told.
            if call.state == "ringing" {
                let time = UIApplication.shared.beginBackgroundTask()
                Task { @MainActor in
                    _ = try? await post(call, "decline")
                    UIApplication.shared.endBackgroundTask(time)
                }
            } else { page(["do": "left"]) }
            gone()
        }
        action.fulfill()
    }

    func provider(_: CXProvider, perform action: CXSetMutedCallAction) {
        Task { @MainActor in
            do {
                try await room?.localParticipant.setMicrophone(enabled: !action.isMuted)
                action.fulfill()
            } catch { action.fail() }
            changed()
        }
    }

    /// A voice call starts at the ear, a video call at the speaker (design/mobile.md 3.2).
    private func prepare() {
        try? AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: current?.video == true ? .videoChat : .voiceChat, options: [.allowBluetoothHFP])
    }

    func provider(_: CXProvider, didActivate _: AVAudioSession) {
        do { try AudioManager.shared.setEngineAvailability(.default) } catch { NSLog("Scrawl call: no sound, %@", "\(error)") }
        sounds = true
    }

    func provider(_: CXProvider, didDeactivate _: AVAudioSession) {
        sounds = false
        try? AudioManager.shared.setEngineAvailability(.none)
    }
}

// ---------- ringing ----------

extension ScrawlCalls: PKPushRegistryDelegate {
    func pushRegistry(_: PKPushRegistry, didUpdate credentials: PKPushCredentials, for _: PKPushType) {
        address = "\(Self.relay)/\(ScrawlPush.place)/\(credentials.token.map { String(format: "%02x", $0) }.joined())"
    }

    func pushRegistry(_: PKPushRegistry, didInvalidatePushTokenFor _: PKPushType) { address = nil }

    /// Each one is told to CallKit, whatever is in it: iOS gives no more to an app that does not.
    func pushRegistry(_: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for _: PKPushType, completion: @escaping () -> Void) {
        var said: [String: Any] = [:]
        if let text = payload.dictionaryPayload["e"] as? String, let sealed = Data(base64Encoded: text), let open = try? PushKey.kept()?.open(sealed) {
            said = (try? JSONSerialization.jsonObject(with: open) as? [String: Any]) ?? [:]
        }
        let text = { (key: String) in said[key] as? String ?? "" }
        let uuid = UUID(), title = text("caller").isEmpty ? "Scrawl" : text("caller")
        let update = CXCallUpdate()
        update.remoteHandle = Self.handle(text("server"), text("chat"))
        update.localizedCallerName = title
        update.hasVideo = said["video"] as? Bool ?? false
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        // Nothing to answer, or in a call already: shown and ended.
        let rings = !text("call").isEmpty && current == nil
        if rings { current = Current(uuid: uuid, server: text("server"), chat: text("chat"), call: text("call"), title: title, video: update.hasVideo, state: "ringing", who: (text("from"), title)) }
        // A second call while in one is a missed call, as the server then says.
        if current?.uuid == uuid { inRecents(true) }
        provider.reportNewIncomingCall(with: uuid, update: update) { error in
            DispatchQueue.main.async {
                // Not let through, as by Focus.
                if error != nil { if self.current?.uuid == uuid { self.gone() } }
                else if rings { Task { @MainActor in await self.watch(uuid) } }
                else { self.provider.reportCall(with: uuid, endedAt: nil, reason: .failed) }
                completion()
            }
        }
    }
}

// ---------- Recents ----------

extension ScrawlCalls {
    /// Whom a call in Recents is with, as the app finds them again: the server and the conversation.
    private static func handle(_ server: String, _ chat: String) -> CXHandle { CXHandle(type: .generic, value: "\(server)/\(chat)") }

    /// Recents lists calls of people only. One call at a time, so the setting is that call's.
    private func inRecents(_ on: Bool) {
        let how = provider.configuration
        guard how.includesCallsInRecents != on else { return }
        how.includesCallsInRecents = on
        provider.configuration = how
    }

    /// A call tapped in Recents comes to the window library's (tao's) scene delegate, which takes only
    /// links: it is heard before it, with the app open or as it opens.
    private func followRecents() {
        typealias Configure = @convention(c) (AnyObject, Selector, UIApplication, UISceneSession, UIScene.ConnectionOptions) -> UISceneConfiguration
        let configure = NSSelectorFromString("application:configurationForConnectingSceneSession:options:")
        guard let app = NSClassFromString("AppDelegate"), let method = class_getInstanceMethod(app, configure) else { return }
        let before = unsafeBitCast(method_getImplementation(method), to: Configure.self)
        let block: @convention(block) (AnyObject, UIApplication, UISceneSession, UIScene.ConnectionOptions) -> UISceneConfiguration = { [self] delegate, application, session, options in
            let scene = before(delegate, configure, application, session, options)
            options.userActivities.forEach { _ = callBack($0) }
            followActivities(of: scene.delegateClass)
            return scene
        }
        method_setImplementation(method, imp_implementationWithBlock(block))
    }

    private func followActivities(of scene: AnyClass?) {
        typealias Go = @convention(c) (AnyObject, Selector, UIScene, NSUserActivity) -> Void
        let go = NSSelectorFromString("scene:continueUserActivity:")
        guard !followed, let scene, let method = class_getInstanceMethod(scene, go) else { return }
        followed = true
        let before = unsafeBitCast(method_getImplementation(method), to: Go.self)
        let block: @convention(block) (AnyObject, UIScene, NSUserActivity) -> Void = { [self] delegate, scene, activity in
            if !callBack(activity) { before(delegate, go, scene, activity) }
        }
        method_setImplementation(method, imp_implementationWithBlock(block))
    }

    /// Calls them again, as the page does it from their conversation.
    private func callBack(_ activity: NSUserActivity) -> Bool {
        guard let intent = activity.interaction?.intent as? INStartCallIntent, let to = intent.contacts?.first?.personHandle?.value, let cut = to.lastIndex(of: "/") else { return false }
        page(["do": "start", "server": String(to[..<cut]), "chat": String(to[to.index(after: cut)...]), "video": intent.callCapability == .videoCall])
        return true
    }
}

// ---------- LiveKit ----------

extension ScrawlCalls: RoomDelegate {
    private func heard(_ room: Room) {
        DispatchQueue.main.async { if self.room === room { self.changed() } }
    }

    func room(_ room: Room, participantDidConnect _: RemoteParticipant) { heard(room) }
    func room(_ room: Room, participantDidDisconnect _: RemoteParticipant) { heard(room) }
    func room(_ room: Room, didUpdateSpeakingParticipants _: [Participant]) { heard(room) }
    func room(_ room: Room, participant _: Participant, trackPublication _: TrackPublication, didUpdateIsMuted _: Bool) { heard(room) }
    func room(_ room: Room, participant _: LocalParticipant, didPublishTrack _: LocalTrackPublication) { heard(room) }
    func room(_ room: Room, participant _: RemoteParticipant, didSubscribeTrack _: RemoteTrackPublication) { heard(room) }
    func room(_ room: Room, participant _: RemoteParticipant, didUnsubscribeTrack _: RemoteTrackPublication) { heard(room) }
    func room(_ room: Room, participant _: LocalParticipant, didUnpublishTrack _: LocalTrackPublication) { heard(room) }
    func room(_ room: Room, didDisconnectWithError error: LiveKitError?) {
        DispatchQueue.main.async { if self.room === room, let uuid = self.current?.uuid { self.over(uuid, .remoteEnded) } }
    }
}
