"""Recount the December 21 snapshot. No inference or audio files required."""
import ast
import csv
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
snapshot = root / "evidence/20261221.tsv"


def read(path):
    with path.open() as f:
        return list(csv.DictReader(f, delimiter="\t"))


def export(directory):
    # Run score.py final current first to check paired IDs and audio hashes.
    scores = {r["id"]: r for exam in ("toeic", "opic")
              for r in read(directory / f"final-current-{exam}.tsv")}
    with snapshot.open("w") as out:
        print("id", "q", "state", "status", "audio", "text", "auto_edits", "review_edits", sep="\t", file=out)
        for line in (directory / "final-current.jsonl").read_text().splitlines():
            r = json.loads(line)
            auto = r["auto"]
            row = scores[r["id"]] if r["type"] != "silent" else dict(
                audio="-", text="-", auto_edits="[]", review_edits="[]")
            print(r["id"], r["q"], auto["review"]["state"], auto["task"]["status"],
                  row["audio"], row["text"], row["auto_edits"], row["review_edits"],
                  sep="\t", file=out)


if sys.argv[1:]:
    export(Path(sys.argv[1]))
pairs = list(zip(read(root / "tests/final.tsv"), read(snapshot), strict=True))
assert len(pairs) == len({r["id"] for r, _ in pairs}) == 50
for ref, row in pairs:
    assert (ref["id"], ref["q"]) == (row["id"], row["q"])
    if ref["type"] == "silent":
        assert row["state"] == "silent" and row["status"] == "withheld"
sound = [(r, s) for r, s in pairs if r["type"] != "silent"]
for mode, edits, expected in (("audio", "auto_edits", [19, 24, 4]), ("text", "review_edits", [23, 25, 8])):
    hits = []
    for prefix, n in (("t", 23), ("o", 25)):
        group = [(r, s) for r, s in sound if r["id"].startswith(prefix)]
        assert len(group) == n
        misses = [s["id"] for r, s in group if r["expect"] != s[mode]]
        print(mode, prefix, n - len(misses), "/", n, "mismatches", misses)
        hits.append(n - len(misses))
    targets = [(r["edit"], ast.literal_eval(s[edits])) for r, s in sound]
    assert sum(label != "-" for label, _ in targets) == 8
    assert all(edit == label and label != "-" for label, found in targets for edit in found)
    hits.append(sum(label in found for label, found in targets))
    print(mode, "grammar hits", hits[-1], "misses", 8 - hits[-1], "false positives 0")
    assert hits == expected
