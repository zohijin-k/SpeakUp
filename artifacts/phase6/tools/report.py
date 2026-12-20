"""Counts for the Phase 6 reports from the private validation folder.

Reads the exported answers, the reference transcripts and review answers written by a person, and the
per-model results of stt.py. Prints counts only: no transcript, no recording, no account. TOEIC Speaking
and OPIc are never added together. A rate is printed as "k/n"; nothing is printed for an empty group.

  python artifacts/phase6/tools/report.py --data ~/SpeakUp-private/phase6 [--json out.json]
"""

import argparse
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--data", required=True)
parser.add_argument("--json")
args = parser.parse_args()
data = Path(args.data).expanduser()
NUMS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
PROBES = {"key": "핵심 표현", "error": "문법 오류 보존", "negation": "부정 표현", "number": "숫자·시간", "place": "장소·고유명사", "filler": "필러·자기 수정"}
EXAMS = {"toeic": "토익스피킹", "opic": "오픽"}


def load(kind, key):
    path = data / kind / (key + ".json")
    return json.loads(path.read_text()) if path.exists() else None


def norm(s):
    """Same normaliser as artifacts/phase5.1/tests/models.py."""
    s = re.sub(r"([ap])\.m\.", r"\1m", s.lower().replace("’", "'"))
    s = re.sub(r"\b(\d+):00\b", r"\1", s)
    s = s.replace("7:30", "seven thirty")
    return [NUMS[int(w)] if w.isdigit() and int(w) < len(NUMS) else w for w in re.findall(r"[a-z0-9]+(?:'[a-z]+)?", s)]


