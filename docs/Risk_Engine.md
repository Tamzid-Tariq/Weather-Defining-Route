# Risk Engine

> **Status:** Proposed baseline for human approval; decision status is tracked in `../DECISIONS.md`.
> This document is the single source of truth for risk classification, route summaries, eligibility, and recommendation. It supports the 40 % evaluation category covering routes, weather, risk and recommendation.
> The source threshold table in §4.1 preserves the assignment; §4.2 and §5 formalize its implementation.

## 1. Invariants (must always hold)

| ID | Invariant |
|---|---|
| RE-INV-01 | Thresholds are defined in exactly one backend module (`apps/risk/rules.py`) and carry a `RULES_VERSION`. The frontend never re-implements them. |
| RE-INV-02 | Missing or invalid weather is **never** classified `low`, never contributes to Low miles, and is never displayed as safe (NFR-10). |
| RE-INV-03 | A route containing any `no_travel` checkpoint is **never** recommended. |
| RE-INV-04 | Load rules can only **raise** a wind classification, never lower it. |
| RE-INV-05 | The risk engine is pure: no network, clock, randomness, or Django imports. Same input → same output. |
| RE-INV-06 | Changing any threshold, rule, boundary convention, or ranking criterion requires human approval, a `DECISIONS.md` entry, a `RULES_VERSION` bump, and updated tests. |

## 2. Risk levels

| Level | Code | Score | Meaning |
|---|---|---|---|
| Low | `low` | 0 | |
| Moderate | `moderate` | 1 | |
| High | `high` | 2 | |
| Severe | `severe` | 3 | |
| No Travel | `no_travel` | 4 | Route is ineligible |
| Unknown | `unknown` | — (null) | Weather missing/incomplete; **not** on the ordinal scale |

Ordering for "max": `low < moderate < high < severe < no_travel`. Use an explicit score comparator or ordered enum, never lexicographic string comparison. `unknown` is handled separately (§7).

## 3. Weather inputs and units

Per checkpoint the engine receives a `WeatherSample` with three nullable numbers:

| Field | Unit | Open-Meteo mapping (**OD-02**) |
|---|---|---|
| `wind_mph` | mph | `wind_speed_10m` with `wind_speed_unit=mph` (sustained, 10 m) |
| `rain_in_hr` | inches/hour | `rain + showers` (both required; hourly liquid amounts in the preceding hour); convert reported units to inches |
| `snow_in_hr` | inches/hour | `snowfall` (snow depth, not water equivalent); convert the reported unit to inches, e.g. cm / 2.54 if reported in cm |



FT-2 must confirm variable availability, non-overlapping rain/showers semantics, actual response units and timestamps. Do not infer snowfall units from the precipitation setting. Normalize once in the adapter; if required values or units cannot be verified, mark the affected field missing.

A value is **invalid** (treated as missing) if it is `null`, nonnumeric, boolean, `NaN`, infinite, or negative.

## 4. Threshold tables

### 4.1 Source table (verbatim)

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | <25 | 25–34 | 35–44 | 45–54 | ≥55 |
| Rain (in/hr) | <0.10 | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | >1.00 |
| Snow (in/hr) | <0.5 | 0.5–1.0 | 1.0–2.0 | 2.0–3.0 | >3.0 |

### 4.2 Boundary convention (**OD-01**)

The source table's ranges touch (e.g., rain `0.25` appears in both Moderate and High) and wind leaves gaps for non-integers (e.g., 54.5 mph). Proposed rule — **lower bound inclusive, upper bound exclusive**, except the No Travel boundary for rain and snow, which is *strictly greater than* as written:

| Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
|---|---|---|---|
| Low | `< 25` | `< 0.10` | `< 0.5` |
| Moderate | `[25, 35)` | `[0.10, 0.25)` | `[0.5, 1.0)` |
| High | `[35, 45)` | `[0.25, 0.50)` | `[1.0, 2.0)` |
| Severe | `[45, 55)` | `[0.50, 1.00]` | `[2.0, 3.0]` |
| No Travel | `≥ 55` | `> 1.00` | `> 3.0` |

Consequences: wind 54.9 → Severe; rain exactly 1.00 → Severe; rain exactly 0.25 → High; snow exactly 3.0 → Severe. Values are compared as provided (no extra rounding in the engine). Exact boundaries are covered by the test matrix in §14.

## 5. Load rules

`load_weight_lb` is the cargo weight entered by the user. Comparisons are **strictly greater than** as written.

