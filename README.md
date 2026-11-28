# Weather-Aware Truck Routing

Compare truck routes using weather at the estimated time of arrival at each checkpoint. The app shows why it recommends a route and lets you explore how weather risk across the corridor changes in the 48 hours after departure.

[Open the hosted app](https://weather-defining-route.vercel.app/) · [View the deployed source branch on GitHub](https://github.com/Tamzid-Tariq/Weather-Defining-Route/tree/deployment/vercel-assessment)



## Try a trip

1. Select **Plan a trip** and choose the matching city suggestions for **Chicago, IL** and **Detroit, MI**.
2. Choose **In 1 hour**, set cargo to **0 lb**, and select **50 mi** for the checkpoint interval.
3. On the review screen, select **Analyze routes** to include weather and the forecast heatmap. **Preview routes & ETAs** gives a route-only view.
4. Select a route on the map. Open **Details** to compare risk miles and travel times, then inspect a checkpoint for its ETA, weather and risk.
5. Open **Forecast heatmap** and move the slider from departure to **+48 h**. The corridor colors change while the trip recommendation stays fixed.

The Chicago–Detroit example runs in local mock mode with three fictional routes and synthetic weather. On the hosted app, route count, weather coverage and the recommendation depend on what the live providers return.

## Run locally

Use GNU Make, Python **3.12.10**, and Node **26.13.1** with npm **11.20.0**. Run these commands from the repository root.

```sh
make setup
make up
```

Open [the local app](http://127.0.0.1:5173). `make setup` uses the network to install locked dependencies and Playwright's pinned Chromium browser. `make up` starts the local mock app with synthetic data and requires no API keys. The app is stateless and needs no database. Keep any local secrets outside Git.

Stop `make up` with Ctrl+C before running the verification suite, which starts its own local servers.

```sh
make verify
```

The gate runs lint, formatting, type checks, pytest and Vitest, the production build with a credential scan, and offline Playwright tests at desktop and mobile viewport sizes. See the [local runtime setup](backend/README.md#prerequisites) and [verification guide](scripts/README.md#verification-and-browser-setup) for platform details.

## How it works

React and TypeScript provide the trip planner and MapLibre map. The same-origin Django API orchestrates TomTom place search and truck routing, Open-Meteo forecasts, and the risk calculation. The live basemap uses OpenFreeMap with OpenStreetMap data.

- The backend requests up to three distinct truck routes and samples each route at the origin, at each **10, 25 or 50 mi** interval, and at the destination. It calculates checkpoint ETAs from the routing provider's time profile when available and flags duration-based estimates when it has to fall back.
- Each checkpoint uses hourly weather aligned to its ETA. The backend applies the wind, rain and snow thresholds and the cargo-based wind rules. It excludes routes with **No Travel** or incomplete ETA weather from the recommendation. Eligible routes are compared in order by **fewest Severe miles**, **fewest High miles**, **lowest distance-weighted average risk**, then **shortest travel time**.
- The corridor heatmap uses a separate grid of up to **200 sampled cells** with **49 hourly snapshots**. The browser updates the existing MapLibre features from the downloaded snapshots. Slider movement issues no weather or analysis requests.

See the [architecture](docs/Architecture.md), [API contract](docs/API_Contract.md), and [risk engine](docs/Risk_Engine.md) for the implementation details.

## Limits and verification evidence

- Live providers can return fewer than three routes or incomplete forecasts. Missing weather is displayed as **No data**, and the app may return no recommendation. Long routes can exceed the request budget, especially at tighter checkpoint spacing.
- Cargo weight affects weather risk. Routing uses provider-default truck dimensions and weight. Check bridge clearance, legal weight limits and road restrictions independently. The heatmap is a sampled approximation of corridor conditions.
- A recorded hosted Chicago–New York analysis returned **three distinct routes**, complete ETA weather, **65 corridor cells**, and all **49 snapshots** in **8.7 seconds**. That result was a single measurement. [Hosted smoke evidence](PROGRESS.md#live-assessment-promotion-2026-11-27)
- The offline browser suite checks checkpoint interaction, WebGL route and heatmap rendering, and all 49 slider positions without refetching analysis. It uses explicit mocks and local map fixtures. [Forecast browser test](frontend/e2e/forecast.spec.ts)