def edits(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        row = [i]
        for j, y in enumerate(b, 1):
            row.append(min(prev[j] + 1, row[-1] + 1, prev[j - 1] + (x != y)))
        prev = row
    return prev[-1]


def has(words, phrase):
    term = " ".join(norm(phrase))
    return bool(term) and f" {term} " in " " + " ".join(words) + " "


def rate(k, n):
    return f"{k}/{n}" + (f" ({k / n * 100:.1f}%)" if n else "")


items = sorted((json.loads(p.read_text()) for p in (data / "items").glob("*.json")), key=lambda r: r["created"])
order = Counter()
for item in items:
    k = (item["account"], item["exam"], item["question"]["id"])
    order[k] += 1
    item["attempt"] = order[k]
    item["ref"] = load("refs", item["id"])
    item["review"] = load("review", item["id"])
    item["judged"] = load("judged", item["id"])
out = {"answers": len(items), "with_reference": sum(bool(i["ref"]) for i in items), "reviewed": sum(bool(i["judged"]) for i in items)}

print("# 수집 범위")
cover = defaultdict(lambda: [0, 0])
for item in items:
    cover[(item["exam"], item["label"])][item["attempt"] > 1] += 1
for (exam, label), (first, again) in sorted(cover.items()):
    print(f"{EXAMS[exam]} · {label}: 첫 답변 {first}, 재연습 {again}")
out["coverage"] = {f"{e}/{label}": v for (e, label), v in cover.items()}
print(f"답변 {out['answers']} · 원본 전사 {out['with_reference']} · 평가 검토 {out['reviewed']}")

# ---- speech recognition, per model, against the person's reference transcript
print("\n# 음성 인식 · 원본 전사 대비")
usable = [i for i in items if i["ref"] and not i["ref"].get("unclear") and norm(i["ref"]["text"])]
sources = {"app": lambda i: (i.get("result") or {}).get("text")}
for model in ("base", "small", "medium"):
    if (data / "stt" / model).exists():
        sources[model] = lambda i, m=model: ((load("stt/" + m, i["id"]) or {}).get("grade") or {}).get("text")
out["stt"] = {}
for name, text_of in sources.items():
    for exam in EXAMS:
        total = Counter()
        times = []
        for item in (i for i in usable if i["exam"] == exam):
            hyp = text_of(item)
            if hyp is None:
                continue
            ref_words, hyp_words = norm(item["ref"]["text"].replace("(?)", " ")), norm(hyp)
            total["n"] += 1
            total["words"] += len(ref_words)
            total["errors"] += edits(ref_words, hyp_words)
            for kind in PROBES:
                for line in item["ref"].get("probes", {}).get(kind, []):
                    said, _, meant = (x.strip() for x in line.partition("=>"))
                    total[kind + "_n"] += 1
                    kept = has(hyp_words, said)
                    total[kind] += kept
                    # The learner's error is gone and the correct form stands in its place.
                    if kind == "error" and not kept and meant and has(hyp_words, meant):
                        total["normalised"] += 1
            if name != "app":
                run = load("stt/" + name, item["id"])
                times.append((run["stt_seconds"], run["seconds"]))
        if not total["n"]:
            continue
        row = {"answers": total["n"], "wer": [total["errors"], total["words"]]}
        line = f"{EXAMS[exam]} · {'앱 자동 전사' if name == 'app' else name}: 답변 {total['n']}, WER {rate(total['errors'], total['words'])}"
        for kind, label in PROBES.items():
            if total[kind + "_n"]:
                row[kind] = [total[kind], total[kind + "_n"]]
                line += f", {label} {rate(total[kind], total[kind + '_n'])}"
        if total["error_n"]:
            row["error_normalised"] = [total["normalised"], total["error_n"]]
            line += f", 오류를 맞는 문장으로 바꿈 {rate(total['normalised'], total['error_n'])}"
        if times:
            stt = sorted(t[0] for t in times)
            whole = sorted(t[1] for t in times)
            p95 = lambda xs: xs[math.ceil(0.95 * len(xs)) - 1]  # noqa: E731
            row["seconds"] = {"stt_p50": statistics.median(stt), "stt_p95": p95(stt), "all_p50": statistics.median(whole), "all_p95": p95(whole)}
            line += f", 전사 중앙 {statistics.median(stt):.2f}초 / p95 {p95(stt):.2f}초, 분석 전체 중앙 {statistics.median(whole):.2f}초"
        print(line)
        out["stt"][f"{name}/{exam}"] = row
for model in ("base", "small", "medium"):
    run = load("stt/" + model, "_run")
    if run:
        print(f"{model}: 최초 적재 {run['load']}초, 최대 메모리 {run['rss_mib']} MiB")
        out["stt"][model + "/process"] = {"load": run["load"], "rss_mib": run["rss_mib"]}

# ---- evaluation, per exam, against the person's judgement
print("\n# 평가 신뢰성 · 사람 판단 대비")
out["evaluation"] = {}
for exam in EXAMS:
    c = Counter()
    group = [i for i in items if i["exam"] == exam]
    for item in group:
        task = (item.get("result") or {}).get("task")
        if task:
            c["analysed"] += 1
            c["succeeded"] += task["status"] in ("checked", "complete")
            c["needs_check"] += ((item["result"].get("review") or {}).get("state") or "clear") not in ("clear", "agreed")
        judged, review = item["judged"], item["review"]
        if not (judged and review):
            continue
        a = judged["answers"]
        c["judged"] += 1
        need = review["need"]
        human = {name: a.get(f"need.{i}") for i, name in enumerate(need)}
        decided = [n for n in need if human[n] in ("yes", "no")]
        match = {}
        for source in ("auto", "confirmed", "reference"):
            if review[source] is None:
                continue
            got = review["found"][source]
            agree = [(n in got) == (human[n] == "yes") for n in decided]
            c[source + "_labels"] += len(agree)
            c[source + "_label_agree"] += sum(agree)
            if decided or not need:
                match[source] = all(agree)
                c[source + "_n"] += 1
                c[source + "_match"] += match[source]
        # A complete answer that the automatic evaluation did not accept.
        if a.get("overall") == "yes" and decided and all(human[n] == "yes" for n in decided) and "auto" in match:
            c["good_n"] += 1
            c["good_misjudged"] += not match["auto"] or review["auto"]["status"] not in ("checked", "complete")
        # Why the automatic evaluation and the person disagree.
        if match.get("auto") is False:
            c["auto_miss"] += 1
            if match.get("reference"):
                c["cause_stt"] += 1  # correct once the words are right
            elif "reference" in match:
                c["cause_engine"] += 1  # still wrong on the person's transcript
            if "confirmed" in match:
                c["confirmed_tried"] += 1
                c["confirmed_recovered"] += match["confirmed"]
            c["reference_recovered"] += bool(match.get("reference"))
        if a.get("ref.ok") == "no":
            c["engine_wrong_on_reference"] += 1
        if "withheld" in a:
            c["withheld"] += 1
            c["withheld_fit"] += a["withheld"] == "fit"
            c["withheld_over"] += a["withheld"] == "over"
        c["unsupported"] += a.get("unsupported") == "yes"
        c["missed_any"] += a.get("missed") == "yes"
        c["useful_" + a.get("useful", "none")] += 1
        # Grammar: what the person marked as a real error, and what the system corrected.
        spoken = [line.partition("=>")[0].strip() for line in (item["ref"] or {}).get("probes", {}).get("error", [])]
        for source in ("auto", "reference"):
            sentences = " ".join(e["sentence"] + " " + e["source"] for e in (review[source] or {}).get("grammar", []))
            for said in spoken:
                c[source + "_errors"] += 1
                c[source + "_caught"] += has(norm(sentences), said)
        for k, e in enumerate(review["edits"]):
            for source in e["paths"]:
                c[source + "_edits"] += 1
                c[source + "_edit_not_said"] += a.get(f"g.{k}.real") == "stt"
                c[source + "_edit_wrong"] += a.get(f"g.{k}.real") == "yes" and a.get(f"g.{k}.right") == "no"
            if a.get(f"g.{k}.real") == "yes" and a.get(f"g.{k}.right") == "yes":
                c["fb_n"] += 1
                for q in ("clear", "intent", "apply", "task"):
                    c["fb_" + q] += a.get(f"g.{k}.{q}") == "yes"
    if not c["analysed"]:
        continue
    print(f"## {EXAMS[exam]}")
    print(f"자동 분석 성공(checked·complete): {rate(c['succeeded'], c['analysed'])}")
    print(f"전사 확인 필요 표시: {rate(c['needs_check'], c['analysed'])}")
    if c["judged"]:
        print(f"사람이 검토한 답변: {c['judged']}")
        for source, label in (("auto", "자동 전사 평가"), ("confirmed", "앱에서 확인한 전사 평가"), ("reference", "원본 전사 평가")):
            if c[source + "_n"]:
                print(f"과제 판단 일치 · {label}: 답변 {rate(c[source + '_match'], c[source + '_n'])}, 항목 {rate(c[source + '_label_agree'], c[source + '_labels'])}")
        if c["good_n"]:
            print(f"정상 답변 오판: {rate(c['good_misjudged'], c['good_n'])}")
        if c["auto_miss"]:
            print(f"자동 불일치 {c['auto_miss']}건의 원인: 전사 오류 {c['cause_stt']}, 전사가 맞아도 평가가 틀림 {c['cause_engine']}")
            print(f"원본 전사 재평가 후 회복: {rate(c['reference_recovered'], c['auto_miss'])}")
            if c["confirmed_tried"]:
                print(f"앱에서 전사 확인 후 회복: {rate(c['confirmed_recovered'], c['confirmed_tried'])}")
        for source, label in (("auto", "자동 전사"), ("reference", "원본 전사")):
            if c[source + "_errors"]:
                print(f"실제 문법 오류 포착 · {label}: {rate(c[source + '_caught'], c[source + '_errors'])}")
            if c[source + "_edits"]:
                print(f"문법 교정 {c[source + '_edits']}건 · {label}: 말하지 않은 것을 교정 {c[source + '_edit_not_said']}, 맞는 말을 틀리게 교정 {c[source + '_edit_wrong']}")
        if c["withheld"]:
            print(f"보류·부분 판단 {c['withheld']}건: 적절 {c['withheld_fit']}, 불필요 {c['withheld_over']}")
        print(f"근거 없는 단정이 있었던 답변: {rate(c['unsupported'], c['judged'])}")
        print(f"잡지 못한 문법 오류가 있었던 답변: {rate(c['missed_any'], c['judged'])}")
        print(f"피드백이 다음 답변에 도움: 예 {c['useful_yes']}, 일부 {c['useful_partly']}, 아니오 {c['useful_no']}")
        if c["fb_n"]:
            print(f"맞는 교정 {c['fb_n']}건: 이유 이해 {c['fb_clear']}, 의도 유지 {c['fb_intent']}, 적용 가능 {c['fb_apply']}, 문항과 관련 {c['fb_task']}")
    out["evaluation"][exam] = dict(c)

# ---- first answer and the next answer to the same question
print("\n# 첫 답변과 재연습")
out["pairs"] = {}
for exam in EXAMS:
    by = defaultdict(list)
    for item in items:
        if item["exam"] == exam:
            by[(item["account"], item["question"]["id"])].append(item)
    pairs = [(g[0], g[-1]) for g in by.values() if len(g) > 1]
    if not pairs:
        continue
    c = Counter(pairs=len(pairs))

    def bigrams(words):
        return Counter(zip(words, words[1:]))

    for first, last in pairs:
        both = first["ref"] and last["ref"]
        if both:
            c["with_reference"] += 1
            before = {line.partition("=>")[0].strip().lower() for line in first["ref"].get("probes", {}).get("error", [])}
            after = {line.partition("=>")[0].strip().lower() for line in last["ref"].get("probes", {}).get("error", [])}
            c["errors_first"] += len(before)
            c["errors_again"] += len(after)
            c["errors_repeated"] += len(before & after)
            w1, w2 = norm(first["ref"]["text"]), norm(last["ref"]["text"])
            c["longer"] += len(w2) > len(w1)
            c["shorter"] += len(w2) < len(w1)
            rep = lambda w: sum(v - 1 for v in bigrams(w).values() if v > 1) / max(1, len(w))  # noqa: E731
            c["less_repetition"] += rep(w2) < rep(w1)
            c["more_repetition"] += rep(w2) > rep(w1)
        if first["judged"] and last["judged"]:
            c["judged"] += 1
            missing = lambda i: sum(v == "no" for k, v in i["judged"]["answers"].items() if k.startswith("need."))  # noqa: E731
            c["missing_first"] += missing(first)
            c["missing_again"] += missing(last)
        r1, r2 = first.get("result") or {}, last.get("result") or {}
        if r1.get("wpm") and r2.get("wpm"):
            c["speed_n"] += 1
            c["faster"] += r2["wpm"] > r1["wpm"]
            gap = lambda r: sum(b - a for a, b in (r.get("gaps") or []))  # noqa: E731
            c["less_silence"] += gap(r2) < gap(r1)
        limit = last["question"].get("seconds")
        if limit:
            c["timed_n"] += 1
            c["in_time_first"] += first["seconds"] <= float(limit) + 1
            c["in_time_again"] += last["seconds"] <= float(limit) + 1
    print(f"## {EXAMS[exam]} · 같은 문항 {c['pairs']}쌍")
    if c["with_reference"]:
        print(f"표시한 문법 오류: 첫 답변 {c['errors_first']}, 재연습 {c['errors_again']}, 같은 오류 반복 {c['errors_repeated']}")
        print(f"답변 길이: 길어짐 {c['longer']}, 짧아짐 {c['shorter']} / 반복 표현: 줄어듦 {c['less_repetition']}, 늘어남 {c['more_repetition']} (원본 전사 {c['with_reference']}쌍)")
    if c["judged"]:
        print(f"빠진 과제 항목: 첫 답변 {c['missing_first']}, 재연습 {c['missing_again']} (검토 {c['judged']}쌍)")
    if c["speed_n"]:
        print(f"말 속도 빨라짐 {c['faster']}/{c['speed_n']}, 침묵 줄어듦 {c['less_silence']}/{c['speed_n']}")
    if c["timed_n"]:
        print(f"제한 시간 안에 끝냄: 첫 답변 {c['in_time_first']}/{c['timed_n']}, 재연습 {c['in_time_again']}/{c['timed_n']}")
    out["pairs"][exam] = dict(c)

notes = data / "notes.jsonl"
out["session_notes"] = len(notes.read_text().splitlines()) if notes.exists() else 0
print(f"\n세션 기록 {out['session_notes']}건(내용은 비공개 폴더에만 있음)")
if args.json:
    Path(args.json).write_text(json.dumps(out, ensure_ascii=False, indent=1))
