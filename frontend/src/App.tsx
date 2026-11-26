export default function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 font-sans text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-10">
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
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-16 sm:px-10 sm:py-24">
        <div className="grid w-full gap-12 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
              A clearer view of the road ahead
            </p>
            <h1 className="max-w-xl text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
              Plan with the forecast in view.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-slate-600">
              Weather-aware planning for your next truck journey.
            </p>
          </div>

          <section
            aria-labelledby="preview-heading"
            className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9"
          >
            <p className="mb-5 inline-flex rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">
              Planning workspace
            </p>
            <h2 id="preview-heading" className="text-xl font-semibold tracking-tight">
              The journey starts here.
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Route planning is not available in this preview. No trip has been
              analyzed.
            </p>
            <div className="mt-7 border-t border-slate-100 pt-5 text-xs leading-5 text-slate-500">
              No live routing or weather services are connected.
            </div>
          </section>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-6 py-6 text-xs text-slate-500 sm:px-10">
        Weather-aware truck routing · Development preview
      </footer>
    </div>
  );
}
