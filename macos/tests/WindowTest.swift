import AppKit
import WebKit

@main @MainActor struct WindowTest {
    static func run(_ id:UUID) async throws {
        let base = URL(string:"http://127.0.0.1:\(CommandLine.arguments[1])/toeic.html")!
        let study = StudyWindow(site:base,store:WKWebsiteDataStore(forIdentifier:id))
        let web = study.web
        let window = study.window
        let links = study.links
        func js(_ script:String) async throws -> Any? {
            try await withCheckedThrowingContinuation { continuation in
                web.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page) { result in
                    continuation.resume(with:result.map { $0 as Any? })
                }
            }
        }
        func wait(_ condition:String) async throws {
            for _ in 0..<120 {
                if study.mode == .ready, try await js("return !!(" + condition + ")") as? Bool == true { return }
                try await Task.sleep(nanoseconds:60_000_000)
            }
            print("FAIL",condition,study.mode,web.url?.path ?? "")
            print(try await js("return [document.body.dataset.state,document.body.innerText.slice(-280),window.problem]") ?? "")
            exit(1)
        }
        func visit(_ path:String, _ test:String) async throws {
            study.navigate(links.url(path))
            try await wait(test)
        }
        let remote = URL(string:"https://example.org/doc")!
        precondition(links.action(remote,clicked:false) == .reject)
        precondition(links.action(remote,clicked:true) == .external)
        precondition(links.action(links.url("/api/auth/me"),clicked:true) == .reject)
        let script = """
        window.addEventListener('error',e=>window.problem=e.message);
        window.addEventListener('unhandledrejection',e=>window.problem=String(e.reason));
        Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{
          const ctx = new AudioContext(); await ctx.resume();
          const out = ctx.createMediaStreamDestination();
          const tone = ctx.createOscillator(); tone.connect(out); tone.start();
          window.testSource = [ctx,out,tone]; return out.stream;
        }}});
        """
        // A covered window counts as hidden and would interrupt the recording.
        window.level = .floating
        window.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary]
        study.show()
        study.navigate(links.url("offline.html"))
        for _ in 0..<80 where study.mode != .error { try await Task.sleep(nanoseconds:50_000_000) }
        precondition(study.mode == .error)
        try await visit("toeic.html?mock=1","document.body.dataset.lesson === 'mock'")
        try await visit("toeic.html?timed=false","document.body.dataset.lesson === 'drill'")
        guard let sizes = window.titlebarAccessoryViewControllers.first as? WindowSizeControl,
              let bounds = window.screen?.visibleFrame else { preconditionFailure("window control") }
        precondition(window.styleMask.contains(.resizable))
        let original = window.contentView!.bounds.size
        guard let resizeButton = sizes.view.subviews.first as? NSButton,
              !resizeButton.isHiddenOrHasHiddenAncestor, resizeButton.window === window,
              resizeButton.visibleRect.width > 15 else { preconditionFailure("title bar button") }
        for layout in WindowSizeControl.Layout.allCases {
            let menu = sizes.sizeMenu(for: window)
            let option = menu.item(withTitle: layout.rawValue)!
            if !option.isEnabled { continue }
            precondition(NSApp.sendAction(option.action!, to: option.target, from: option))
            precondition(bounds.insetBy(dx: -1, dy: -1).contains(window.frame))
            precondition(web.frame.size == window.contentView!.bounds.size)
            switch layout {
            case .compact: precondition(web.frame.width == min(480, bounds.width))
            case .left: precondition(window.frame.minX == bounds.minX)
            case .right: precondition(window.frame.maxX == bounds.maxX)
            case .fit: precondition(window.frame == bounds)
            default: break
            }
        }
        sizes.apply(.standard)
        precondition(window.contentView!.bounds.size == original)
        window.setContentSize(NSSize(width: 390, height: 440))
        precondition(web.frame.size == NSSize(width: 390, height: 440))
        print("PASS resize, fit, left/right halves and restore")
        _ = try await js(script)
        print("PASS retry, mock and drill in one window")
        _ = try await js("document.querySelector('#controls button').click()")
        try await wait("document.body.dataset.state === 'answer'")
        try await wait("innerWidth === 390 && document.querySelector('#controls button').getBoundingClientRect().bottom <= innerHeight")
        sizes.apply(.compact)
        try await wait("document.body.dataset.state === 'answer' && innerWidth === 480")
        try await Task.sleep(nanoseconds:1_450_000_000)
        _ = try await js("document.querySelector('#controls button').click()")
        try await wait("document.body.dataset.state === 'result' && document.querySelector('audio')")
        try await wait("!document.body.innerText.includes('분석 중')")
        print("PASS synthetic recording and player")
        try await wait("document.querySelector('.replay audio')?.readyState > 0")
        let peak = try await js("""
        const a = document.querySelector('.replay audio');
        const ctx = new AudioContext(); await ctx.resume();
        const meter = ctx.createAnalyser();
        ctx.createMediaElementSource(a).connect(meter);
        await a.play();
        const buffer = new Float32Array(meter.fftSize);
        let peak = 0;
        for (let i = 0; i < 16; i++) {
          await new Promise(r => setTimeout(r,50));
          meter.getFloatTimeDomainData(buffer);
          for (const v of buffer) peak = Math.max(peak,Math.abs(v));
        }
        a.pause(); await ctx.close();
        return peak;
        """) as? Double ?? 0
        guard peak > 0.1 else { print("FAIL recorded answer plays silently",peak); exit(1) }
        print("PASS recorded answer is audible, peak",peak)
        try await visit("transfer.html?export=1","document.querySelector('#action')?.hidden === false")
        _ = try await js("""
        HTMLAnchorElement.prototype.click = function() {
          fetch(this.href).then(r=>r.blob()).then(b=>{
            const reader = new FileReader();
            reader.onload = () => sessionStorage.archive = reader.result;
            reader.readAsDataURL(b);
          });
        };
        document.querySelector('#action').click();
        """)
        try await wait("sessionStorage.archive")
        let archive = try await js("return sessionStorage.archive") as! String
        let data = Data(base64Encoded:String(archive.split(separator:",").last!))!
        precondition(data.range(of:Data("Synthetic feedback".utf8)) != nil)
        print("PASS server feedback, annotation and export")
        try await visit("transfer.html","document.querySelector('#action')?.hidden === false")
        _ = try await js("""
        window.restore = async (change) => {
          const bytes = new Uint8Array(await (await fetch(sessionStorage.archive)).arrayBuffer());
          const n = new DataView(bytes.buffer).getUint32(0);
          const header = JSON.parse(new TextDecoder().decode(bytes.slice(4,4+n)));
          const run = header.runs[0];
          run.id = '1144c481-78b2-4acd-a66f-1ec941270c62';
          run.takes[0].id = 'e58ad51a-3c7f-42c3-9c03-816b87f063ef';
          if (change === 'owner') header.owner = 'another';
          const json = new TextEncoder().encode(JSON.stringify(header));
          const prefix = new DataView(new ArrayBuffer(4)); prefix.setUint32(0,json.length);
          const file = new File([prefix.buffer,json,bytes.slice(4+n,change==='short'?-1:undefined)],'x.speakup');
          const dt = new DataTransfer(); dt.items.add(file);
          const input = document.querySelector('#archive');
          input.files = dt.files; input.dispatchEvent(new Event('change'));
        };
        """)
        for (variant,label) in [("owner","같은 계정"),("short","옮기지 못"),("ok","가져온 기록 1"),("ok","이미 있는 기록 1")] {
            _ = try await js("await restore('\(variant)')")
            try await wait("document.querySelector('#notice').innerText.includes('\(label)')")
        }
        try await visit("toeic.html?view=history#history","document.body.dataset.lesson === 'history'")
        study.show()
        precondition(study.window === window && web.window === window)
        let restored = try await js("""
        const open = indexedDB.open('speakup-toeic-v1:fixture');
        const db = await new Promise((resolve,reject) => {
          open.onsuccess = () => resolve(open.result); open.onerror = reject;
        });
        const tx = db.transaction(['audio','runs'],'readonly');
        const request = tx.objectStore('audio').get('e58ad51a-3c7f-42c3-9c03-816b87f063ef');
        const count = tx.objectStore('runs').count();
        await new Promise((resolve,reject) => {tx.oncomplete = resolve; tx.onabort = reject});
        db.close();
        const clip = request.result;
        const bytes = await clip.arrayBuffer();
        const player = new Audio(URL.createObjectURL(clip));
        player.muted = true;
        await player.play();
        player.pause();
        URL.revokeObjectURL(player.src);
        return clip.size > 0 && bytes.byteLength === clip.size && count.result === 2;
        """) as? Bool
        precondition(restored == true)
        print("PASS import, audio playback, duplicates, wrong account, truncation, history")
        window.close()
    }

    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let id = UUID(uuidString:CommandLine.arguments[2])!
            do {
                if CommandLine.arguments[1] == "cleanup" {
                    let profile = WKWebsiteDataStore(forIdentifier:id)
                    await profile.removeData(ofTypes:WKWebsiteDataStore.allWebsiteDataTypes(),modifiedSince:.distantPast)
                } else {
                    try await run(id)
                }
                exit(0)
            }
            catch { print("FAIL",error); exit(1) }
        }
        app.run()
    }
}
