import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-preview.json';
import { previewRoutes, searchPlaces, type PreviewTrip } from '../../api/preview';
import TripPlanner from '../../app/TripPlanner';
import LocationSearch from './LocationSearch';
import RoutePreviewResults from './RoutePreviewResults';

const now = () => new Date('2026-11-26T12:00:00Z');
const origin = {
  id: 'chi',
  label: 'Chicago, IL, USA',
  coordinates: [-87.6298, 41.8781],
};
const destination = {
  id: 'det',
  label: 'Detroit, MI, USA',
  coordinates: [-83.0458, 42.3314],
};
const signal = () => new AbortController().signal;
const response = (value: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(value), { status, headers });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('route preview boundaries', () => {
  it('reads the shared backend fixture and posts only normalized trip input', async () => {
    const fetch = vi.fn().mockResolvedValue(response(fixture));
    vi.stubGlobal('fetch', fetch);
    const trip = fixture.request as PreviewTrip;
    const preview = await previewRoutes(trip, signal());
    expect(preview.routes).toHaveLength(3);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(trip);
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/route-previews');
  });

  it.each([
    { ...fixture, assessment: 'safe' },
    { ...fixture, provider_mode: 'unknown' },
    { ...fixture, routes: [{ ...fixture.routes[0], distance_miles: -1 }] },
    { ...fixture, routes: [{ ...fixture.routes[0], checkpoints: [] }] },
    { ...fixture, routes: [fixture.routes[0], fixture.routes[0]] },
  ])('rejects malformed route responses', async (value) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(value)));
    await expect(
      previewRoutes(fixture.request as PreviewTrip, signal()),
    ).rejects.toThrow('invalid response');
  });

  it('reports a quota wait without losing field details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(
          {
            error: {
              message: 'Slow down.',
              fields: { origin: ['Select a place.'] },
            },
          },
          429,
          { 'Retry-After': '30' },
        ),
      ),
    );
    await expect(
      previewRoutes(fixture.request as PreviewTrip, signal()),
    ).rejects.toMatchObject({
      message: 'Slow down. Try again in 30 seconds.',
      details: { origin: ['Select a place.'] },
    });
  });

  it('requires valid coordinates and an explicit search provider mode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ places: [origin] })));
    await expect(searchPlaces('Chicago', signal())).rejects.toThrow('invalid response');
  });
});

