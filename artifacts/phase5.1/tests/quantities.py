"""No model calls. Check mandatory edits, including the OPIc wrapper."""
import sys

sys.path.insert(0, "services/audio-pipeline/app")
import english
import opic
import toeic


def check(sentence, expected):
    mandatory, _, corrected, _ = toeic.corrections(sentence)
    assert corrected == expected, (sentence, corrected)
    assert bool(mandatory) == (expected != sentence), sentence
    assert opic.language(sentence)[0] == mandatory, sentence
    assert english.language("office", sentence, True)["revised"] == expected, sentence


numbers = """one two three four five six seven eight nine ten eleven twelve
thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty""".split()
for quantity in numbers + list(map(str, range(1, 21))):
    phrase = f"We discussed about {quantity} options."
    check(phrase, phrase)
for amount in ("$12.50", "£12", "USD 20", "1.5 hours", "11–12 days", "eleven to twelve days",
               "half an hour", "a dozen options", "twenty-one people", "½ hour"):
    phrase = f"We discuss about {amount}."
    check(phrase, phrase)
for noun in ("the plan", "our options", "costs", "safety"):
    check(f"We discussed about {noun}.", f"We discussed {noun}.")
print("50 quantities preserved, 4 redundant prepositions removed per mode")