| ID | Condition | Effect |
|---|---|---|
| LR-1 | wind ≥ 55 | `no_travel` for any load (already the base classification) |
| LR-2 | 45 ≤ wind < 55 **and** load > 30,000 lb | `no_travel` |
| LR-3 | 35 ≤ wind < 45 **and** load > 40,000 lb | at least `severe` |

**OD-04 — Scope and aggregation.**
- Load rules apply to **wind only** (the assignment defines them only for wind).
- `effective_wind_level = max(base_wind_level, load_override)` (RE-INV-04).
- Checkpoint level = `max(effective_wind_level, rain_level, snow_level)`; there is no cumulative "combination" escalation (e.g., wind + rain) because none is specified.
- Checkpoint `drivers` lists hazard names whose effective level equals the known maximum (`min_level`, including incomplete samples). Report the applicable load rule separately as `load_rule_id` (LR-1 is reported even though the base level is already No Travel).

## 6. Checkpoint classification

```python
def classify_checkpoint(w: WeatherSample | None, load_lb: int) -> CheckpointRisk:
    wind  = valid(w.wind_mph)  if w else None
    rain  = valid(w.rain_in_hr) if w else None
    snow  = valid(w.snow_in_hr) if w else None

    levels = {}
    rule = None
    if wind is not None:
        base = classify_wind(wind)
        levels["wind"], rule = apply_load_rules(wind, base, load_lb)   # (level, "LR-1"|"LR-2"|"LR-3"|None)
    if rain is not None: levels["rain"] = classify_rain(rain)
    if snow is not None: levels["snow"] = classify_snow(snow)

    known_max = max(levels.values(), key=risk_score, default=None)      # "min_level": lower bound on true risk

    if len(levels) == 3:
        return CheckpointRisk(level=known_max, data_status="ok", min_level=known_max, ...)
    if known_max == NO_TRAVEL:                          # more data cannot lower it
        return CheckpointRisk(level=NO_TRAVEL, data_status="incomplete", min_level=NO_TRAVEL, ...)
    status = "missing" if not levels else "incomplete"
    return CheckpointRisk(level=UNKNOWN, data_status=status, min_level=known_max, ...)
```

Public pure functions (names are part of the contract for tests):
`classify_wind`, `classify_rain`, `classify_snow`, `apply_load_rules`, `classify_checkpoint`, `attribute_zones`, `summarize_route`, `rank_routes`.

## 7. Missing and incomplete weather (NFR-10, FR-18)

| Situation | `data_status` | `level` | `min_level` | Counted as |
|---|---|---|---|---|
| All three values valid | `ok` | computed | = level | Known miles |
| ≥1 value missing, known values already imply `no_travel` | `incomplete` | `no_travel` | `no_travel` | No Travel miles; route ineligible |
| ≥1 value missing, otherwise | `incomplete` | `unknown` | max of known (or null) | Unknown miles |
| No weather at all for that checkpoint | `missing` | `unknown` | null | Unknown miles |

Per-variable `missing_reasons` entries are null or ∈ `PROVIDER_ERROR`, `QUOTA_EXHAUSTED`, `BEYOND_FORECAST_HORIZON`, `INVALID_VALUE`, `NOT_RETURNED`.

Unknown checkpoints are excluded from the average-risk calculation and from every per-level mile bucket except `unknown`. They are always shown to the user as "No data".

**OD-07 — Insufficient-data policy.** Recommendation requires every ETA checkpoint to have `data_status="ok"` and no No Travel checkpoint. Any incomplete or missing checkpoint excludes the route. Known-risk coverage (including conclusively No Travel zones) remains informational; it is not an eligibility threshold. Incomplete routes remain visible, and an average over known miles must be labeled partial. No substitution of zero for missing data.

## 8. Aligning weather to the truck's arrival time (FR-07, FR-08)

- Each checkpoint has an ETA (UTC). Wind uses the nearest hourly instantaneous sample (ties round up); rain and snow use the accumulation interval containing the ETA. For a preceding-hour accumulation labeled `t`, use the interval `[t - 1h, t)`; thus an ETA of 10:00 or 10:20 uses precipitation labeled 11:00. No interpolation.
- Compute the required timestamp for each variable first, then look it up exactly; never clamp to the first/last available hour or choose a distant available sample. Missing timestamps outside coverage use `BEYOND_FORECAST_HORIZON`; holes within coverage use `NOT_RETURNED`.

**OD-03 — Time alignment.** This policy assumes FT-2 confirms the stated timestamp semantics. Return the selected timestamps in the API; hourly accumulations are proxies for hourly intensity, not instantaneous measurements. The required fetch window starts at the UTC floor of departure and ends at the UTC floor of the later of the latest route arrival and departure + 48 h, plus one hour (inclusive); respect provider forecast availability.

