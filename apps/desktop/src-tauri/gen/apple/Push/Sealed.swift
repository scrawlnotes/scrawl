import CryptoKit
import Foundation
import Security

// What the app and its notification extension share (design/mobile.md 4.3): the phone's key for
// notifications, the servers' sign-ins as the app keeps them (src/cloud.rs), and the opening of
// what a server encrypted for this phone alone, as Web Push has it (RFC 8291).

enum Keychain {
    private static func query(_ service: String, _ name: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name, kSecUseDataProtectionKeychain: true]
    }

    /// nil when there is none; throws when it cannot be read, as before the phone's first unlock.
    static func read(_ service: String, _ name: String) throws -> Data? {
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query(service, name).merging([kSecReturnData: true]) { $1 } as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
        return found as? Data
    }

    static func add(_ service: String, _ name: String, _ value: Data) throws {
        let status = SecItemAdd(query(service, name).merging([kSecValueData: value, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock]) { $1 } as CFDictionary, nil)
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }

    /// A server's sign-in, in the parts src/cloud.rs keeps a secret in: their count under its name, each under `name#1`, `name#2`…
    static func signIn(_ server: String) -> String? {
        let name = "server \(server)"
        guard let count = try? read("Scrawl", name).flatMap({ Int(String(decoding: $0, as: UTF8.self)) }), count > 0 else { return nil }
        var whole = Data()
        for index in 1...count {
            guard let part = try? read("Scrawl", "\(name)#\(index)") else { return nil }
            whole.append(part)
        }
        return String(data: whole, encoding: .utf8)
    }
}

/// The phone's key pair for notifications and the secret that goes with it, made once.
struct PushKey {
    let key: P256.KeyAgreement.PrivateKey
    let auth: Data

    static func kept() throws -> PushKey? {
        guard let both = try Keychain.read("Scrawl", "push key"), both.count == 48 else { return nil }
        return PushKey(key: try .init(rawRepresentation: both.prefix(32)), auth: Data(both.suffix(16)))
    }

    static func made() throws -> PushKey {
        if let kept = try kept() { return kept }
        let new = PushKey(key: .init(), auth: SymmetricKey(size: .bits128).withUnsafeBytes { Data($0) })
        try Keychain.add("Scrawl", "push key", new.key.rawRepresentation + new.auth)
        return new
    }

    /// Opens one record of `aes128gcm` (RFC 8188): the salt, its size, the sender's key, then what was encrypted.
    func open(_ sealed: Data) throws -> Data {
        let bytes = [UInt8](sealed)
        guard bytes.count > 86 + 16, bytes[20] == 65 else { throw CocoaError(.coderInvalidValue) }
        let salt = Data(bytes[0..<16]), sender = Data(bytes[21..<86]), body = Data(bytes[86...])
        let shared = try key.sharedSecretFromKeyAgreement(with: .init(x963Representation: sender))
        let first = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: auth, sharedInfo: Data("WebPush: info\0".utf8) + key.publicKey.x963Representation + sender, outputByteCount: 32)
        let content = HKDF<SHA256>.deriveKey(inputKeyMaterial: first, salt: salt, info: Data("Content-Encoding: aes128gcm\0".utf8), outputByteCount: 16)
        let nonce = HKDF<SHA256>.deriveKey(inputKeyMaterial: first, salt: salt, info: Data("Content-Encoding: nonce\0".utf8), outputByteCount: 12)
        let box = try AES.GCM.SealedBox(nonce: .init(data: nonce.withUnsafeBytes { Data($0) }), ciphertext: body.dropLast(16), tag: body.suffix(16))
        let padded = try AES.GCM.open(box, using: content)
        // After what was said comes a 2, then any zeros.
        guard let end = padded.lastIndex(where: { $0 != 0 }), padded[end] == 2 else { throw CocoaError(.coderInvalidValue) }
        return Data(padded[..<end])
    }
}
