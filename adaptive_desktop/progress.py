"""Track observable task progress independently of model inference."""
from dataclasses import dataclass
from enum import Enum


class Progress(str, Enum):
    UNKNOWN = "unknown"
    ADVANCED = "advanced"
    REGRESSED = "regressed"
    NO_CHANGE = "no_change"
    REVISITED = "revisited"
    CHANGED = "changed"


@dataclass(frozen=True)
class Observation:
    state: tuple
    remaining: int | None = None


class ProgressTracker:
    def __init__(self):
        self.previous: Observation | None = None
        self.visited: set[tuple] = set()
        self.attempted: set[tuple] = set()

    def observe(self, observation: Observation) -> Progress:
        previous = self.previous
        self.previous = observation
        revisited = observation.state in self.visited
        self.visited.add(observation.state)
        if previous is None:
            return Progress.UNKNOWN
        if previous.remaining is not None and observation.remaining is not None:
            if observation.remaining < previous.remaining:
                return Progress.ADVANCED
            if observation.remaining > previous.remaining:
                return Progress.REGRESSED
        if observation.state == previous.state:
            return Progress.NO_CHANGE
        if revisited:
            return Progress.REVISITED
        return Progress.CHANGED

    def record(self, action: tuple) -> None:
        if self.previous is not None:
            self.attempted.add((self.previous.state, action))

    def tried(self, action: tuple) -> bool:
        return self.previous is not None and (self.previous.state, action) in self.attempted
