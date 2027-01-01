import UIKit
import UserNotifications

/// The app's side of notifications (design/mobile.md 4): the phone's address for the servers, a tap
/// that opens its place, and Reply and Mark as read, which go to the server without the app opening.
/// src/mobile.rs calls it by its name; what it says of itself goes back as JSON.
@objc(ScrawlPush) final class ScrawlPush: NSObject, UNUserNotificationCenterDelegate {
    private static let shared = ScrawlPush()
    /// Where the servers send: to Apple through Scrawl's relay (apps/push).
    private static let relay = "https://push.scrawlwork.com/apns"
    private var opened: (String) -> Void = { _ in }
    private var waiting: [(Result<String, Error>) -> Void] = []
    private var center: UNUserNotificationCenter { .current() }

    /// Before the app runs: a tap that starts it is told as it starts.
    @objc static func start(_ opened: @escaping (NSString) -> Void) {
        shared.opened = { opened($0 as NSString) }
        let reply = UNTextInputNotificationAction(identifier: "reply", title: "Reply", options: [], textInputButtonTitle: "Send", textInputPlaceholder: "Message")
        let read = UNNotificationAction(identifier: "read", title: "Mark as read", options: [])
        shared.center.setNotificationCategories([
            UNNotificationCategory(identifier: "message", actions: [reply, read], intentIdentifiers: []),
            UNNotificationCategory(identifier: "reply", actions: [reply], intentIdentifiers: []),
        ])
        shared.center.delegate = shared
        // Apple gives the phone's address only to the app's delegate, which is the window library's (tao).
        guard let delegate = NSClassFromString("AppDelegate") else { return }
        let came: @convention(block) (AnyObject, UIApplication, NSData) -> Void = { _, _, token in
            shared.tell(.success((token as Data).map { String(format: "%02x", $0) }.joined()))
        }
        let failed: @convention(block) (AnyObject, UIApplication, NSError) -> Void = { _, _, error in shared.tell(.failure(error)) }
        class_addMethod(delegate, NSSelectorFromString("application:didRegisterForRemoteNotificationsWithDeviceToken:"), imp_implementationWithBlock(came), "v@:@@")
        class_addMethod(delegate, NSSelectorFromString("application:didFailToRegisterForRemoteNotificationsWithError:"), imp_implementationWithBlock(failed), "v@:@@")
    }

    /// One thing asked by the app's page, on the main thread; `done` gets its answer, or why not.
    @objc static func ask(_ what: NSString, input: NSString, done: @escaping (NSString?, NSString?) -> Void) {
        let given = (try? JSONSerialization.jsonObject(with: Data((input as String).utf8), options: .fragmentsAllowed))
        Task { @MainActor in
            do {
                let answer = try await shared.answer(what as String, given)
                let text = String(decoding: try JSONSerialization.data(withJSONObject: answer, options: .fragmentsAllowed), as: UTF8.self)
                done(text as NSString, nil)
            } catch { done(nil, error.localizedDescription as NSString) }
        }
    }

    @MainActor private func answer(_ what: String, _ given: Any?) async throws -> Any {
        switch what {
        case "state":
            return await state()
        case "subscribe":
            _ = try await center.requestAuthorization(options: [.alert, .badge, .sound])
            guard await state() == "on" else { return NSNull() }
            // Apple says nothing while it cannot be reached; the page is not left waiting for it.
            let late = Task { @MainActor in
                try await Task.sleep(for: .seconds(15))
                tell(.failure(URLError(.timedOut)))
            }
            defer { late.cancel() }
            let token = try await withCheckedThrowingContinuation { next in
                waiting.append { next.resume(with: $0) }
                UIApplication.shared.registerForRemoteNotifications()
            }
            let key = try PushKey.made()
            return ["endpoint": "\(Self.relay)/\(Self.place)/\(token)", "p256dh": key.key.publicKey.x963Representation.base64EncodedString(), "auth": key.auth.base64EncodedString()]
        case "off":
            UIApplication.shared.unregisterForRemoteNotifications()
            center.removeAllDeliveredNotifications()
        case "badge":
            try await center.setBadgeCount(given as? Int ?? 0)
        case "shown":
            return await center.deliveredNotifications().map { each in
                let data = each.request.content.userInfo.filter { $0.key is String && JSONSerialization.isValidJSONObject([$0.value]) }
                return ["id": each.request.identifier, "data": data, "at": each.date.timeIntervalSince1970 * 1000] as [String: Any]
            }
        case "remove":
            center.removeDeliveredNotifications(withIdentifiers: given as? [String] ?? [])
        case "show":
            let data = given as? [String: Any] ?? [:]
            try await center.add(Self.local(data["title"] as? String ?? "Scrawl", data["body"] as? String ?? "", data))
        case "settings":
            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { await UIApplication.shared.open(url) }
        default:
            throw CocoaError(.featureUnsupported)
        }
        return NSNull()
    }

