"""Write comparable summaries after score.py verifies input hashes."""

import json
from pathlib import Path

folder = Path("artifacts/phase4.1")
scores = json.loads((folder / "evidence/scores.json").read_text())
models = dict(
    before="base",
    small="small",
    medium="medium",
    paired="base 변경 전",
    after="base 변경 후",
)
groups = dict(
    total="전체",
    original="기존 원고",
    fresh="신규",
    short="짧은 답",
    pause="4초 공백",
    repeat="반복",
    grammar="문법 오류·대조",
    photo="사진",
    schedule="일정",
    opinion="의견",
    fragment="연결어",
    silence="침묵",
)
with (folder / "models.md").open("w") as f:

    def line(t=""):
        print(t, file=f)

    line("# 동일 음성 비교")
    line()
    line(
        "모델 비교는 기존 처리기로 진행했다. 변경 전후 두 행은 같은 base를 별도 실행한 결과다. 단어 및 문장 누락과 삽입은 개수, 지연은 초, 메모리는 누적 최대 MiB다. 소집단 p95는 대부분 최댓값이다. [집계 방법](REPRODUCTION.md)과 [원자료](evidence/scores.json)를 함께 참조한다."
    )
    for g, title in groups.items():
        line()
        line("## " + title)
        line()
        line(
            "모델 | 건수 | WER | 핵심 구절 | 단어 삭제 | 문장 누락 | 삽입 | 전체 분석 / 유효 | 부분 | 보류 | p50 | p95 | RSS"
        )
        line("---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:")
        for k, name in models.items():
            a = scores[k][g]
            wer = str(a["wer"]) + "%" if a.get("words") else "—"
            line(
                f"{name} | {a['cases']} | {wer} | {a.get('hits', 0)}/{a.get('units', 0)}".replace(
                    "0/0", "—"
                )
                + f" | {a.get('del', 0)} | {a.get('lost', 0)} | {a.get('ins', 0)} | {a.get('full_valid', 0)}/{a.get('valid', 0)} | {a.get('partial', 0)} | {a.get('withheld', 0)} | {a['p50']:.3f} | {a['p95']:.3f} | {a['peak']}"
            )
    line()
    line("## 보류 분해")
    line()
    line(
        "원고와 문자상 일치한 과보류 후보와 전사가 달라 확인이 필요한 사례는 각각 부분·전부 보류를 합친 수다. 정상 보류는 무음과 단독 연결어다."
    )
    line()
    line(
        "모델 | 원고 일치 | 원고 차이 | 정상 보류 | 유효 전체 분석 중 핵심 구절 모두 일치"
    )
    line("---|---:|---:|---:|---:")
    for k, name in models.items():
        a = scores[k]["total"]
        line(
            f"{name} | {a.get('exact_hold', 0)} | {a.get('diff_hold', 0)} | {a.get('proper', 0)} | {a.get('pass_valid', 0)}/{a.get('full_valid', 0)}"
        )
    line()
    line("## 같은 base에서 상태가 바뀐 사례")
    line()
    line("문항 | 변경 전 | 변경 후 | 전사 일치(대소문자·공백 제외) | 변경 전 확인 단어")
    line("---|---|---|---|---")

    def read(name):
        return list(
            map(
                json.loads, (folder / f"evidence/{name}.jsonl").read_text().splitlines()
            )
        )

    for a, b in zip(read("paired"), read("after"), strict=True):
        if a["status"] != b["status"]:
            line(
                f"{a['id']} | {a['status']} | {b['status']} | {a['text'].lower().split() == b['text'].lower().split()} | {', '.join(a['uncertain'])}"
            )

# Sensitivity analysis only. Don't change the strict, archived WER or pass
# candidates through a different evidence gate.
import re
from score import summary

with (folder / "models.md").open("a") as f:
    line()
    line("## 정시 표기의 영향")
    line()
    line(
        "같은 출력에서 10-0-0-AM, 10 0 0 a.m.처럼 두 자리 0과 오전·오후가 명시된 경우만 통일해 다시 계산했다. 이 보조 비교는 STT 출력과 분석 상태를 바꾸지 않는다."
    )
    line()
    line("모델 | 기존 WER | 정시 통일 WER | 주요 구절 | 삽입")
    line("---|---:|---:|---:|---:")
    for k, name in models.items():
        rows = read(k)
        for row in rows:
            row["text"] = re.sub(
                r"\b(\d{1,2})[ -]0[ -]0[ -]?([ap])\.?[ -]?m\b",
                r"\1:00 \2m",
                row["text"],
                flags=re.I,
            )
        a = summary(rows)
        line(
            f"{name} | {scores[k]['total']['wer']}% | {a['wer']}% | {a['hits']}/{a['units']} | {a.get('ins', 0)}"
        )
