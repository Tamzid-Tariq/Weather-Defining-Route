import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '#landing');
  vi.unstubAllGlobals();
});

it('redirects an empty Results deep link to the first question without requesting results', async () => {
  window.history.replaceState(null, '', '#results');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  render(<App />);
  await screen.findByRole('heading', { name: 'Where are you starting?' });
  await waitFor(() => expect(window.location.hash).toBe('#plan'));
  expect(screen.getByRole('combobox', { name: 'Origin' })).toBeDefined();
  expect(screen.queryByRole('region', { name: 'Trip results' })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
