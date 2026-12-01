// Drafts keep the entered dish names and chosen catalog links on this device.
export interface DraftLine {
  key: string;
  name: string;
  choice?: string | null;
}

export interface MenuDraft {
  key: string;
  token: string;
  revision: string | null;
  lines: DraftLine[];
  updatedAt: number;
}

const memory = new Map<string, MenuDraft>();
export const menuDraftScope = (profile: string, restaurant: string, date: string) =>
  `plan-bacon:menu:1:${JSON.stringify([profile, restaurant, date])}:`;

export function readMenuDrafts(scope: string) {
  const drafts = new Map<string, MenuDraft>();
  let available = true;
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(scope)) continue;
      const value = storage.getItem(key);
      if (!value) continue;
      const draft = JSON.parse(value) as MenuDraft;
      if (draft.key === key && typeof draft.token === 'string' && Array.isArray(draft.lines) &&
        draft.lines.every(line => typeof line?.key === 'string' && typeof line.name === 'string' &&
          (line.choice == null || typeof line.choice === 'string'))) drafts.set(key, draft);
    }
  } catch { available = false; }
  for (const [key, draft] of memory) if (key.startsWith(scope)) drafts.set(key, draft);
  return { drafts: [...drafts.values()].sort((a, b) => b.updatedAt - a.updatedAt), available };
}

export const menuDraftPersisted = (draft: MenuDraft) => !memory.has(draft.key);

export function removeMenuDraft(draft: MenuDraft) {
  try {
    const value = window.localStorage.getItem(draft.key);
    const cached = memory.get(draft.key);
    if (value && ((JSON.parse(value) as MenuDraft).token === draft.token || cached?.token === draft.token)) {
      window.localStorage.removeItem(draft.key);
    }
  } catch { return false; }
  if (memory.get(draft.key)?.token === draft.token) memory.delete(draft.key);
  return true;
}

// Each open editor writes its own key. Finishing an older tab cannot erase another tab's work.
export function saveMenuDraft(draft: MenuDraft, previous: MenuDraft | null) {
  try {
    window.localStorage.setItem(draft.key, JSON.stringify(draft));
    memory.delete(draft.key);
  } catch {
    memory.set(draft.key, draft);
    return false;
  }
  if (previous && previous.key !== draft.key) removeMenuDraft(previous);
  return true;
}
