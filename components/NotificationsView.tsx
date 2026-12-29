import React from 'react';
import { AppNotification } from '../types';
import { Bell, Calendar, Check, Megaphone, Radio } from './FreqIcons';
import SwipeRow from './SwipeRow';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  /** Mark one alert read (used by the row swipe action). */
  onMarkRead?: (id: string) => void;
}

const ICON: Record<AppNotification['type'], { icon: React.ElementType; tone: string }> = {
  LIVE: { icon: Radio, tone: 'bg-tw-live text-white' },
  REMINDER: { icon: Calendar, tone: 'bg-tw-purple text-white' },
  ANNOUNCEMENT: { icon: Megaphone, tone: 'bg-tw-border text-tw-text' },
};

const NotificationsView: React.FC<NotificationsViewProps> = ({ notifications, onMarkAllRead, onMarkRead }) => (
  <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
    <div className="mb-4 flex items-center justify-between">
      <h1 className="text-2xl font-bold text-tw-text">Alerts</h1>
      {notifications.length > 0 && (
        <button
          type="button"
          onClick={onMarkAllRead}
          className="flex h-8 items-center gap-1.5 rounded-md bg-tw-border px-3 text-xs font-semibold text-tw-text hover:bg-tw-hover"
        >
          <Check className="h-3.5 w-3.5" /> Mark all read
        </button>
      )}
    </div>

    {notifications.length === 0 ? (
      <div className="freq-glass rounded-2xl py-14 text-center text-tw-muted">
        <Bell className="mx-auto mb-4 h-12 w-12 opacity-30" />
        <p className="text-base font-bold text-white">No alerts yet</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed">
          Follow a station from its page, and alerts show up here when it goes on air.
        </p>
      </div>
    ) : (
      <>
        <p className="mb-2 text-[11px] font-semibold text-tw-muted md:hidden">Swipe a row left to mark it read.</p>
        <ul className="freq-edge-fade space-y-2">
          {notifications.map((notification, index) => {
            const { icon: Icon, tone } = ICON[notification.type];
            return (
              <li key={notification.id} data-reveal style={{ '--reveal-i': Math.min(index, 6) } as React.CSSProperties}>
                <SwipeRow
                  className="rounded-lg"
                  width={124}
                  actionsLabel={`Actions for ${notification.title}`}
                  actions={(
                    <button
                      type="button"
                      disabled={notification.read || !onMarkRead}
                      onClick={() => onMarkRead?.(notification.id)}
                      aria-label={notification.read ? `${notification.title} is already read` : `Mark ${notification.title} as read`}
                      className="freq-btn h-9 w-full justify-center text-xs disabled:opacity-50"
                    >
                      {notification.read ? 'Read' : 'Mark read'}
                    </button>
                  )}
                >
                  <div className={`flex items-start gap-3 p-3.5 ${notification.read ? 'opacity-80' : ''}`}>
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${tone}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <h2 className={`text-sm font-semibold leading-5 ${notification.read ? 'text-tw-muted' : 'text-tw-text'}`}>{notification.title}</h2>
                        <span className="shrink-0 text-xs text-tw-muted">{notification.timestamp}</span>
                      </div>
                      <p className="mt-0.5 text-sm leading-relaxed text-tw-muted">{notification.message}</p>
                    </div>
                    {!notification.read && <i className="mt-2 h-2 w-2 shrink-0 rounded-full bg-tw-purple" />}
                  </div>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
      </>
    )}
  </div>
);

export default NotificationsView;
