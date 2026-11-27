# UI Design

Status: three-view redesign approved by the owner on 2026-11-27. Specification for the single-page interface. It covers FR-01…04 (input), FR-13…17 (display), FR-18 and NFR-10 (data gaps), NFR-03, NFR-04, and NFR-11 (responsive, smooth, professional).

Related: `API_Contract.md` (data shapes), `Architecture.md` §7–8 (state, slider), `Risk_Engine.md` (semantics).

## 1. Principles

1. **Correctness over decoration.** Weather values, risk codes and rankings come from the API. Presentation colors and labels map those codes to the shared visual system. The UI never classifies weather or ranks routes.

2. **Unknown is never safe.** Unknown risk is gray, labelled "No data", and never green or Low (NFR-10); road zones use dashed lines and area cells use neutral fill with a distinct outline. Incomplete data with a conclusive No Travel result retains No Travel styling and an incomplete-data notice.

3. **Never color alone.** Every risk level has a color, an icon, and a text label.

4. **Explain the recommendation.** The user should see **why** a route won in one sentence.

5. **Smooth.** The slider and map interactions stay responsive; no network on slider movement (NFR-04, NFR-05).

6. **Light theme only, unit-fixed.** Miles, mph, in/hr, lb.

## 2. Primary flow

The app has three client-side views: Landing (`#landing`), Planner (`#plan`), Results (`#results`). Empty/unknown hashes resolve to Landing. These hashes contain no coordinates, cargo, credentials or trip payload. Use native hash/history behavior; add no router dependency.

1. **Landing:** one hero viewport and at most two short supporting sections. Proposed headline: “Choose a truck route with the weather ahead in view.” Subline: “Compare up to three routes using the forecast at the time you will actually reach each checkpoint, adjusted for your load.” This avoids claiming a guarantee of safety. Primary action: **Plan a trip**. Secondary action: **How it works**, scrolling to its section; scrolling is instant when reduced motion is requested.
2. **Planner:** five input screens, followed by an unnumbered Review screen: Origin → Destination → Departure date/time → Cargo weight → Checkpoint interval → Review. Only one input field group is displayed at a time. Departure date/time and any required offset selector comprise one group. Previously entered answers stay in memory while moving between screens.
3. **Analyze:** revalidate all five answers against the current instant, then enter Results with **Analyzing routes…**, an honest indeterminate indicator and the map surface. Never animate a fabricated analysis percentage. No second provider call is caused by navigation.
4. **Results:** map fills the workspace. The wizard and input form are absent. A trip gist pill, route-choice chips, risk legend, warnings and a mode switch remain visible. Full comparison/checkpoint content is available through **Details**.
5. **Edit / Back:** the gist's Back and Edit actions return to Planner's Review with all values preserved. Review rows jump directly to their input screen; after a valid edit, Continue returns to Review. Only actual value changes mark previous results **Out of date — analyze again**. Opening Review alone does not invalidate an unchanged result. Browser Back/Forward supports view changes without duplicate history entries; internal wizard steps use the wizard's Back button.
6. Form state, result snapshot and result-version tracking outlive view components. A results gist describes the analyzed request snapshot, not an edited draft. Navigating away during a request aborts client handling and prevents a late response/error from attaching to another draft. Server deadlines/quotas remain unchanged. No persistence or new retrieval endpoint is added: loading `#results` after a fresh reload without an in-memory result/request safely redirects to Planner, with a plain prompt to analyze.

Landing visuals: custom inline SVG route lines with synthetic colored risk segments, visibly labelled **Illustration — not live data**. No fabricated result values. Three How-it-works cards (Enter trip, Compare routes, Explore the forecast) have pointer, touch and keyboard equivalents. A second short section contains the risk-level strip with descriptions derived from `GET /api/v1/risk-rules`, including units and interval inclusivity. Do not duplicate thresholds. Loading/error/retry states must not invent rule descriptions or block access to the planner. Decorative illustration colors remain the existing data palette.

Omit the optional example-trip shortcut initially; this avoids introducing hard-coded geocoded selections or unrequested live geocoding. It can be added only as a separate approved prefill behavior, never an automatic analysis.

