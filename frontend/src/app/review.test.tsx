import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TripPlanner from './TripPlanner';
vi.mock('../features/planner/LocationSearch', () => ({
  default: ({ label, onSelect }: { label: string; onSelect: (v: unknown) => void }) => (
    <button
      onClick={() =>
        onSelect({
          id: label,
          label,
          coordinates: label === 'Origin' ? [-87, 41] : [-83, 42],
        })
      }
    >
      {label}
    </button>
  ),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function prepare() {
  render(
    <TripPlanner getNow={() => new Date('2026-11-26T12:00:00Z')} timeZone="UTC" />,
  );
  fireEvent.click(screen.getByText('Origin'));
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  fireEvent.click(screen.getByText('Destination'));
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  fireEvent.change(screen.getByLabelText('Cargo weight (lb)'), {
    target: { value: '100' },
  });
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
}
const failure = () =>
  new Response(
    JSON.stringify({
      error: {
        message: 'Analysis provider unavailable.',
        fields: { load_weight_lb: ['Old cargo error'] },
      },
      request_id: 'request-abc',
    }),
    { status: 400 },
  );
it('retries a failed analysis using analysis and shows its request ID', async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(failure()));
  vi.stubGlobal('fetch', fetch);
  prepare();
  fireEvent.click(screen.getByRole('button', { name: 'Analyze routes' }));
  await screen.findByText('Request ID: request-abc');
  fireEvent.click(screen.getByRole('button', { name: 'Try again: Analyze routes' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls.map((call) => call[0])).toEqual([
    '/api/v1/route-analyses',
    '/api/v1/route-analyses',
  ]);
});
it('never attaches late field errors to the edited form', async () => {
  let resolve!: (v: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    ),
  );
  prepare();
  fireEvent.click(screen.getByRole('button', { name: 'Analyze routes' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit trip' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Cargo weight (lb)' }));
  fireEvent.change(screen.getByLabelText('Cargo weight (lb)'), {
    target: { value: '200' },
  });
  await act(async () => resolve(failure()));
  expect(screen.queryByText('Old cargo error')).toBeNull();
  expect(
    screen.getByLabelText('Cargo weight (lb)').getAttribute('aria-invalid'),
  ).not.toBe('true');
  expect(
    screen.queryByText(/earlier request failed after the trip was edited/),
  ).toBeNull();
});
it('aborts on unmount and ignores the eventual failure', async () => {
  let reject!: (error: Error) => void;
  let signal: AbortSignal | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn((_url, init: RequestInit) => {
      signal = init.signal as AbortSignal;
      return new Promise<Response>((_resolve, r) => {
        reject = r;
      });
    }),
  );
  prepare();
  fireEvent.click(screen.getByRole('button', { name: 'Analyze routes' }));
  cleanup();
  expect(signal?.aborted).toBe(true);
  await act(async () => reject(new Error('Late failure')));
});
