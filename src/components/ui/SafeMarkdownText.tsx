import { Fragment, type ReactNode } from 'react';

interface SafeMarkdownTextProps {
  text: string;
}

/**
 * Renders a safe subset of Markdown (headings, bullet lists, numbered lists,
 * **bold**, and *italic*) as pure React elements with zero HTML injection.
 */
function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-ink-muted">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
    idx += 1;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

export function SafeMarkdownText({ text }: SafeMarkdownTextProps) {
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = (key: string) => {
    if (listItems.length === 0 || !listType) return;
    if (listType === 'ol') {
      blocks.push(
        <ol key={key} className="my-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
          {listItems}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={key} className="my-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          {listItems}
        </ul>,
      );
    }
    listItems = [];
    listType = null;
  };

  rawLines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`list-${index}`);
      return;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushList(`list-${index}`);
      const content = headingMatch[2].replace(/\*\*/g, '');
      blocks.push(
        <h4
          key={`h-${index}`}
          className="mt-3 mb-1 font-display text-sm font-semibold text-ink first:mt-0"
        >
          {renderInline(content, `h-${index}`)}
        </h4>,
      );
      return;
    }

    const ulMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      if (listType !== 'ul') {
        flushList(`list-switch-${index}`);
        listType = 'ul';
      }
      listItems.push(
        <li key={`li-${index}`}>{renderInline(ulMatch[1], `li-${index}`)}</li>,
      );
      return;
    }

    const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList(`list-switch-${index}`);
        listType = 'ol';
      }
      listItems.push(
        <li key={`oli-${index}`}>{renderInline(olMatch[1], `oli-${index}`)}</li>,
      );
      return;
    }

    flushList(`list-${index}`);
    blocks.push(
      <p key={`p-${index}`} className="my-1.5 text-sm leading-relaxed first:mt-0 last:mb-0">
        {renderInline(trimmed, `p-${index}`)}
      </p>,
    );
  });

  flushList('list-end');

  return <Fragment>{blocks}</Fragment>;
}
