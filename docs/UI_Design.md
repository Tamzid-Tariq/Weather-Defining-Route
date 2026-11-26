# UI Design

Status: proposed revision for owner approval. Specification for the single-page interface. It covers FR-01…04 (input), FR-13…17 (display), FR-18 and NFR-10 (data gaps), NFR-03, NFR-04, and NFR-11 (responsive, smooth, professional).

Related: `API_Contract.md` (data shapes), `Architecture.md` §7–8 (state, slider), `Risk_Engine.md` (semantics).

## 1. Principles

1. **Correctness over decoration.** Weather values, risk codes and rankings come from the API. Presentation colors and labels map those codes to the shared visual system. The UI never classifies weather or ranks routes.

2. **Unknown is never safe.** Unknown risk is gray, labelled "No data", and never green or Low (NFR-10); road zones use dashed lines and area cells use neutral fill with a distinct outline. Incomplete data with a conclusive No Travel result retains No Travel styling and an incomplete-data notice.

3. **Never color alone.** Every risk level has a color, an icon, and a text label.

4. **Explain the recommendation.** The user should see **why** a route won in one sentence.

5. **Smooth.** The slider and map interactions stay responsive; no network on slider movement (NFR-04, NFR-05).

6. **Light theme only, unit-fixed.** Miles, mph, in/hr, lb.

## 2. Primary flow

1. Enter origin and destination (autocomplete), departure date/time, load weight, checkpoint interval.

2. Press **Analyze routes**.

3. Read the recommendation banner and the comparison of up to three routes.

4. Select a route to inspect its checkpoints on the map and in the list.

5. Switch the map to **Forecast heatmap** and drag the 0–48 h slider.

## 3. Layout (NFR-03)

| Viewport | Layout |
|---|---|
| Desktop ≥ 1024 px | Two columns: left panel 400–440 px (form, results; scrolls independently), map fills the rest. Heatmap slider docks at the bottom of the map |
| Tablet 640–1023 px | Same as desktop with a 340–380 px panel; the panel can collapse to a thin bar |
| Mobile < 640 px | Map on top; a **bottom sheet** with three snap points (peek / half / full) holds form and results. Heatmap slider docks directly above the sheet. Touch targets ≥ 44 px |

Header: product name left, small "How risk is calculated" link right (opens the legend, §9). Footer: attribution (§12).

## 4. Planner form (FR-01…04)

| Field | Control | Behavior |
|---|---|---|
| Origin / Destination | Text input with autocomplete listbox | Debounce 300 ms, ≥ 3 chars, cancel in-flight, show "No matches" and error states. A selection is required: free text alone is invalid. Swap button between the two fields |
| Departure | Native `datetime-local` | Defaults to the next full hour; validate against current instant through now + 48h inclusive (OD-08). Show the chosen time zone and explicit UTC offset; submit ISO 8601 with offset or Z. Require valid explicit offset for ambiguous/nonexistent local times |
| Load weight | Numeric input + "lb" suffix | Integer, 0–100,000 (API_Contract §2; OD-18); thousands separators shown after blur |
| Checkpoint interval | Segmented control: 10 / 25 / 50 mi | Default 25. Helper text: "Smaller intervals give finer detail but take longer" |
| Submit | Primary button "Analyze routes" | Disabled while loading or invalid |

Validation is inline, on blur and on submit, with plain-language messages tied to the field (`aria-describedby`). Server `VALIDATION_ERROR` details map back to the same fields. Form values stay editable after results appear; changing them marks the results "Out of date — analyze again" rather than silently refetching.

## 5. Application states

| State | Display |
|---|---|
| Idle | Form plus a short hint card ("Enter a trip to compare three routes by weather risk") and an empty map |
| Loading | Button shows a spinner; results area shows skeleton cards. After 8 s add "Still working — long routes take longer" |
| Success | Recommendation banner, route cards, comparison, map layers |
| Success with warnings | Same as success plus a dismissible warning banner per `warnings[]` (§10) |
| `insufficient_data` / `no_eligible_route` | Banner replaces the recommendation (§6.1); routes remain visible |
| `no_routes` | Empty-results banner; no route overlays, checkpoint list or slider |
| Error (4xx/5xx) | Inline error card with the API message, a **Try again** button, and for `RATE_LIMITED` / quota errors the retry-after time when provided. Previous results stay visible, marked "Out of date" |

