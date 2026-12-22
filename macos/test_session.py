"""No network or learner data. Run with python3 -m unittest discover -s macos."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import session as app


class LearningSession(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(app, 'STATE', Path(folder)))

    def test_pid_reuse_is_not_ownership(self):
        (app.STATE / 'web.pid').write_text('1234\nold start\n')
        with patch.object(app, 'output', return_value='new start'):
            self.assertFalse(app.managed('web'))
        with patch.object(app, 'output', side_effect=['old start', 'another app']):
            with self.assertRaises(app.Problem):
                app.managed('web')

    def test_symlinked_venv_must_be_same_file_and_exact_port(self):
        (app.STATE / "web.pid").write_text("1234\nstart\n")
        root = app.STATE / "moved"
        binary = root / ".venv/bin/uvicorn"
        binary.parent.mkdir(parents=True)
        binary.touch()
        alias = app.STATE / "original"
        alias.symlink_to(root, target_is_directory=True)
        with patch.object(app, "ROOT", root):
            for folder, port in [(alias, 8000), (root, 8000), (alias, 80001), (app.STATE, 8000)]:
                command = f"python {folder}/.venv/bin/uvicorn main:app --port {port}"
                with patch.object(app, "output", side_effect=["start", command]):
                    if port == 8000 and folder in (alias, root):
                        self.assertTrue(app.managed("web"))
                    else:
                        with self.assertRaises(app.Problem):
                            app.managed("web")

    def test_reopen_is_read_only(self):
        with patch.object(app, 'managed', side_effect=lambda n: n == 'web'), \
             patch.object(app, 'ready') as ready, patch.object(app, 'run_cli') as run:
            app.session('start')
            ready.assert_called_once()
            run.assert_not_called()

    def test_db_with_other_clients_stays_running(self):
        with patch.object(app, 'managed', return_value=False), \
             patch.object(app, 'db_info', return_value=('running', 'test')), \
             patch.object(app, 'output', return_value='1'), patch.object(app.subprocess, 'run') as run:
            app.session('stop')
            run.assert_not_called()

    def test_toeic_does_not_require_an_llm(self):
        (app.STATE / 'web.pid').write_text('1234\nstart\n')
        with patch.object(app, 'managed', return_value=True), patch.object(app, 'output', return_value='1234'), \
             patch.object(app, 'request', side_effect=[b'{"ready":false,"can":{"toeic":true}}', b'<main id="toeic">']):
            app.ready()
        with patch.object(app, 'managed', return_value=True), patch.object(app, 'output', return_value='1234'), \
             patch.object(app, 'request', return_value=b'{"can":{"toeic":false}}'):
            with self.assertRaises(app.Problem):
                app.ready()

    def test_other_launch_mode_is_preserved(self):
        (app.STATE / 'mode').write_text('docker\n')
        with self.assertRaises(app.Problem):
            app.session('stop')
