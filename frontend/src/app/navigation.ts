import { useEffect, useState } from 'react';

export type JourneyView = 'landing' | 'plan' | 'results';
export function navigate(view: JourneyView, replace = false) {
  if (window.location.hash === `#${view}`) return;
  if (replace) {
    window.history.replaceState(null, '', `#${view}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = view;
    // Keep React's controlled view in the same update as a request start.
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
}
export function useJourneyView(): JourneyView {
  const read = (): JourneyView =>
    window.location.hash === '#results'
      ? 'results'
      : window.location.hash === '#plan'
        ? 'plan'
        : 'landing';
  const [view, setView] = useState(read);
  useEffect(() => {
    const change = () => setView(read());
    window.addEventListener('hashchange', change);
    change();
    return () => window.removeEventListener('hashchange', change);
  }, []);
  return view;
}
