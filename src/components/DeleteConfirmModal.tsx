import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, ShieldAlert, Trash2, X } from 'lucide-react';

interface DeleteConfirmModalProps {
  open: boolean;
  itemType: 'Document' | 'PDF Document' | 'Topic' | 'Topic Slice' | 'Mask Card' | 'Deck';
  itemName: string;
  helperNote?: string;
  mode?: 'delete' | 'reset';
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  open,
  itemType,
  itemName,
  helperNote,
  mode = 'delete',
  onConfirm,
  onClose,
}) => {
  const [typed, setTyped] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const requiredWord = mode === 'reset' ? 'RESET' : 'DELETE';

  useEffect(() => {
    if (open) {
      setTyped('');
      setSubmitting(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  if (!open) return null;

  const isMatched = typed.trim() === requiredWord;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatched || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#191128] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 id="delete-modal-title" className="text-lg font-bold text-purple-50">
                {mode === 'reset' ? 'Confirm Progress Reset' : 'Confirm Permanent Deletion'}
              </h2>
              <p className="text-xs text-purple-300/75">
                {itemType} · Safety Shield Disengaged
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-purple-300/75 transition-colors hover:bg-purple-400/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-purple-300/12 bg-[#0f0a19] p-4">
          <p className="text-sm text-purple-100/90">
            {mode === 'reset' ? (
              <>
                You are about to reset all FSRS review history for{' '}
                <span className="font-semibold text-white">{itemName}</span> back to{' '}
                <span className="font-semibold text-purple-300">New</span>.
              </>
            ) : (
              <>
                You are about to permanently remove{' '}
                <span className="font-semibold text-white">{itemName}</span> from local IndexedDB
                storage.
              </>
            )}
          </p>
          {helperNote && <p className="mt-2 text-xs text-purple-300/75">{helperNote}</p>}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="delete-confirm-input"
              className="block text-sm font-medium text-purple-100"
            >
              Type <span className="font-mono font-semibold text-rose-400">{requiredWord}</span> to
              confirm
            </label>
            <input
              ref={inputRef}
              id="delete-confirm-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requiredWord}
              className="mt-2 h-12 w-full rounded-xl border border-purple-400/25 bg-[#0f0a19] px-4 font-mono text-sm text-white placeholder-purple-300/40 outline-none transition-colors focus:border-rose-400 focus:ring-2 focus:ring-rose-500/30"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-purple-300/15 px-5 text-sm font-medium text-purple-100 transition-colors hover:bg-purple-400/10 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isMatched || submitting}
              className="flex h-11 items-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-semibold text-white transition-all hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {mode === 'reset' ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  {submitting ? 'Resetting...' : 'Reset Progress'}
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  {submitting ? 'Deleting...' : 'Delete Permanently'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
