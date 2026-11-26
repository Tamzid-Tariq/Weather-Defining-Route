"""Approved Risk_Engine.md thresholds: the single canonical threshold definition."""

from decimal import Decimal
from fractions import Fraction

from apps.geo.geometry import finite_number
from apps.risk.models import SCORES, CheckpointRisk, Level

RULES_VERSION = "1.0.0"
ORDINAL = tuple(SCORES)
# Each boundary states whether equality enters the higher category.
BOUNDARIES = {
    "wind": ((25, True), (35, True), (45, True), (55, True)),
    "rain": ((0.10, True), (0.25, True), (0.50, True), (1.00, False)),
    "snow": ((0.5, True), (1.0, True), (2.0, True), (3.0, False)),
}
LOAD_RULES = (
    {
        "id": "LR-1",
        "wind_min_mph": 55,
        "wind_max_mph": None,
        "load_gt_lb": None,
        "result": "no_travel",
    },
    {
        "id": "LR-2",
        "wind_min_mph": 45,
        "wind_max_mph": 55,
        "load_gt_lb": 30000,
        "result": "no_travel",
    },
    {
        "id": "LR-3",
        "wind_min_mph": 35,
        "wind_max_mph": 45,
        "load_gt_lb": 40000,
        "result": "severe",
    },
)


def valid(value: object) -> bool:
    if isinstance(value, (Fraction, Decimal)):
        try:
            return finite_number(float(value)) and value >= 0
        except (OverflowError, ValueError):
            return False
    return finite_number(value) and value >= 0


def classify(value: object, hazard: str) -> Level | None:
    if not valid(value):
        return None
    value = Fraction(str(value))
    return ORDINAL[
        sum(
            value > Fraction(str(boundary))
            or (inclusive and value == Fraction(str(boundary)))
            for boundary, inclusive in BOUNDARIES[hazard]
        )
    ]


def classify_wind(value: object) -> Level | None:
    return classify(value, "wind")


def classify_rain(value: object) -> Level | None:
    return classify(value, "rain")


def classify_snow(value: object) -> Level | None:
    return classify(value, "snow")


def validate_load(load_lb: int) -> None:
    if type(load_lb) is not int or not 0 <= load_lb <= 100000:
        raise ValueError("Cargo must be a whole number from 0 to 100000 pounds.")


def apply_load_rules(
    wind: object, base: Level | None, load_lb: int
) -> tuple[Level | None, str | None]:
    validate_load(load_lb)
    if not valid(wind) or base is None:
        return None, None
    for rule in LOAD_RULES:
        if (
            wind >= rule["wind_min_mph"]
            and (rule["wind_max_mph"] is None or wind < rule["wind_max_mph"])
            and (rule["load_gt_lb"] is None or load_lb > rule["load_gt_lb"])
        ):
            return max(base, Level(rule["result"]), key=SCORES.__getitem__), rule["id"]
    return base, None


def classify_checkpoint(
    weather: dict[str, object] | None, load_lb: int
) -> CheckpointRisk:
    validate_load(load_lb)
    weather = weather or {}
    wind, rule = apply_load_rules(
        weather.get("wind_mph"), classify_wind(weather.get("wind_mph")), load_lb
    )
    levels = {
        name: level
        for name, level in (
            ("wind", wind),
            ("rain", classify_rain(weather.get("rain_in_hr"))),
            ("snow", classify_snow(weather.get("snow_in_hr"))),
        )
        if level is not None
    }
    known_max = max(levels.values(), key=SCORES.__getitem__, default=None)
    status = "ok" if len(levels) == 3 else ("incomplete" if levels else "missing")
    level = (
        known_max if status == "ok" or known_max == Level.NO_TRAVEL else Level.UNKNOWN
    )
    return CheckpointRisk(
        level,
        status,
        known_max,
        tuple(name for name, result in levels.items() if result == known_max),
        rule,
    )


def rules_metadata() -> dict:
    thresholds = {}
    for hazard, boundaries in BOUNDARIES.items():
        thresholds[hazard] = [
            {
                "level": level.value,
                "min": boundaries[index - 1][0] if index else None,
                "max": boundaries[index][0] if index < 4 else None,
                "min_inclusive": boundaries[index - 1][1] if index else False,
                "max_inclusive": not boundaries[index][1] if index < 4 else False,
            }
            for index, level in enumerate(ORDINAL)
        ]
    return {
        "rules_version": RULES_VERSION,
        "levels": [
            {
                "code": level.value,
                "score": SCORES.get(level),
                "label": "No Travel"
                if level == Level.NO_TRAVEL
                else ("No data" if level == Level.UNKNOWN else level.value.title()),
            }
            for level in Level
        ],
        "thresholds": thresholds,
        "load_rules": [dict(rule) for rule in LOAD_RULES],
        "units": {"wind": "mph", "rain": "in/hr", "snow": "in/hr", "load": "lb"},
    }
