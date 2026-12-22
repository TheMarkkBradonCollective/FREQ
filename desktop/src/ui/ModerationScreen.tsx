import React, { useEffect, useState } from 'react';
import { deleteComment, readModeration, setViewerState, type ViewerState } from '../moderation';
import { Dock } from './Dock';

const ACTIONS: { state: ViewerState; label: string }[] = [
  { state: 'watching', label: 'Clear' },
  { state: 'muted', label: 'Mute' },
  { state: 'suspended', label: 'Suspend' },
  { state: 'kicked', label: 'Kick' },
  { state: 'banned', label: 'Ban' },
];

export function ModerationScreen() {
  const [store, setStore] = useState(readModeration);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.moderation') setStore(readModeration());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <div className="prod host-layout moderation-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Moderation</p>
            <h1>Keep the room calm</h1>
            <p className="page-lede">Mute, kick, suspend or ban someone on this show. Clear puts them back to watching.</p>
          </div>
        </div>
        <Dock title="Listeners">
          <ul className="rows">
            {store.viewers.length === 0 && <li className="row-empty">No listeners yet. People show up here when they join the live show.</li>}
            {store.viewers.map((viewer) => (
              <li key={viewer.id} className="row-item">
                <span className="grow">
                  <b>{viewer.name}</b> <span className={`state-chip state-${viewer.state}`}>{viewer.state}</span>
                </span>
                <span className="mod-actions">
                  {ACTIONS.map((action) => (
                    <button
                      key={action.state}
                      type="button"
                      className={`btn btn-sm ${viewer.state === action.state ? 'btn-on' : ''} ${action.state === 'banned' || action.state === 'kicked' ? 'btn-stop' : ''}`}
                      onClick={() => setStore(setViewerState(viewer.id, action.state))}
                    >
                      {action.label}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Dock>
        <Dock title="Comments">
          <ul className="rows">
            {store.comments.filter((line) => !line.deleted).length === 0 && <li className="row-empty">No comments on the show.</li>}
            {store.comments.map((line) => (
              <li key={line.id} className="row-item">
                <span className="grow">
                  {line.deleted ? (
                    <span className="dim">Comment removed</span>
                  ) : (
                    <>
                      <b>{line.user}</b> {line.text}
                    </>
                  )}
                </span>
                {!line.deleted && (
                  <button type="button" className="btn btn-stop btn-sm" onClick={() => setStore(deleteComment(line.id))}>
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Dock>
      </div>
    </div>
  );
}
