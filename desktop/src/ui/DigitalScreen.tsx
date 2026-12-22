import React, { useState } from 'react';
import { useCrewDesk } from '../crewDesk';
import { readBroadcast } from '../broadcastSession';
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
  const handle = readBroadcast().handle;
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
          <p className="mono">{handle ? `@${handle}` : 'Set a station ID on On air first.'}</p>
          <ShareLinks url={stationUrl} title="FREQ station" />
        </section>
        <Dock title="Highlights">
          <div className="stack">
            <p className="hint">A highlight marked Published shows on your station page as a radio clip. Nothing is uploaded to a social network from here.</p>
            <div className="row">
              <input className="input grow" value={clipTitle} placeholder="Highlight title" onChange={(event) => setClipTitle(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addClip()} />
              <button type="button" className="btn" onClick={addClip}>Add highlight</button>
            </div>
            <ul className="rows">
              {desk.clips.length === 0 && <li className="row-empty">No highlights yet. Mark a moment from the show.</li>}
              {desk.clips.map((clip) => (
                <li key={clip.id} className="row-item">
                  <span className="grow stack">
                    <input className="input" value={clip.title} onChange={(event) => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, title: event.target.value } : item) })} />
                    <input className="input" value={clip.note} placeholder="What happens in the clip" onChange={(event) => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, note: event.target.value } : item) })} />
                  </span>
                  <button type="button" className={`btn btn-sm ${clip.publish ? 'btn-on' : ''}`} onClick={() => update({ ...desk, clips: desk.clips.map((item) => item.id === clip.id ? { ...item, publish: !item.publish } : item) })}>
                    {clip.publish ? 'Published' : 'Publish'}
                  </button>
                  <button type="button" className="icon-btn danger" title="Remove" onClick={() => update({ ...desk, clips: desk.clips.filter((item) => item.id !== clip.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        <Dock title="Social drafts">
          <div className="stack">
            <div className="row">
              <select className="input select" value={platform} onChange={(event) => setPlatform(event.target.value)}>
                {PLATFORMS.map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className="input grow" value={postText} placeholder="Draft a post" onChange={(event) => setPostText(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addPost()} />
              <button type="button" className="btn" onClick={addPost}>Add draft</button>
            </div>
            <ul className="rows">
              {desk.posts.length === 0 && <li className="row-empty">No drafts yet.</li>}
              {desk.posts.map((post) => (
                <li key={post.id} className="row-item">
                  <b>{post.platform}</b>
                  <span className="grow">{post.text}</span>
                  <button type="button" className={`btn btn-sm ${post.ready ? 'btn-on' : ''}`} onClick={() => update({ ...desk, posts: desk.posts.map((item) => item.id === post.id ? { ...item, ready: !item.ready } : item) })}>
                    {post.ready ? 'Ready' : 'Draft'}
                  </button>
                  <button type="button" className="icon-btn danger" title="Remove" onClick={() => update({ ...desk, posts: desk.posts.filter((item) => item.id !== post.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
      </div>
    </div>
  );
}
