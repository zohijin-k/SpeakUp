"""Post-implementation text audit. Report misses as well as correct edits."""

import sys

sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else "services/audio-pipeline/app")
import toeic

errors = [
    ("We was out of town.", "We were out of town."),
    ("I didn't gave him the receipt.", "I didn't give him the receipt."),
    ("They did not came back.", "They did not come back."),
    ("He go home early on weekends.", "He goes home early on weekends."),
    ("She don't eat seafood.", "She doesn't eat seafood."),
    ("The gym open at nine.", "The gym opens at nine."),
    ("It have a good view.", "It has a good view."),
    ("They didn't ran in the race.", "They didn't run in the race."),
    ("I must to make a call.", "I must make a call."),
    ("She work in a hospital.", "She works in a hospital."),
    ("I didn't wrote that letter.", "I didn't write that letter."),
    ("Last week I visit my aunt.", "Last week I visited my aunt."),
]
clean = [
    "I walk ten miles every week.",
    "Could he have been mistaken?",
    "The coach recommends that she have some rest.",
    "My wife and I are going to Seoul.",
    "We discussed about twenty different ideas.",
    "We should leave early.",
    "She likes working here.",
    "It is a good idea.",
    "I wouldn't change it.",
    "I can do it tomorrow.",
    "Is it possible that he has a key?",
    "She had to go home.",
    "They were eating lunch.",
    "What if I were late?",
    "I have a lot of information.",
    "My brother and I go fishing.",
    "I didn't see anyone.",
    "He goes there twice a month.",
    "All we can do is wait.",
    "I was the only one there.",
]
tp = fp = wrong = 0
for t, target in errors:
    actual = toeic.corrections(t)[2]
    tp += actual == target
    wrong += actual not in (t, target)
    if actual != target:
        print("miss", repr(t), repr(actual))
for t in clean:
    actual = toeic.corrections(t)[2]
    fp += t != actual
    if actual != t:
        print("false correction", repr(t), repr(actual))
print(
    "correct",
    tp,
    len(errors),
    "incorrect edit on positive",
    wrong,
    "false",
    fp,
    len(clean),
)
