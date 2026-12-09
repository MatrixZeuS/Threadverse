import { ExternalLink } from 'lucide-react';
import { splitTextByHighlightTerms } from '../utils/threadParser';
import { formatDisplayDomain, splitTextWithUrls } from '../utils/links';

interface LinkifiedTextProps {
  text: string;
  terms?: string[];
  compactUrl?: boolean;
}

function renderHighlighted(chunk: string, terms: string[], keyPrefix: string) {
  if (!terms || terms.length === 0) {
    return <span key={keyPrefix}>{chunk}</span>;
  }
  const segments = splitTextByHighlightTerms(chunk, terms);
  return (
    <span key={keyPrefix}>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark
            key={`${keyPrefix}-h-${idx}`}
            className="rounded-[4px] px-1 py-0.5 bg-[#FEF08A] dark:bg-[#F5B13D]/32 text-[#111827] dark:text-[#FEF08A] ring-1 ring-[#EAB308]/45 dark:ring-[#F5B13D]/45 font-medium"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={`${keyPrefix}-t-${idx}`}>{seg.text}</span>
        ),
      )}
    </span>
  );
}

/**
 * Safely renders plain text with optional keyword highlighting and
 * auto-linked http(s) URLs. Never uses raw HTML injection.
 */
export function LinkifiedText({
  text,
  terms = [],
  compactUrl = false,
}: LinkifiedTextProps) {
  if (!text) return null;
  const parts = splitTextWithUrls(text);

  return (
    <>
      {parts.map((part, idx) => {
        if (part.type === 'url' && part.href) {
          const label = compactUrl
            ? formatDisplayDomain(part.href)
            : part.value.length > 68
              ? `${part.value.slice(0, 65)}…`
              : part.value;
          return (
            <a
              key={`u-${idx}`}
              href={part.href}
              target="_blank"
              rel="noopener noreferrer"
              title={part.href}
              className="inline-flex items-baseline gap-1 font-sans text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 break-words font-medium transition-colors duration-150"
            >
              <span>{label}</span>
              <ExternalLink className="w-3 h-3 shrink-0 self-center opacity-80" aria-hidden="true" />
            </a>
          );
        }
        return renderHighlighted(part.value, terms, `p-${idx}`);
      })}
    </>
  );
}
