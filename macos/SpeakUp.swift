import AppKit

private let home = FileManager.default.homeDirectoryForCurrentUser
private let root = URL(fileURLWithPath: Bundle.main.object(forInfoDictionaryKey:"SpeakUpRoot") as? String ?? home.appendingPathComponent("SpeakUp").path)
private let run = home.appendingPathComponent("SpeakUp-private/phase6/run")
private let stateFile = run.appendingPathComponent("dock-status")
private let site = URL(string: "http://127.0.0.1:8000/toeic.html")!

// No TCP control socket. Only this app invokes the local session helper.
private func runSession(_ action: String) -> String? {
    let task = Process()
    task.executableURL = root.appendingPathComponent(".venv/bin/python")
    task.arguments = ["-I",root.appendingPathComponent("macos/session.py").path,action]
    task.currentDirectoryURL = root
    task.environment = ["HOME":home.path, "USER":NSUserName(), "LANG":"en_US.UTF-8",
                        "PATH":root.path + "/.venv/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"]
    let pipe = Pipe()
    task.standardError = pipe
    task.standardOutput = FileHandle.nullDevice
    task.standardInput = FileHandle.nullDevice
    do { try task.run() }
    catch { return "SpeakUp 폴더와 Python 가상 환경을 확인해 주세요." }
    let error = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    if task.terminationStatus == 0 { return nil }
    let message = String(decoding:error,as:UTF8.self).trimmingCharacters(in:.whitespacesAndNewlines)
    return message.isEmpty || message.contains("\n") ? "실행 기록에서 서버 상태를 확인해 주세요." : message
}

@MainActor
final class Launcher: NSObject, NSApplicationDelegate, NSWindowDelegate {
    let window = NSWindow(contentRect:NSRect(x:0,y:0,width:394,height:259),
                          styleMask:[.titled,.closable,.miniaturizable],backing:.buffered,defer:false)
    private let title = NSTextField(labelWithString:"토익스피킹")
    private let status = NSTextField(labelWithString:"")
    private let hint = NSTextField(wrappingLabelWithString:"")
    private let progress = NSProgressIndicator()
    private let start = NSButton(title:"연습 열기",target:nil,action:nil)
    private let stop = NSButton(title:"서버 종료…",target:nil,action:nil)
    private let secondary = NSButton(title:"모의고사",target:nil,action:nil)
    private let history = NSButton(title:"복습 기록",target:nil,action:nil)
    private var busy = false
    private var launched = false
    private var checking = false
    private var confirming = false
    private var timer: Timer?
    private var failed = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let main = NSMenu()
        let app = NSMenuItem()
        main.addItem(app)
        let actions = NSMenu()
        actions.addItem(withTitle:"SpeakUp 가리기",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        actions.addItem(withTitle:"SpeakUp 종료…",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        app.submenu = actions
        NSApp.mainMenu = main
        window.title = "SpeakUp"
        window.isReleasedWhenClosed = false
        window.delegate = self
        let icon = NSImageView()
        icon.image = NSApp.applicationIconImage
        icon.imageScaling = .scaleProportionallyUpOrDown
        title.font = .systemFont(ofSize:21,weight:.bold)
        status.font = .systemFont(ofSize:13,weight:.semibold)
        hint.textColor = .secondaryLabelColor
        hint.font = .systemFont(ofSize:13)
        hint.maximumNumberOfLines = 3
        progress.style = .bar
        progress.isIndeterminate = true
        progress.controlSize = .small
        func place(_ view:NSView,_ x:Int,_ y:Int,_ w:Int,_ h:Int) {
            view.frame = NSRect(x:x,y:y,width:w,height:h)
            window.contentView!.addSubview(view)
        }
        place(icon,20,175,68,68)
        place(title,99,209,260,27)
        place(status,99,184,277,21)
        place(hint,25,108,344,54)
        place(progress,25,102,344,6)
        for (i, button) in [start,secondary,history].enumerated() {
            button.bezelStyle = .rounded
            button.target = self
            button.tag = i
            button.action = #selector(choose(_:))
            place(button,18+i*120,54,117,36)
        }
        start.keyEquivalent = "\r"
        stop.target = self
        stop.action = #selector(end)
        stop.bezelStyle = .rounded
        place(stop,253,12,123,34)
        let local = NSTextField(labelWithString:"이 Mac에서만 실행")
        local.font = .systemFont(ofSize:12)
        local.textColor = .secondaryLabelColor
        place(local,25,19,207,18)
        window.center()
        show()
        begin()
    }

    func show() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
    }

