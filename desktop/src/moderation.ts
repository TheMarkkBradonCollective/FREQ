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

/** Add people seen in chat or callers, keeping the state already chosen for them. */
export function mergeViewers(people: { id: string; name: string }[]): Store {
  const store = load();
  const seen = new Set(store.viewers.map((viewer) => viewer.id));
  let changed = false;
  for (const person of people) {
    if (!person.id || !person.name.trim() || seen.has(person.id)) continue;
    seen.add(person.id);
    store.viewers.push({ id: person.id, name: person.name.trim().slice(0, 40), state: 'watching' });
    changed = true;
  }
  if (changed) save(store);
  return store;
}

export function setViewerState(id: string, state: ViewerState): Store {
  const store = load();
  store.viewers = store.viewers.map((viewer) => (viewer.id === id ? { ...viewer, state } : viewer));
  save(store);
  return store;
}

export function deleteComment(id: string): Store {
  const store = load();
  if (store.comments.some((line) => line.id === id)) {
    store.comments = store.comments.map((line) => (line.id === id ? { ...line, deleted: true } : line));
  } else {
    store.comments.push({ id, userId: '', user: '', text: '', deleted: true });
  }
  save(store);
  return store;
}

export function isCommentDeleted(id: string): boolean {
  return load().comments.some((line) => line.id === id && line.deleted);
}
