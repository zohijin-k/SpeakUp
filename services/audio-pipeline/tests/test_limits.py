"""Upload limits, conversion failures and login throttling. No database or speech model.

  python -m unittest discover -s services/audio-pipeline/tests    (needs ffmpeg on PATH)
"""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))
# The speech model and librosa are not needed for these rules.
with patch.dict(sys.modules, {"stt": MagicMock(), "prosody": MagicMock()}), \
        patch("fastapi.staticfiles.StaticFiles"):
    import main
# Use the copies main loaded. patch.dict removed them from sys.modules again.
uploads, Attempts = main.uploads, main.Attempts

USER = {"id": "qa"}


class Base(unittest.TestCase):
    def setUp(self):
        for target in (patch.object(main, "identity", return_value=USER),
                       patch.object(main, "owned", return_value=True),
                       patch.object(main, "rotate_token", return_value="token"),
                       patch.object(main, "login_attempts", Attempts())):
            target.start()
            self.addCleanup(target.stop)
        main.jobs.clear()
        self.addCleanup(main.jobs.clear)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        temporary = patch.object(tempfile, "tempdir", folder.name)
        temporary.start()
        self.addCleanup(temporary.stop)
        self.client = TestClient(main.app)

    def video(self, *audio):
        path = self.folder / "source.webm"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=64x64:d=1", *audio,
                        "-c:v", "libvpx", str(path)], check=True)
        data = path.read_bytes()
        path.unlink()
        return data


class Uploads(Base):
    def test_declared_size_is_refused_before_the_body_is_parsed(self):
        with patch("starlette.requests.Request.form") as form:
            for path, limit in uploads.LIMITS.items():
                size = str(limit + uploads.FORM + 1)
                response = self.client.post(path, content=b"", headers={"Content-Length": size})
                self.assertEqual(response.status_code, 413, path)
                self.assertIn("너무 큽니다", response.json()["error"])
            form.assert_not_called()

    def test_unknown_size_is_refused(self):
        response = self.client.post("/convert/mp4", content=iter([b"x"]))
        self.assertEqual(response.status_code, 411)

    def test_limit_itself_is_allowed(self):
        with patch.dict(uploads.LIMITS, {"/convert/mp4": 10}), patch.object(uploads, "FORM", 400):
            for size, status in ((10, 400), (4000, 413)):  # 400: accepted, but not a video
                response = self.client.post("/convert/mp4", files={"video": ("a.webm", b"x" * size)})
                self.assertEqual(response.status_code, status)

    def test_an_hour_of_camera_recording_fits(self):
        self.assertGreater(uploads.RECORDING, 3600 * (2_500_000 + 128_000) / 8)

    def test_signed_out_requests_are_refused_first(self):
        main.identity.return_value = None
        response = self.client.post("/analyze", content=b"", headers={"Content-Length": str(10**12)})
        self.assertEqual(response.status_code, 401)


class Conversion(Base):
    def test_video_becomes_mp4_and_files_are_removed(self):
        response = self.client.post("/convert/mp4", files={"video": ("연습.webm", self.video())})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content[4:8], b"ftyp")
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_ffmpeg_output_is_not_sent_to_the_browser(self):
        with self.assertLogs("speakup.uploads", "WARNING") as logs:
            response = self.client.post("/convert/mp4", files={"video": ("a.webm", b"not a video")})
        self.assertEqual((response.status_code, response.json()), (400, {"error": "읽을 수 없는 파일입니다."}))
        self.assertIn("Invalid data", logs.output[0])
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_slow_conversion_is_stopped(self):
        data = self.video()
        with patch.object(uploads, "CONVERT_SECONDS", 0.001), self.assertLogs("speakup.uploads", "WARNING"):
            response = self.client.post("/convert/mp4", files={"video": ("a.webm", data)})
        self.assertEqual(response.status_code, 504)
        self.assertEqual(list(self.folder.iterdir()), [])


class Analysis(Base):
    def send(self, data):
        return self.client.post("/analyze", data={"session_id": "s", "language": "ko"},
                                files={"audio": ("rec.webm", data)})

    def test_audio_reaches_the_speech_model(self):
        transcript = {"language": "ko", "full_text": "안녕하세요", "segments": []}
        with patch.object(main.stt, "transcribe", return_value=transcript), \
                patch.object(main, "analyze_prosody", return_value=[]):
            response = self.send(self.video("-f", "lavfi", "-i", "sine=d=1", "-c:a", "libopus"))
        self.assertEqual((response.status_code, response.json()["full_transcript"]), (200, "안녕하세요"))

    def test_video_without_sound_skips_the_speech_model(self):
        with patch.object(main.stt, "transcribe") as transcribe:
            response = self.send(self.video())
        self.assertEqual((response.status_code, response.json()["audio_status"]), (200, "no_track"))
        transcribe.assert_not_called()

    def test_unreadable_recording_can_be_sent_again(self):
        for _ in range(2):
            response = self.send(b"broken")
            self.assertEqual((response.status_code, response.json()["stage"]), (400, "stt"))


class Login(Base):
    def login(self, email, user=None):
        with patch.object(main, "authenticate_user", return_value=user) as check:
            response = self.client.post("/api/auth/login", json={"email": email, "password": "guess"})
        return response, check

    def test_repeated_failures_wait_without_checking_the_password(self):
        for _ in range(10):
            self.assertEqual(self.login("a@example.test")[0].status_code, 401)
        response, check = self.login("A@example.test", USER)
        self.assertEqual(response.status_code, 429)
        self.assertTrue(0 < int(response.headers["Retry-After"]) <= 300)
        check.assert_not_called()
        self.assertEqual(self.login("b@example.test", USER)[0].status_code, 200)

    def test_success_clears_earlier_failures(self):
        for _ in range(9):
            self.login("a@example.test")
        self.assertEqual(self.login("a@example.test", USER)[0].status_code, 200)
        for _ in range(9):
            self.login("a@example.test")
        self.assertEqual(self.login("a@example.test", USER)[0].status_code, 200)

    def test_failures_expire_and_stay_bounded(self):
        attempts = Attempts(limit=2, window=60, keys=3)
        with patch.dict(Attempts.wait.__globals__, monotonic=MagicMock()):
            clock = Attempts.wait.__globals__["monotonic"]
            clock.return_value = 0
            attempts.fail(("a",))
            attempts.fail(("a",))
            self.assertGreater(attempts.wait(("a",)), 0)
            clock.return_value = 60
            self.assertEqual(attempts.wait(("a",)), 0)
            for n in range(10):
                attempts.fail((n,))
        self.assertEqual(len(attempts.failures), 3)

    def test_new_password_needs_eight_characters(self):
        with patch.object(main, "create_user", return_value=USER) as create:
            for password, status in (("1234567", 400), ("12345678", 200)):
                response = self.client.post("/api/auth/signup", json={"email": "a@example.test", "password": password})
                self.assertEqual(response.status_code, status)
        create.assert_called_once()


if __name__ == "__main__":
    unittest.main()
