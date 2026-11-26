"""Owner-run feasibility probe: two truck calls and one search, never run by tests.

No raw payloads, request URLs or credentials are printed or retained. No retries.
"""

import argparse
import json
import os
from datetime import UTC, datetime, timedelta

from apps.geocoding.tomtom import TomTomGeocoding
from apps.routing.http import TomTomHTTP
from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
    TomTomRouting,
    TruckProfile,
)
from config.environment import load_environment


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-freemium", action="store_true")
    parser.add_argument("--confirm-terms-reviewed", action="store_true")
    args = parser.parse_args()
    if not args.confirm_freemium or not args.confirm_terms_reviewed:
        print("BLOCKED: confirm Freemium/no billing and review applicable terms first.")
        return 2
    load_environment()
    key = os.environ.get("TOMTOM_API_KEY", "")
    if not key:
        print("BLOCKED: configure TOMTOM_API_KEY privately in the server environment.")
        return 2
    transport = TomTomHTTP(key)
    routing = TomTomRouting(transport)
    departure = (datetime.now(UTC) + timedelta(hours=1)).replace(microsecond=0)
    pairs = [
        ((-87.6298, 41.8781), (-83.0458, 42.3314)),
        ((-87.6298, 41.8781), (-74.006, 40.7128)),
    ]
    report = {
        "generated_at": datetime.now(UTC).isoformat(),
        "departure": departure.isoformat(),
        "samples": [],
        "gate_status": "pending_owner_review",
    }
    try:
        for origin, destination in pairs:
            routes = routing.get_routes(origin, destination, departure, TruckProfile())
            report["samples"].append(
                {
                    "route_count": len(routes),
                    "distinct_geometry_count": len({r.geometry for r in routes}),
                    "positive_metrics": all(
                        r.distance_m > 0 and r.duration_s > 0 for r in routes
                    ),
                    "usable_profiles": [r.progress is not None for r in routes],
                }
            )
        report["search_result_count"] = len(
            TomTomGeocoding(transport).search("Chicago", 1)
        )
    except (
        ProviderBadResponse,
        ProviderQuotaExhausted,
        ProviderTimeout,
        ProviderUnavailable,
    ) as error:
        print(
            json.dumps(
                {
                    "status": "failed",
                    "failure_type": type(error).__name__,
                    "gate_status": "pending_owner_review",
                }
            )
        )
        return 1
    print(json.dumps(report, indent=2))
    print(
        "Owner must inspect account usage, terms, fallback policy and redacted evidence before approving FT-1/FT-5. This report alone does not pass a gate."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
