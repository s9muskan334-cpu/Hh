import React, { useEffect, useState } from 'react';
import { Eye, Layers, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import type { TopicSlice } from '../types/models';

interface TopicCardProps {
  topic: TopicSlice;
  onOpenPreview: (topicId: string) => void;
  onOpenStudio: (topicId: string) => void;
  onToggleLock: (topic: TopicSlice) => void;
  onRequestDelete: (topic: TopicSlice) => void;
}

export const TopicCard: React.FC<TopicCardProps> = ({
  topic,
  onOpenPreview,
  onOpenStudio,
  onToggleLock,
  onRequestDelete,
}) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(topic.imageBlob);
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [topic.imageBlob]);

  const pageLabel =
    topic.startPage === topic.endPage
      ? `Page ${topic.startPage}`
      : `Pages ${topic.startPage}–${topic.endPage}`;

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-purple-300/12 bg-[#191128] transition-colors hover:border-pink-500/40">
      {/* Crisp high-contrast stitched preview window */}
      <button
        type="button"
        onClick={() => onOpenPreview(topic.id)}
        className="group relative block h-44 w-full overflow-hidden border-b border-purple-300/12 bg-white text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500"
        aria-label={`Open ${topic.title} in Quest Preview`}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={topic.title}
            className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-purple-50 text-xs text-purple-900/60">
            Loading preview...
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0f0a19]/90 via-[#0f0a19]/35 to-transparent" />
        <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-medium text-white">
          <span className="font-mono tabular-nums">{pageLabel}</span>
          <span className="font-mono text-pink-300 tabular-nums">
            {topic.masks.length} {topic.masks.length === 1 ? 'tile' : 'tiles'}
          </span>
        </div>
      </button>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-2 text-base font-bold text-white">{topic.title}</h3>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-purple-300/75">
          <span className="truncate max-w-[180px]">{topic.pdfName}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-pink-400">+1 Topic Captured</span>
        </div>

        {/* Action Row: Quest Preview & Mask Studio */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenPreview(topic.id)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-3 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.28)] transition-all hover:from-pink-500 hover:to-rose-400 whitespace-nowrap"
          >
            <Eye className="h-4 w-4" />
            Quest Preview
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio(topic.id)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-purple-400/20 bg-[#231738] px-3 text-xs font-bold text-purple-50 transition-colors hover:border-purple-400/40 hover:bg-[#2f1f4c] whitespace-nowrap"
          >
            <Layers className="h-4 w-4 text-purple-400" />
            Mask Studio
          </button>
        </div>

        {/* Delete-Lock Safety Shield Row */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-purple-300/10 pt-3">
          <button
            type="button"
            onClick={() => onToggleLock(topic)}
            className={`flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              topic.deleteLocked
                ? 'bg-purple-500/15 text-purple-200 hover:bg-purple-500/25'
                : 'bg-pink-500/15 text-pink-300 hover:bg-pink-500/25'
            }`}
            aria-pressed={topic.deleteLocked}
          >
            {topic.deleteLocked ? (
              <>
                <ShieldCheck className="h-4 w-4 text-purple-400" />
                Delete-Lock ON
              </>
            ) : (
              <>
                <ShieldOff className="h-4 w-4 text-pink-400" />
                Unlocked
              </>
            )}
          </button>

          <button
            type="button"
            disabled={topic.deleteLocked}
            onClick={() => onRequestDelete(topic)}
            title={
              topic.deleteLocked
                ? 'Unlock Delete-Lock safety shield before deleting'
                : 'Delete Topic Slice'
            }
            className="flex h-10 items-center gap-1.5 rounded-xl border border-purple-300/12 px-3 text-xs font-semibold text-rose-300 transition-colors hover:border-rose-400/45 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-35 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </button>
        </div>
      </div>
    </article>
  );
};
