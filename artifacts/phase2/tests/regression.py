"""Run Phase 1.1 tests with the new explicit selection and single-camera contract."""

from pathlib import Path
import subprocess
import sys

base = Path("artifacts/phase1.1/tests")
out = Path("artifacts/phase2/evidence")
for name in sys.argv[1:]:
    src = (base / (name + ".mjs")).read_text()
    src = src.replace("'./silent.mjs'", "'../artifacts/phase1.1/tests/silent.mjs'")
    src = src.replace(
        "await p.goto(base + 'create-project.html');",
        "await p.goto(base + 'create-project.html',{waitUntil:'networkidle'});",
    )
    lines = []
    for line in src.splitlines():
        if name == "recovery" and "p.goto" in line and "practice.html" in line:
            lines.append("""await p.addInitScript(()=>{const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
            navigator.mediaDevices.getUserMedia=async c=>{const s=await get(c);window.tracks=s.getTracks();return s}});""")
        lines.append(line)
        if "practice.html" in line and ("p.goto" in line or "waitForURL" in line):
            lines.append("""await p.click('button[data-mode=camera]');""")
    src = "\n".join(lines)
    if name == "recovery":
        src = src.replace(
            "document\n        .querySelector('#cam')\n        .srcObject.getTracks()",
            "window.tracks",
        )
    if name == "journey":
        src = src.replace(
            "rec.slice(0, 2).map((r) => r.state)), ['paused', 'paused']",
            "rec.filter(r=>r.stream.getVideoTracks().length).map(r=>r.state)), ['paused']",
        )
        src = src.replace(
            "item.mediaId && item.avatarMediaId",
            "item.mode==='camera' && item.mediaId && !item.avatarMediaId",
        )
        src = src.replace("['original', 'avatar']", "['original']")
        src = src.replace("const out = '.venv/';", "const out = '.venv/phase2-';")
    path = Path(".venv") / ("regression-" + name + ".mjs")
    path.write_text(src)
    with (out / ("print-journey.log" if name == "journey" else name + ".log")).open(
        "w"
    ) as log:
        result = subprocess.run(["node", path], stdout=log, stderr=subprocess.STDOUT)
    print(name, result.returncode, flush=True)
    if result.returncode:
        sys.exit(result.returncode)