Retain the existing route-only preview as a secondary Review action, clearly labelled **Preview routes & ETAs — no weather assessment**. It uses the existing endpoint, shows no weather recommendation, and does not imply analysis success. Preserve Swap origin/destination as a Review action with existing validation.

## 3. Layout

Shared header is 56 px, with product identity and **How risk is calculated**. Chrome is light slate/ink. Attribution is one linked footer line plus MapLibre's visible attribution control. The assessment disclaimer appears once per view: full text in the Landing footer; one accessible information popover on Planner/Results, not repeated in banners, tables or cards. Attribution remains present on every view.

| View | Desktop ≥1024 px | Tablet 640–1023 px | Mobile <640 px |
|---|---|---|---|
| Landing | Purpose-led hero and adjacent custom illustration; two short supporting sections below | Same hierarchy with responsive wrapping | Stacked hero and illustration; primary action visible without horizontal scrolling |
| Planner | Centered input column, max-width about 640 px; no map | Same single-question layout | Single-column input with room for autocomplete/native date controls and persistent reachable Back/Continue actions |
| Results | Full map; compact summary overlay; Details opens a bounded right drawer, about 420 px, with independent scrolling | Full map; bounded drawer that does not obscure every map control | Full map and a bottom sheet with Peek/Half/Full controls; Details opens Half/Full; Peek shows recommendation/status and duration |

Results top overlay: separate Back arrow, a one-line gist and **Edit**. Example content: “Chicago, IL → Denver, CO · Fri 8:00 AM · 42,000 lb · every 25 mi · America/Chicago”. The timezone is explicit once here; full date/offset may be accessed in an accessible tooltip/details. On narrow screens the summary scrolls horizontally within its own bounds; controls remain ≥44 px and a screen reader receives the full text. Never truncate away the only accessible answer. Do not put trip data in the URL.

Below the gist: **Trip risk** | **Forecast heatmap**. Selecting a route changes only map selection, not backend order/ranking. A route chip contains A/B/C identity, formatted duration and a Recommended marker only when the existing fail-closed validation allows it. Recommended route is selected initially; no valid recommendation falls back to the first available route.

Trip-risk mode: one recommendation explanation sentence and compact route chips. **Details** reveals the full comparison table, risk-distance bars/positive chips, status/ineligibility reasons and checkpoint details. Keep the current map selection when opening/closing Details. Desktop drawer and mobile sheet do not cover the mode switch, warnings, essential map controls, map attribution or active timeline.

Forecast mode: collapse the recommendation into one compact recommendation/status chip. Hide comparison/helper prose from the default map overlay; Details and accessible non-map equivalents remain discoverable. Unsupported/unavailable maps retain usable route selection, warnings, Details and forecast controls; preserve initialization timeout, context-loss recovery and retry behavior.

Keep a thin, visible risk legend in both modes, including **No data**, text and non-color symbols. On mobile it can scroll horizontally; additional counts/details may be disclosed, but the essential legend and missing-data warning cannot be hidden behind that disclosure. Warnings/quota notices are visible compact dismissible chips; their full text and retry-after information remain accessible. Dismissing a notice never removes unknown styling or changes eligibility.

Typography uses the existing system font: proposed hero 56–64 px desktop / 36–40 px mobile; wizard question 36 px / 28 px; body/input 16 px; compact secondary content 14 px; metadata no smaller than 12 px. Maintain a 4 px spacing grid, 8–12 px corner radii, restrained borders and one soft elevation level. Use ≤180 ms slide/fade transitions and ≤200 ms illustration line drawing, no required idle loops. Disable motion and smooth scrolling for `prefers-reduced-motion`. Never animate slider updates or focus movement.

**Narrow color exception:** the requested progress indicator alone may use emerald `#047857`, distinct from canonical Low `#16A34A`. Text is ink and the bar has a non-color percentage label. Emerald does not communicate weather safety. All other non-data chrome remains slate/ink; risk and route-identity palettes stay unchanged.

## 4. Planner form (FR-01–04)

