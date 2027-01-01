import UserNotifications

/// Opens a notification before it shows (design/mobile.md 4.3): what came is encrypted for this
/// phone, and only "New notification" shows when it cannot be opened.
final class NotificationService: UNNotificationServiceExtension {
    private var show: ((UNNotificationContent) -> Void)?
    private var content = UNMutableNotificationContent()

    override func didReceive(_ request: UNNotificationRequest, withContentHandler handler: @escaping (UNNotificationContent) -> Void) {
        show = handler
        content = request.content.mutableCopy() as! UNMutableNotificationContent
        guard let sealed = (content.userInfo["e"] as? String).flatMap({ Data(base64Encoded: $0) }),
              let opened = try? PushKey.kept()?.open(sealed),
              let said = try? JSONSerialization.jsonObject(with: opened) as? [String: Any],
              let title = said["title"] as? String else { return finish() }
        content.title = title
        content.body = said["body"] as? String ?? ""
        if let badge = said["badge"] as? NSNumber { content.badge = badge }
        content.userInfo = said.filter { !($0.value is NSNull) }
        let chat = said["chat"] as? String ?? "", message = said["message"] as? String ?? "", tag = said["tag"] as? String ?? ""
        let call = said["call"] != nil
        // A conversation's messages are in one group; a card's, a task's or a call's next takes the place of the one before.
        if !chat.isEmpty { content.threadIdentifier = chat }
        let written = !message.isEmpty && !call && said["reaction"] as? Bool != true
        if written { content.categoryIdentifier = said["seq"] == nil ? "reply" : "message" }
        let center = UNUserNotificationCenter.current()
        center.getDeliveredNotifications { shown in
            let gone = shown.filter {
                let was = $0.request.content.userInfo
                if !written, !tag.isEmpty, was["tag"] as? String == tag { return true }
                // A call's goes as its conversation's next comes: its missed call (design/calls.md 8.7).
                return !call && !chat.isEmpty && was["call"] != nil && was["chat"] as? String == chat
            }
            center.removeDeliveredNotifications(withIdentifiers: gone.map(\.request.identifier))
            self.finish()
        }
    }

    override func serviceExtensionTimeWillExpire() { finish() }

    private func finish() {
        show?(content)
        show = nil
    }
}
