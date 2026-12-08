import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'flex h-10 items-center gap-1.5 rounded-xl border border-purple-400/35 bg-purple-500/15 px-3 text-xs font-bold text-purple-100 transition-colors hover:border-pink-400/50 hover:bg-purple-500/25 whitespace-nowrap shrink-0'
            : 'flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-pink-500/45 bg-pink-500/15 px-4 text-sm font-bold text-pink-200 transition-colors hover:bg-pink-500/25 whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4 text-pink-400" />
        Install Offline App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'flex h-10 items-center gap-1.5 rounded-xl border border-purple-400/35 bg-purple-500/15 px-3 text-xs font-bold text-purple-100 transition-colors hover:bg-purple-500/25 whitespace-nowrap shrink-0'
              : 'flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-purple-400/35 bg-purple-500/15 px-4 text-sm font-bold text-purple-100 transition-colors hover:bg-purple-500/25 whitespace-nowrap'
          }
        >
          <Smartphone className="h-4 w-4 text-pink-400" />
          Install on iOS / iPadOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#07040d]/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-purple-400/35 bg-[#191128] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3 id="ios-install-title" className="text-base font-bold text-white">
                  Install Second Quest on iPad / iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-purple-300 hover:bg-purple-400/15 hover:text-white"
                  aria-label="Close iOS install guide"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-purple-200/85">
                <li>
                  1. Tap the <strong className="text-pink-300">Share</strong> button in Safari&apos;s
                  toolbar.
                </li>
                <li>
                  2. Scroll down and choose{' '}
                  <strong className="text-pink-300">Add to Home Screen</strong>.
                </li>
                <li>3. Launch Second Quest anytime offline with full local storage.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-10 w-full rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 text-xs font-bold text-white"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-pink-400/40 bg-[#1c1230]/95 px-3.5 py-2 text-xs font-semibold text-pink-200 shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-pink-400" />
      Offline Mode — Running from local cache &amp; IndexedDB
    </div>
  );
};
