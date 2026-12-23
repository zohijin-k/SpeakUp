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
    private let study = StudyWindow(site: site)
    private var window: NSWindow { study.window }
    private var busy = false
    private var launched = false
    private var checking = false
    private var confirming = false
    private var timer: Timer?
    private var failed = false
    private var retryShutdown = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.delegate = self
        study.retry = { [weak self] in
            guard let self else { return }
            if self.retryShutdown { self.end() } else { self.begin() }
        }
        study.openLogs = { NSWorkspace.shared.open(run) }
        study.onFailure = { [weak self] in self?.mark("error") }
        installMenus()
        study.show()
        begin()
    }

    private func installMenus() {
        let main = NSMenu()
        func menu(_ name:String) -> NSMenu {
            let result = NSMenu(title:name)
            main.addItem(withTitle:name,action:nil,keyEquivalent:"").submenu = result
            return result
        }
        let app = menu("SpeakUp")
        app.addItem(withTitle:"SpeakUp 가리기",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"서버 및 SpeakUp 종료…",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit = menu("편집")
        for (title, action, key) in [("실행 취소","undo:","z"),("실행 복귀","redo:","Z"),
                                     ("오려두기","cut:","x"),("복사","copy:","c"),
                                     ("붙여넣기","paste:","v"),("전체 선택","selectAll:","a")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        let lesson = menu("학습")
        for (i,title) in ["토익스피킹 연습","모의고사","복습 기록","학습 기록"].enumerated() {
            let entry = lesson.addItem(withTitle:title,action:#selector(choose(_:)),keyEquivalent:String(i+1))
            entry.target = self
            entry.tag = i
        }
        lesson.addItem(.separator())
        lesson.addItem(withTitle:"다시 불러오기",action:#selector(reloadPage),keyEquivalent:"r").target = self
        lesson.addItem(withTitle:"Chrome에서 연습 열기",action:#selector(chrome(_:)),keyEquivalent:"").target = self
        let transfer = menu("기록 이전")
        let export = transfer.addItem(withTitle:"Chrome에서 토스 기록 내보내기…",action:#selector(chrome(_:)),keyEquivalent:"")
        export.target = self
        export.tag = 1
        let restore = transfer.addItem(withTitle:"토스 기록 가져오기…",action:#selector(choose(_:)),keyEquivalent:"")
        restore.target = self
        restore.tag = 4
        let windows = menu("윈도우")
        windows.addItem(withTitle:"최소화",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        windows.addItem(withTitle:"창 닫기…",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = main
    }

    private func mark(_ phase:String) {
        busy = phase == "starting" || phase == "stopping"
        failed = phase == "error"
        let value = "\(ProcessInfo.processInfo.processIdentifier) \(phase)"
        try? value.write(to:stateFile,atomically:true,encoding:.utf8)
    }

    private func display(_ phase:String, _ text:String, _ detail:String) {
        mark(phase)
        study.display(failed ? .error : .waiting,text,detail)
    }

    private func begin() {
        guard !busy, !confirming else { return }
        retryShutdown = false
        timer?.invalidate()
        display("starting","SpeakUp","학습 서버와 음성 분석을 준비하고 있어요.")
        Task {
            while checking { try? await Task.sleep(nanoseconds:100_000_000) }
            if let problem = await Task.detached(operation:{ runSession("start") }).value {
                display("error","연결을 확인해 주세요",problem)
                return
            }
            launched = true
            mark("ready")
            study.navigate(study.target)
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
            // A transient health failure must never hide an active take.
            if let problem, !busy, !confirming, !study.capturing {
                display("error","연결 확인 필요",problem)
            }
        }
    }

    private func visit(_ url:URL) {
        guard !busy, !confirming else { return }
        if study.capturing { study.recordingNotice(); return }
        if failed { begin(); return }
        study.navigate(url)
    }

    @objc private func choose(_ item:NSMenuItem) {
        let pages = ["toeic.html","toeic.html?mock=1","toeic.html?view=history#history",
                     "dashboard.html","transfer.html"]
        visit(study.links.url(pages[item.tag]))
    }

    @objc private func reloadPage() { visit(study.web.url ?? study.target) }

    @objc private func chrome(_ item:NSMenuItem) {
        guard !busy, !failed else { return }
        guard let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") else {
            let alert = NSAlert()
            alert.messageText = "이 기능에는 Google Chrome이 필요해요."
            alert.beginSheetModal(for:window)
            return
        }
        let destination = item.tag == 1 ? study.links.url("transfer.html?export=1") : site
        NSWorkspace.shared.open([destination],withApplicationAt:chrome,configuration:NSWorkspace.OpenConfiguration()) { _, _ in }
    }

    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool {
        study.show()
        return false
    }
    @objc private func end() { NSApp.terminate(nil) }
    func windowShouldClose(_ sender:NSWindow) -> Bool { end(); return false }

    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {
        if busy || confirming { study.show(); return .terminateCancel }
        guard launched else { return .terminateNow }
        study.show()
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
                retryShutdown = true
                display("error","서버 종료를 마치지 못했어요",problem + " 다시 시도를 누르면 종료를 재시도합니다.")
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