## 9. Distance attribution (FR-11)

Checkpoints sit at route distances `d₀=0 < d₁ < … < dₙ₋₁=D` (miles). Each checkpoint represents the stretch of road closest to it:

```
b₀ = 0,   bᵢ = (dᵢ₋₁ + dᵢ) / 2  for 1 ≤ i ≤ n−1,   bₙ = D
zone_miles(i) = bᵢ₊₁ − bᵢ            (Σ zone_miles = D)
```

Example, `D = 100`, interval 25 → checkpoints at 0, 25, 50, 75, 100; boundaries 0, 12.5, 37.5, 62.5, 87.5, 100; zones 12.5, 25, 25, 25, 12.5.

**OD-05 — Attribution method.** Centered zones are proposed over "each checkpoint owns the miles ahead of it" because the origin/destination are measured points and error is balanced. Use the identical centered-zone boundaries for the route map and summaries. Positive distances and strictly increasing checkpoint offsets are required; reject degenerate routes.

## 10. Route summary metrics

For each route (`summarize_route`):

| Metric | Definition |
|---|---|
| `risk_miles.{low,moderate,high,severe,no_travel,unknown}` | Σ `zone_miles` of checkpoints at that level |
| `average_risk_score` | `Σ(score × zone_miles) / Σ(zone_miles over known checkpoints)`; `null` if no known checkpoints |
| `max_risk_level` | Highest non-Unknown checkpoint classification (`null` if none); not a bound on unobserved weather |
| `data_coverage_ratio` | known miles ÷ D |
| `duration_seconds`, `distance_miles` | From routing provider, normalized once to canonical seconds and meters; serialize miles |
| `arrival_time` | Last checkpoint ETA |

Worked example (zones 12.5 / 25 / 25 / 25 / 12.5 with levels Low / Moderate / High / Low / Severe): risk miles = Low 37.5, Moderate 25, High 25, Severe 12.5; average = (0·12.5 + 1·25 + 2·25 + 0·25 + 3·12.5) / 100 = **1.125**.

## 11. Eligibility

A route is **ineligible** when any of:

| Reason code | Condition |
|---|---|
| `NO_TRAVEL_CONDITION` | ≥1 checkpoint with `level = no_travel` (RE-INV-03). Reason includes first checkpoint index, ETA, driver. |
| `INSUFFICIENT_WEATHER_DATA` | At least one ETA checkpoint has `data_status != "ok"` (OD-07) |

Both reasons may apply to one route. Forecast-slider data gaps do not affect ETA-based eligibility. Ineligible routes are still shown (map, table, details) but are never recommended and have `rank = null`.

## 12. Ranking and recommendation (FR-12)

