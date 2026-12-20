"""Phase 6's 400-request repeat, unchanged, against the Phase 6.1 run script.

The pid file now holds two lines (process number, start time). Only the line that reads it is adapted;
requests, order, recordings and measurements are those of artifacts/phase6/tests/soak.py.

  bash artifacts/phase6/run/speakup.sh start check
  .venv/bin/python artifacts/phase6.1/tests/soak.py 8
"""
from pathlib import Path

source = Path("artifacts/phase6/tests/soak.py").read_text()
old = 'Path(".venv/phase6-check/run/web.pid").read_text().strip()'
assert source.count(old) == 1
exec(compile(source.replace(old, old.replace(".strip()", ".split()[0]")), "soak.py", "exec"))
