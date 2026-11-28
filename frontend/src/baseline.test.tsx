import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('application foundation', () => {
  it('renders an accessible shell without requesting external data', () => {
    const fetch = vi.fn(() => {
      throw new Error('The foundation must not fetch provider data.');
    });
    vi.stubGlobal('fetch', fetch);

    window.history.replaceState(null, '', '/#plan');
    render(<App />);

    expect(screen.getByRole('banner')).toBeDefined();
    expect(screen.getByRole('main')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Weather-aware truck routing',
    );
    expect(screen.queryByText('Development preview')).toBeNull();
    expect(screen.queryByText('Plan with the forecast in view.')).toBeNull();
    expect(screen.getByText(/No trip has been analyzed/)).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
