"""Builds the review sheet for every exported answer that has a person's reference transcript.

For each answer it puts side by side:
  auto       what the app showed from the automatic transcript (stored with the answer)
  confirmed  what the app showed after the learner confirmed the transcript in the app, if they did
  reference  the same evaluation code run on the reference transcript the person wrote in the desk
             (the code behind POST /api/toeic/review and /api/opic/review; OPIc uses local Ollama)
and the questions a person answers about them. The first step is answered before any system output is
shown. Nothing leaves this computer.

  python artifacts/phase6/tools/evaluate.py --data ~/SpeakUp-private/phase6 [--redo]
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, "services/audio-pipeline/app")
import opic  # noqa: E402
import toeic  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("--data", required=True)
parser.add_argument("--redo", action="store_true")
args = parser.parse_args()
data = Path(args.data).expanduser()
YES = [["yes", "예"], ["no", "아니오"]]


def labels(item, tasks):
    """What the question asks for: OPIc lists it per question, TOEIC Speaking names it in each check."""
    if item["exam"] == "opic":
        return list(item["question"].get("tasks") or [])
    seen = []
    for task in tasks:
        for check in (task or {}).get("checks", []):
            if check["label"] not in seen:
                seen.append(check["label"])
    return seen


def found(item, task):
    """label -> quoted evidence, for the labels the evaluation says it found."""
    if not task:
        return {}
    if item["exam"] == "opic":
        return dict(task.get("evidence") or {})
    return {c["label"]: c["quote"] for c in task.get("checks", []) if c.get("quote")}


def describe(item, task, need):
    if not task:
        return "분석 결과 없음"
    got = found(item, task)
    lines = ["판정 상태: " + task["status"]]
    lines += [f"· {name}: " + (f"“{got[name]}”" if name in got else "찾지 못함") for name in need]
    reading = task.get("reading")
    if reading:
        lines.append(f"· 읽기 일치: {reading['matched']}/{reading['total']} 단어" + ("" if reading.get("end") else " · 끝까지 읽지 않음"))
    for e in task.get("grammar", []):
        lines.append(f"· 문법 교정: “{e['source']}” → “{e['replacement']}” ({e['reason']})")
    for e in task.get("style", []):
        lines.append(f"· 선택 표현: “{e['source']}” → “{e['replacement']}”")
    if task.get("clarity"):
        lines.append(f"· 의미 확인: “{task['clarity']['source']}” ({task['clarity']['reason']})")
    return "\n".join(lines)


made = 0
for path in sorted((data / "refs").glob("*.json")):
    key = path.stem
    target = data / "review" / path.name
    if target.exists() and not args.redo:
        continue
    item = json.loads((data / "items" / path.name).read_text())
    ref = json.loads(path.read_text())
    text = re.sub(r"\(\?\)", " ", ref["text"]).strip()
    if not re.search("[a-zA-Z]", text):
        continue
    auto = (item.get("result") or {}).get("task")
    confirmed = (item.get("confirmed") or {}).get("task")
    module = opic if item["exam"] == "opic" else toeic
    reference = module.assess(item["question"]["id"], text, text, {}, [])
    need = labels(item, [auto, reference, confirmed])
    edits = []
    for source, task in (("auto", auto), ("reference", reference)):
        for e in (task or {}).get("grammar", []):
            same = next((x for x in edits if (x["source"], x["replacement"]) == (e["source"], e["replacement"])), None)
            if same:
                same["paths"].append(source)
            else:
                edits.append({**e, "paths": [source]})
    result = item.get("result") or {}
    state = (result.get("review") or {}).get("state")
    unsure = ", ".join(f"{r['word']} ({r['start']:.1f}–{r['end']:.1f}초)" for r in (result.get("review") or {}).get("regions", []))

    first = {
        "title": "과제 판단 · 시스템 결과를 보기 전에",
        "show": [{"label": "내가 적은 원본 전사", "text": ref["text"]}],
        "questions": [{"id": f"need.{i}", "text": f"답변에 이 내용이 들어 있습니까? — {name}",
                       "choices": [["yes", "있음"], ["no", "없음"], ["unsure", "판단하기 어려움"]]} for i, name in enumerate(need)]
        + [{"id": "overall", "text": "문항이 요구한 답을 했습니까?", "choices": [["yes", "했음"], ["partly", "일부만"], ["no", "못 했음"]]}],
    }
    second = {
        "title": "앱이 보여 준 자동 전사와 자동 평가",
        "show": [
            {"label": "앱의 자동 전사", "text": result.get("text") or "(인식된 발화 없음)"},
            {"label": "전사 신뢰 상태", "text": (state or "없음") + (" · 불확실 표시: " + unsure if unsure else "")},
            {"label": "자동 평가", "text": describe(item, auto, need)},
        ]
        + ([{"label": "앱에서 전사를 확인한 뒤의 평가", "text": "확인한 전사: " + item["confirmed"]["text"] + "\n" + describe(item, confirmed, need)}] if confirmed else []),
        "questions": [],
    }
    for k, e in enumerate(edits):
        where = "자동 평가" if e["paths"] == ["auto"] else "원본 전사 평가" if e["paths"] == ["reference"] else "자동 평가와 원본 전사 평가 모두"
        head = f"문법 교정 “{e['source']}” → “{e['replacement']}” ({where})"
        second["questions"] += [
            {"id": f"g.{k}.real", "text": head + " · 실제로 그렇게 말했습니까?", "choices": [["yes", "그렇게 말함"], ["stt", "말하지 않음(전사가 바꿈)"]]},
            {"id": f"g.{k}.right", "text": "고친 표현이 맞습니까?", "choices": YES},
            {"id": f"g.{k}.clear", "text": "고치는 이유를 이해할 수 있습니까?", "choices": YES},
            {"id": f"g.{k}.intent", "text": "고친 문장이 내가 하려던 말을 유지합니까?", "choices": YES},
            {"id": f"g.{k}.apply", "text": "다음 답변에서 적용할 수 있습니까?", "choices": YES},
            {"id": f"g.{k}.task", "text": "이 문항에 답하는 데 중요한 문제입니까?", "choices": YES},
        ]
    if auto and auto["status"] not in ("checked", "complete"):
        second["questions"].append({"id": "withheld", "text": "자동 평가가 판단을 보류하거나 일부만 판단했습니다. 적절했습니까?",
                                    "choices": [["fit", "적절함(근거가 부족했음)"], ["over", "불필요함(충분히 답했음)"]]})
    second["questions"] += [
        {"id": "missed", "text": "자동 평가가 잡지 못한 문법 오류가 있습니까?", "choices": [["no", "없음"], ["yes", "있음"]]},
        {"id": "unsupported", "text": "자동 평가에 근거 없이 단정한 내용이 있습니까?", "choices": [["no", "없음"], ["yes", "있음"]]},
        {"id": "useful", "text": "이 피드백이 다음 답변을 고치는 데 도움이 됩니까?", "choices": [["yes", "도움이 됨"], ["partly", "일부만"], ["no", "도움이 안 됨"]]},
    ]
    third = {
        "title": "원본 전사로 다시 평가한 결과",
        "show": [{"label": "원본 전사 평가", "text": describe(item, reference, need)}],
        "questions": [{"id": "ref.ok", "text": "원본 전사로 평가한 결과는 맞습니까?", "choices": [["yes", "맞음"], ["partly", "일부만"], ["no", "틀림"]]}],
    }
    target.write_text(json.dumps({
        "steps": [first, second, third],
        # For report.py. The desk page does not display these.
        "need": need, "edits": edits, "auto": auto, "confirmed": confirmed, "reference": reference,
        "found": {"auto": found(item, auto), "confirmed": found(item, confirmed), "reference": found(item, reference)},
    }, ensure_ascii=False, indent=1))
    target.chmod(0o600)
    made += 1
print(json.dumps({"review_sheets": made}))
