import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from './App';

afterEach(cleanup);

it('shows assessment limitations and linked provider attribution in the footer', () => {
  render(<App />);
  const footer = within(screen.getByRole('contentinfo'));
  expect(
    footer.getByText('Assessment demo — not for navigation or dispatch decisions.'),
  ).toBeDefined();
  for (const name of [
    'TomTom',
    'Open-Meteo',
    'OpenFreeMap',
    'OpenStreetMap contributors',
  ])
    expect(footer.getByRole('link', { name })).toBeDefined();
});
