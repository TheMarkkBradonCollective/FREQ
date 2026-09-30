export type ShowClip = {
  id: string;
  title: string;
  note: string;
  publish: boolean;
};

export type SocialDraft = {
  id: string;
  platform: string;
  text: string;
  ready: boolean;
};

export type ShowCue = {
  id: string;
  clock: string;
  department: string;
  text: string;
  done: boolean;
};

export type CrewDeskState = {
  at: number;
  broadcastLog: string;
  clips: ShowClip[];
  posts: SocialDraft[];
  producerNotes: string;
  cues: ShowCue[];
};

export function emptyCrewDesk(): CrewDeskState {
  return {
    at: 0,
    broadcastLog: '',
    clips: [],
    posts: [],
    producerNotes: '',
    cues: [],
  };
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function normalizeCrewDesk(raw: unknown): CrewDeskState {
  const base = emptyCrewDesk();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<CrewDeskState>;
  const clips = Array.isArray(body.clips) ? body.clips : [];
  const posts = Array.isArray(body.posts) ? body.posts : [];
  const cues = Array.isArray(body.cues) ? body.cues : [];
  return {
    at: Number.isFinite(Number(body.at)) ? Number(body.at) : 0,
    broadcastLog: text(body.broadcastLog, 2000),
    producerNotes: text(body.producerNotes, 2000),
    clips: clips.slice(0, 40).map((item, index) => {
      const clip = item && typeof item === 'object' ? item as Partial<ShowClip> : {};
      return {
        id: text(clip.id, 40) || `clip-${index}`,
        title: text(clip.title, 120),
        note: text(clip.note, 400),
        publish: Boolean(clip.publish),
      };
    }),
    posts: posts.slice(0, 40).map((item, index) => {
      const post = item && typeof item === 'object' ? item as Partial<SocialDraft> : {};
      return {
        id: text(post.id, 40) || `post-${index}`,
        platform: text(post.platform, 40) || 'Instagram',
        text: text(post.text, 500),
        ready: Boolean(post.ready),
      };
    }),
    cues: cues.slice(0, 60).map((item, index) => {
      const cue = item && typeof item === 'object' ? item as Partial<ShowCue> : {};
      return {
        id: text(cue.id, 40) || `cue-${index}`,
        clock: text(cue.clock, 16),
        department: text(cue.department, 40) || 'Show Control',
        text: text(cue.text, 240),
        done: Boolean(cue.done),
      };
    }),
  };
}
