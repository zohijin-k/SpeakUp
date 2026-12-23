import AppKit
import WebKit

struct StudyLinks {
    let base: URL
    enum Action: Equatable { case page, external, reject }

    func local(_ url: URL) -> Bool {
        url.scheme == base.scheme && url.host == base.host && url.port == base.port &&
        url.user == nil && url.password == nil
    }

    func action(_ url: URL, clicked: Bool) -> Action {
        if local(url) {
            return url.path == "/" || url.pathExtension == "html" ? .page : .reject
        }
        guard clicked, ["http","https"].contains(url.scheme), url.host != nil,
              url.user == nil, url.password == nil else { return .reject }
        return .external
    }

    func url(_ path: String) -> URL {
        URL(string: path, relativeTo: base)!.absoluteURL
    }
}

@MainActor
final class StudyWindow: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    enum Mode { case waiting, loading, ready, error }
    private(set) var mode: Mode = .waiting
    let window: NSWindow
    let web: WKWebView
    let links: StudyLinks
    private(set) var target: URL
    var retry: (() -> Void)?
    var openLogs: (() -> Void)?
    var onFailure: (() -> Void)?
    var openExternal: (URL) -> Void = { NSWorkspace.shared.open($0) }
    private let panel = NSStackView()
    private let title = NSTextField(labelWithString: "")
    private let hint = NSTextField(wrappingLabelWithString: "")
    private let spinner = NSProgressIndicator()
    private let again = NSButton(title: "다시 시도", target: nil, action: nil)
    private let logs = NSButton(title: "실행 기록", target: nil, action: nil)
    private var timeout: Task<Void,Never>?
    private var downloads = Set<WKDownload>()

    init(site: URL, store: WKWebsiteDataStore? = nil) {
        links = StudyLinks(base: site)
        target = site
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store ?? .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame:.zero, configuration:config)
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width:1280,height:850)
        let size = NSSize(width:min(1260,screen.width*0.94), height:min(820,screen.height*0.9))
        window = NSWindow(contentRect:NSRect(origin:.zero,size:size),
                          styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        super.init()
        window.title = "SpeakUp"
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        WindowSizeControl.install(on: window, defaultSize: size)
        window.center()
        #if !STUDY_TESTS
        window.setFrameAutosaveName("SpeakUp.study")
        #endif
        web.navigationDelegate = self
        web.uiDelegate = self
        let root = window.contentView!
        web.frame = root.bounds
        web.autoresizingMask = [.width,.height]
        root.addSubview(web)
        let icon = NSImageView()
        icon.image = NSApp.applicationIconImage
        icon.imageScaling = .scaleProportionallyUpOrDown
        icon.widthAnchor.constraint(equalToConstant:76).isActive = true
        icon.heightAnchor.constraint(equalToConstant:76).isActive = true
        title.font = .systemFont(ofSize:21,weight:.semibold)
        hint.font = .systemFont(ofSize:14)
        hint.textColor = .secondaryLabelColor
        hint.alignment = .center
        hint.widthAnchor.constraint(equalToConstant:342).isActive = true
        spinner.style = .spinning
        spinner.controlSize = .small
        again.target = self
        again.action = #selector(reconnect)
        again.keyEquivalent = "\r"
        logs.target = self
        logs.action = #selector(revealLogs)
        let buttons = NSStackView(views:[logs,again])
        panel.orientation = .vertical
        panel.alignment = .centerX
        panel.spacing = 14
        panel.translatesAutoresizingMaskIntoConstraints = false
        for view in [icon,title,hint,spinner,buttons] as [NSView] { panel.addArrangedSubview(view) }
        root.addSubview(panel)
        NSLayoutConstraint.activate([panel.centerXAnchor.constraint(equalTo:root.centerXAnchor),
                                     panel.centerYAnchor.constraint(equalTo:root.centerYAnchor)])
        display(.waiting,"SpeakUp","학습 서버를 확인하고 있어요.")
    }

    @objc private func reconnect() { retry?() }
    @objc private func revealLogs() { openLogs?() }

    func show() {
        if window.isMiniaturized { window.deminiaturize(nil) }
        #if STUDY_TESTS
        window.orderBack(nil)
        #else
        NSApp.activate(ignoringOtherApps:true)
        window.makeKeyAndOrderFront(nil)
        #endif
    }

    func display(_ next:Mode, _ heading:String = "", _ detail:String = "") {
        timeout?.cancel()
        mode = next
        web.isHidden = next != .ready
        panel.isHidden = next == .ready
        title.stringValue = heading
        hint.stringValue = detail
        logs.isHidden = next != .error
        again.isHidden = next != .error
        spinner.isHidden = next == .ready || next == .error
        if spinner.isHidden { spinner.stopAnimation(nil) } else { spinner.startAnimation(nil) }
        if next == .ready { window.makeFirstResponder(web) }
        if next == .error { window.makeFirstResponder(again) }
    }

    var capturing: Bool {
        web.microphoneCaptureState != .none || web.cameraCaptureState != .none
    }

    func navigate(_ url:URL) {
        guard links.action(url,clicked:false) == .page else { return }
        target = url
        display(.loading,"SpeakUp","연습 화면을 불러오고 있어요.")
        armTimeout()
        web.load(URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:8))
    }

    private func armTimeout() {
        timeout?.cancel()
        timeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds:12_000_000_000)
            guard !Task.isCancelled, let self else { return }
            self.web.stopLoading()
            self.failure()
        }
    }

    private func failure() {
        guard mode != .waiting, mode != .error else { return }
        display(.error,"학습 화면을 열 수 없어요","로컬 서버와 웹 빌드를 확인한 뒤 다시 시도해 주세요.")
        onFailure?()
    }

    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        guard let url = action.request.url, action.sourceFrame.isMainFrame else {
            decisionHandler(.cancel); return
        }
        // Only the current local document may save an in-memory export.
        if action.shouldPerformDownload && url.scheme == "blob",
           let source = action.sourceFrame.request.url, links.local(source),
           let origin = URL(string:String(url.absoluteString.dropFirst(5))), links.local(origin) {
            decisionHandler(.download); return
        }
        let clicked = action.navigationType == .linkActivated
        switch links.action(url,clicked:clicked) {
        case .page:
            guard action.targetFrame?.isMainFrame == true else {
                decisionHandler(.cancel)
                if clicked && action.targetFrame == nil && !capturing { navigate(url) }
                return
            }
            if clicked && capturing { decisionHandler(.cancel); recordingNotice(); return }
            target = url
            decisionHandler(.allow)
        case .external:
            decisionHandler(.cancel)
            openExternal(url)
        case .reject:
            decisionHandler(.cancel)
            if mode == .loading { failure() }
        }
    }

    func webView(_ webView:WKWebView, decidePolicyFor response:WKNavigationResponse,
                 decisionHandler:@escaping (WKNavigationResponsePolicy)->Void) {
        guard response.isForMainFrame, let http = response.response as? HTTPURLResponse,
              http.statusCode == 200, http.mimeType == "text/html",
              let url = http.url, links.local(url) else {
            decisionHandler(.cancel)
            if response.isForMainFrame { failure() }
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!) { armTimeout() }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        guard let url = web.url, links.local(url), mode != .error, mode != .waiting else { return }
        target = url
        display(.ready)
    }

    private func failed(_ error:Error) {
        if (error as NSError).code != NSURLErrorCancelled { failure() }
    }
    func webView(_ webView:WKWebView,didFail navigation:WKNavigation!,withError error:Error) { failed(error) }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) { failed(error) }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) { failure() }

    func recordingNotice() {
        let alert = NSAlert()
        alert.messageText = "녹음을 먼저 마쳐 주세요."
        alert.informativeText = "답변을 저장한 뒤 다른 화면으로 이동할 수 있어요."
        alert.beginSheetModal(for:window)
    }

    func webView(_ webView:WKWebView,requestMediaCapturePermissionFor origin:WKSecurityOrigin,
                 initiatedByFrame frame:WKFrameInfo,type:WKMediaCaptureType,
                 decisionHandler:@escaping (WKPermissionDecision)->Void) {
        let allowed = frame.isMainFrame && origin.protocol == links.base.scheme &&
            origin.host == links.base.host && origin.port == links.base.port
        decisionHandler(allowed ? .prompt : .deny)
    }

    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,
                 initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?)->Void) {
        guard frame.isMainFrame, let url = frame.request.url, links.local(url) else {
            completionHandler(nil); return
        }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for:window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        downloads.insert(download)
        download.delegate = self
    }

    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,
                  completionHandler:@escaping (URL?)->Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for:window) { [weak self] answer in
            if answer != .OK { self?.downloads.remove(download) }
            completionHandler(answer == .OK ? panel.url : nil)
        }
    }
    func downloadDidFinish(_ download:WKDownload) { downloads.remove(download) }
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?) {
        guard downloads.remove(download) != nil else { return }
        NSAlert(error:error).beginSheetModal(for:window)
    }
}