    private func state() async -> String {
        switch await center.notificationSettings().authorizationStatus {
        case .denied: return "blocked"
        case .notDetermined: return "off"
        default: return "on"
        }
    }

    private func tell(_ result: Result<String, Error>) {
        let all = waiting
        waiting = []
        for each in all { each(result) }
    }

    /// Apple keeps the phone's addresses of apps from Xcode apart from those of the App Store and TestFlight, which have no profile in them.
    private static let place: String = {
        #if targetEnvironment(simulator)
        return "sandbox"
        #else
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let profile = try? Data(contentsOf: url) else { return "production" }
        return String(decoding: profile, as: UTF8.self).range(of: "aps-environment</key>\\s*<string>development", options: .regularExpression) == nil ? "production" : "sandbox"
        #endif
    }()

    private static func local(_ title: String, _ body: String, _ data: [AnyHashable: Any]) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.userInfo = data
        if let chat = data["chat"] as? String { content.threadIdentifier = chat }
        return UNNotificationRequest(identifier: data["tag"] as? String ?? UUID().uuidString, content: content, trigger: nil)
    }

    // ---------- what the person does with one ----------

    func userNotificationCenter(_: UNUserNotificationCenter, willPresent _: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        // A server sends none to a device in use; what comes all the same is shown.
        done([.banner, .list, .sound])
    }

    // With a handler and not async: UIKit ends the app when it is told off the main thread that this is done.
    func userNotificationCenter(_: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        Task { @MainActor in
            await act(on: response)
            done()
        }
    }

    @MainActor private func act(on response: UNNotificationResponse) async {
        let data = response.notification.request.content.userInfo
        switch response.actionIdentifier {
        case "reply":
            let text = (response as? UNTextInputNotificationResponse)?.userText.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            guard !text.isEmpty else { return }
            if await post(data, "messages", ["id": UUID().uuidString.lowercased(), "body": text]) { await read(data) }
            // Kept where the person sees it: nothing of what they wrote is lost.
            else { try? await center.add(Self.local("Your reply was not sent", text, data.filter { $0.key as? String != "tag" })) }
        case "read":
            if await post(data, "read", ["seq": data["seq"] ?? 0]) { await read(data) }
        case UNNotificationDefaultActionIdentifier:
            opened(Self.link(data))
        default:
            break
        }
    }

    /// Its conversation is read: its notifications go, and what it counted comes off the app's icon.
    private func read(_ data: [AnyHashable: Any]) async {
        let chat = data["chat"] as? String
        let same = await center.deliveredNotifications().filter { let was = $0.request.content.userInfo; return was["chat"] as? String == chat && was["reaction"] as? Bool != true }
        center.removeDeliveredNotifications(withIdentifiers: same.map(\.request.identifier))
        if let badge = data["badge"] as? Int, let count = data["count"] as? Int { try? await center.setBadgeCount(max(0, badge - count)) }
    }

    /// Asks the conversation's server as this phone; twice when the network drops it. The message's own id keeps it from being written twice.
    private func post(_ data: [AnyHashable: Any], _ what: String, _ body: [String: Any]) async -> Bool {
        guard let server = data["server"] as? String, let chat = data["chat"] as? String, let token = Keychain.signIn(server),
              let url = URL(string: "\(server)/api/v1/chat/\(Self.encoded(chat))/\(what)") else { return false }
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        for _ in 1...2 {
            if let (_, answer) = try? await URLSession.shared.data(for: request) { return (answer as? HTTPURLResponse)?.statusCode == 200 }
        }
        return false
    }

    /// As JavaScript's encodeURIComponent has it.
    private static func encoded(_ text: String) -> String {
        text.addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")) ?? ""
    }

    /// The link the app opens for it, as a browser's worker makes it (apps/web/public/push-sw.js); the app takes only its own.
    private static func link(_ data: [AnyHashable: Any]) -> String {
        let text = { (key: String) in data[key] as? String ?? "" }
        let href = !text("href").isEmpty ? text("href") : "scrawl:chat/\(encoded(text("server")))/\(encoded(text("chat")))/\(encoded(text("message")))"
        return "https://app.scrawlwork.com/" + (text("href").isEmpty && text("chat").isEmpty ? "" : "?chat=\(encoded(href))")
    }
}
