import React, { useEffect, useState } from 'react';
import { useCrewDesk } from '../crewDesk';
import { BROADCAST_EVENT, readBroadcast } from '../broadcastSession';
import { copyText } from '../clipboard';
import { readHostBase } from '../deskLink';
import { Dock } from './Dock';
import { ShareLinks } from './ShareLinks';

const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'X', 'Other'];
const SITE = 'https://freq.themarkkbrandoncollective.workers.dev';

function id(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function DigitalScreen() {
  const [desk, update] = useCrewDesk();
  const [clipTitle, setClipTitle] = useState('');
  const [postText, setPostText] = useState('');
  const [platform, setPlatform] = useState(PLATFORMS[0]);
  const [handle, setHandle] = useState(() => readBroadcast().handle);
  const [stationName, setStationName] = useState(() => readBroadcast().stationName);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    const refresh = () => {
      const air = readBroadcast();
      if (air.handle) setHandle(air.handle);
      if (air.stationName) setStationName(air.stationName);
    };
    refresh();
    window.addEventListener(BROADCAST_EVENT, refresh);
    const tick = () => {
      void fetch(`${readHostBase()}/api/broadcast`, { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { handle?: string; stationName?: string } | null) => {
          if (body?.handle) setHandle(body.handle);
          if (body?.stationName) setStationName(body.stationName);
        })
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.clearInterval(timer);
    };
  }, []);

  const stationUrl = handle ? `${SITE}/?station=${handle}` : SITE;

  const addClip = () => {
    const title = clipTitle.trim();
    if (!title) return;
    update({ ...desk, clips: [{ id: id('clip'), title, note: '', publish: false }, ...desk.clips] });
    setClipTitle('');
  };

  const addPost = () => {
    const text = postText.trim();
    if (!text) return;
    update({ ...desk, posts: [{ id: id('post'), platform, text, ready: false }, ...desk.posts] });
    setPostText('');
  };

  const copyPost = (postId: string, text: string) => {
    void copyText(text).then((ok) => {
      setCopied(ok ? postId : '');
      window.setTimeout(() => setCopied(''), 1800);
    });
  };

  return (
    <div className="prod host-layout digital-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Digital</p>
            <h1>Clips and posts</h1>
            <p className="page-lede">Mark the best radio moments, then share your station link anywhere. Radio only — no video.</p>
          </div>
        </div>
        <section className="bcast-card">
          <span className="bcast-state"><i /> Station link</span>
          <p>
            {handle
              ? `${stationName || 'Your station'} · @${handle}`
              : 'Type a station name on On air. The link is made for you.'}
          </p>
          <ShareLinks url={stationUrl} title={stationName || 'FREQ station'} />
        </section>
        <Dock title="Highlights">
          <div className="stack">
            <p className="hint">Press Show on page to put a highlight on your station page as a radio clip. Nothing is sent to a social network from here.</p>
            <div className="row">
              <input className="input grow" value={clipTitle} placeholder="Highlight title" onChange={(event) => setClipTitle(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addClip()} />
              <button type="button" className="btn" disabled={!clipTitle.trim()} onClick={addClip}>Add highlight</button>
            </div>
            <ul className="rows">
              {desk.clips.length === 0 && <li className="row-empty">No highlights yet. Add the best moment from the show.</li>}
              {desk.clips.map((clip) => (
                <li key={clip.id} className="row-item">
                  <span className="grow stack">
                    <input className="input" aria-label="Highlight title" value={clip.title} onChange={(event) => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, title: event.target.value } : item) })} />
                    <input className="input" aria-label="Highlight note" value={clip.note} placeholder="What happens in the clip" onChange={(event) => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, note: event.target.value } : item) })} />
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${clip.publish ? 'btn-on' : ''}`}
                    title={clip.publish ? 'Shown on the station page. Click to hide.' : 'Show this highlight on the station page'}
                    onClick={() => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, publish: !item.publish } : item) })}
                  >
                    {clip.publish ? 'On station page' : 'Show on page'}
                  </button>
                  <button type="button" className="icon-btn danger" title="Remove highlight" aria-label="Remove highlight" onClick={() => update({ ...desk, clips: desk.clips.filter((item) => item.id !== clip.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        <Dock title="Social drafts">
          <div className="stack">
            <p className="hint">Write a post here, copy it, and paste it into the social app. Press Mark posted when it is live.</p>
            <div className="row">
              <select className="input select" aria-label="Platform" value={platform} onChange={(event) => setPlatform(event.target.value)}>
                {PLATFORMS.map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className="input grow" value={postText} placeholder="Draft a post" onChange={(event) => setPostText(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addPost()} />
              <button type="button" className="btn" disabled={!postText.trim()} onClick={addPost}>Add draft</button>
            </div>
            <ul className="rows">
              {desk.posts.length === 0 && <li className="row-empty">No drafts yet. Write one above for Instagram, TikTok, or X.</li>}
              {desk.posts.map((post) => (
                <li key={post.id} className="row-item">
                  <b>{post.platform}</b>
                  <input
                    className="input grow"
                    aria-label="Post text"
                    value={post.text}
                    onChange={(event) => update({ ...desk, posts: desk.posts.map((item) => item.id === post.id ? { ...item, text: event.target.value } : item) })}
                  />
                  <button type="button" className="btn btn-sm" title="Copy this post text" onClick={() => copyPost(post.id, `${post.text}${handle ? ` ${stationUrl}` : ''}`)}>
                    {copied === post.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${post.ready ? 'btn-on' : ''}`}
                    title={post.ready ? 'Posted. Click to mark as draft.' : 'Mark this post as posted'}
                    onClick={() => update({ ...desk, posts: desk.posts.map((item) => item.id === post.id ? { ...item, ready: !item.ready } : item) })}
                  >
                    {post.ready ? 'Posted ✓' : 'Mark posted'}
                  </button>
                  <button type="button" className="icon-btn danger" title="Remove draft" aria-label="Remove draft" onClick={() => update({ ...desk, posts: desk.posts.filter((item) => item.id !== post.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
      </div>
    </div>
  );
}