## 6. Results panel (FR-14, FR-15)

### 6.1 Recommendation banner

Built from `recommendation` only:

| Status / criterion | Text template |
|---|---|
| `recommended` + `only_eligible_route` | "Route {X} is the only eligible route: complete ETA weather data and no No Travel conditions." |
| `recommended` + `severe_miles` | "Route {X} has the fewest Severe-risk miles ({a} vs {b} mi on Route {Y})." |
| `recommended` + `high_miles` | "Route {X} has the fewest High-risk miles ({a} vs {b} mi on Route {Y})." |
| `recommended` + `average_risk` | "Route {X} has the lowest average risk ({a} vs {b})." |
| `recommended` + `duration` | "Route {X} has the shortest travel time among routes tied on the preceding risk criteria." |
| `recommended` + `tie_break` | "Routes tied on risk and time; Route {X} won the deterministic distance/provider-order tie-break." |
| `insufficient_data` | "No route meets the recommendation criteria. Incomplete ETA weather prevents assessment of at least one route." |
| `no_eligible_route` | "Every route has a No Travel condition. Consider postponing or changing departure time." |
| `no_routes` | "No routes were returned for this trip. Try different locations or departure time." |

Use `recommendation.comparison` only when present, showing sufficient precision to distinguish the values. For `tie_break` and `only_eligible_route` comparison is null; do not invent runner-up values. This is weather-based decision support, not a guarantee of safe or legally permitted travel.

If the recommended route is slower than another eligible route, append "{n} min slower than Route {Z}". The banner carries the route's identity chip (A/B/C), and a **Show on map** button.

### 6.2 Route cards (up to 3)

Each card shows: identity chip (A/B/C), status tag (**Recommended**, **Eligible**, **Not recommended: No Travel condition**, **Not recommended: incomplete weather data**), distance, duration, departure → arrival, and a **risk-miles bar** (stacked segments for Low / Moderate / High / Severe / No Travel / No data, each with its mile value on hover/focus and in a text list beneath). Selecting a card selects the route on the map. Ineligible routes show text mapped from `ineligibility_reasons[].code` and `checkpoint_index` (No Travel first); show both reasons if present. Do not expect a `message` field.

### 6.3 Comparison table

Columns: Route, Distance, Duration, Arrival, Severe mi, High mi, Avg risk, Max level, Data coverage, Status. Ranked rows first, ineligible after. On mobile the table scrolls horizontally inside its own container with a sticky first column. "No data" replaces `null` values; a dash is never used for a safe value. Averages with unknown miles are labelled partial. Coverage is informational and does not determine eligibility; every ETA checkpoint must have complete valid weather for a recommendation.

### 6.4 Checkpoint list

For the selected route: a list supporting the API cap of 1,000 checkpoints across all routes with columns Mile, ETA, Wind, Rain, Snow, Level badge. Selecting a row flies the map to that checkpoint and opens its popup. Missing values show "No data" with the relevant `missing_reasons` per variable in plain words. Rows with non-null `risk.load_rule_id` show a small tag ("Load rule LR-3"); `risk.drivers` contains hazard names only.

## 7. Map (FR-13, FR-14)

- MapLibre GL JS, lazy-loaded; fit-to-bounds on first result. Use a local mock style/fixtures in mock mode and automated tests. OpenFreeMap live style only after FT-4/FT-5 approval. Display provider mode visibly; never silently substitute mock data.

- **Route lines:** identity colors, distinct from risk colors: A blue `#2563EB`, B violet `#7C3AED`, C slate `#475569`. The selected route is 6 px with a white casing; others 3 px at 70 % opacity. Clicking any line selects its route. In Trip risk mode render `routes[].zones[].geometry` with `risk_level` as a distinct ETA-risk overlay; preserve route identity via casing/labels and selection. Do not recompute zone boundaries. All routes are visible; overlapping alternatives can be inspected by selection.

- **Origin/destination markers:** labelled pins. **Checkpoint markers:** circles colored by risk level with the level icon inside at zoom ≥ 7; below that, small dots. Markers for non-selected routes are hidden to reduce clutter.

