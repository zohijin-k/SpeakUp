import sys
import unittest
from unittest.mock import patch, MagicMock
from pathlib import Path
import httpx
import tempfile
import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path("services/audio-pipeline/app").absolute()))
import english


def sample(text, question="office", weak=None, mutate=None):
    words = [
        dict(word=t, start=i * 0.4, end=i * 0.4 + 0.3, prob=0.96 if i != weak else 0.18)
        for i, t in enumerate(text.split())
    ]
    if mutate:
        mutate(words)
    result = dict(full_text=text, segments=[dict(words=words)])
    return english.evaluate(question, result, dict(seconds=12, volume=-20))


@patch.object(english.httpx, "post", side_effect=httpx.ConnectError("offline"))
class Tests(unittest.TestCase):
    def test_measurement(self, _):
        r = sample(
            "Um, I mean I work from home.",
            mutate=lambda w: w[0].update(start=0, end=0.2),
        )
        self.assertEqual(r["wpm"], 35)
        self.assertEqual(r["fillers"], ["Um", "I mean"])
        self.assertIsNone(r["feedback"]["ai"])
        self.assertEqual(r["feedback"]["topic"], ["home", "work"])
        self.assertEqual(sample("hello 친구 음 uh")["fillers"], ["uh"])
        self.assertEqual(
            sample("I work", mutate=lambda w: w[1].update(start=2, end=3))["gaps"],
            [[0.3, 2]],
        )
        self.assertIsNone(sample("")["wpm"])
        self.assertIsNone(sample("")["feedback"])
        self.assertIsNone(
            sample("I is", mutate=lambda w: w[0].update(start=None))["gaps"]
        )
        self.assertIsNone(
            sample("I is", mutate=lambda w: w[0].update(prob=None))["feedback"]
        )
        self.assertIsNone(
            sample("I is", mutate=lambda w: w[0].update(word="You"))["feedback"]
        )

    def test_correction(self, _):
        r = sample("I is working from home because it saves time. I do not drive.")
        f = r["feedback"]
        self.assertIn(f["edits"][0]["source"], r["text"])
        self.assertEqual(
            f["revised"],
            "I am working from home because it saves time. I do not drive.",
        )
        self.assertEqual(
            f["spoken"], "I'm working from home because it saves time. I don't drive."
        )
        self.assertIn("의견", f["advice"])
        self.assertEqual(sample("Does she have a car?")["feedback"]["edits"], [])
        self.assertEqual(
            sample("I visited Tokyo. Then I went to home.", "trip")["feedback"][
                "markers"
            ],
            {"목적지": "visited", "사건": "Then"},
        )
        self.assertFalse(sample("I love pizza.")["feedback"]["topic"])

    def test_partial_and_untrusted(self, _):
        self.assertIsNone(sample("I is home.", weak=1)["feedback"])
        r = sample("I is home. I prefer working alone.", "team", 1)
        self.assertEqual(r["uncertain"], ["is"])
        self.assertEqual(r["feedback"]["revised"], "I prefer working alone.")
        self.assertEqual(r["feedback"]["edits"], [])
        self.assertNotIn("grade", r)

    def test_grounding(self, mock):
        mock.side_effect = None
        res = MagicMock()
        mock.return_value.raise_for_status.return_value = res
        for value in [
            '{"의견":3}',
            '{"의견":true}',
            '{"의견":0,"점수":99}',
            "invalid",
            '{"의견":1}',
        ]:
            res.json.return_value = {"message": {"content": value}}
            self.assertIsNone(sample("I think so. Work from home.")["feedback"]["ai"])
        res.json.return_value = {"message": {"content": '{"의견":0}'}}
        self.assertEqual(
            sample("I think so. Work from home.")["feedback"]["ai"],
            {"의견": "I think so."},
        )

    def test_signals(self, _):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "silence.wav"
            sf.write(path, np.zeros(32000), 16000)
            silence = english.acoustic(str(path))
            self.assertEqual(silence["quiet"], [[0, 2]])
            for key in ("volume", "pitch", "emphasis"):
                self.assertIsNone(silence[key])
            sf.write(
                path,
                np.r_[
                    np.sin(2 * np.pi * np.arange(16000) * 180 / 16000) * 0.1,
                    np.sin(2 * np.pi * np.arange(16000) * 270 / 16000) * 0.3,
                ],
                16000,
            )
            measured = english.acoustic(str(path))
            self.assertTrue(6 < measured["pitch"] < 8)
            self.assertGreater(measured["emphasis"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