Five input groups are counted; Review is not a sixth input. The progress element has `role="progressbar"`, accessible name, min 0, max 100 and `aria-valuenow`. Percentage = confirmed and currently valid input groups / 5 × 100. Defaults are confirmed on Continue; unvisited defaults do not count. Editing invalidates only affected completion markers; revalidate departure against current time. Show “Step {n} of 5 · {percent}%”; Review shows “Review · 100%” only while all groups remain valid. For example, on entering step 3 after confirming two answers, progress is 40%, not a fabricated 60%; confirming departure earns 60%.

| Screen | Control and validation |
|---|---|
| 1 Origin | Existing large labelled combobox; same-origin `/places`, 300 ms debounce, ≥3 characters, existing length limit/cancellation/errors; a returned selection is required. Typing after selection clears that selection. |
| 2 Destination | Same behavior; reject identical origin/destination coordinates using the existing validation. |
| 3 Departure | Native date/time input(s) with visible timezone/offset; existing next-full-hour default, now…now+48h inclusive. **In 1 hour** and **Tomorrow 6 AM** are convenience picks in the displayed timezone, passed through the same validators. Do not silently repair nonexistent/ambiguous local times; retain the explicit valid-offset choice and DST error behavior. |
| 4 Cargo | Whole-number input, 0–100,000 lb, existing parser/blur formatting and plain errors. Quick picks 10,000 / 20,000 / 30,000 / 40,000 lb update this same value. Zero is valid; empty is not. |
| 5 Interval | Three keyboard-operable radio cards: 10 / 25 / 50 mi; 25 preselected. Preserve actual backend caps and their errors. |
| Review | Five answer rows with separately named Edit controls; Swap locations; primary **Analyze routes**; secondary explicit route-only preview. No hidden replacement values. |

Each input step has **Back** and **Continue**. Continue is disabled until the displayed group is valid. On blur or explicit keyboard attempt expose the existing plain-language inline error with `aria-describedby` and `aria-invalid`. Do not rely on a disabled button as the only explanation. Enter continues only when the current group is valid. In autocomplete, Enter first selects the active option and is consumed; require a subsequent Enter/Continue to advance. Do not intercept composition input, native control interactions or button activation.

Focus moves to a programmatically focusable step heading on change, with a concise polite announcement. Keep visible focus and ≥44 px targets. Review Analyze reruns all validators, disables duplicate submission, and routes any server field errors back to their corresponding step with a summary link. Preserve request-action-specific retry, stale-result behavior and request IDs. A failure of Analyze never silently retries Preview.

## 5. Application states

| State | Display and behavior |
|---|---|
| Landing idle | Labelled illustration and planning CTA. Rule-strip loading/failure is local to that strip; no geocode/routing/weather call on mount. MapLibre is not loaded here. |
| Planner idle/editing | One input group or Review, preserved draft, genuine validation progress. Existing results are retained in memory; edits mark them out of date without fetching. |
| Loading | Results map surface with **Analyzing routes…**, indeterminate indicator, and Back/Edit access. After 8 s show the existing Still working message. No fake percentages or fabricated geometry/weather. Any retained result is explicitly out of date. |
| Success | Validated backend recommendation/status, route choices, map overlays, visible legend/warnings and Details. Focus moves to recommendation/status heading after rendering the result. |
| Partial weather / quota warning | Geometry and available weather remain usable; explicit No data, incomplete-data and quota chips, retry-after text and accessible details. No eligible recommendation is invented. |
| Insufficient data / no eligible route | Compact non-recommendation status replaces the recommended chip; routes remain selectable; reasons stay available in Details. Never display “Route C recommended” as fixed mobile placeholder text. |
| No routes | Plain no-routes status, no route overlays/checkpoint list/slider; Back/Edit remains available. |
| Request error | Action-specific error and Retry with request ID/retry-after where supplied. Editing still works. A previous result stays clearly stale; late errors cannot attach old field errors to a newer draft. |
| Map failure | Keep status, mode switch, legend, warnings, route selection, forecast readout/cell list and route Details usable without a working map; expose existing recovery actions. |

Do not announce every intermediate slider tick through unrelated result regions. No analysis request is triggered by hash navigation, Details, legend disclosure, route selection or slider motion. The existing API request itself remains explicit.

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

