import { useEffect } from 'react';

let stageCount = 0;

/**
 * H6: stage the focus.
 * While a sheet or dialog is open, the page behind it dims and the open
 * overlay becomes the only active layer. Reference counted so stacked
 * dialogs do not clear each other.
 */
export function useFocusStage(active: boolean) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    stageCount += 1;
    root.dataset.freqFocusStage = 'on';
    return () => {
      stageCount = Math.max(0, stageCount - 1);
      if (stageCount === 0) delete root.dataset.freqFocusStage;
    };
  }, [active]);
}
