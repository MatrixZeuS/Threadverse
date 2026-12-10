import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface MatureConfirmModalProps {
  isOpen: boolean;
  threadTitle?: string | null;
  sourceLabel?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function MatureConfirmModal({
  isOpen,
  threadTitle,
  sourceLabel,
  onConfirm,
  onCancel,
}: MatureConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mature-modal-title"
      data-testid="mature-confirm-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
    >
      <button
        type="button"
        aria-label="Cancel and close 18+ confirmation"
        onClick={onCancel}
        className="fixed inset-0 cursor-default"
      />
      <div className="relative z-10 w-full max-w-md rounded-[24px] border border-[#DCE2E7] dark:border-white/[0.1] bg-[#FFFFFF] dark:bg-[#141416] text-[#0F1419] dark:text-[#F2F2F3] p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#F5B13D]/15 text-[#B45309] dark:text-[#F5B13D] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="mature-modal-title"
                className="font-display text-[18px] font-semibold tracking-[-0.015em]"
              >
                Mature content (18+)
              </h2>
              {sourceLabel && (
                <p className="text-[12.5px] text-[#4B5563] dark:text-[#9CA3AF]">
                  {sourceLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#4B5563] dark:text-[#9CA3AF] hover:bg-black/5 dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2 text-[14px] leading-relaxed text-[#374151] dark:text-[#C9CED6]">
          <p>
            This thread is marked as mature or contains adult language or themes.
          </p>
          {threadTitle && (
            <p className="text-[13px] font-medium text-[#0F1419] dark:text-[#F2F2F3] line-clamp-2 border-l-2 border-[#5B5BF0]/50 pl-2.5">
              {threadTitle}
            </p>
          )}
          <p className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
            Confirm you are 18+ to turn on Mature mode for 30 days on this device and summarize it.
          </p>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] px-4 rounded-full text-[13.5px] font-medium border border-[#D4DBE2] dark:border-white/[0.12] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#0F1419] dark:text-[#F2F2F3] hover:bg-[#EEF2F5] dark:hover:bg-white/[0.08] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            data-testid="mature-confirm-button"
            className="min-h-[40px] px-5 rounded-full text-[13.5px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] transition-colors"
          >
            I&apos;m 18+, continue
          </button>
        </div>
      </div>
    </div>
  );
}
