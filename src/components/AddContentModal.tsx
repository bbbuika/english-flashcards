'use client';

import { useMemo, useRef, useState } from 'react';
import { WordCard } from '@/data/words';
import { CardDraft, parseCards, readTextFile, toCard, wordKey } from '@/lib/importCards';

interface Props {
  existingCards: WordCard[];
  /** Returns false if the cards could not be stored. */
  onAdd: (cards: WordCard[]) => boolean;
  onClose: () => void;
}

type Tab = 'single' | 'bulk';

const SAVE_ERROR = 'The browser could not save. Its storage may be full.';
const EMPTY_DRAFT: CardDraft = { word: '', turkish: '', definition: '', example: '' };
const INPUT =
  'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-transparent transition';
const PRIMARY =
  'flex-1 py-2.5 rounded-xl bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
const SECONDARY =
  'flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors';

export default function AddContentModal({ existingCards, onAdd, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('single');
  const existingWords = useMemo(() => new Set(existingCards.map((c) => wordKey(c.word))), [existingCards]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* No close on backdrop click: a stray click would discard a pasted list */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />

      <div role="dialog" aria-modal="true" aria-labelledby="add-content-title"
        className="relative w-full max-w-2xl max-h-full overflow-y-auto bg-white rounded-2xl shadow-2xl p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h2 id="add-content-title" className="text-lg font-bold text-gray-900">Add Content</h2>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div role="tablist" className="flex gap-1 p-1 rounded-xl bg-gray-100">
          {([['single', 'One by one'], ['bulk', 'Paste a list or file']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}>
              {label}
            </button>
          ))}
        </div>

        {/* Both stay mounted so switching tabs keeps what was typed */}
        <div hidden={tab !== 'single'}>
          <SingleForm existingWords={existingWords} onAdd={onAdd} onClose={onClose} />
        </div>
        <div hidden={tab !== 'bulk'}>
          <BulkForm existingWords={existingWords} onAdd={onAdd} onClose={onClose} />
        </div>
      </div>
    </div>
  );
}

interface FormProps {
  existingWords: Set<string>;
  onAdd: Props['onAdd'];
  onClose: () => void;
}

// ── One by one ──────────────────────────────────────────────

