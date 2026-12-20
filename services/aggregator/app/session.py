from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Iterator, List

from packages.schema import VisionFrame, SttSegment, ProsodyFrame

# Frames arrive about five times a second. Without a face for longer than this, nothing is known.
TRACKING_GAP_S = 1.0


def spans(
    frames: List[VisionFrame], matches: Callable[[VisionFrame], bool], min_s: float
) -> Iterator[List[VisionFrame]]:
    """Unbroken runs of matching frames that last at least min_s, up to the end of the recording."""
    run: List[VisionFrame] = []
    for frame in frames:
        if run and (not matches(frame) or frame.t - run[-1].t > TRACKING_GAP_S):
            if run[-1].t - run[0].t >= min_s:
                yield run
            run = []
        if matches(frame):
            run.append(frame)
    if run and run[-1].t - run[0].t >= min_s:
        yield run


@dataclass
class Session:
    session_id: str
    started_at: float  # wall-clock seconds (server-side)
    # Scenario id picked at /session/start — propagates to SessionBundle.scenario so
    # the coach loads the matching rubric (presentation/interview/vocal/...).
    scenario: str = "presentation"
    focus_goals: List[str] = field(default_factory=list)
    vision_frames: List[VisionFrame] = field(default_factory=list)
    stt_segments: List[SttSegment] = field(default_factory=list)
    prosody_frames: List[ProsodyFrame] = field(default_factory=list)

    @property
    def duration_s(self) -> float:
        if not self.vision_frames and not self.stt_segments:
            return 0.0
        ends = []
        if self.vision_frames:
            ends.append(self.vision_frames[-1].t)
        if self.stt_segments:
            ends.append(self.stt_segments[-1].t_end)
        return max(ends) if ends else 0.0