- **Checkpoint popup:** checkpoint number and mile, ETA (local zone + UTC offset), wind / rain / snow values with units, level badge, `risk.drivers` and `risk.load_rule_id`, plus per-variable `missing_reasons` where applicable. Preserve conclusive No Travel even with incomplete data. Close on map click or Esc.

- **Legend** bottom-left (collapsible): level swatches with icons and "No data" (dashed gray).

- Controls: zoom, compass reset, fullscreen is not required.

- **Mode switch** (segmented control above the map): **Trip risk (at ETA)** | **Forecast heatmap**. Trip risk is the default and is the basis of the recommendation.

## 8. Heatmap and forecast slider (FR-16, FR-17)

**OD-12 — Visual form (aligned with OD-17 and OD-11).** Render a translucent spatial area grid over the corridor around the union of all returned routes. The backend defines the corridor, cell geometry, effective resolution and hourly classifications (`Architecture.md` §8; `API_Contract.md` §3 Heatmap). Do not use colored road segments or halos as a substitute for the forecast heatmap. No raster interpolation or density-based heatmap is required in v1.

- Build one GeoJSON Polygon feature per `heatmap.cells[i]`, using its `geometry` and stable `id`. Use a MapLibre fill layer below the route lines with stable feature IDs (e.g. `promoteId`). Use the risk code from `heatmap.risk_grid[h][i]` to style the cell; do not calculate weather risk on the frontend.
- The shared grid covers all returned routes, independent of route selection. The backend uses a 25-mile buffer, initial 25-mile cell width and coarsens until at most 200 cells remain (OD-17). Display the actual `buffer_miles` and `cell_width_miles` from the response. Label the overlay "Sampled weather-risk areas — approximate, not a continuous forecast".
- The slider is a native `<input type="range">` (min 0, max 48, step 1), full width at the bottom of the map. Readout: **+{h} h** · {weekday} {time} {UTC offset}, plus "Departure" at 0. Use `heatmap.reference_time + h hours` (absolute elapsed hours), formatted in the labelled display time zone. `offset_hours` contains 0…48; `risk_grid` has 49 rows in stable cell order.
- Beneath it, show the number of cells by risk code, including Unknown, for the selected hour. This is a presentation-only count of backend risk codes; do not display forecast risk miles or expect an `hourly_summary` field. Do not derive new risk classifications, route summaries or recommendations.
- Helper text: "Shows sampled conditions across the whole corridor at this time, not where the truck will be. Trip recommendations use weather at each checkpoint ETA."
- Dragging updates cell fill colors through `setFeatureState` in a single `requestAnimationFrame` batch using stable feature IDs and a fill-color expression. Only slider readout/summary state re-renders; no per-tick source reconstruction, `setData`, new analysis/weather request or reranking. Ordinary basemap navigation tile requests are unrelated to the slider.
- Keyboard: arrow keys ±1 h, PageUp/PageDown ±6 h, Home/End jump to 0/48. `aria-valuetext` reads the offset and timestamp with zone.
- Unknown cells use neutral gray fill and a distinguishable outline, with "No data" in the legend and accessible cell summary. Do not render unknown as transparent safe areas or interpolate across missing cells.
- Route identity lines remain visible above the grid. Switching back to **Trip risk** hides the grid and restores ETA-risk zones and checkpoint markers. Preserve slider position while switching modes; a new analysis resets to hour 0. The slider never changes the recommendation, route risk miles, checkpoint ETA weather or comparison table.
- If `heatmap` is null (no routes), hide/disable the slider and show the no-routes state. If the grid is present with all Unknown cells, retain the grid and slider with a clear no-data message. Partial grid data alone does not invalidate complete ETA weather or alter recommendation eligibility.

## 9. Risk visual system (NFR-11)

| Level | Color | Icon | Label | Line treatment |
|---|---|---|---|---|
| Low | `#16A34A` | check-circle | Low | solid |
| Moderate | `#EAB308` | info | Moderate | solid |
| High | `#F97316` | alert-triangle | High | solid |
| Severe | `#DC2626` | alert-octagon | Severe | solid, thicker |
| No Travel | `#3B0764` | ban | No Travel | solid with white center dash |
| Unknown | `#9CA3AF` | help-circle | No data | dashed |

Text on a colored badge must meet 4.5:1 contrast (use dark text on Low, Moderate, High and Unknown; verify all combinations). Risk colors are defined in one canonical metadata source (`domain/risk.ts`); expose derived theme tokens if needed. No component hard-codes duplicate values. Area fills use the same palette; Unknown has a distinct neutral outline. Validate contrast for every badge.

