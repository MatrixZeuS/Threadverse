import { useEffect, useRef, useState } from 'react';
import { Bookmark, ClipboardPaste, ExternalLink } from 'lucide-react';
import { buildBookmarkletHref } from '../utils/bookmarklet';

interface RedditImportPanelProps {
  threadUrl?: string | null;
  onSwitchToText: () => void;
  compact?: boolean;
}

export function RedditImportPanel({
  threadUrl,
  onSwitchToText,
  compact = false,
}: RedditImportPanelProps) {
  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);
  const [dragHintShown, setDragHintShown] = useState(false);

  useEffect(() => {
    const el = bookmarkletRef.current;
    if (!el || typeof window === 'undefined') return;
    el.setAttribute('href', buildBookmarkletHref(window.location.origin));
  }, []);

  return (
    <section
      aria-label="Import Reddit thread"
      className={
        compact
          ? 'pt-3 space-y-3.5'
          : 'mb-3 rounded-xl border border-[#DCE2E7] dark:border-white/[0.1] bg-[#FFFFFF] dark:bg-[#141416] p-4 sm:p-5 space-y-4'
      }
    >
      {!compact && (
        <div>
          <h3 className="text-[15px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
            Two quick ways to bring this thread in:
          </h3>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Option A: Send from your browser */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-3.5 sm:p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
                Option A · Send from your browser
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                ref={bookmarkletRef}
                draggable
                onClick={(e) => {
                  e.preventDefault();
                  setDragHintShown(true);
                }}
                className="min-h-[36px] px-3.5 rounded-lg text-[13px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] inline-flex items-center gap-1.5 cursor-grab active:cursor-grabbing select-none transition-colors duration-150 whitespace-nowrap"
              >
                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Send to Threadwise</span>
              </a>
              {dragHintShown && (
                <span className="text-[12px] text-[#4646D8] dark:text-[#9696FF]">
                  Drag this button to your bookmarks bar instead of clicking it here.
                </span>
              )}
            </div>

            <ol className="text-[13px] text-[#374151] dark:text-[#CBD5DF] space-y-1 list-decimal list-inside">
              <li>Drag &ldquo;Send to Threadwise&rdquo; to your bookmarks bar</li>
              <li>Open the Reddit thread</li>
              <li>Click the bookmark</li>
            </ol>
          </div>

          <div className="space-y-1 pt-1 border-t border-[#E7ECF0] dark:border-white/[0.06]">
            <p className="text-[12px] font-medium text-[#4B5563] dark:text-[#9BA6B2]">
              Why this works: your browser reads the page, not our server.
            </p>
            <p className="text-[12px] text-[#65727D] dark:text-[#8A8F98]">
              Reddit blocks bookmarklets on some pages—if clicking it does nothing, use Copy and paste. A browser extension could replace the bookmarklet later.
            </p>
          </div>
        </div>

        {/* Option B: Copy and paste */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-3.5 sm:p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <span className="block text-[13px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
              Option B · Copy and paste
            </span>

            <ol className="text-[13px] text-[#374151] dark:text-[#CBD5DF] space-y-1 list-decimal list-inside">
              <li>Open the Reddit thread</li>
              <li>
                Press <kbd className="font-mono text-[12px]">Ctrl+A</kbd> (
                <kbd className="font-mono text-[12px]">Cmd+A</kbd> on Mac) then{' '}
                <kbd className="font-mono text-[12px]">Ctrl+C</kbd>
              </li>
              <li>Come back and paste</li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onSwitchToText}
              className="min-h-[36px] px-3.5 rounded-lg text-[13px] font-semibold bg-[#0F1419] dark:bg-[#EFF3F6] text-white dark:text-[#0B0E11] hover:opacity-90 inline-flex items-center gap-1.5 transition-opacity duration-150 whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Switch to Paste text</span>
            </button>
            {threadUrl && (
              <a
                href={threadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 rounded-lg text-[13px] font-medium border border-[#D4DBE2] dark:border-white/[0.12] text-[#0F1419] dark:text-[#EFF3F6] hover:bg-[#EEF2F5] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors duration-150 whitespace-nowrap"
              >
                <span>Open thread</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