describe('incremental planner', () => {
  it('offers exactly three accessible intervals and defaults to 25 miles', () => {
    render(<TripPlanner getNow={now} timeZone="UTC" />);
    expect(screen.getAllByRole('radio', { hidden: true })).toHaveLength(3);
    expect(
      (screen.getByRole('radio', { name: '25 mi', hidden: true }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '10 mi', hidden: true }));
    expect(
      (screen.getByRole('radio', { name: '10 mi', hidden: true }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: /^Continue/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('debounces search, requires selection and supports keyboard choices', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response({ places: [origin] }, 200, { 'X-Provider-Mode': 'mock' }),
      );
    vi.stubGlobal('fetch', fetch);
    const select = vi.fn();
    render(<LocationSearch label="Origin" selected={null} onSelect={select} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Ch' } });
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'Chi' } });
    expect(fetch).not.toHaveBeenCalled();
    await screen.findByRole('option', { name: origin.label });
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-activedescendant')).toBeTruthy();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(select).toHaveBeenLastCalledWith(origin);
  });

  it('cancels old searches and ignores a late response after a newer query', async () => {
    vi.useFakeTimers();
    const pending: { signal: AbortSignal; resolve: (response: Response) => void }[] =
      [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((resolve) => {
            pending.push({ signal: init.signal as AbortSignal, resolve });
          }),
      ),
    );
    render(<LocationSearch label="Origin" selected={null} onSelect={vi.fn()} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Chi' } });
    await act(async () => {
      vi.advanceTimersByTime(299);
    });
    expect(pending).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(pending).toHaveLength(1);
    fireEvent.change(input, { target: { value: 'Det' } });
    expect(pending[0].signal.aborted).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1].resolve(
        response({ places: [destination] }, 200, { 'X-Provider-Mode': 'mock' }),
      );
    });
    expect(screen.getByRole('option', { name: destination.label })).toBeDefined();
    await act(async () => {
      pending[0].resolve(
        response({ places: [origin] }, 200, { 'X-Provider-Mode': 'mock' }),
      );
    });
    expect(screen.queryByRole('option', { name: origin.label })).toBeNull();
    expect(screen.getByRole('option', { name: destination.label })).toBeDefined();
  });

  it('ties server location errors to the corresponding input', () => {
    render(
      <LocationSearch
        label="Origin"
        selected={null}
        onSelect={vi.fn()}
        error="Select a valid origin."
      />,
    );
    const input = screen.getByRole('combobox');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain(
      screen.getByRole('alert').id,
    );
  });

  it('submits selected coordinates, preserves interval, shows alternatives and marks edits stale without fetching', async () => {
    const submissions: PreviewTrip[] = [];
    const fetch = vi.fn((url: string, init?: RequestInit) => {
      if (init?.body) submissions.push(JSON.parse(String(init.body)) as PreviewTrip);
      return Promise.resolve(
        url.includes('/places')
          ? response({ places: [url.includes('Chi') ? origin : destination] }, 200, {
              'X-Provider-Mode': 'mock',
            })
          : response(fixture),
      );
    });
    vi.stubGlobal('fetch', fetch);
    render(<TripPlanner getNow={now} timeZone="UTC" />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Origin' }), {
      target: { value: 'Chi' },
    });
    fireEvent.click(await screen.findByRole('option', { name: origin.label }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), {
      target: { value: 'Det' },
    });
    fireEvent.click(await screen.findByRole('option', { name: destination.label }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.change(screen.getByLabelText('Cargo weight (lb)'), {
      target: { value: '35000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.click(screen.getByRole('radio', { name: '50 mi' }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Preview routes & ETAs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
    await screen.findByRole('heading', { name: 'Routes & checkpoint ETAs' });
    const post = fetch.mock.calls.find(([url]) => url === '/api/v1/route-previews');
    expect(post).toBeDefined();
    expect(submissions).toHaveLength(1);
    expect(submissions[0].checkpoint_interval_miles).toBe(50);
    expect(submissions[0].origin.coordinates).toEqual(origin.coordinates);
    expect(submissions[0].load_weight_lb).toBe(35000);
    expect(screen.getByText(/Mock mode · Fictional sample routes/)).toBeDefined();
    expect(screen.getAllByRole('button', { name: /Route [ABC]/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /Route B/ }));
    expect(screen.getByRole('table').textContent).toContain('Route B');
    const calls = fetch.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Edit trip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Checkpoint interval' }));
    fireEvent.click(screen.getByRole('radio', { name: '10 mi' }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    await screen.findByText(/Out of date/);
    expect(fetch.mock.calls.length).toBe(calls);
    fetch.mockResolvedValueOnce(
      response({ error: { message: 'Quota unavailable.' } }, 503, {
        'Retry-After': '30',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview routes & ETAs' }));
    await screen.findByText(/Quota unavailable. Try again in 30 seconds./);
    expect(screen.getByRole('table').textContent).toContain('Route B');
    expect(screen.getByText(/Out of date/)).toBeDefined();
  });

  it('provides a visible no-routes state and labels proportional ETAs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ ...fixture, routes: [] })),
    );
    const empty = await previewRoutes(fixture.request as PreviewTrip, signal());
    const view = render(
      <RoutePreviewResults preview={empty} stale={false} timeZone="UTC" />,
    );
    expect(screen.getByText(/No routes were returned/)).toBeDefined();
    view.unmount();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response({
          ...fixture,
          routes: [
            {
              ...fixture.routes[0],
              eta_method: 'distance_proportional',
              warnings: ['ETA_APPROXIMATED'],
            },
          ],
        }),
      ),
    );
    const approximate = await previewRoutes(fixture.request as PreviewTrip, signal());
    render(<RoutePreviewResults preview={approximate} stale={false} timeZone="UTC" />);
    await waitFor(() => expect(screen.getByText(/Approximate ETA/)).toBeDefined());
  });
});