## 8. Heatmap and forecast slider (FR-16–17)

Preserve OD-11/OD-12/OD-17 and the existing spatial area grid. Backend-provided stable cell IDs, polygon geometry, `reference_time`, `offset_hours`, `risk_grid`, units and actual resolution remain authoritative. No new classification, interpolation, route summary or API field is introduced.

1. Render shared corridor polygons below route-identity lines. Risk comes directly from `risk_grid[h][i]`. Unknown remains neutral with a distinct outline and **No data** label; it is never transparent-safe or Low. All-unknown/partial-grid cases remain explicit and do not change ETA-based eligibility.
2. Forecast mode uses a floating bottom native slider, min 0, max 48, step 1, with a compact time bubble/readout. Mobile positions it above the current sheet snap and safe area; the essential legend stays visible. Keep the all-unknown warning in the readout, not in hidden details. Optional nonzero cell counts and the keyboard-accessible cell table live in a disclosure.
3. Read time as `reference_time + h` absolute elapsed hours. Show +h and short local time, “Departure” at zero, and date on a day change. The gist states the display timezone once; `aria-valuetext`/accessible tooltip includes full date, timezone and offset so DST repeats are distinguishable.
4. Preserve arrow ±1h, PageUp/PageDown ±6h, Home/End 0/48. The slider's named label remains accessible even when visually compact. Touch/keyboard controls have ≥44 px targets.
5. Reuse the one prebuilt GeoJSON source, stable IDs and current `setFeatureState` color expression; batch each hour's updates in requestAnimationFrame. Only local slider/readout state changes. No per-tick `setData`, source/layer recreation, routing/geocoding/weather/analysis request, reranking or checkpoint-ETA mutation. Unrelated map-navigation tile requests are distinguished in evidence.
6. Switching modes preserves hour and route selection; a new successful analysis resets hour to zero. No routes means no slider; map failure still permits local forecast exploration and the accessible cell list.
7. Keep one compact **About this forecast** disclosure with actual buffer/cell width, sampled-area caveat and the existing distinction between corridor conditions at one instant and ETA weather along a route. Avoid repeated helper paragraphs, but retain these meanings accessibly.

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
## 16. Approved redesign consistency amendments (2026-11-27)

These are presentation cross-references only; retain the existing fields, thresholds and data rules.

- **§6:** specify that full cards, risk bars, comparison and checkpoint tables are the Details content; the map's default summary is compact. Preserve one reason sentence plus one h/m comparison with the actual fewer/more Moderate-mile difference. Use “Miles with known risk” for the original data_coverage_ratio, not weather completeness. Average risk keeps the existing three-decimal format, 0–4 scale and partial/missing labels. Dates appear at day changes and units in headers; checkpoint header remains sticky. Keep ineligibility and missing-variable detail, and the fail-closed recommendation check.
- **§7:** update mode labels to Trip risk / Forecast heatmap, default Trip risk. Essential risk legend is visible, not collapsed away. Existing native layers, route colors, WebGL recovery and accessible equivalents remain. Popups use short visible times with full date/zone/offset available accessibly.
- **§9:** reference the landing's API-backed risk strip and the existing threshold/load-rule dialog; no second threshold table is hard-coded.
- **§11:** replace the old global blue-action-accent wording with slate/ink chrome and the sole emerald-progress exception from §3. Keep system fonts, CSS/inline SVG, lazy MapLibre, existing performance targets and reduced-motion behavior.
- **§12:** one attribution line on each view plus the map attribution control where a map exists; disclaimer once per view via Landing footer or one Planner/Results info popover. Do not duplicate it in recommendation/helper text. Existing provider attribution wording and hosting guardrails remain.
- **§13:** add wizard keyboard/focus/progress semantics, Details drawer/sheet focus handling (Escape, close button, focus return, no trap unless modal), browser hash navigation and loading/status focus. Keep all existing non-map alternatives and contrast requirements.

Architecture §7 permits one single-page app with no router and a separate slider store. This approved UI flow changes no architecture decision; any structural conflict requires owner approval before changing protected architecture text.
