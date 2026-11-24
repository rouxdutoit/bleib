import Foundation
import Security
import LocalAuthentication
import AppKit

@MainActor func authenticateMutation(_ action: String) async throws -> LAContext {
    let context = LAContext()
    let german = Locale.current.languageCode == "de"
    let reason = action == "store"
        ? (german ? "Speichere deine bleib-Passphrase im Schlüsselbund" : "Store your bleib passphrase in Keychain")
        : (german ? "Lösche den alten bleib-Schlüsselbundeintrag" : "Delete the old bleib Keychain item")
    guard try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) else {
        throw NSError(domain: "bleib", code: 4)
    }
    return context
}

// This helper is signed with the containing application, so the keychain controls its access.
@MainActor func main() async throws {
    let args = CommandLine.arguments
    if args.count == 2 && args[1] == "show-browser-code" {
        let contents = String(data: FileHandle.standardInput.readDataToEndOfFile(), encoding: .utf8) ?? ""
        let alert = NSAlert()
        alert.messageText = "bleib"
        alert.informativeText = contents
        alert.addButton(withTitle: "OK")
        _ = alert.runModal()
        return
    }
    if args.count == 2 && args[1] == "show-recovery" {
        let contents = String(data: FileHandle.standardInput.readDataToEndOfFile(), encoding: .utf8) ?? ""
        let alert = NSAlert()
        alert.messageText = Locale.current.languageCode == "de" ? "Sichere deinen Wiederherstellungsschlüssel außerhalb dieses Geräts" : "Save your recovery key outside this device"
        alert.informativeText = Locale.current.languageCode == "de" ? "Kopiere diesen Schlüssel in dein externes Backup, bevor du fortfährst." : "Copy this key into your external backup before continuing."
        let view = NSTextView(frame: NSRect(x: 0, y: 0, width: 600, height: 240))
        view.string = contents
        view.isEditable = false
        view.isSelectable = true
        let scroll = NSScrollView(frame: NSRect(x: 0, y: 0, width: 600, height: 240))
        scroll.documentView = view
        scroll.hasVerticalScroller = true
        alert.accessoryView = scroll
        alert.addButton(withTitle: Locale.current.languageCode == "de" ? "Extern gesichert" : "Saved Elsewhere")
        alert.addButton(withTitle: Locale.current.languageCode == "de" ? "Abbrechen" : "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { throw NSError(domain: "bleib", code: 4) }
        return
    }
    guard args.count == 4, ["store", "lookup", "delete", "has-recovery"].contains(args[1]),
        args[3] == "unlock" && args[1] != "has-recovery" || args[3] == "recovery" && ["delete", "has-recovery"].contains(args[1]) else {
        throw NSError(domain: "bleib", code: 1)
    }
    var query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "dev.bleib.wallet",
        kSecAttrAccount as String: args[2] + "." + args[3],
        kSecUseDataProtectionKeychain as String: true
    ]
    if args[1] == "has-recovery" {
        query[kSecReturnAttributes as String] = true
        var attributes: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &attributes)
        if status == errSecItemNotFound { exit(3) }
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
        FileHandle.standardOutput.write(Data("yes".utf8))
        return
    }
    if args[1] == "store" || args[1] == "delete" {
        query[kSecUseAuthenticationContext as String] = try await authenticateMutation(args[1])
    }
    if args[1] == "delete" {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    } else if args[1] == "store" {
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
