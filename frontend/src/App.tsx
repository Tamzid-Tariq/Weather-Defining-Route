import TripPlanner from './app/TripPlanner';
import RiskRulesDialog from './components/RiskRulesDialog';

export default function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 font-sans text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-10">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <svg
                aria-hidden="true"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m7 3-4 18m14-18 4 18M12 4v3m0 4v3m0 4v3" />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight sm:text-base">
              Weather-aware truck routing
            </span>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            Development preview
          </span>
          <RiskRulesDialog />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-stretch px-6 py-8 sm:px-10 sm:py-10">
        <div className="w-full space-y-8">
          <div className="max-w-3xl">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
              A clearer view of the road ahead
            </p>
            <h1 className="max-w-xl text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
              Plan with the forecast in view.
            </h1>
            <p className="mt-3 max-w-lg text-base leading-7 text-slate-600">
              Weather-aware planning for your next truck journey.
            </p>
          </div>

          <section className="min-w-0">
            <TripPlanner />
          </section>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-7xl space-y-2 px-6 py-6 text-xs text-slate-700 sm:px-10">
        <p>Assessment demo — not for navigation or dispatch decisions.</p>
        <p className="leading-6 [&_a]:underline [&_a]:underline-offset-2">
          Routing and search © <a href="https://www.tomtom.com/">TomTom</a>
          {' · '}Weather data by <a href="https://open-meteo.com/">Open-Meteo</a>
          {' · '}Tiles by <a href="https://openfreemap.org/">OpenFreeMap</a>
          {' · '}Map ©{' '}
          <a href="https://www.openstreetmap.org/copyright">
            OpenStreetMap contributors
          </a>
        </p>
      </footer>
    </div>
  );
}
