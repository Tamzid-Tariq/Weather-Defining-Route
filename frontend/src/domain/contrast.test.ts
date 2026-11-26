import { expect, it } from 'vitest';
import { riskMetadata } from './risk';

function luminance(hex: string) {
  const channels = [1, 3, 5]
    .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
it.each(Object.keys(riskMetadata) as (keyof typeof riskMetadata)[])(
  '%s marker text meets WCAG AA contrast',
  (level) => {
    const foreground =
      level === 'severe' || level === 'no_travel' ? '#ffffff' : '#0f172a';
    const a = luminance(foreground),
      b = luminance(riskMetadata[level].color);
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(
      4.5,
    );
  },
);
