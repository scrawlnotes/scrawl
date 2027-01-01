import AVKit
import LiveKit
import SwiftUI

// The call's own screen on the iPhone (design/mobile.md 3.2; the mockup's "iPhone uygulaması: arama
// ekranı"): the name and the clock, the pictures, and the bar. ScrawlCalls fills it and does what
// its buttons say.

struct CallPerson: Identifiable {
    let id: String, name: String
    let me: Bool, mic: Bool, speaking: Bool
    let camera: VideoTrack?
}

struct CallGuest: Identifiable, Equatable { let id: String, name: String }

final class CallLook: ObservableObject {
    @Published var title = ""
    /// Whom it is about until they are in it: the one called, or who called.
    @Published var who = (id: "", name: "")
    /// "Joining…", "Calling…"; none once it goes on.
    @Published var under: String?
    @Published var since: Date?
    @Published var people: [CallPerson] = []
    @Published var screen: (name: String, track: VideoTrack)?
    /// A room's, a meeting's or a group's: who is in it has a button and each their name.
    @Published var group = false
    @Published var mic = true
    @Published var camera = false
    @Published var unread = 0
    @Published var knocking: [CallGuest] = []
    @Published var pictures: [String: UIImage] = [:]
    /// Where the sound goes now.
    @Published var output = AVAudioSession.Port.builtInReceiver
    @Published var cameraRefused = false
    var act: (Act) -> Void = { _ in }

    enum Act { case hide, mic, camera, flip, chat, end, admit(String), deny(String) }
}

private extension Color {
    init(_ hex: UInt32) { self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
    static let stage = Color(0x0F1115), dim = Color(0xA2A9B4), speaks = Color(0x3FB950), stop = Color(0xD9473F)
}

struct CallScreen: View {
    @ObservedObject var look: CallLook
    @State private var showPeople = false

    private var others: [CallPerson] { look.people.filter { !$0.me } }
    private var mine: CallPerson? { look.people.first(where: \.me) }
    /// Two people: the other the whole screen, oneself in the corner.
    private var one: CallPerson? { look.under == nil && look.screen == nil && look.people.count == 2 && others.count == 1 ? others[0] : nil }

