"""Separate hand-labelled examples. Check entire corrected text and unsupported advice."""

import sys

sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else "services/audio-pipeline/app")
import toeic

positive = [
    ("She don't live here.", "She doesn't live here."),
    ("They is open today.", "They are open today."),
    ("I didn't went by car.", "I didn't go by car."),
    ("He have three brothers.", "He has three brothers."),
    ("I am agree with her.", "I agree with her."),
    ("We goes to lunch together.", "We go to lunch together."),
    ("I should to visit the museum.", "I should visit the museum."),
    ("I did not took his keys.", "I did not take his keys."),
    ("We didn't saw the sign.", "We didn't see the sign."),
    ("They didn't bought a pass.", "They didn't buy a pass."),
    ("I didn’t ate lunch.", "I didn’t eat lunch."),
    ("She go to class by bus.", "She goes to class by bus."),
    ("He like tea.", "He likes tea."),
    ("They was early.", "They were early."),
    ("I were at home yesterday.", "I was at home yesterday."),
    ("It are quiet.", "It is quiet."),
    ("We didn't made the cake.", "We didn't make the cake."),
    ("He don't have to go.", "He doesn't have to go."),
    ("I can to help.", "I can help."),
    ("We are agree.", "We agree."),
]
negative = [
    "Did he have enough water?",
    "I do what I can to help.",
    "I wish I were there.",
    "They insist that he have a ticket.",
    "My partner and I are ready.",
    "May she have a seat?",
    "Must he have a license?",
    "If I were rich, I would travel.",
    "I suggest she go now.",
    "Yes, I am.",
    "I would.",
    "If she were here, I would stay.",
    "She has to work.",
    "Where I live is quiet.",
    "We discussed about ten proposals.",
    "We need more better-paid jobs.",
    "You and he are friends.",
    "I would like a cup of tea.",
    "I saw him go home.",
    "The people around me are singing.",
    "All I can do is wait.",
    "She is happy.",
    "They go to home games.",
    "My brother said, “I is a pronoun.”",
    "I agree with him.",
    "How can she go alone?",
    "I really like it.",
    "The first thing I do is stretch.",
    "It is not too cold.",
    "We have more than enough money.",
]


def assess(q, t):
    return toeic.assess(q, t, t, {}, [])


def grammar(t):
    return assess("s1q11", t)


correct = wrong = fp = 0
for t, target in positive:
    a = grammar(t)
    correct += a["corrected"] == target
    wrong += a["corrected"] not in (t, target)
    if a["corrected"] != target:
        print("miss", t, a["corrected"])
for t in negative:
    a = grammar(t)
    fp += bool(a["grammar"])
    if a["grammar"]:
        print("false", t, a["corrected"])
print(
    "correct",
    correct,
    len(positive),
    "incorrect edit on positive",
    wrong,
    "false",
    fp,
    len(negative),
)
# Each item below has a specific disqualifying fact or a missing required clause.
bad = [
    ("s1q8", "It is on May 12 or May 15 at Harbor Hall."),
    ("s1q8", "It will not be held on May 12 at Harbor Hall."),
    ("s1q8", "It is on May 12 at Harbor Hall or River Center."),
    ("s1q9", "No, it starts at ten thirty."),
    ("s1q9", "No, it starts at ten past ten."),
    ("s1q9", "No, it does not start at ten."),
    ("s1q10", "Energy Storage is at one and Clean Transport is at three."),
    ("s1q10", "Clean Transport starts at one. Energy Storage is not at three."),
    ("s1q3", "A woman in an apron watches a boy arranging flowers on the counter."),
    ("s1q3", "A woman with an apron is holding a book. Flowers are on the counter."),
    ("s1q3", "A woman in an apron is not arranging flowers on the counter."),
    ("s1q11", "I think parks are important because. For example, I go there."),
    ("s1q11", "I believe parks matter because children need space. For example."),
    (
        "s1q11",
        "I agree and I disagree about parks because I like trees. For example, we walk there.",
    ),
    ("s3q7", "I prefer my camera on because."),
    ("s1q5", "I take the bus. Minutes."),
]
errors = 0
for q, t in bad:
    if assess(q, t)["coverage"]:
        print("unsupported coverage", q, t)
        errors += 1
print("unsupported coverage", errors, len(bad))
if len(sys.argv) == 1:
    assert (correct, wrong, fp, errors) == (len(positive), 0, 0, 0)
    assert assess("s5q5", "I swim daily.")["coverage"]
    assert assess("s1q8", "On the twelfth of May, at Harbor Hall.")["coverage"]
    assert not assess("s1q11", "Because.")["corrected"]
    assert not assess("s1q11", "I agree. I did not go.")["active"]
    assert grammar("I did not go.")["spoken"] == "I didn't go."
    assert not toeic.assess("s1q11", "I disagree. I agree.", "I agree.", {}, [])[
        "spoken"
    ]
