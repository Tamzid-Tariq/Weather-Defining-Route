import { riskMetadata } from '../../domain/risk';

export default function RiskLegend() {
  return (
    <ul aria-label="Weather risk legend" className="risk-legend-strip">
      {Object.entries(riskMetadata).map(([code, risk]) => (
        <li key={code}>
          <span
            aria-hidden="true"
            className={
              code === 'unknown' ? 'legend-swatch legend-unknown' : 'legend-swatch'
            }
            style={{ backgroundColor: risk.color }}
          />
          {risk.symbol} {risk.label}
        </li>
      ))}
    </ul>
  );
}
