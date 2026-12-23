"""Slow down password guessing. Counts live in this process and clear on restart."""
from collections import deque
from threading import Lock
from time import monotonic


class Attempts:
    def __init__(self, limit: int = 10, window: float = 300, keys: int = 10_000):
        self.limit, self.window, self.keys = limit, window, keys
        self.failures: dict[tuple, deque[float]] = {}
        self.lock = Lock()

    def _recent(self, key: tuple, now: float) -> deque[float]:
        times = self.failures.get(key, deque())
        while times and times[0] <= now - self.window:
            times.popleft()
        if not times:
            self.failures.pop(key, None)
        return times

    def wait(self, key: tuple) -> int:
        """Seconds until another try is allowed. 0 means now."""
        now = monotonic()
        with self.lock:
            times = self._recent(key, now)
            return int(times[0] + self.window - now) + 1 if len(times) >= self.limit else 0

    def fail(self, key: tuple) -> None:
        now = monotonic()
        with self.lock:
            times = self._recent(key, now)
            times.append(now)
            self.failures[key] = times
            if len(self.failures) > self.keys:
                for old in list(self.failures):
                    self._recent(old, now)
            while len(self.failures) > self.keys:
                self.failures.pop(next(iter(self.failures)))

    def clear(self, key: tuple) -> None:
        with self.lock:
            self.failures.pop(key, None)
