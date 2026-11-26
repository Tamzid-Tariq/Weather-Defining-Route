import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TripPlanner from '../../app/TripPlanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const fixedNow = () => new Date('2026-11-26T12:35:00Z');

function controls() {
  return {
    departure: screen.getByLabelText('Departure date and time') as HTMLInputElement,
    cargo: screen.getByLabelText('Cargo weight (lb)') as HTMLInputElement,
  };
}

describe('prioritized trip details', () => {
  it('shows editable date/time, browser timezone and pounds without sending data', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<TripPlanner getNow={fixedNow} timeZone="UTC" />);
    const { departure, cargo } = controls();
    expect(departure.type).toBe('datetime-local');
    expect(departure.value).toBe('2026-11-26T13:00');
    expect(screen.getByText(/UTC\+00:00/)).toBeDefined();
    expect(cargo.inputMode).toBe('numeric');
    fireEvent.change(departure, { target: { value: '2026-11-26T14:30' } });
    fireEvent.blur(departure);
    fireEvent.change(cargo, { target: { value: '35000' } });
    fireEvent.blur(cargo);
    expect(cargo.value).toBe('35,000');
    fireEvent.focus(cargo);
    expect(cargo.value).toBe('35000');
    expect(departure.value).toBe('2026-11-26T14:30');
    fireEvent.submit(screen.getByRole('form', { name: 'Trip details' }));
    expect(
      (screen.getByRole('button', { name: 'Analyze routes' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByText(/No trip has been analyzed/)).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['', '-1', '100001', '1.5', '1e3'])(
    'shows an associated error for invalid cargo %s',
    (value) => {
      render(<TripPlanner getNow={fixedNow} timeZone="UTC" />);
      const { cargo } = controls();
      fireEvent.change(cargo, { target: { value } });
      fireEvent.blur(cargo);
      const error = screen.getByRole('alert');
      expect(cargo.getAttribute('aria-invalid')).toBe('true');
      expect(cargo.getAttribute('aria-describedby')).toContain(error.id);
      fireEvent.change(cargo, { target: { value: '100000' } });
      fireEvent.blur(cargo);
      expect(cargo.value).toBe('100,000');
      expect(cargo.getAttribute('aria-invalid')).toBe('false');
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it.each([
    ['', /Choose a departure/],
    ['2026-11-26T12:34', /past/],
    ['2026-11-28T12:36', /48 hours/],
  ])('validates departure on blur: %s', (value, message) => {
    render(<TripPlanner getNow={fixedNow} timeZone="UTC" />);
    const { departure } = controls();
    fireEvent.change(departure, { target: { value } });
    fireEvent.blur(departure);
    expect(screen.getByRole('alert').textContent).toMatch(message);
    expect(departure.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(departure, { target: { value: '2026-11-28T12:35' } });
    fireEvent.blur(departure);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uses the current clock again when the user returns to a field', () => {
    let now = fixedNow();
    render(<TripPlanner getNow={() => now} timeZone="UTC" />);
    now = new Date('2026-11-26T14:00Z');
    fireEvent.blur(controls().departure);
    expect(screen.getByRole('alert').textContent).toMatch(/past/);
  });

  it('requires a UTC offset for a repeated local time and accepts either valid occurrence', () => {
    render(
      <TripPlanner
        getNow={() => new Date('2026-11-01T04:30Z')}
        timeZone="America/New_York"
      />,
    );
    const { departure } = controls();
    fireEvent.change(departure, { target: { value: '2026-11-01T01:30' } });
    fireEvent.blur(departure);
    expect(screen.getByRole('alert').textContent).toMatch(/occurs twice/);
    const offset = screen.getByLabelText('UTC offset');
    fireEvent.change(offset, { target: { value: '-04:00' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(offset, { target: { value: '-05:00' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rejects a nonexistent local time without silently changing the entry', () => {
    render(
      <TripPlanner
        getNow={() => new Date('2026-03-08T05:00Z')}
        timeZone="America/New_York"
      />,
    );
    const { departure } = controls();
    fireEvent.change(departure, { target: { value: '2026-03-08T02:30' } });
    fireEvent.blur(departure);
    expect(departure.value).toBe('2026-03-08T02:30');
    expect(screen.getByRole('alert').textContent).toMatch(/does not exist/);
  });
});
