import React, { useEffect, useState } from 'react';
import { deleteComment, isCommentDeleted, mergeViewers, readModeration, setViewerState, type ViewerState } from '../moderation';
import { readHostBase } from '../deskLink';
import { Dock } from './Dock';

const ACTIONS: { state: ViewerState; label: string }[] = [
  { state: 'watching', label: 'Clear' },
  { state: 'muted', label: 'Mute' },
  { state: 'suspended', label: 'Suspend' },
  { state: 'kicked', label: 'Kick' },
  { state: 'banned', label: 'Ban' },
];

type HostLine = { id: string; user: string; text: string; from: 'listener' | 'producer' };

function viewerId(name: string) {
  return `v:${name.trim().toLowerCase()}`;
}

export function ModerationScreen() {
  const [store, setStore] = useState(readModeration);
  const [chat, setChat] = useState<HostLine[]>([]);
  const [hostReady, setHostReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const base = readHostBase();
    let stop = false;
    const tick = () => {
      void Promise.all([
        fetch(`${base}/api/chat`, { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() as Promise<{ messages?: HostLine[] }> : null))
          .then((body) => {
            if (stop) return;
            if (body && Array.isArray(body.messages)) {
              setHostReady(true);
              setChat(body.messages);
              setStore(mergeViewers(body.messages.filter((line) => line.from === 'listener').map((line) => ({ id: viewerId(line.user), name: line.user }))));
            } else {
              setHostReady(false);
            }
          })
          .catch(() => { if (!stop) setHostReady(false); }),
        fetch(`${base}/api/live`, { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() as Promise<{ callers?: { id: string; name: string }[] }> : null))
          .then((body) => {
            if (stop || !body || !Array.isArray(body.callers)) return;
            setStore(mergeViewers(body.callers.map((caller) => ({ id: viewerId(caller.name), name: caller.name }))));
          })
          .catch(() => undefined),
      ]);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.moderation') setStore(readModeration());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setState = (id: string, state: ViewerState) => {
    setError('');
    setNotice('');
    setStore(setViewerState(id, state));
  };

  const removeComment = (id: string) => {
    setError('');
    setNotice('');
    setStore(deleteComment(id));
    void fetch(`${readHostBase()}/api/chat?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      .then((response) => {
        if (!response.ok) throw new Error('delete failed');
        setChat((current) => current.filter((line) => line.id !== id));
        setNotice('Comment deleted.');
      })
      .catch(() => {
        setNotice('Comment hidden on this computer. Start the station on this computer to remove it for everyone.');
      });
  };

  const comments = hostReady ? chat : store.comments.filter((line) => line.text || line.deleted);

  return (
    <div className="prod host-layout moderation-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Moderation</p>
            <h1>Keep the room calm</h1>
            <p className="page-lede">People show up here when they comment or call in on this computer’s station. Mute, suspend, kick or ban them. Clear puts them back to watching.</p>
          </div>
        </div>
        {error && <p className="hint" role="alert">{error}</p>}
        {notice && <p className="hint" role="status">{notice}</p>}
        <Dock title="Listeners">
          <div className="stack">
            <p className="hint">Actions are saved on this computer and stay with each listener. Use Delete under Comments to remove a comment from the station page.</p>
            <ul className="rows">
              {store.viewers.length === 0 && (
                <li className="row-empty">
                  No listeners yet. People appear here as soon as they write in the station comments or join the voice line.
                </li>
              )}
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
                        onClick={() => setState(viewer.id, action.state)}
                        title={`Set ${viewer.name} to ${action.label}`}
                      >
                        {action.label}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        <Dock title="Comments">
          <div className="stack">
            <p className="hint">{hostReady ? 'Comments from the station page on this computer. Delete removes them for everyone.' : 'No live station found on this computer. Deleted comments are remembered here.'}</p>
            <ul className="rows">
              {comments.length === 0 && <li className="row-empty">No comments on the show yet.</li>}
              {comments.map((line) => {
                const hidden = !hostReady && 'deleted' in line && (line as { deleted?: boolean }).deleted;
                const gone = hidden || isCommentDeleted(line.id);
                return (
                  <li key={line.id} className="row-item">
                    <span className="grow">
                      {gone ? (
                        <span className="dim">Comment removed</span>
                      ) : (
                        <>
                          <b>{line.user}</b> {line.text}
                        </>
                      )}
                    </span>
                    {!gone && (
                      <button type="button" className="btn btn-stop btn-sm" onClick={() => removeComment(line.id)}>
                        Delete
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </Dock>
      </div>
    </div>
  );
}
