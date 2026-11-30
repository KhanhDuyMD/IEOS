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
  let exampleNodes: ReactNode[] | null = null;

  const target = () => exampleNodes ?? nodes;

  const flushList = () => {
    if (!listItems.length) return;
    target().push(
      <ul key={`list-${nodes.length}-${exampleNodes?.length ?? 0}`}>
        {listItems.splice(0).map((item, index) => <li key={`${index}-${item}`}>{renderMarkdownInline(item)}</li>)}
      </ul>,
    );
  };

  const flushExample = () => {
    if (!exampleNodes) return;
    nodes.push(
      <div className="markdown-example-callout" key={`example-${nodes.length}`}>
        {exampleNodes}
      </div>,
    );
    exampleNodes = null;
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
      const level = heading[1]!.length;
      const text = heading[2]!;
      const Heading = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      if (level <= 3) flushExample();
      if (level === 3 && /^Ví dụ\b/i.test(text)) {
        exampleNodes = [<Heading key={`heading-${index}`}>{renderMarkdownInline(text)}</Heading>];
      } else {
        target().push(<Heading key={`heading-${index}`}>{renderMarkdownInline(text)}</Heading>);
      }
      return;
    }
    const listItem = trimmed.match(/^[-*]\s+(.+)$/);
    if (listItem) {
      listItems.push(listItem[1]!);
      return;
    }
    flushList();
    target().push(<p key={`paragraph-${index}`}>{renderMarkdownInline(trimmed.replace(/\s{2,}$/, ''))}</p>);
  });
  flushList();
  flushExample();

  return <div className="markdown-lite" aria-labelledby={labelledBy}>{nodes}</div>;
}
