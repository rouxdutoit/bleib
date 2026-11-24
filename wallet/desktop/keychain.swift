import Foundation
import Security
import LocalAuthentication

// This helper is signed with the containing application, so the keychain controls its access.
func main() throws {
    let args = CommandLine.arguments
    guard args.count == 4, ["store", "lookup"].contains(args[1]), ["unlock", "recovery"].contains(args[3]) else {
        throw NSError(domain: "bleib", code: 1)
    }
    var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "dev.bleib.wallet",
        kSecAttrAccount as String: args[2] + "." + args[3],
        kSecUseDataProtectionKeychain as String: true
    ]
    if args[1] == "store" {
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard !data.isEmpty else { throw NSError(domain: "bleib", code: 2) }
        var error: Unmanaged<CFError>?
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .userPresence, &error) else {
            throw NSError(domain: "bleib", code: 3)
        }
        query[kSecAttrAccessControl as String] = access
        query[kSecValueData as String] = data
        var status = SecItemAdd(query as CFDictionary, nil)
        if status == errSecDuplicateItem {
            let match: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: "dev.bleib.wallet",
                kSecAttrAccount as String: args[2] + "." + args[3],
                kSecUseDataProtectionKeychain as String: true
            ]
            status = SecItemUpdate(match as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        }
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    } else {
        query[kSecReturnData as String] = true
        query[kSecUseAuthenticationContext as String] = LAContext()
        query[kSecUseOperationPrompt as String] = Locale.current.languageCode == "de" ? "Dein bleib-Wallet entsperren" : "Unlock your bleib wallet"
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else {
            throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
        }
        FileHandle.standardOutput.write(data)
    }
}
do { try main() } catch { exit(1) }