Among eligible routes, sort ascending by this tuple (strict lexicographic order, per the assignment's "Prefer 1…4"):

1. `severe_miles`
2. `high_miles`
3. `average_risk_score`
4. `duration_seconds`

Tie-breakers: shorter distance, then immutable unique `provider_index` assigned from the original provider order (deterministic even if input is shuffled).

**OD-06 — Strictness and precision.**
- The assignment says "balancing weather risk and travel time" but defines a strict preference order; strict lexicographic order is implemented. Consequence: a route that is much slower but has 0.1 fewer Severe miles wins. A tolerance band (e.g., treat differences < 1 mile as ties) is *not* applied unless approved.
- Rank using canonical internal distances (meters), full-precision average risk and duration in seconds. Do not round for ranking. Use deterministic distance arithmetic (e.g. Decimal from canonical numeric inputs; compare weighted risk fractions by cross multiplication if necessary); round only for display. `deciding_criterion` uses the same comparison keys, not rounded UI values.
- `average_risk_score` uses the 0–4 scale in §2 (Low=0).

### Output

| `status` | When |
|---|---|
| `recommended` | ≥1 eligible route; `route_id` is rank 1 |
| `insufficient_data` | No eligible route and ≥1 route was ineligible *only* because of `INSUFFICIENT_WEATHER_DATA` (cannot be ruled safe or unsafe) |
| `no_eligible_route` | Nonempty route set, no eligible route and every route has a `NO_TRAVEL_CONDITION` |
| `no_routes` | Provider returns zero usable routes as a valid no-route result |

`recommended` also carries `deciding_criterion` ∈ `only_eligible_route | severe_miles | high_miles | average_risk | duration | tie_break`, with recommended and runner-up values for the first differing assignment criterion. `comparison` is null for only eligible route or exact assignment-criterion tie; see API_Contract §3.

### Worked example (isolated four-route ranking test, not an API response)

| Route | Eligible | Severe mi | High mi | Avg score | Duration |
|---|---|---|---|---|---|
| A | yes | 0.0 | 20.0 | 0.85 | 8 h 10 m |
| B | yes | 0.0 | 12.5 | 1.10 | 9 h 05 m |
| C | yes | 5.0 | 0.0 | 0.40 | 7 h 30 m |
| D | **no** — `no_travel` at checkpoint 14 | 0.0 | 0.0 | 0.20 | 7 h 00 m |

Result: **B** recommended. C loses at criterion 1; A and B tie at criterion 1 and B wins at criterion 2 (`deciding_criterion = high_miles`, 12.5 vs 20.0) even though it is 55 minutes slower. D is excluded despite being fastest.

## 13. Hourly corridor grid (FR-16, FR-17)

For the separate spatial corridor grid defined in `Architecture.md` §8, classify each cell center at each forecast offset `h = 0…48` (whole hours) using `departure_time + h`, the time alignment in §8 and the **same** `classify_checkpoint` function and load rules. This is a *snapshot of the corridor at one clock time*, independent of truck ETA. Return `unknown` for unavailable cells. The ETA-based classification (§6–§12) is the **trip view** and remains the sole source of truth for risk-distance and recommendation.

**OD-11 — Slider reference.** Offset 0 = selected departure time; `heatmap.reference_time` makes this explicit. The slider has 49 whole-hour positions and never re-ranks routes.

## 14. Required test vectors

Implement as parametrized tests (see `Testing_Standards.md`).

**Wind (load = 10,000):** 0→Low · 24.9→Low · 25→Moderate · 34.9→Moderate · 35→High · 44.9→High · 45→Severe · 54.9→Severe · 55→No Travel · 80→No Travel
**Rain:** 0→Low · 0.099→Low · 0.10→Moderate · 0.249→Moderate · 0.25→High · 0.499→High · 0.50→Severe · 1.00→Severe · 1.001→No Travel
**Snow:** 0.49→Low · 0.5→Moderate · 0.99→Moderate · 1.0→High · 1.99→High · 2.0→Severe · 3.0→Severe · 3.01→No Travel

**Load rules:**

| Wind | Load (lb) | Expected | Rule |
|---|---|---|---|
| 40 | 40,000 | High | none (not >40,000) |
| 40 | 40,001 | Severe | LR-3 |
| 34.9 | 80,000 | Moderate | none |
| 44.9 | 45,000 | Severe | LR-3 |
| 50 | 30,000 | Severe | none (not >30,000) |
| 50 | 30,001 | No Travel | LR-2 |
| 45 | 35,000 | No Travel | LR-2 |
| 54.9 | 10,000 | Severe | none |
| 55 | 1 | No Travel | LR-1 |
| 20 | 80,000 | Low | none |

**Checkpoint combinations / missing data (load 42,000 unless noted):**

| Wind | Rain | Snow | Expected level | data_status |
|---|---|---|---|---|
| 40 | 0 | 0 | Severe (LR-3) | ok |
| 20 | 0.6 | 0.2 | Severe (rain) | ok |
| 30 | 0.05 | 0.4 | Moderate | ok |
| 10 | 0.30 | null | Unknown (min_level High) | incomplete |
| 56 | null | null | No Travel | incomplete |
| null | null | null | Unknown | missing |
| NaN | 0 | 0 | Unknown | incomplete |
| −1 | 0 | 0 | Unknown | incomplete |

**Property tests:** for complete valid weather, raising any hazard or load never lowers ordinal risk. Removing a required value yields Unknown or preserves conclusively No Travel, never Low. `Σ zone_miles == D`; ranking is invariant to input order when immutable provider indices are preserved. Test partial coverage (including 80% and 99%), zero routes, known No Travel with incomplete data, exact threshold ties, near-equal ranking keys, partial last intervals and distinct forecast timestamp semantics.

## 15. Decision references (approval tracked in DECISIONS.md)

| ID | Decision | Proposal |
|---|---|---|
| OD-01 | Threshold boundary convention | Lower inclusive; rain/snow No Travel strictly `>` |
| OD-02 | Weather variable mapping | Sustained wind, rain+showers, snowfall |
| OD-03 | Time alignment | Nearest wind; containing precipitation interval; FT-2 |
| OD-04 | Load-rule scope/aggregation | Wind only; level = max across conditions |
| OD-05 | Distance attribution | Centered zones |
| OD-06 | Ranking strictness/precision | Strict lexicographic; display-only rounding |
| OD-07 | Insufficient-data policy | Complete ETA weather required |
| OD-11 | Slider time reference | Hours from selected departure |
