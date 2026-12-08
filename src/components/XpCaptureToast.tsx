import React from 'react';
import { Award, Layers, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface CaptureToastPayload {
  topicId: string;
  title: string;
  pageSpanLabel: string;
}

interface XpCaptureToastProps {
  toast: CaptureToastPayload | null;
  onDismiss: () => void;
  onOpenMaskStudio: (topicId: string) => void;
}

export const XpCaptureToast: React.FC<XpCaptureToastProps> = ({
  toast,
  onDismiss,
  onOpenMaskStudio,
}) => {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed bottom-5 right-5 z-50 w-[min(calc(100vw-2.5rem),25rem)] rounded-2xl border border-pink-500/45 bg-[#191128]/95 p-4 shadow-[0_14px_44px_rgba(15,10,25,0.75)] backdrop-blur-md"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500/30 to-purple-500/25 text-pink-300 ring-1 ring-pink-400/45">
              <Award className="h-6 w-6" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-pink-400">
                  +1 Topic Captured · Second Quest
                </span>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-purple-300/75 transition-colors hover:bg-purple-400/15 hover:text-white"
                  aria-label="Dismiss notification"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-0.5 truncate text-sm font-bold text-white">
                {toast.title}
              </p>
              <p className="mt-0.5 text-xs text-purple-200/80">
                {toast.pageSpanLabel} · Saved to IndexedDB
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenMaskStudio(toast.topicId)}
                  className="flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 text-xs font-bold text-white shadow-[0_0_16px_rgba(236,72,153,0.3)] transition-all hover:from-pink-500 hover:to-rose-400 whitespace-nowrap shrink-0"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Mask Topic Now
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  className="h-10 rounded-xl border border-purple-300/15 px-3.5 text-xs font-medium text-purple-100 transition-colors hover:bg-purple-400/10 whitespace-nowrap shrink-0"
                >
                  Keep Reading
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
