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
        with patch.object(app, 'same_process', return_value=False):
            self.assertFalse(app.managed('web'))
        with patch.object(app, 'same_process', return_value=True), patch.object(app, 'output', return_value='another app'):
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
                with patch.object(app, "same_process", return_value=True), patch.object(app, "output", return_value=command):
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

    def test_stop_reconciles_last_dead_marker_after_cli_cleanup_error(self):
        pid = app.STATE / "coach.pid"
        pid.write_text("2345\nstart\n")
        mode = app.STATE / "mode"
        mode.write_text("host\n")
        log = app.STATE / "coach.log"
        log.write_text("keep")
        with patch.object(app, "same_process", return_value=False), \
             patch.object(app, "run_cli", side_effect=app.Problem("permission denied")) as cli:
            app.stop_host({"coach": ("2345", "start")})
        cli.assert_called_once_with("stop")
        self.assertFalse(pid.exists())
        self.assertFalse(mode.exists())
        self.assertEqual(log.read_text(), "keep")

    def test_failed_stop_with_missing_ledger_and_live_process_stays_failed(self):
        with patch.object(app, "same_process", return_value=True), \
             patch.object(app, "run_cli", side_effect=app.Problem("still running")):
            with self.assertRaisesRegex(app.Problem, "still running"):
                app.stop_host({"web": ("3456", "start")})

    def test_no_cleanup_during_new_launch(self):
        (app.STATE / "mode").write_text("host")
        (app.STATE / "lock").write_text("6789")
        with self.assertRaises(app.Problem):
            app.stop_host({})
        self.assertTrue((app.STATE / "mode").exists())

    def test_process_inspection_failure_is_not_a_shutdown(self):
        with patch.object(app.subprocess, "run", return_value=app.subprocess.CompletedProcess(
                args=[], returncode=1, stdout="", stderr="permission denied")):
            with self.assertRaises(app.Problem):
                app.same_process("1234", "start")

    def test_cannot_delete_dead_pid_is_not_a_live_service(self):
        (app.STATE / "coach.pid").write_text("2345\nold\n")
        with patch.object(app, "same_process", return_value=False), \
             patch.object(Path, "unlink", side_effect=PermissionError), \
             patch.object(app.sys, "stderr") as warning:
            app.stop_host({})
            warning.write.assert_called()
