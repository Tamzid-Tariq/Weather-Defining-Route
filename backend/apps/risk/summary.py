"""Canonical meter arithmetic stays exact for ranking; float conversion is for JSON."""

from dataclasses import dataclass
from fractions import Fraction

from apps.geo.geometry import METERS_PER_MILE, finite_number
from apps.risk.models import SCORES, CheckpointRisk, Level


def canonical(value: float) -> Fraction:
    if not finite_number(value):
        raise ValueError("Distance must be finite.")
    return Fraction(str(value))


def attribute_zones(offsets_m: tuple[float, ...]) -> tuple[Fraction, ...]:
    points = tuple(canonical(n) for n in offsets_m)
    if (
        len(points) < 2
        or points[0] != 0
        or any(b <= a for a, b in zip(points, points[1:], strict=False))
    ):
        raise ValueError("Checkpoints must start at zero and strictly increase.")
    boundaries = (
        (Fraction(0),)
        + tuple((a + b) / 2 for a, b in zip(points, points[1:], strict=False))
        + (points[-1],)
    )
    return tuple(b - a for a, b in zip(boundaries, boundaries[1:], strict=False))


@dataclass(frozen=True)
class Summary:
    risk_m: dict[Level, Fraction]
    weighted_score_m: Fraction
    known_m: Fraction
    total_m: Fraction
    max_risk_level: Level | None

    @property
    def average(self) -> Fraction | None:
        return self.weighted_score_m / self.known_m if self.known_m else None

    def as_dict(self) -> dict:
        mile = Fraction(str(METERS_PER_MILE))
        return {
            "risk_miles": {
                level.value: float(meters / mile)
                for level, meters in self.risk_m.items()
            },
            "average_risk_score": float(self.average)
            if self.average is not None
            else None,
            "max_risk_level": self.max_risk_level.value
            if self.max_risk_level
            else None,
            "data_coverage_ratio": float(self.known_m / self.total_m),
        }


def summarize_route(
    offsets_m: tuple[float, ...], risks: tuple[CheckpointRisk, ...]
) -> Summary:
    zones = attribute_zones(offsets_m)
    if len(risks) != len(zones):
        raise ValueError("Every checkpoint must have a risk result.")
    buckets = dict.fromkeys(Level, Fraction(0))
    weighted = Fraction(0)
    known_levels = []
    for length, risk in zip(zones, risks, strict=True):
        buckets[risk.level] += length
        if risk.level != Level.UNKNOWN:
            weighted += length * SCORES[risk.level]
            known_levels.append(risk.level)
    total = canonical(offsets_m[-1])
    return Summary(
        buckets,
        weighted,
        total - buckets[Level.UNKNOWN],
        total,
        max(known_levels, key=SCORES.__getitem__) if known_levels else None,
    )


@dataclass(frozen=True)
class RankedRoute:
    id: str
    provider_index: int
    duration_s: int
    summary: Summary
    risks: tuple[CheckpointRisk, ...]

    def reasons(self) -> list[dict]:
        reasons = []
        for code, predicate in [
            ("NO_TRAVEL_CONDITION", lambda r: r.level == Level.NO_TRAVEL),
            (
                "INSUFFICIENT_WEATHER_DATA",
                lambda r: r.data_status != "ok" or r.level == Level.UNKNOWN,
            ),
        ]:
            first = next(
                (i for i, risk in enumerate(self.risks) if predicate(risk)), None
            )
            if first is not None:
                reasons.append({"code": code, "checkpoint_index": first})
        return reasons

    def key(self) -> tuple:
        return (
            self.summary.risk_m[Level.SEVERE],
            self.summary.risk_m[Level.HIGH],
            self.summary.average,
            self.duration_s,
            self.summary.total_m,
            self.provider_index,
        )


def rank_routes(routes: tuple[RankedRoute, ...]) -> tuple[dict, dict[str, int]]:
    if len({r.id for r in routes}) != len(routes) or len(
        {r.provider_index for r in routes}
    ) != len(routes):
        raise ValueError("Route identity and provider order must be unique.")
    eligible = sorted((r for r in routes if not r.reasons()), key=RankedRoute.key)
    ranks = {r.id: i + 1 for i, r in enumerate(eligible)}
    recommendation = {
        "status": "recommended",
        "route_id": None,
        "deciding_criterion": None,
        "comparison": None,
    }
    if not eligible:
        recommendation["status"] = (
            "no_routes"
            if not routes
            else (
                "insufficient_data"
                if any(
                    all(
                        reason["code"] != "NO_TRAVEL_CONDITION"
                        for reason in r.reasons()
                    )
                    for r in routes
                )
                else "no_eligible_route"
            )
        )
        return recommendation, ranks
    best = eligible[0]
    recommendation["route_id"] = best.id
    criterion = "only_eligible_route" if len(eligible) == 1 else "tie_break"
    if len(eligible) > 1:
        runner = eligible[1]
        for index, name in enumerate(
            ("severe_miles", "high_miles", "average_risk", "duration")
        ):
            a, b = best.key()[index], runner.key()[index]
            if a != b:
                criterion = name
                divisor = Fraction(str(METERS_PER_MILE)) if index < 2 else 1
                recommendation["comparison"] = {
                    "runner_up_route_id": runner.id,
                    "recommended_value": float(a / divisor),
                    "runner_up_value": float(b / divisor),
                }
                break
    recommendation["deciding_criterion"] = criterion
    return recommendation, ranks
