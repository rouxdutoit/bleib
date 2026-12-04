import Foundation
import Security
import LocalAuthentication

@MainActor func authenticateWrite() async throws -> LAContext {
    let context = LAContext()
    let german = Locale.current.languageCode == "de"
    let reason = german ? "Speichere deine bleib-Passphrase im Schlüsselbund" : "Store your bleib passphrase in Keychain"
    guard try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) else {
        throw NSError(domain: "bleib", code: 4)
    }
    return context
}

// This helper is signed with the containing application, so the keychain controls its access.
@MainActor func main() async throws {
    let args = CommandLine.arguments
    guard args.count == 4, ["store", "lookup"].contains(args[1]), args[3] == "unlock" else {
        throw NSError(domain: "bleib", code: 1)
    }
    var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "dev.bleib.wallet",
        kSecAttrAccount as String: args[2] + "." + args[3],
        kSecUseDataProtectionKeychain as String: true
    ]
    if args[1] == "store" {
        query[kSecUseAuthenticationContext as String] = try await authenticateWrite()
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard !data.isEmpty else { throw NSError(domain: "bleib", code: 2) }
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .userPresence, &error) else {
            throw NSError(domain: "bleib", code: 3)
        }
        let match = query
        query[kSecAttrAccessControl as String] = access
        query[kSecValueData as String] = data
        var status = SecItemAdd(query as CFDictionary, nil)
        if status == errSecDuplicateItem {
            let removed = SecItemDelete(match as CFDictionary)
            guard removed == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(removed)) }
            status = SecItemAdd(query as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    } else {
        query[kSecReturnData as String] = true
        query[kSecUseAuthenticationContext as String] = LAContext()
        query[kSecUseOperationPrompt as String] = Locale.current.languageCode == "de" ? "Dein bleib-Wallet entsperren" : "Unlock your bleib wallet"
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { exit(3) }
        guard status == errSecSuccess, let data = item as? Data else {
            throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
        }
        FileHandle.standardOutput.write(data)
    }
}
do { try await main() } catch { exit(1) }
