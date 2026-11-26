import { useEffect, useState } from 'react';

export default function AnalysisPending({
  action,
}: {
  action: 'analysis' | 'preview';
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <section aria-label="Loading route results" aria-busy="true" className="mt-4">
      <p role="status" className="flex items-center gap-3 text-sm text-slate-700">
        <span
          aria-hidden="true"
          className="size-5 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-blue-700 motion-reduce:animate-none"
        />
        {slow
          ? 'Still working — long routes take longer.'
          : action === 'analysis'
            ? 'Calculating routes and weather at checkpoint arrival times…'
            : 'Calculating route alternatives, checkpoints and arrival times…'}
      </p>
      <div aria-hidden="true" className="mt-3 space-y-3 motion-safe:animate-pulse">
        {[0, 1, 2].map((index) => (
          <div key={index} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="h-4 w-1/3 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-3/4 rounded bg-slate-100" />
            <div className="mt-3 h-3 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </section>
  );
}
