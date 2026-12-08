import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderPlus, Pencil, X } from 'lucide-react';
import { getDeckFullPath, getDeckSubtreeIds } from '../lib/fsrs';
import type { Deck } from '../types/models';

interface DeckModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  decks: Deck[];
  initialParentId?: string | null;
  editingDeck?: Deck | null;
  onSubmit: (name: string, parentId: string | null) => Promise<void> | void;
  onClose: () => void;
}

export const DeckModal: React.FC<DeckModalProps> = ({
  open,
  mode,
  decks,
  initialParentId = null,
  editingDeck = null,
  onSubmit,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(mode === 'edit' && editingDeck ? editingDeck.name : '');
      setParentId(
        mode === 'edit' && editingDeck ? editingDeck.parentId : initialParentId ?? null
      );
      setSaving(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, mode, editingDeck, initialParentId]);

  // Prevent circular nesting when moving an existing deck
  const validParents = useMemo(() => {
    const blocked =
      mode === 'edit' && editingDeck
        ? getDeckSubtreeIds(editingDeck.id, decks)
        : new Set<string>();
    return decks
      .filter((d) => !blocked.has(d.id))
      .map((d) => ({ id: d.id, path: getDeckFullPath(d.id, decks) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [decks, mode, editingDeck]);

  if (!open) return null;

  const trimmed = name.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSubmit(trimmed, parentId);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-pink-500/35 bg-[#191128] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500/25 to-purple-500/25 text-pink-300 ring-1 ring-pink-400/35">
              {mode === 'create' ? (
                <FolderPlus className="h-5 w-5" />
              ) : (
                <Pencil className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="deck-modal-title" className="text-lg font-bold text-white">
                {mode === 'create'
                  ? initialParentId
                    ? 'Add Sub-Deck / Chapter'
                    : 'Create Subject Deck'
                  : 'Rename or Move Deck'}
              </h2>
              <p className="text-xs text-purple-300/75">
                Nest Subjects, Chapters, and Sub-Chapters as deep as you need.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-purple-300/75 hover:bg-purple-400/15 hover:text-white"
            aria-label="Close deck modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="deck-name-input" className="block text-sm font-medium text-purple-100">
              {parentId ? 'Chapter / Sub-Deck Name' : 'Subject / Deck Name'}
            </label>
            <input
              ref={inputRef}
              id="deck-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                parentId
                  ? 'e.g., Chapter 1: Industrial Revolution'
                  : 'e.g., Modern History, Biochemistry, Constitutional Law'
              }
              className="mt-2 h-12 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-4 text-sm text-white placeholder-purple-300/40 outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30"
            />
          </div>

          <div>
            <label htmlFor="deck-parent-select" className="block text-sm font-medium text-purple-100">
              Parent Subject / Chapter (Optional)
            </label>
            <select
              id="deck-parent-select"
              value={parentId ?? ''}
              onChange={(e) => setParentId(e.target.value || null)}
              className="mt-2 h-12 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-4 text-sm text-white outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30"
            >
              <option value="">None (Top-Level Subject)</option>
              {validParents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.path}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-purple-300/15 px-4 text-sm font-medium text-purple-100 hover:bg-purple-400/10 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!trimmed || saving}
              className="flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-5 text-sm font-bold text-white shadow-[0_0_18px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : mode === 'create' ? 'Create Deck' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
