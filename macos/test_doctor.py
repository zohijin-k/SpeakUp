"""Check the Dock-only exception without starting any local services."""
import importlib.util
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch


class OllamaChecks(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "artifacts/phase6.1/run/doctor.py"
        spec = importlib.util.spec_from_file_location("doctor", path)
        self.doctor = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.doctor)
        self.args = SimpleNamespace(mode="host", ollama="http://localhost",
                                    review="qwen3:4b", coach="qwen3:4b")
        self.enterContext(patch("builtins.print"))

    @patch.dict(os.environ, SPEAKUP_DESKTOP="1")
    def test_dock_without_ollama(self):
        with patch.object(self.doctor, "get", side_effect=OSError):
            self.doctor.check_ollama(self.args)
        self.assertEqual((self.doctor.failed, self.doctor.warned), (0, 1))

    @patch.dict(os.environ, SPEAKUP_DESKTOP="1")
    def test_dock_without_chat_model(self):
        with patch.object(self.doctor, "get", return_value={"models": [{"name": "bge-m3"}]}):
            self.doctor.check_ollama(self.args)
        self.assertEqual((self.doctor.failed, self.doctor.warned), (0, 2))

    def test_cli_and_container_still_require_ollama(self):
        for mode, desktop in [("host", "0"), ("docker", "1")]:
            self.args.mode = mode
            with patch.dict(os.environ, SPEAKUP_DESKTOP=desktop), patch.object(self.doctor, "get", side_effect=OSError):
                self.doctor.check_ollama(self.args)
        self.assertEqual((self.doctor.failed, self.doctor.warned), (2, 0))
