import TripPlanner from './app/TripPlanner';
import RiskRulesDialog from './components/RiskRulesDialog';
import Landing from './features/landing/Landing';
import { useJourneyView, navigate } from './app/navigation';

export default function App() {
  const view = useJourneyView();
  const landing = view === 'landing';
  const Brand = landing ? 'p' : 'h1';
  return (
    <div
      className={`app-shell flex flex-col bg-slate-50 font-sans text-slate-900 ${landing ? 'min-h-dvh' : 'h-dvh overflow-clip'}`}
    >
      <header className="h-14 shrink-0 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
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
            <Brand className="text-sm font-semibold tracking-tight sm:text-base">
              <a href="#landing">Weather-aware truck routing</a>
            </Brand>
          </div>
          <RiskRulesDialog />
        </div>
      </header>

      <main
        className={`${landing ? '' : 'workspace-main'} flex min-h-0 w-full flex-1 flex-col`}
      >
        {landing && <Landing />}
        <TripPlanner view={view} onNavigate={navigate} />
      </main>

      <footer className="app-attribution relative flex items-center gap-2 shrink-0 border-t border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
        <p className="flex-1 leading-5 [&_a]:underline [&_a]:underline-offset-2">
          {landing && (
            <>
              <span>Assessment demo — not for navigation or dispatch decisions.</span>
              {' · '}
            </>
          )}
          Routing and search © <a href="https://www.tomtom.com/">TomTom</a>
          {' · '}Weather data by <a href="https://open-meteo.com/">Open-Meteo</a>
          {' · '}Tiles by <a href="https://openfreemap.org/">OpenFreeMap</a>
          {' · '}Map ©{' '}
          <a href="https://www.openstreetmap.org/copyright">
            OpenStreetMap contributors
          </a>
        </p>
        {!landing && (
          <details
            className="assessment-info"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary aria-label="Assessment limitations">ⓘ</summary>
            <div role="note">
              Assessment demo — not for navigation or dispatch decisions. Weather
              decision support does not certify safe or legally permitted travel.
              Continuous driving and provider defaults do not guarantee vehicle
              clearance or legal payload. Hourly precipitation is a proxy for intensity.
            </div>
          </details>
        )}
      </footer>
    </div>
  );
}