    var body: some View {
        ZStack {
            Color.stage.ignoresSafeArea()
            if let camera = one?.camera {
                SwiftUIVideoView(camera, layoutMode: .fill).ignoresSafeArea().accessibilityHidden(true)
            }
            VStack(spacing: 0) {
                top
                middle
            }
            VStack(spacing: 10) {
                Spacer()
                if let guest = look.knocking.first { knock(guest) }
                bar
            }
            .padding(.horizontal, 12)
            .padding(.bottom, 12)
        }
        .foregroundStyle(.white)
        .sheet(isPresented: $showPeople) { people }
        .alert("Scrawl can’t use the camera", isPresented: $look.cameraRefused) {
            Button("Cancel", role: .cancel) {}
            Button("Open Settings") { if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) } }
        } message: { Text("Allow the camera for Scrawl in Settings.") }
    }

    // ---------- the top ----------

    private var top: some View {
        HStack(spacing: 0) {
            Button { look.act(.hide) } label: { Image(systemName: "chevron.down").font(.system(size: 20, weight: .semibold)).frame(width: 56, height: 44).contentShape(Rectangle()) }
                .accessibilityLabel("Hide the call")
            VStack(spacing: 1) {
                if look.under == nil || look.group {
                    Text(look.title).font(.system(size: 16, weight: .semibold)).lineLimit(1)
                    if look.under == nil, let since = look.since {
                        TimelineView(.periodic(from: since, by: 1)) { now in
                            Text(Self.clock(now.date.timeIntervalSince(since))).font(.system(size: 13, design: .monospaced)).foregroundStyle(Color(0xC3C8D0))
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity)
            if look.group {
                Button { showPeople = true } label: {
                    HStack(spacing: 5) { Image(systemName: "person.2"); Text("\(look.people.count)") }.font(.system(size: 15)).frame(width: 56, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("People, \(look.people.count)")
            } else { Color.clear.frame(width: 56, height: 44) }
        }
        .frame(height: 56)
        .padding(.horizontal, 2)
        .background(alignment: .top) {
            if one?.camera != nil { LinearGradient(colors: [.black.opacity(0.5), .clear], startPoint: .top, endPoint: .bottom).ignoresSafeArea() }
        }
    }

    static func clock(_ time: TimeInterval) -> String {
        let all = max(0, Int(time)), hours = all / 3600
        return hours > 0 ? String(format: "%d:%02d:%02d", hours, all / 60 % 60, all % 60) : String(format: "%02d:%02d", all / 60, all % 60)
    }

    // ---------- the middle ----------

    @ViewBuilder private var middle: some View {
        if let under = look.under {
            VStack(spacing: 4) {
                face(look.who.id, look.who.name.isEmpty ? look.title : look.who.name, 128).padding(.bottom, 20)
                Text(look.title).font(.system(size: 24, weight: .semibold)).multilineTextAlignment(.center)
                Text(under).font(.system(size: 16)).foregroundStyle(Color.dim)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 90)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .overlay(alignment: .topTrailing) { ownPicture }
        } else if let screen = look.screen {
            VStack(spacing: 6) {
                SwiftUIVideoView(screen.track, layoutMode: .fit, pinchToZoomOptions: [.zoomIn, .resetOnRelease])
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .overlay(alignment: .bottomLeading) { label("\(screen.name)’s screen", muted: false) }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) { ForEach(look.people) { tile($0).frame(width: 112, height: 84) } }
                }
                .frame(height: 84)
            }
            .padding(.horizontal, 8)
            .padding(.bottom, 96)
        } else if let one {
            ZStack(alignment: .topTrailing) {
                VStack(spacing: 20) {
                    if one.camera == nil {
                        face(one.id, one.name, 128)
                            .overlay { Circle().strokeBorder(Color.speaks, lineWidth: 4).padding(-8).opacity(one.speaking ? 1 : 0) }
                            .animation(.easeOut(duration: 0.15), value: one.speaking)
                        // A call of two people has the name at the top; a room's does not say who it is.
                        if look.group || !one.mic { label(one.name, muted: !one.mic) }
                    }
                }
                .padding(.bottom, 90)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                if one.camera != nil, look.group || !one.mic {
                    label(one.name, muted: !one.mic).padding(.bottom, 92).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                }
                ownPicture
            }
        } else { grid }
    }

    /// Two to a row, the rows sharing the height; past eight people they scroll.
    private var grid: some View {
        GeometryReader { space in
            let count = look.people.count, columns = count <= 2 ? 1 : 2
            let rows = max(1, (count + columns - 1) / columns)
            let height = max((space.size.height - CGFloat(rows - 1) * 6) / CGFloat(rows), 120)
            ScrollView {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: columns), spacing: 6) {
                    ForEach(look.people) { tile($0, flips: true).frame(height: height) }
                }
            }
            .scrollDisabled(CGFloat(rows) * (height + 6) <= space.size.height + 7)
        }
        .padding(.horizontal, 8)
        .padding(.bottom, 92)
    }

    private func tile(_ person: CallPerson, flips: Bool = false) -> some View {
        ZStack {
            Color(0x22262E)
            if let camera = person.camera { SwiftUIVideoView(camera, layoutMode: .fill) } else { face(person.id, person.name, 56) }
        }
        .overlay(alignment: .bottomLeading) { label(person.me ? "You" : person.name, muted: !person.mic) }
        .overlay(alignment: .bottomTrailing) { if flips, person.me, person.camera != nil { flip } }
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(Color.speaks, lineWidth: 3).opacity(person.speaking ? 1 : 0) }
        .accessibilityElement(children: .contain)
    }

    private func label(_ name: String, muted: Bool) -> some View {
        HStack(spacing: 5) {
            if muted { Image(systemName: "mic.slash").foregroundStyle(Color(0xF0706A)).accessibilityLabel("Muted") }
            Text(name).lineLimit(1)
        }
        .font(.system(size: 13))
        .padding(.horizontal, 8).padding(.vertical, 4)
        .background(.black.opacity(0.55), in: RoundedRectangle(cornerRadius: 6))
        .padding(8)
    }

    /// One's own picture, only while one's camera is on, with the button that turns it.
    @ViewBuilder private var ownPicture: some View {
        if let camera = mine?.camera {
            SwiftUIVideoView(camera, layoutMode: .fill)
                .frame(width: 104, height: 150)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .shadow(color: .black.opacity(0.5), radius: 10, y: 8)
                .overlay(alignment: .bottomTrailing) { flip }
                .padding(.trailing, 14)
                .padding(.top, 8)
        }
    }

    private var flip: some View {
        Button { look.act(.flip) } label: {
            Image(systemName: "arrow.triangle.2.circlepath.camera").font(.system(size: 16)).frame(width: 36, height: 36).background(.black.opacity(0.5), in: Circle()).frame(width: 48, height: 48).contentShape(Rectangle())
        }
        .accessibilityLabel("Flip camera")
    }

    /// As the page has them (ChatFaces.tsx, hue.ts): a picture, or the name's first letter in the person's colour.
    private func face(_ id: String, _ name: String, _ size: CGFloat) -> some View {
        let hash = id.utf16.reduce(Int32(0)) { ($0 &* 31) &+ Int32($1) }
        let hue = Color([0x6AA5F0, 0x4CC3A0, 0xC792EA, 0xF0A54A, 0xF0706A, 0x5CCFC0][Int(hash.magnitude % 6)])
        return ZStack {
            Color.stage
            hue.opacity(0.38)
            Text((name.trimmingCharacters(in: .whitespaces).first.map(String.init) ?? "?").uppercased()).font(.system(size: size * 0.36, weight: .semibold)).foregroundStyle(Color(0xEC_EE_F2))
            if let picture = look.pictures[id] { Image(uiImage: picture).resizable().scaledToFill() }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    // ---------- a guest at a meeting's door ----------

    private func knock(_ guest: CallGuest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                face(guest.id, guest.name, 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text("**\(guest.name) (guest)** wants to join")
                    if look.knocking.count > 1 { Text("\(look.knocking.count - 1) more waiting").font(.system(size: 13)).foregroundStyle(Color.dim) }
                }
                .font(.system(size: 15))
            }
            answers(guest)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(0x2A2E36), in: RoundedRectangle(cornerRadius: 16))
    }

    private func answers(_ guest: CallGuest) -> some View {
        HStack(spacing: 8) {
            Button { look.act(.deny(guest.id)) } label: { Text("Deny").frame(maxWidth: .infinity, minHeight: 44).background(.white.opacity(0.13), in: RoundedRectangle(cornerRadius: 10)) }
            Button { look.act(.admit(guest.id)) } label: { Text("Admit").frame(maxWidth: .infinity, minHeight: 44).background(Color(0x2EA043), in: RoundedRectangle(cornerRadius: 10)) }
        }
        .font(.system(size: 15, weight: .semibold))
        .buttonStyle(.plain)
    }

    private var people: some View {
        NavigationStack {
            List {
                if !look.knocking.isEmpty {
                    Section("Waiting to join · \(look.knocking.count)") {
                        ForEach(look.knocking) { guest in
                            VStack(alignment: .leading, spacing: 10) {
                                HStack(spacing: 10) { face(guest.id, guest.name, 32); Text("\(guest.name) (guest)") }
                                answers(guest)
                            }
                        }
                    }
                }
                Section("In the call · \(look.people.count)") {
                    ForEach(look.people) { person in
                        HStack(spacing: 10) {
                            face(person.id, person.name, 32)
                            Text(person.me ? "\(person.name) (you)" : person.name)
                            Spacer()
                            if !person.mic { Image(systemName: "mic.slash").foregroundStyle(.secondary).accessibilityLabel("Muted") }
                        }
                    }
                }
            }
            .navigationTitle("People")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { showPeople = false } }
        }
        .presentationDetents([.medium, .large])
        .preferredColorScheme(.dark)
    }

    // ---------- the bar ----------

    private var bar: some View {
        HStack(spacing: 0) {
            button(look.mic ? "mic" : "mic.slash", look.mic ? "Mute" : "Unmute", lit: !look.mic, .mic)
            Spacer(minLength: 0)
            round(outputIcon, lit: look.output == .builtInSpeaker)
                .accessibilityHidden(true)
                .overlay { OutputButton() }
            Spacer(minLength: 0)
            button(look.camera ? "video" : "video.slash", look.camera ? "Turn camera off" : "Turn camera on", .camera)
            Spacer(minLength: 0)
            button("bubble.left", look.unread > 0 ? "Chat, \(look.unread) new" : "Chat", .chat)
                .overlay(alignment: .topTrailing) {
                    if look.unread > 0 {
                        Text(look.unread > 99 ? "99+" : "\(look.unread)").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color(0x15181D)).padding(.horizontal, 5).frame(minWidth: 18, minHeight: 18).background(Color(0xE0A23C), in: Capsule()).offset(x: 3, y: -3).accessibilityHidden(true)
                    }
                }
            Spacer(minLength: 0)
            button("phone.down.fill", "End", .end, back: .stop)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(Color(0x20232A).opacity(0.9), in: RoundedRectangle(cornerRadius: 24))
    }

    private var outputIcon: String {
        switch look.output {
        case .builtInReceiver, .builtInSpeaker: return "speaker.wave.2"
        case .carAudio: return "car"
        case .headphones, .usbAudio: return "headphones"
        default: return "airpods"
        }
    }

    private func button(_ icon: String, _ name: String, lit: Bool = false, _ act: CallLook.Act, back: Color? = nil) -> some View {
        Button { look.act(act) } label: { round(icon, lit: lit, back: back) }.accessibilityLabel(name)
    }

    private func round(_ icon: String, lit: Bool, back: Color? = nil) -> some View {
        Image(systemName: icon).font(.system(size: 20)).foregroundStyle(lit ? Color(0x15181D) : .white).frame(width: 52, height: 52).background(back ?? (lit ? .white : .white.opacity(0.13)), in: Circle())
    }
}

/// iOS's own button for where the sound goes, unseen over ours: it opens iOS's list.
private struct OutputButton: UIViewRepresentable {
    func makeUIView(context _: Context) -> AVRoutePickerView {
        let view = AVRoutePickerView()
        view.tintColor = .clear
        view.activeTintColor = .clear
        view.accessibilityLabel = "Sound output"
        return view
    }

    func updateUIView(_: AVRoutePickerView, context _: Context) {}
}
