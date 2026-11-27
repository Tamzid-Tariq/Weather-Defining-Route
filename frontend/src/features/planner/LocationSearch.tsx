import { useEffect, useId, useRef, useState } from 'react';
import { searchPlaces, type Place } from '../../api/preview';

interface Props {
  error?: string | null;
  onProviderMode?: (mode: 'mock' | 'live') => void;
  label: string;
  selected: Place | null;
  onSelect: (place: Place | null) => void;
}

export default function LocationSearch({
  label,
  selected,
  onSelect,
  error,
  onProviderMode,
}: Props) {
  const id = useId();
  const modeCallback = useRef(onProviderMode);
  modeCallback.current = onProviderMode;
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [message, setMessage] = useState(
    'Type at least 3 characters, then select a location.',
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [mode, setMode] = useState<'mock' | 'live' | null>(null);
  const [blurred, setBlurred] = useState(false);
  const validationError =
    error ||
    (blurred && query.trim() && !selected
      ? 'Select a location from the search results.'
      : null);
  const cache = useRef(new Map<string, Awaited<ReturnType<typeof searchPlaces>>>());

  useEffect(() => {
    if (selected) {
      setQuery(selected.label);
      setPlaces([]);
      setOpen(false);
      return;
    }
    const trimmed = query.trim();
    setPlaces([]);
    setActive(-1);
    if (trimmed.length < 3) {
      setMessage('Type at least 3 characters, then select a location.');
      return;
    }
    const controller = new AbortController();
    let current = true;
    setMessage('Searching…');
    const timeout = window.setTimeout(() => {
      const cached = cache.current.get(trimmed);
      const pending = cached
        ? Promise.resolve(cached)
        : searchPlaces(trimmed, controller.signal);
      void pending
        .then((result) => {
          if (!current) return;
          if (result.mode === 'mock') cache.current.set(trimmed, result);
          setMode(result.mode);
          modeCallback.current?.(result.mode);
          setPlaces(result.places);
          setOpen(true);
          setMessage(
            result.places.length
              ? 'Select a location from the results.'
              : 'No matches. Try another location.',
          );
        })
        .catch((error: unknown) => {
          if (current && !controller.signal.aborted)
            setMessage(
              error instanceof Error ? error.message : 'Search failed. Try again.',
            );
        });
    }, 300);
    return () => {
      current = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [query, selected]);

  const choose = (place: Place) => {
    onSelect(place);
    setQuery(place.label);
    setOpen(false);
    setMessage('Location selected.');
  };
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        autoComplete="off"
        maxLength={200}
        value={selected?.label ?? query}
        aria-autocomplete="list"
        aria-expanded={open && places.length > 0}
        aria-controls={`${id}-results`}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        aria-describedby={`${id}-help${validationError ? ` ${id}-error` : ''}`}
        aria-invalid={Boolean(validationError)}
        placeholder={label === 'Origin' ? 'e.g. Chicago' : 'e.g. Detroit'}
        onChange={(event) => {
          onSelect(null);
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (!selected) setOpen(true);
        }}
        onBlur={(event) => {
          setBlurred(true);
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget))
            setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            setActive(-1);
          }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && places.length) {
            event.preventDefault();
            setOpen(true);
            setActive(
              (index) =>
                (index + (event.key === 'ArrowDown' ? 1 : -1) + places.length) %
                places.length,
            );
          }
          if (event.key === 'Enter' && open && active >= 0) {
            event.preventDefault();
            choose(places[active]);
          }
        }}
        className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-slate-700 focus:ring-2 focus:ring-slate-200 aria-invalid:border-slate-600"
      />
      <ul
        id={`${id}-results`}
        role="listbox"
        aria-label={`${label} suggestions`}
        hidden={!open || places.length === 0}
        className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
      >
        {places.map((place, index) => (
          <li
            key={place.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={active === index}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
            className={`flex min-h-12 w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left text-sm ${active === index ? 'bg-slate-100 text-blue-900' : 'hover:bg-slate-50'}`}
          >
            {place.label}
          </li>
        ))}
      </ul>
      <p
        id={`${id}-help`}
        role="status"
        className="mt-2 text-xs leading-5 text-slate-600"
      >
        {selected ? 'Location selected.' : message}
        {mode === 'mock'
          ? ' Mock search: sample places only.'
          : mode === 'live'
            ? ' Search by TomTom.'
            : ''}
      </p>
      {validationError && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-slate-700">
          {validationError}
        </p>
      )}
    </div>
  );
}
