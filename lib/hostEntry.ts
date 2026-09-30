import { AppView } from '../types';
import { isDesktopHost } from './desktopHost';

/** LAN / WiFi hosting never requires a FREQ cloud account (FREQ Host Studio or dev bridge). */
export function localWifiHostRequiresAccount(): boolean {
  return false;
}

/** First screen where an unsigned host can go live on the local network. */
export function localHostEntryView(): AppView {
  return isDesktopHost() ? AppView.STUDIO : AppView.HOST_APPS;
}

export function isUnsignedLocalHostView(view: AppView): boolean {
  return view === AppView.STUDIO || view === AppView.HOST_APPS;
}
