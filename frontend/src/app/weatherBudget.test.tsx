import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TripPlanner from './TripPlanner';
import type { WizardProps } from '../features/planner/PlannerWizard';

vi.mock('../features/planner/PlannerWizard', () => ({
  default: ({ onLocation, onChange, onSubmit, values, errorContent }: WizardProps) => (
    <>
      <button
        onClick={() => {
          onLocation('origin', {
            id: 'origin',
            label: 'Las Vegas',
            coordinates: [-115.14, 36.17],
          });
          onLocation('destination', {
            id: 'destination',
            label: 'Detroit',
            coordinates: [-83.05, 42.33],
          });
          onChange('cargoWeight', '40000');
        }}
      >
        Set trip
      </button>
      <select
        aria-label="Checkpoint interval"
        value={values.checkpointInterval}
        onChange={(event) => onChange('checkpointInterval', event.target.value)}
      >
        {[10, 25, 50].map((interval) => (
          <option key={interval} value={interval}>
            {interval} mi
          </option>
        ))}
      </select>
      <button onClick={() => onSubmit(true)}>Analyze routes</button>
      {errorContent}
    </>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function prepare(interval = '10') {
  render(
    <TripPlanner
      getNow={() => new Date('2026-11-28T00:00:00Z')}
      timeZone="Asia/Dhaka"
    />,
  );
  fireEvent.click(screen.getByText('Set trip'));
  fireEvent.change(screen.getByLabelText('Checkpoint interval'), {
    target: { value: interval },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Analyze routes' }));
}

function failure(code = 'WEATHER_BUDGET_EXCEEDED') {
  return new Response(
    JSON.stringify({
      error: { code, message: 'Choose a larger interval or shorter trip.' },
      request_id: 'budget-request-id',
    }),
    { status: 422 },
  );
}

it.each([25, 50])(
  'explicitly retries analysis with %i mi and preserves the trip',
  async (interval) => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => Promise.resolve(failure()))
      .mockImplementation(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetch);
    prepare();
    await screen.findByText('Request ID: budget-request-id');
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: `Retry with ${interval} mi` }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const original = JSON.parse(fetch.mock.calls[0][1].body);
    const retried = JSON.parse(fetch.mock.calls[1][1].body);
    expect(original.checkpoint_interval_miles).toBe(10);
    expect(retried).toEqual({ ...original, checkpoint_interval_miles: interval });
    expect(fetch.mock.calls[1][0]).toBe('/api/v1/route-analyses');
    expect(screen.getByRole('region', { name: 'Trip summary' }).textContent).toContain(
      `every ${interval} mi`,
    );
    expect(
      screen.queryByRole('button', { name: `Retry with ${interval} mi` }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit trip' }));
    expect(
      (screen.getByLabelText('Checkpoint interval') as HTMLSelectElement).value,
    ).toBe(String(interval));
    expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  },
);

it('offers only 50 mi after a 25 mi failure and review after a 50 mi failure', async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(failure()));
  vi.stubGlobal('fetch', fetch);
  prepare('25');
  await screen.findByRole('button', { name: 'Retry with 50 mi' });
  expect(screen.queryByRole('button', { name: 'Retry with 25 mi' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry with 50 mi' }));
  await screen.findByText('Request ID: budget-request-id');
  expect(screen.queryByRole('button', { name: /Retry with/ })).toBeNull();
  expect(screen.getByText(/shorter trip/i)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Review trip options' }));
  expect(
    (screen.getByLabelText('Checkpoint interval') as HTMLSelectElement).value,
  ).toBe('50');
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('uses the API code rather than matching the message for budget recovery', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(failure('UNSUPPORTED_GEOMETRY'))),
  );
  prepare();
  await screen.findByText('Request ID: budget-request-id');
  expect(screen.queryByRole('button', { name: /Retry with/ })).toBeNull();
  expect(
    screen.getByRole('button', { name: 'Try again: Analyze routes' }),
  ).toBeDefined();
});
