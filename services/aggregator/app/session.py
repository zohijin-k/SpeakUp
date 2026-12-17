from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

from packages.schema import VisionFrame, SttSegment, ProsodyFrame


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
