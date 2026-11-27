import { useEffect, useState } from 'react';
import { getRiskRules, type RiskRules } from '../../api/riskRules';
import { riskMetadata } from '../../domain/risk';
import type { RiskLevel } from '../../api/preview';
import { routeColors } from '../../domain/routeIdentity';

export default function Landing() {
  const [rules, setRules] = useState<RiskRules | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    void getRiskRules(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setRules(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);
  return (
    <div className="landing-page">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div>
          <p className="eyebrow">THE WEATHER AHEAD. THE ROUTE YOU CHOOSE.</p>
          <h1 id="landing-title">
            Choose a truck route with the weather ahead in view.
          </h1>
          <p className="hero-description">
            Compare up to three routes using the forecast at the time you will actually
            reach each checkpoint, adjusted for your load.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <a href="#plan" className="primary-action">
              Plan a trip <span aria-hidden="true">↗</span>
            </a>
            <button
              className="secondary-action"
              onClick={() =>
                document.getElementById('how-it-works')?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                })
              }
            >
              How it works <span aria-hidden="true">↓</span>
            </button>
          </div>
          <p className="mt-5 text-sm text-slate-600">
            Your trip. Your load. Weather at each arrival.
          </p>
        </div>
        <figure className="route-illustration">
          <svg
            viewBox="0 0 520 420"
            role="img"
            aria-label="Illustration of three route alternatives with varied weather risk"
          >
            <defs>
              <pattern
                id="illustration-grid"
                width="32"
                height="32"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="#cbd5e1"
                  strokeWidth="0.6"
                />
              </pattern>
            </defs>
            <rect
              x="0"
              y="0"
              width="520"
              height="420"
              rx="24"
              fill="url(#illustration-grid)"
            />
            {[
              'M50 320 Q100 40 255 100 T470 80',
              'M50 320 Q190 370 260 200 T470 80',
              'M50 320 Q220 310 270 300 T470 80',
            ].map((d, i) => (
              <path
                key={d}
                className="illustrated-route"
                d={d}
                pathLength="1"
                stroke={routeColors[i]}
                strokeWidth="5"
                fill="none"
              />
            ))}
            <path
              d="M155 117 Q205 80 255 100"
              stroke={riskMetadata.moderate.color}
              strokeWidth="8"
              fill="none"
            />
            <path
              d="M260 200 Q285 135 325 126"
              stroke={riskMetadata.high.color}
              strokeWidth="8"
              fill="none"
            />
            <path
              d="M340 275 Q410 210 425 147"
              stroke={riskMetadata.severe.color}
              strokeWidth="8"
              fill="none"
            />
            {[
              [50, 320, 'O'],
              [470, 80, 'D'],
            ].map(([x, y, label]) => (
              <g key={label}>
                <circle
                  cx={x}
                  cy={y}
                  r="20"
                  fill="#0f172a"
                  stroke="white"
                  strokeWidth="4"
                />
                <text
                  x={x}
                  y={Number(y) + 5}
                  textAnchor="middle"
                  fontSize="14"
                  fill="white"
                  fontWeight="700"
                >
                  {label}
                </text>
              </g>
            ))}
            <rect
              x="120"
              y="338"
              width="280"
              height="54"
              rx="12"
              fill="white"
              stroke="#cbd5e1"
            />
            <text x="142" y="361" fontSize="12" fill="#475569">
              THREE POSSIBILITIES.
            </text>
            <text x="142" y="380" fontSize="14" fontWeight="600" fill="#0f172a">
              One informed decision.
            </text>
          </svg>
          <figcaption>Illustration — not live data</figcaption>
        </figure>
      </section>
      <section
        id="how-it-works"
        className="landing-section"
        aria-labelledby="how-title"
      >
        <p className="eyebrow">FROM YOUR FIRST MILE TO YOUR LAST</p>
        <h2 id="how-title">A clearer picture in three steps.</h2>
        <div className="how-grid">
          {[
            [
              'Enter trip',
              'Set your locations, departure, cargo and checkpoint spacing.',
            ],
            [
              'Compare routes',
              'See the weather risks at the time you reach each checkpoint.',
            ],
            [
              'Explore the forecast',
              'Move through 48 hours of corridor weather without another request.',
            ],
          ].map(([title, description], i) => (
            <details key={title} className="how-card">
              <summary>
                <span className="step-number">0{i + 1}</span>
                <span>{title}</span>
                <span aria-hidden="true">＋</span>
              </summary>
              <p>{description}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="landing-section" aria-labelledby="risk-strip-title">
        <p className="eyebrow">KNOW WHAT THE COLORS MEAN</p>
        <h2 id="risk-strip-title">Risk, with the rules in view.</h2>
        <p className="text-sm text-slate-600 mt-3">
          Missing weather is never treated as safe. Weather and load rules come from the
          service.
        </p>
        {!rules && !error && (
          <p role="status" className="mt-4">
            Loading weather rules…
          </p>
        )}
        {error && (
          <div role="status" className="mt-4">
            Weather rules are unavailable.{' '}
            <button
              className="secondary-action"
              onClick={() => setAttempt((v) => v + 1)}
            >
              Retry weather rules
            </button>
          </div>
        )}
        {rules && (
          <div className="landing-risk-strip">
            {rules.levels.map((level) => (
              <details key={level.code} className="risk-rule-card">
                <summary>
                  <span
                    aria-hidden="true"
                    style={{ color: riskMetadata[level.code as RiskLevel].color }}
                  >
                    {riskMetadata[level.code as RiskLevel].symbol}
                  </span>{' '}
                  {level.label}
                </summary>
                <div>
                  {level.code === 'unknown' ? (
                    <p>No data. Missing weather cannot establish safe conditions.</p>
                  ) : (
                    (['wind', 'rain', 'snow'] as const).map((hazard) => {
                      const bounds = rules.thresholds[hazard].find(
                        (row) => row.level === level.code,
                      );
                      return (
                        bounds && (
                          <p key={hazard}>
                            {hazard}:{' '}
                            {bounds.min === null
                              ? 'unbounded'
                              : `${bounds.min_inclusive ? '≥' : '>'} ${bounds.min}`}{' '}
                            to{' '}
                            {bounds.max === null
                              ? 'unbounded'
                              : `${bounds.max_inclusive ? '≤' : '<'} ${bounds.max}`}{' '}
                            {rules.units[hazard]}
                          </p>
                        )
                      );
                    })
                  )}
                  <p>Load adjustments are available in “How risk is calculated”.</p>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
