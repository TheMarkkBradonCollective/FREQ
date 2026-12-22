import { useEffect, useState } from 'react';

export type Layout = 'phone' | 'tablet' | 'desktop';

const DESKTOP_QUERY = '(min-width: 1024px)';
const TABLET_QUERY = '(min-width: 768px) and (max-width: 1023.98px)';

function readLayout(): Layout {
  if (typeof window === 'undefined') return 'phone';
  if (window.matchMedia(DESKTOP_QUERY).matches) return 'desktop';
  if (window.matchMedia(TABLET_QUERY).matches) return 'tablet';
  return 'phone';
}

/** Phone = under 768px. Tablet = 768px to 1023px. Desktop = 1024px and up. */
export function useLayout(): Layout {
  const [layout, setLayout] = useState<Layout>(readLayout);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const desktop = window.matchMedia(DESKTOP_QUERY);
    const tablet = window.matchMedia(TABLET_QUERY);
    const update = () => setLayout(readLayout());
    update();
    desktop.addEventListener('change', update);
    tablet.addEventListener('change', update);
    return () => {
      desktop.removeEventListener('change', update);
      tablet.removeEventListener('change', update);
    };
  }, []);

  return layout;
}
