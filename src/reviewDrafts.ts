/** Local-only drafts. Photos are structured-cloned Blobs, never temporary object URLs. */
export interface ReviewDraft {
  key: string;
  dishId: string;
  profileId: string;
  opinionId: number | null;
  requestId: string;
  rating: number | null;
  comment: string;
  photo: Blob | null;
  photoId: string | null;
  photoName: string;
  photoLastModified: number;
  updatedAt: number;
}
export type DraftListing = ReviewDraft & { persisted: boolean };

const DATABASE = 'plan-bacon-drafts';
const STORE = 'reviews';
const PHOTOS = 'photos';
const STORAGE_TIMEOUT_MS = 8_000;
export const draftKey = (dishId: string, profileId: string, opinionId?: number) => JSON.stringify([dishId, profileId, opinionId ?? 'new']);

// Keep the latest unsaved snapshot available on in-app navigation if storage fails.
const memory = new Map<string, { draft: ReviewDraft | null; persisted: boolean }>();
const pending = new Map<string, Promise<void>>();
type DraftSnapshot = { draft: ReviewDraft; persisted: boolean };
type QueuedSave = { snapshot: DraftSnapshot; task: Promise<void> };
const queuedSaves = new Map<string, QueuedSave>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let abandoned = false;
    function abandon(message: string) {
      abandoned = true;
      clearTimeout(timeout);
      reject(new Error(message));
    }
    const timeout = setTimeout(() => abandon('El almacenamiento de borradores tarda demasiado en abrirse.'), STORAGE_TIMEOUT_MS);
    request.onupgradeneeded = () => {
      if (abandoned) { request.transaction?.abort(); return; }
      request.result.createObjectStore(STORE, { keyPath: 'key' });
      request.result.createObjectStore(PHOTOS, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => { clearTimeout(timeout); reject(request.error); };
    request.onblocked = () => abandon('El almacenamiento de borradores está ocupado.');
  });
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, photos: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction([STORE, PHOTOS], mode);
      const request = action(tx.objectStore(STORE), tx.objectStore(PHOTOS));
      const timeout = setTimeout(() => {
        try { tx.abort(); } catch { /* The transaction may already be finished. */ }
        reject(new Error('El almacenamiento de borradores tarda demasiado en responder.'));
      }, STORAGE_TIMEOUT_MS);
      // A successful request is not yet a committed write.
      tx.oncomplete = () => { clearTimeout(timeout); resolve(request.result); };
      tx.onabort = () => { clearTimeout(timeout); reject(tx.error ?? new Error('No se pudo guardar el borrador.')); };
      tx.onerror = () => { clearTimeout(timeout); reject(tx.error); };
    });
  } finally { db.close(); }
}

function enqueue(key: string, action: () => Promise<void>) {
  const task = (pending.get(key) ?? Promise.resolve()).catch(() => {}).then(action);
  pending.set(key, task);
  void task.finally(() => { if (pending.get(key) === task) pending.delete(key); }).catch(() => {});
  return task;
}

async function persistSnapshot(snapshot: DraftSnapshot) {
  const { draft } = snapshot;
  // Metadata and photo commit atomically. Moving the slider does not rewrite a 10 MB file.
  await transaction('readwrite', (store, photos) => {
    const before = store.get(draft.key);
    before.onsuccess = () => {
      if (before.result?.photoId !== draft.photoId) {
        if (draft.photo) photos.put({ key: draft.key, blob: draft.photo });
        else photos.delete(draft.key);
      }
      store.put({ ...draft, photo: null });
    };
    return before;
  });
  snapshot.persisted = true;
  if (memory.get(draft.key) === snapshot) memory.delete(draft.key);
}

export function saveDraft(draft: ReviewDraft): Promise<void> {
  const snapshot = { draft, persisted: false };
  memory.set(draft.key, snapshot);
  // Edits waiting behind the current transaction share one commit of the latest snapshot.
  const queued = queuedSaves.get(draft.key);
  if (queued && queued.snapshot.draft.requestId === draft.requestId) {
    queued.snapshot = snapshot;
    return queued.task;
  }
  const batch: QueuedSave = {
    snapshot,
    task: enqueue(draft.key, () => {
      if (queuedSaves.get(draft.key) === batch) queuedSaves.delete(draft.key);
      return persistSnapshot(batch.snapshot);
    }),
  };
  queuedSaves.set(draft.key, batch);
  return batch.task;
}

export async function readDraft(key: string): Promise<{ draft: ReviewDraft | null; persisted: boolean }> {
  await pending.get(key)?.catch(() => {});
  const cached = memory.get(key);
  if (cached && !cached.persisted) return cached;
  const draft = await transaction<ReviewDraft | undefined>('readonly', (store, photos) => {
    const get = store.get(key);
    const photo = photos.get(key);
    photo.onsuccess = () => { if (get.result) get.result.photo = photo.result?.blob ?? null; };
    return get;
  });
  return { draft: draft ?? null, persisted: true };
}

export async function listDrafts(dishId: string, profileId: string): Promise<DraftListing[]> {
  await Promise.allSettled(pending.values());
  const stored = await transaction<ReviewDraft[]>('readonly', (store, photos) => {
    const get = store.getAll();
    const images = photos.getAll();
    images.onsuccess = () => {
      const blobs = new Map<string, Blob>(images.result.map(p => [p.key, p.blob]));
      for (const draft of get.result) draft.photo = blobs.get(draft.key) ?? null;
    };
    return get;
  });
  const merged = new Map(stored.map(draft => [draft.key, draft]));
  for (const [key, cached] of memory) {
    if (cached.persisted) continue;
    if (cached.draft) merged.set(key, cached.draft); else merged.delete(key);
  }
  return [...merged.values()].filter(draft => draft.dishId === dishId && draft.profileId === profileId)
    .map(draft => ({ ...draft, persisted: memory.get(draft.key)?.persisted !== false }));
}

export function removeDraft(key: string, requestId: string) {
  // Changes made after removal was requested must run after it, even for the same request.
  queuedSaves.delete(key);
  const cached = memory.get(key);
  return enqueue(key, async () => {
    await transaction('readwrite', (store, photos) => {
      const get = store.get(key);
      get.onsuccess = () => {
        // A completed submission must never remove a newer draft from another tab.
        if (get.result?.requestId === requestId) { store.delete(key); photos.delete(key); }
      };
      return get;
    });
    if (cached?.draft?.requestId === requestId && memory.get(key) === cached) memory.delete(key);
  });
}
