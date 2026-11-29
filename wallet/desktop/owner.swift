import AppKit
import WebKit

final class OwnerWindow: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    let page: URL
    let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 960, height: 740),
        styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
    private var view: WKWebView!

    init(_ page: URL) { self.page = page }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.add(self, name: "bleibOwner")
        view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        window.title = "bleib"
        window.contentView = view
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        DispatchQueue.global(qos: .userInitiated).async {
            while let line = readLine() {
                let data = Data(line.utf8).base64EncodedString()
                DispatchQueue.main.async { self.view.evaluateJavaScript("window.bleibOwnerReply('\(data)')") }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, view.url == page, let data = message.body as? String else { return }
        FileHandle.standardOutput.write(Data((data + "\n").utf8))
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url == page ? .allow : .cancel)
    }
}

guard CommandLine.arguments.count == 2 else { exit(1) }
let app = NSApplication.shared
let delegate = OwnerWindow(URL(fileURLWithPath: CommandLine.arguments[1]))
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
