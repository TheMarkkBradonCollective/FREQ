import React, { useState } from 'react';
import { useCrewDesk } from '../crewDesk';
import { Dock } from './Dock';

const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'X', 'Other'];

function id(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function DigitalScreen() {
  const [desk, update] = useCrewDesk();
  const [clipTitle, setClipTitle] = useState('');
  const [postText, setPostText] = useState('');
  const [platform, setPlatform] = useState(PLATFORMS[0]);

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
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title="Clips">
          <div className="stack">
            <p className="hint">Digital media keeps the clips and what gets published. A clip marked publish shows on the station for listeners. Nothing is uploaded to a social network from here.</p>
            <div className="row">
              <input className="input grow" value={clipTitle} placeholder="Clip title" onChange={(event) => setClipTitle(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addClip()} />
              <button type="button" className="btn" onClick={addClip}>Add clip</button>
            </div>
            <ul className="rows">
              {desk.clips.length === 0 && <li className="row-empty">No clips yet. Mark a moment from the show.</li>}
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
