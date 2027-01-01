import { WordCard, defaultCards } from '@/data/words';

export const STORAGE_KEY = 'flashcard-state';
export const ADMIN_SESSION_KEY = 'flashcard-admin';

export function profileStateKey(profileId: string): string {
  return `flashcard-state-${profileId}`;
}

/**
 * Cards are shared by every profile and live under STORAGE_KEY, where the admin
 * panel and the games also read them. A profile's own key holds only progress.
 */
export function loadProfileState(profileId: string): AppState {
  const shared = loadState();
  let state = shared;
  try {
    const raw = localStorage.getItem(profileStateKey(profileId));
    // Without a saved profile, legacy single-user progress carries over from `shared`
    if (raw) state = { ...shared, ...pickProgress({ ...EMPTY, ...JSON.parse(raw) }) };
  } catch {}
  // Cards may have been deleted in the admin panel since the last visit
  const lastIndex = Math.max(0, getEffectiveCards(state).length - 1);
  return { ...state, currentIndex: Math.min(state.currentIndex, lastIndex) };
}

export function saveProfileState(profileId: string, state: AppState): void {
  localStorage.setItem(profileStateKey(profileId), JSON.stringify(pickProgress(state)));
}

function pickProgress({ knownIds, unknownIds, currentIndex }: AppState) {
  return { knownIds, unknownIds, currentIndex };
}

/** Adds cards to the shared deck. Returns false if the browser refused to store them. */
export function addCustomCards(cards: WordCard[]): boolean {
  const state = loadState();
  try {
    saveState({ ...state, customCards: [...state.customCards, ...cards] });
    return true;
  } catch { return false; }
}

/**
 * Cards added from the deck used to be saved inside the profile, out of reach of
 * the games and the admin panel. Move them to the shared deck. Only `custom-` ids
 * came from there; other cards in a profile are stale copies of shared ones.
 */
function migrateProfileCards(shared: AppState): AppState {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(profileStateKey('')));
  let state = shared;
  const migrated: [string, string][] = [];
  for (const key of keys) {
    try {
      const saved = { ...EMPTY, ...JSON.parse(localStorage.getItem(key) ?? '{}') } as AppState;
      if (saved.customCards.length === 0) continue;
      const present = new Set(state.customCards.map((c) => c.id));
      const missing = saved.customCards.filter((c) => c.id.startsWith('custom-') && !present.has(c.id));
      state = { ...state, customCards: [...state.customCards, ...missing] };
      migrated.push([key, JSON.stringify(pickProgress(saved))]);
    } catch {}
  }
  if (migrated.length > 0) {
    try {
      // Save the shared deck first so a failure never loses a card
      saveState(state);
      migrated.forEach(([key, value]) => localStorage.setItem(key, value));
    } catch {}
  }
  return state;
}

export interface AppState {
  knownIds: string[];
  unknownIds: string[];
  customCards: WordCard[];
  editedCards: Record<string, Partial<WordCard>>;
  deletedIds: string[];
  currentIndex: number;
}

const EMPTY: AppState = {
  knownIds: [],
  unknownIds: [],
  customCards: [],
  editedCards: {},
  deletedIds: [],
  currentIndex: 0,
};

export function loadState(): AppState {
  let state = { ...EMPTY };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) state = { ...EMPTY, ...JSON.parse(raw) };
  } catch {}
  return migrateProfileCards(state);
}

export function saveState(state: AppState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function getEffectiveCards(state: AppState): WordCard[] {
  const defaults = defaultCards
    .filter((c) => !state.deletedIds.includes(c.id))
    .map((c) => ({ ...c, ...(state.editedCards[c.id] ?? {}) }));
  return [...defaults, ...state.customCards];
}

export function isAdminAuthed(): boolean {
  try { return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1'; } catch { return false; }
}
export function setAdminAuthed(): void {
  try { sessionStorage.setItem(ADMIN_SESSION_KEY, '1'); } catch {}
}
export function clearAdminAuth(): void {
  try { sessionStorage.removeItem(ADMIN_SESSION_KEY); } catch {}
}

// ── Export helpers ──────────────────────────────────────────

export function exportJSON(cards: WordCard[]): void {
  const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' });
  download(blob, 'flashcards.json');
}

export function exportCSV(cards: WordCard[]): void {
  const header = 'id,word,definition,example,turkish,imageUrl,isCustom';
  const rows = cards.map((c) =>
    [c.id, c.word, c.definition, c.example, c.turkish, c.imageUrl ?? '', c.isCustom ? 'true' : 'false']
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(',')
  );
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
  download(blob, 'flashcards.csv');
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
