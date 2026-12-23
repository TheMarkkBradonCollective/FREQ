import React from 'react';
import { STUDIO_SIGN_IN_ROLES, studioRoleChosen, writeStudioRole, type AppRole } from '../appRole';
import FreqMark from './FreqMark';

const ROLE_COPY: Record<string, { title: string; blurb: string; icon: string }> = {
  producer: { title: 'I run the station', blurb: 'Own the show, invite the team, go on air.', icon: '★' },
  host: { title: 'I am the host', blurb: 'Talk, run the set list, drive the show.', icon: '🎙' },
  dj: { title: 'I am the DJ', blurb: 'Mix records on decks and controllers.', icon: '◉' },
  production: { title: 'I run sound', blurb: 'Balance the mix everyone hears.', icon: '🎚' },
  moderator: { title: 'I run moderation', blurb: 'Watch chat and keep the room calm.', icon: '🛡' },
  broadcast: { title: 'I run broadcast', blurb: 'Watch the encoder and the station link.', icon: '📡' },
  digital: { title: 'I run digital', blurb: 'Clips, highlights and social posts.', icon: '✦' },
};

const STAGE_CARDS = [
  { name: 'Night Drive', tag: 'House · Live' },
  { name: 'Lofi Hour', tag: 'Chill · On air' },
  { name: 'Talk Radio', tag: 'Talk · Live' },
  { name: 'Soul FM', tag: 'R&B · Live' },
  { name: 'Bassline', tag: 'EDM · Live' },
  { name: 'Old School', tag: 'Hip-Hop · Live' },
];

type Props = {
  onChosen: (role: AppRole) => void;
};

/** First screen before sign-in: one bold identity, three simple steps, one click to pick your desk. */
export function Landing({ onChosen }: Props) {
  const pick = (role: AppRole) => {
    writeStudioRole(role);
    onChosen(role);
  };
  return (
    <div className="landing">
      <div className="landing-aurora" aria-hidden="true" />
      <header className="landing-nav">
        <div className="brand">
          <span className="brand-mark"><FreqMark size={30} /></span>
          <div>
            <b>FREQ STUDIO</b>
            <small>Radio, live. Own the air.</small>
          </div>
        </div>
        <span className="landing-pill"><i /> Radio only · No video</span>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <p className="landing-kicker">Go live in three clicks</p>
          <h1>
            Your station.<br />
            <span>On air in seconds.</span>
          </h1>
          <p className="landing-lede">
            No wall of settings. Pick who you are, sign in, press <b>Go on air</b>.
            FREQ remembers your setup. Listeners get one share link for every social app.
          </p>
          <ol className="landing-steps">
            <li><b>1</b><span>Pick your desk below</span></li>
            <li><b>2</b><span>Sign in once</span></li>
            <li><b>3</b><span>Press Go on air</span></li>
          </ol>

          <div className="landing-roles">
            {STUDIO_SIGN_IN_ROLES.map((role) => {
              const copy = ROLE_COPY[role.id] ?? { title: role.label, blurb: '', icon: '●' };
              const primary = role.id === 'producer';
              return (
                <button
                  key={role.id}
                  type="button"
                  className={`role-card ${primary ? 'role-card-main' : ''}`}
                  onClick={() => pick(role.id)}
                >
                  <span className="role-icon" aria-hidden="true">{copy.icon}</span>
                  <span className="role-text">
                    <b>{copy.title}</b>
                    <small>{copy.blurb}</small>
                  </span>
                  <span className="role-go">{primary ? 'Start here' : 'Open'}</span>
                </button>
              );
            })}
          </div>
          {studioRoleChosen() && (
            <p className="landing-remembered">Your desk is remembered on this computer. You can change it later in Settings.</p>
          )}
        </section>

        <section className="landing-stage" aria-label="FREQ station wall">
          <div className="cover-wall">
            {STAGE_CARDS.map((card, index) => (
              <div key={card.name} className={`cover-card cover-${index}`}>
                <div className="cover-art" aria-hidden="true">
                  <span>{card.name.slice(0, 1)}</span>
                </div>
                <div className="cover-meta">
                  <b>{card.name}</b>
                  <small>{card.tag}</small>
                </div>
                <span className="cover-live"><i /> LIVE</span>
              </div>
            ))}
          </div>
          <div className="stage-glow" aria-hidden="true" />
          <div className="stage-eq" aria-hidden="true">
            {Array.from({ length: 28 }).map((_, index) => (
              <span key={index} style={{ animationDelay: `${(index % 9) * 0.11}s` }} />
            ))}
          </div>
          <p className="stage-caption">One link. Every listener. Endless stations.</p>
        </section>
      </main>

      <footer className="landing-foot">
        <span>Works offline for local playback and controller use.</span>
        <span>Windows desktop + web</span>
      </footer>
    </div>
  );
}
