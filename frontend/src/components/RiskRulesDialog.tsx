import { useEffect, useRef, useState } from 'react';
import { getRiskRules, type RiskRules } from '../api/riskRules';
import { riskMetadata } from '../domain/risk';
import type { RiskLevel } from '../api/preview';

export default function RiskRulesDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [tooltipDismissed, setTooltipDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [rules, setRules] = useState<RiskRules | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    const controller = new AbortController();
    setRules(null);
    setError(null);
    void getRiskRules(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setRules(value);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : 'Risk rules unavailable.');
      });
    return () => controller.abort();
  }, [open, attempt]);
  const close = () => {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <span
        className="risk-help relative inline-flex shrink-0"
        data-dismissed={tooltipDismissed}
        data-open={open}
        onMouseEnter={() => setTooltipDismissed(false)}
      >
        <button
          ref={trigger}
          aria-label="How risk is calculated"
          aria-describedby="risk-help-tooltip"
          onFocus={() => setTooltipDismissed(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setTooltipDismissed(true);
          }}
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-11 min-w-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-slate-700"
        >
          <span className="hidden sm:inline">How risk is calculated</span>
          <span aria-hidden="true" className="sm:hidden">
            ?
          </span>
        </button>
        <span
          id="risk-help-tooltip"
          role="tooltip"
          className="risk-help-tooltip absolute right-0 top-full z-50 w-64 rounded-lg bg-slate-900 p-3 text-xs leading-5 text-white shadow-lg"
        >
          View weather thresholds and cargo-weight rules.
        </span>
      </span>
      <dialog
        ref={dialog}
        aria-labelledby="risk-rules-title"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        className="risk-dialog rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="risk-rules-title" className="text-xl font-semibold">
            How risk is calculated
          </h2>
          <button
            type="button"
            onClick={close}
            autoFocus
            className="min-h-11 rounded-lg border border-slate-300 px-3"
          >
            Close risk rules
          </button>
        </div>
        {!rules && !error && <p role="status">Loading current risk rules…</p>}
        {error && (
          <div role="alert">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="min-h-11 px-3 underline"
            >
              Retry risk rules
            </button>
          </div>
        )}
        {rules && (
          <>
            <p className="my-3 text-sm">
              Backend rules version {rules.rules_version}. Bounds below use the
              provider's normalized units.
            </p>
            {(['wind', 'rain', 'snow'] as const).map((hazard) => (
              <div key={hazard} className="my-4 overflow-auto">
                <h3 className="font-semibold">
                  {hazard[0].toUpperCase() + hazard.slice(1)} ({rules.units[hazard]})
                </h3>
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">{hazard} thresholds</caption>
                  <thead>
                    <tr>
                      <th className="p-2">Risk</th>
                      <th className="p-2">Lower bound</th>
                      <th className="p-2">Upper bound</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rules.thresholds[hazard].map((r) => (
                      <tr key={r.level} className="border-t border-slate-200">
                        <th scope="row" className="p-2">
                          {riskMetadata[r.level as RiskLevel].symbol}{' '}
                          {rules.levels.find((l) => l.code === r.level)?.label}
                        </th>
                        <td className="p-2">
                          {r.min === null
                            ? 'Unbounded'
                            : `${r.min_inclusive ? '≥' : '>'} ${r.min}`}
                        </td>
                        <td className="p-2">
                          {r.max === null
                            ? 'Unbounded'
                            : `${r.max_inclusive ? '≤' : '<'} ${r.max}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <h3 className="font-semibold">Cargo load rules ({rules.units.load})</h3>
            <ul className="my-3 space-y-2 text-sm">
              {rules.load_rules.map((r) => (
                <li key={r.id}>
                  {r.id}: wind ≥ {r.wind_min_mph}
                  {r.wind_max_mph === null ? '' : ` and < ${r.wind_max_mph}`}{' '}
                  {rules.units.wind};{' '}
                  {r.load_gt_lb === null
                    ? 'any cargo weight'
                    : `cargo > ${r.load_gt_lb} ${rules.units.load}`}{' '}
                  → {rules.levels.find((l) => l.code === r.result)?.label}.
                </li>
              ))}
            </ul>
            <p className="font-semibold">
              Missing weather is never treated as safe; a confirmed No Travel condition
              remains No Travel even with incomplete data.
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