function SingleForm({ existingWords, onAdd, onClose }: FormProps) {
  const [draft, setDraft] = useState<CardDraft>(EMPTY_DRAFT);
  const [added, setAdded] = useState<string[]>([]);
  const [error, setError] = useState('');
  const wordRef = useRef<HTMLInputElement>(null);

  const isDuplicate = existingWords.has(wordKey(draft.word));

  function set(field: keyof CardDraft, value: string) {
    setDraft((d) => ({ ...d, [field]: value }));
    setError('');
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.word.trim() || !draft.turkish.trim()) {
      setError('English word and Turkish translation are required.');
      return;
    }
    const card = toCard(draft);
    if (!onAdd([card])) {
      setError(SAVE_ERROR);
      return;
    }
    setAdded((words) => [...words, card.word]);
    setDraft(EMPTY_DRAFT);
    wordRef.current?.focus();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="English Word *">
          <input ref={wordRef} autoFocus className={INPUT} value={draft.word}
            onChange={(e) => set('word', e.target.value)} placeholder="e.g. persevere" />
        </Field>
        <Field label="Turkish Translation *">
          <input className={INPUT} value={draft.turkish}
            onChange={(e) => set('turkish', e.target.value)} placeholder="e.g. sebat etmek" />
        </Field>
      </div>
      <Field label="Definition">
        <input className={INPUT} value={draft.definition}
          onChange={(e) => set('definition', e.target.value)} placeholder="e.g. To continue despite difficulties" />
      </Field>
      <Field label="Example Sentence">
        <input className={INPUT} value={draft.example}
          onChange={(e) => set('example', e.target.value)} placeholder="e.g. She persevered through every obstacle." />
      </Field>

      {isDuplicate && (
        <p className="text-sm text-amber-600">“{draft.word.trim()}” is already in the deck. Adding it creates a second card.</p>
      )}
      {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
      {added.length > 0 && (
        <p role="status" className="text-sm text-emerald-700">✓ Added {added.length}: {added.slice(-5).join(', ')}</p>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onClose} className={SECONDARY}>{added.length > 0 ? 'Done' : 'Cancel'}</button>
        <button type="submit" className={PRIMARY}>Add &amp; next</button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
      {children}
    </label>
  );
}

// ── Paste a list ────────────────────────────────────────────

interface Row {
  draft: CardDraft;
  /** The user's explicit choice; until they make one, duplicates are left out. */
  include?: boolean;
}

function BulkForm({ existingWords, onAdd, onClose }: FormProps) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [addedCount, setAddedCount] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseCards(text), [text]);

  function review(drafts: CardDraft[]) {
    setRows(drafts.map((draft) => ({ draft })));
    setError('');
    setAddedCount(0);
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    try {
      const content = await readTextFile(file);
      const drafts = parseCards(content);
      // Excel workbooks are zip archives, which decode to text full of NULs
      if (content.includes('\0') || drafts.length === 0) {
        setError(`No cards found in ${file.name}. Use a CSV, TXT or JSON file; from Excel, copy the cells and paste them here.`);
        return;
      }
      setText(content);
      review(drafts);
    } catch {
      setError(`Could not read ${file.name}.`);
    }
  }

  if (rows) {
    return (
      <ReviewTable
        rows={rows}
        existingWords={existingWords}
        error={error}
        onChange={setRows}
        onBack={() => { setRows(null); setError(''); }}
        onConfirm={(drafts) => {
          if (!onAdd(drafts.map(toCard))) {
            setError(SAVE_ERROR);
            return;
          }
          setAddedCount(drafts.length);
          setRows(null);
          setText('');
          setError('');
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm text-gray-500 leading-relaxed">
        <p>One card per line: <b className="font-semibold text-gray-700">word - Turkish - definition - example</b>. The last two are optional.</p>
        <p>You can also paste cells from Excel or Google Sheets, in the same column order or with a header row.</p>
      </div>

      <textarea
        aria-label="Card list"
        value={text}
        onChange={(e) => { setText(e.target.value); setError(''); setAddedCount(0); }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const file = e.dataTransfer.files[0];
          if (!file) return; // let dragged text drop normally
          e.preventDefault();
          openFile(file);
        }}
        rows={9}
        placeholder={'apple - elma\nbrave - cesur - Not afraid of danger - She is a brave girl.'}
        className={`${INPUT} font-mono resize-y`}
      />

      <div className="text-sm">
        <button type="button" onClick={() => fileRef.current?.click()}
          className="font-medium text-indigo-600 hover:text-indigo-800 transition-colors">
          Choose a file
        </button>
        <span className="text-gray-400"> or drop it on the box (CSV, TXT, JSON)</span>
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.json" className="hidden" aria-label="Card file"
          onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
      {addedCount > 0 && (
        <p role="status" className="text-sm text-emerald-700">✓ Added {plural(addedCount)} to the deck.</p>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={onClose} className={SECONDARY}>{addedCount > 0 ? 'Done' : 'Cancel'}</button>
        <button type="button" disabled={parsed.length === 0} onClick={() => review(parsed)} className={PRIMARY}>
          {parsed.length > 0 ? `Review ${plural(parsed.length)}` : 'Review'}
        </button>
      </div>
    </div>
  );
}

// ── Review ──────────────────────────────────────────────────

const COLUMNS = [
  { field: 'word', label: 'English' },
  { field: 'turkish', label: 'Turkish' },
  { field: 'definition', label: 'Definition' },
  { field: 'example', label: 'Example' },
] as const;

function ReviewTable({ rows, existingWords, error, onChange, onBack, onConfirm }: {
  rows: Row[];
  existingWords: Set<string>;
  error: string;
  onChange: (rows: Row[]) => void;
  onBack: () => void;
  onConfirm: (drafts: CardDraft[]) => void;
}) {
  const seen = new Set(existingWords);
  const checked = rows.map((row) => {
    const key = wordKey(row.draft.word);
    const incomplete = !key || !row.draft.turkish.trim();
    const duplicate = !incomplete && seen.has(key);
    if (!incomplete) seen.add(key);
    return { ...row, incomplete, duplicate, selected: !incomplete && (row.include ?? !duplicate) };
  });
  const selected = checked.filter((r) => r.selected);
  const duplicates = checked.filter((r) => r.duplicate).length;
  const incomplete = checked.filter((r) => r.incomplete).length;

  function update(index: number, patch: Partial<Row>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-500">
        {plural(rows.length)} found. Click any cell to correct it.
        {duplicates > 0 && <span className="text-amber-600"> {duplicates} repeated, left out unless you tick them.</span>}
        {incomplete > 0 && <span className="text-rose-500"> {incomplete} missing a word or translation.</span>}
      </p>

      <div className="max-h-[45vh] overflow-auto border border-gray-100 rounded-xl">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="sticky top-0 bg-gray-50">
            <tr>
              <th className="w-10"><span className="sr-only">Include</span></th>
              {COLUMNS.map((c) => (
                <th key={c.field} className="text-left px-2 py-2 text-xs font-semibold text-gray-500">{c.label}</th>
              ))}
              <th className="w-24"><span className="sr-only">Status</span></th>
            </tr>
          </thead>
          <tbody>
            {checked.map((row, i) => (
              <tr key={i} className={`border-t border-gray-50 ${row.incomplete ? 'bg-rose-50' : row.duplicate ? 'bg-amber-50' : ''}`}>
                <td className="text-center">
                  <input type="checkbox" aria-label={`Include row ${i + 1}`} className="accent-indigo-600"
                    checked={row.selected} disabled={row.incomplete}
                    onChange={(e) => update(i, { include: e.target.checked })} />
                </td>
                {COLUMNS.map(({ field, label }) => (
                  <td key={field} className="p-0.5">
                    <input
                      aria-label={`${label}, row ${i + 1}`}
                      value={row.draft[field]}
                      onChange={(e) => update(i, { draft: { ...row.draft, [field]: e.target.value } })}
                      className={`w-full px-1.5 py-1.5 rounded-md bg-transparent focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-300 ${
                        field === 'word' ? 'font-semibold text-gray-900' : 'text-gray-600'
                      }`}
                    />
                  </td>
                ))}
                <td className="px-2 text-xs font-medium">
                  {row.incomplete ? <span className="text-rose-600">Incomplete</span>
                    : row.duplicate ? <span className="text-amber-700">Repeated</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}

      <div className="flex gap-3">
        <button type="button" onClick={onBack} className={SECONDARY}>Back</button>
        <button type="button" disabled={selected.length === 0} className={PRIMARY}
          onClick={() => onConfirm(selected.map((r) => r.draft))}>
          Add {plural(selected.length)}
        </button>
      </div>
    </div>
  );
}

function plural(count: number): string {
  return `${count} card${count === 1 ? '' : 's'}`;
}
