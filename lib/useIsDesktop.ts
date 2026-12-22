import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)';

/** True on wide screens where the desktop web console layout is used. */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(QUERY).matches);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia(QUERY);
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return desktop;
}