The **legend dialog** ("How risk is calculated") renders metadata from `GET /api/v1/risk-rules`: three threshold tables (wind, rain, snow), the three load rules, and the sentence "Missing weather is never treated as safe; a confirmed No Travel condition remains No Travel even with incomplete data."

## 10. Warning copy

| Warning code | User-facing text |
|---|---|
| `NO_ROUTES` | "No routes were returned for this trip." |
| `FEWER_ROUTES_THAN_REQUESTED` | "Only {n} route(s) available for this trip." |
| `WEATHER_PARTIAL` | "Some checkpoint or corridor weather is missing. Unknown areas are shown as No data; incomplete ETA weather prevents recommendation for affected routes." |
| `WEATHER_UNAVAILABLE` | "Weather could not be loaded for the affected analysis data. See the recommendation status and No data indicators." |
| `WEATHER_QUOTA_EXHAUSTED` | "The free weather quota is used up for now. Cached data is shown where available; try again later." |
| `GEOMETRY_DISTANCE_MISMATCH`, `ETA_APPROXIMATED` | "Distances or arrival times are approximate for this route." |

## 11. Visual design, responsiveness, performance

- **Typography:** system UI sans stack (no web-font request), base 16 px; tabular numerals for distances, times, and miles.

- **Spacing and shape:** 4 px grid, 8–12 px radii, subtle 1 px borders, one soft shadow level. Neutral gray surfaces, a single brand accent (blue-600) for primary actions and focus rings.

- **Components** (`components/`): Button, Badge (risk + status), Segmented, BottomSheet, Slider, Card, Banner, Skeleton. Inline SVG icons only.

- **Motion:** ≤ 200 ms transitions on panels and cards; none on the slider; disabled under `prefers-reduced-motion`.

- **Performance targets:** follow `Testing_Standards.md` §4: p95 < 100 ms from slider input to feature-state update completion with a 200-cell fixture, record environment and methodology, and inspect responsiveness. Initial JS ≤ 200 KB gzip excluding the lazy map chunk, FCP < 1.5 s, slider tick handling < 16 ms and ~60 fps pan/zoom are aspirational design goals, not additional pass/fail gates. No layout shift that obscures controls.

- Marker, segment and area-fill layers are native MapLibre layers (GeoJSON sources, `promoteId`), not DOM markers.

## 12. Attribution

A footer (and the map's own attribution control, always visible, never hidden) must show provider-appropriate attribution after FT-5. In mock mode show a visible mock label and appropriate fixture attribution. Proposed live wording:

"Map © OpenStreetMap contributors · Tiles by OpenFreeMap · Weather data by Open-Meteo.com · Routing and search by TomTom"

The exact wording is finalized after the terms review (FT-5).

## 13. Accessibility

- Semantic landmarks (`header`, `main`, `aside`), logical tab order, visible focus rings.

- Form labels, `aria-invalid`, and error text linked by `aria-describedby`. Autocomplete uses the combobox/listbox pattern.

- Analysis result changes are announced through an `aria-live="polite"` region ("Analysis complete: Route B recommended").

- After analysis, focus moves to the recommendation banner heading.

- Map content has a non-map equivalent: the comparison table and checkpoint list expose route/checkpoint values; a keyboard-accessible cell list or table provides cell location, selected hour and risk label for the forecast grid.

- Color is never the only signal (§9). The slider is keyboard and screen-reader operable.

## 14. Traceability

| Requirement | Section |
|---|---|
| FR-01…04 | §4 |
| FR-13 | §7 |
| FR-14 | §6.4, §7 |
| FR-15 | §6.1–6.3 |
| FR-16, FR-17 | §8 |
| FR-18, NFR-10 | §5, §6.2–6.4, §8, §9, §10 |
| NFR-03 | §3 |
| NFR-04, NFR-05 | §8, §11 |
| NFR-11 | §9, §11, §13 |

## 15. Decisions to confirm

| ID | Decision | Proposal |
|---|---|---|
| OD-12 | Heatmap visual form | Shared corridor area polygons, stable IDs, fill colors from `risk_grid`, no road-halo substitute (§8; OD-17). |