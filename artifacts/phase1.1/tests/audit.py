"""Independently audit final logged selections, with no model or network calls."""

import json, re
from pathlib import Path
from collections import Counter

folder = Path(__file__).resolve().parents[1] / "evidence"
log = (folder / "print-journey.log").read_text().splitlines()
assert not any(line.startswith(("FAIL", "ERROR")) for line in log)
assert sum(line.startswith("PASS printed evidence") for line in log) == 5
passed = {
    int(line.split()[1]): json.loads(line.split(" ", 2)[2])
    for line in log
    if re.match(r"PASS [1-5] ", line)
}
evidence = {
    int(line.split()[1]): json.loads(line.split(" ", 2)[2])
    for line in log
    if line.startswith("evidence ")
}
assert passed.keys() == evidence.keys() == set(range(1, 6))
reports = [line for line in log if line.startswith("report ")]
assert len(reports) == 5
totals = Counter()
for i in range(1, 6):
    row = passed[i]
    assert row["uploads"] == 1 and all(
        item["status"] == "complete" for item in row["stages"].values()
    )
    assert len(row["stages"]) == 7
    items = evidence[i]
    assert 1 <= len(items) <= 3
    assert len({x["id"].split(".")[0] for x in items}) == len(items)
    summary = " ".join(f"{x['observation']}. {x['interpretation']}" for x in items)
    assert reports[i - 1].startswith(
        "report AI 종합 리포트 · " + summary + " 전사문은 자동 인식 결과입니다."
    )
    for x in items:
        source = x["source"]
        value = x["value"]
        topic = x["id"].split(".")[0]
        totals[topic] += 1
        assert 0 <= x["evidence_t"][0] < x["evidence_t"][1]
        assert not re.search('청중|집중도|이해도|["“”]|점수|발음', str(x))
        if topic.startswith("pace_"):
            assert source == "aggregates.avg_wpm" and x["unit"] == "wpm" and value > 0
            assert f"{value:.1f}어절" in x["observation"]
            assert topic == (
                "pace_slow"
                if value < 110
                else "pace_fast"
                if value > 170
                else "pace_range"
            )
            assert {"pace_slow": "하한", "pace_fast": "상한", "pace_range": "안에"}[
                topic
            ] in x["interpretation"]
            if topic == "pace_slow":
                assert re.search("줄여|빠른", x["suggestion"])
        elif topic == "pause":
            assert source.endswith(".pause_s") and value >= 3 and x["unit"] == "seconds"
            assert f"{value:.1f}초" in x["observation"]
        elif topic == "fillers":
            assert (
                source.endswith(".filler_count") and value >= 2 and x["unit"] == "count"
            )
            assert f"{int(value)}개" in x["observation"]
        else:
            raise AssertionError("Unexpected modality on featureless synthetic video")
    print(
        i,
        "Vite" if i % 2 else "static",
        row["score"],
        [x["id"] for x in items],
        row["mp4"],
        row["pdf"],
    )
print("PASS 5 journeys, audited", sum(totals.values()), "items", dict(totals))
