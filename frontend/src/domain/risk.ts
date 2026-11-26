import type { RiskLevel } from '../api/preview';

export const riskMetadata: Record<
  RiskLevel,
  { label: string; color: string; symbol: string }
> = {
  low: { label: 'Low', color: '#16A34A', symbol: '✓' },
  moderate: { label: 'Moderate', color: '#EAB308', symbol: 'ⓘ' },
  high: { label: 'High', color: '#F97316', symbol: '△' },
  severe: { label: 'Severe', color: '#DC2626', symbol: '!' },
  no_travel: { label: 'No Travel', color: '#3B0764', symbol: '⊘' },
  unknown: { label: 'No data', color: '#9CA3AF', symbol: '?' },
};
