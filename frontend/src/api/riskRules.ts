import { ApiError, enumText, readApiBody } from './preview';

interface Threshold {
  level: string;
  min: number | null;
  max: number | null;
  min_inclusive: boolean;
  max_inclusive: boolean;
}
export interface RiskRules {
  rules_version: string;
  levels: { code: string; label: string; score: number | null }[];
  thresholds: Record<'wind' | 'rain' | 'snow', Threshold[]>;
  load_rules: {
    id: string;
    wind_min_mph: number;
    wind_max_mph: number | null;
    load_gt_lb: number | null;
    result: string;
  }[];
  units: Record<'wind' | 'rain' | 'snow' | 'load', string>;
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const numeric = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const nullable = (v: unknown) => v === null || numeric(v);
const codes = ['low', 'moderate', 'high', 'severe', 'no_travel', 'unknown'];
export async function getRiskRules(signal: AbortSignal): Promise<RiskRules> {
  const v = await readApiBody(await fetch('/api/v1/risk-rules', { signal }));
  if (
    !object(v) ||
    typeof v.rules_version !== 'string' ||
    !Array.isArray(v.levels) ||
    !v.levels.every(
      (l) =>
        object(l) &&
        codes.includes(enumText(l.code)) &&
        typeof l.label === 'string' &&
        nullable(l.score),
    ) ||
    !object(v.thresholds) ||
    !['wind', 'rain', 'snow'].every((h) => {
      const rows = (v.thresholds as Record<string, unknown>)[h];
      return (
        Array.isArray(rows) &&
        rows.length === 5 &&
        rows.every(
          (r) =>
            object(r) &&
            codes.includes(enumText(r.level)) &&
            nullable(r.min) &&
            nullable(r.max) &&
            typeof r.min_inclusive === 'boolean' &&
            typeof r.max_inclusive === 'boolean',
        )
      );
    }) ||
    !object(v.units) ||
    !['wind', 'rain', 'snow', 'load'].every(
      (h) => typeof (v.units as Record<string, unknown>)[h] === 'string',
    ) ||
    !Array.isArray(v.load_rules) ||
    v.load_rules.length !== 3 ||
    !v.load_rules.every(
      (r) =>
        object(r) &&
        typeof r.id === 'string' &&
        numeric(r.wind_min_mph) &&
        nullable(r.wind_max_mph) &&
        nullable(r.load_gt_lb) &&
        codes.includes(enumText(r.result)),
    )
  )
    throw new ApiError('Risk rules returned an invalid response. Please try again.');
  return v as unknown as RiskRules;
}
