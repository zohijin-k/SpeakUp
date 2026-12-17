"""Use the unchanged Phase 1.1 validator with this directory's new journey log."""

from pathlib import Path

source = Path("artifacts/phase1.1/tests/audit.py")
exec(compile(source.read_text(), str(source), "exec"), {"__file__": __file__})
