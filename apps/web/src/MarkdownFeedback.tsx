import type { ReactNode } from 'react';

function renderMarkdownInline(value: string): ReactNode[] {
  return value.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_')) return <em key={index}>{part.slice(1, -1)}</em>;
    return <span key={index}>{part}</span>;
  });
}

export function MarkdownFeedback({ value, labelledBy }: { value: string; labelledBy: string }) {
  const nodes: ReactNode[] = [];
  const listItems: string[] = [];
  const flushList = () => {
    if (!listItems.length) return;
    nodes.push(
      <ul key={`list-${nodes.length}`}>
        {listItems.splice(0).map((item, index) => <li key={`${index}-${item}`}>{renderMarkdownInline(item)}</li>)}
      </ul>,
    );
  };

  value.replaceAll('\r\n', '\n').split('\n').forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      return;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushList();
      const Heading = `h${heading[1]!.length}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      nodes.push(<Heading key={`heading-${index}`}>{renderMarkdownInline(heading[2]!)}</Heading>);
      return;
    }
    const listItem = trimmed.match(/^[-*]\s+(.+)$/);
    if (listItem) {
      listItems.push(listItem[1]!);
      return;
    }
    flushList();
    nodes.push(<p key={`paragraph-${index}`}>{renderMarkdownInline(trimmed.replace(/\s{2,}$/, ''))}</p>);
  });
  flushList();

  return <div className="markdown-lite" aria-labelledby={labelledBy}>{nodes}</div>;
}

