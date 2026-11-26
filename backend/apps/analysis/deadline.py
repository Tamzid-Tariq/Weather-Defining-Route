"""One monotonic request budget, with explicit local-work and rendering reserves."""

import time
from dataclasses import dataclass

from apps.routing.tomtom import ProviderTimeout


@dataclass(frozen=True)
class AnalysisDeadline:
    expires_at: float
    # Stop network work early enough to classify up to 1,000 ETA samples and
    # 9,800 cells, then encode the bounded response. Not a hosting-timeout claim.
    work_reserve_s: float = 2.0
    serialization_reserve_s: float = 0.5

    @property
    def network_end(self) -> float:
        return self.expires_at - self.work_reserve_s

    def check(self) -> None:
        if time.monotonic() >= self.expires_at - self.serialization_reserve_s:
            raise ProviderTimeout()

    def check_routing(self) -> None:
        if time.monotonic() >= self.network_end:
            raise ProviderTimeout()
