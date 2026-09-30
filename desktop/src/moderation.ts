export type ViewerState = 'watching' | 'muted' | 'suspended' | 'kicked' | 'banned';

export type Viewer = {
  id: string;
  name: string;
  state: ViewerState;
};

export type ChatLine = {
  id: string;
  userId: string;
  user: string;
  text: string;
  deleted: boolean;
};

const KEY = 'freq.moderation';

const seed = (): { viewers: Viewer[]; comments: ChatLine[] } => ({
  viewers: [
    { id: 'v1', name: 'Nova', state: 'watching' },
    { id: 'v2', name: 'Kite', state: 'watching' },
    { id: 'v3', name: 'Marrow', state: 'watching' },
  ],
  comments: [
    { id: 'c1', userId: 'v1', user: 'Nova', text: 'This mix is filthy.', deleted: false },
    { id: 'c2', userId: 'v2', user: 'Kite', text: 'Drop the poll again.', deleted: false },
    { id: 'c3', userId: 'v3', user: 'Marrow', text: 'Can you take requests?', deleted: false },
  ],
});

type Store = { viewers: Viewer[]; comments: ChatLine[] };

function load(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '') as Store;
    if (parsed?.viewers && parsed?.comments) return parsed;
  } catch {
    /* use seed */
  }
  return seed();
}

function save(store: Store) {
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function readModeration(): Store {
  return load();
}

export function setViewerState(id: string, state: ViewerState): Store {
  const store = load();
  store.viewers = store.viewers.map((viewer) => (viewer.id === id ? { ...viewer, state } : viewer));
  save(store);
  return store;
}

export function deleteComment(id: string): Store {
  const store = load();
  store.comments = store.comments.map((line) => (line.id === id ? { ...line, deleted: true } : line));
  save(store);
  return store;
}