    private func display(_ phase:String, _ text:String, _ detail:String) {
        busy = phase == "starting" || phase == "stopping"
        failed = phase == "error"
        status.stringValue = text
        status.textColor = failed ? .systemOrange : phase == "ready" ? .systemGreen : .secondaryLabelColor
        hint.stringValue = detail
        for button in [start,secondary,history,stop] { button.isEnabled = !busy }
        start.title = failed ? "다시 시도" : "연습 열기"
        secondary.title = failed ? "실행 기록" : "모의고사"
        history.isHidden = failed
        stop.title = !launched && failed ? "앱 닫기" : "서버 종료…"
        progress.isHidden = !busy
        if busy { progress.startAnimation(nil) } else { progress.stopAnimation(nil) }
        let mark = "\(ProcessInfo.processInfo.processIdentifier) \(phase)"
        try? mark.write(to:stateFile,atomically:true,encoding:.utf8)
    }

    private func begin() {
        guard !busy else { return }
        display("starting","학습 서버 준비 중","데이터베이스와 음성 분석을 확인하고 있어요. 준비되면 Chrome에서 연습 화면이 열려요.")
        Task {
            let problem = await Task.detached { runSession("start") }.value
            if let problem {
                display("error","연결을 확인해 주세요",problem)
                show()
                return
            }
            launched = true
            display("ready","연습 가능 · 음성 분석 준비 완료","연습이 끝나면 이 창이나 MAPI에서 서버를 종료하세요. 녹음과 복습 기록은 같은 Chrome 프로필에 남아요.")
            open(0)
            timer?.invalidate()
            timer = Timer.scheduledTimer(withTimeInterval:60,repeats:true) { [weak self] _ in
                Task { @MainActor in self?.check() }
            }
        }
    }

    private func check() {
        guard !busy, !failed, !checking, !confirming else { return }
        checking = true
        Task {
            let problem = await Task.detached { runSession("status") }.value
            checking = false
            if let problem, !busy, !confirming { display("error","연결 확인 필요",problem) }
        }
    }

    private func open(_ index:Int) {
        let url = URL(string:["toeic.html","toeic.html?mock=1","toeic.html#history"][index],relativeTo:site)!.absoluteURL
        guard let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") else {
            hint.stringValue = "Google Chrome을 설치한 뒤 연습 열기를 눌러 주세요."
            return
        }
        NSWorkspace.shared.open([url],withApplicationAt:chrome,configuration:.init()) { [weak self] _, error in
            if error != nil {
                Task { @MainActor in self?.hint.stringValue = "Chrome을 열지 못했어요. 연습 열기를 다시 눌러 주세요." }
            }
        }
    }

    @objc private func choose(_ button:NSButton) {
        if !failed { open(button.tag); return }
        if button.tag == 0 { begin() }
        else { NSWorkspace.shared.open(run) }
    }

    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool {
        show()
        return true
    }

    @objc private func end() { NSApp.terminate(nil) }
    func windowShouldClose(_ sender:NSWindow) -> Bool { end(); return false }

    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {
        if busy || confirming { show(); return .terminateCancel }
        guard launched else { return .terminateNow }
        show()
        confirming = true
        let alert = NSAlert()
        alert.messageText = "SpeakUp 학습 서버를 종료할까요?"
        alert.informativeText = "녹음이나 분석이 끝난 뒤 종료하세요. 진행 중인 답변은 저장되지 않을 수 있어요. 저장된 기록은 그대로 남아요."
        alert.addButton(withTitle:"계속 연습")
        alert.addButton(withTitle:"서버 종료")
        let confirmed = alert.runModal() == .alertSecondButtonReturn
        confirming = false
        guard confirmed else { return .terminateCancel }
        display("stopping","서버 종료 중","SpeakUp만 종료하고 있어요. 다른 앱과 저장된 학습 기록은 그대로 유지돼요.")
        Task {
            while checking { try? await Task.sleep(nanoseconds:100_000_000) }
            let problem = await Task.detached { runSession("stop") }.value
            if let problem {
                display("error","종료 확인 필요",problem)
                sender.reply(toApplicationShouldTerminate:false)
            } else {
                timer?.invalidate()
                sender.reply(toApplicationShouldTerminate:true)
            }
        }
        return .terminateLater
    }
}

@main
struct SpeakUp {
    @MainActor static func main() {
        let app = NSApplication.shared
        let launcher = Launcher()
        app.setActivationPolicy(.regular)
        app.delegate = launcher
        withExtendedLifetime(launcher) { app.run() }
    }
}
