from dataclasses import dataclass
from enum import StrEnum


class Level(StrEnum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    SEVERE = "severe"
    NO_TRAVEL = "no_travel"
    UNKNOWN = "unknown"


SCORES = {level: score for score, level in enumerate(Level) if level != Level.UNKNOWN}


@dataclass(frozen=True)
class CheckpointRisk:
    level: Level
    data_status: str
    min_level: Level | None
    drivers: tuple[str, ...] = ()
    load_rule_id: str | None = None

    def as_dict(self) -> dict:
        return {
            "level": self.level.value,
            "score": SCORES.get(self.level),
            "data_status": self.data_status,
            "min_level": self.min_level.value if self.min_level else None,
            "drivers": list(self.drivers),
            "load_rule_id": self.load_rule_id,
        }
