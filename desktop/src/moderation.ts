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

const emptyStore = (): { viewers: Viewer[]; comments: ChatLine[] } => ({
  viewers: [],
  comments: [],
});

type Store = { viewers: Viewer[]; comments: ChatLine[] };

function load(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '') as Store;
    if (parsed?.viewers && parsed?.comments) return parsed;
  } catch {
    /* start empty */
  }
  return emptyStore();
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
