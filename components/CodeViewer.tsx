"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Copy } from "lucide-react";

type Props = {
  code: string;
  language?: string;
  filePath?: string;
  highlightStart?: number;
  highlightEnd?: number;
  githubUrl?: string;
  maxHeight?: number;
  onSelectSnippet?: (snippet: string) => void;
};

const KEYWORDS = new Set([
  "import", "export", "from", "default", "const", "let", "var", "function", "async", "await",
  "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "try", "catch",
  "finally", "throw", "new", "class", "extends", "implements", "interface", "type", "enum",
  "public", "private", "protected", "readonly", "def", "elif", "except", "raise", "with", "as",
  "pass", "func", "struct", "package", "go", "defer", "select", "pub", "fn", "impl", "use", "mod",
  "true", "false", "null", "undefined", "None", "True", "False",
]);

function tokenizeLine(line: string): ReactNode {
  if (/^\s*(\/\/|#|--)/.test(line)) {
    return <span className="tok-comment">{line}</span>;
  }

  const parts: ReactNode[] = [];
  const regex = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = regex.exec(line)) !== null) {
    if (m.index > last) {
      parts.push(line.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      parts.push(<span key={idx++} className="tok-string">{tok}</span>);
    } else if (/^\d/.test(tok)) {
      parts.push(<span key={idx++} className="tok-number">{tok}</span>);
    } else if (KEYWORDS.has(tok)) {
      parts.push(<span key={idx++} className="tok-keyword">{tok}</span>);
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      parts.push(<span key={idx++} className="tok-type">{tok}</span>);
    } else {
      parts.push(tok);
    }
    last = m.index + tok.length;
  }
  if (last < line.length) {
    parts.push(line.slice(last));
  }
  return parts.length ? parts : " ";
}

export default function CodeViewer({
  code,
  language,
  filePath,
  highlightStart,
  highlightEnd,
  githubUrl,
  maxHeight = 520,
  onSelectSnippet,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [collapsedRanges, setCollapsedRanges] = useState<Set<number>>(new Set());

  const lines = useMemo(() => code.replace(/\r\n/g, "\n").split("\n"), [code]);

  // Compute foldable brace blocks >= 6 lines
  const foldMap = useMemo(() => {
    const map = new Map<number, number>();
    const stack: number[] = [];
    lines.forEach((line, idx) => {
      if (line.includes("{") && !line.includes("}")) {
        stack.push(idx);
      } else if (line.includes("}") && !line.includes("{") && stack.length > 0) {
        const start = stack.pop()!;
        if (idx - start >= 6) {
          map.set(start, idx);
        }
      }
    });
    return map;
  }, [lines]);

  function toggleFold(startIdx: number) {
    setCollapsedRanges((prev) => {
      const next = new Set(prev);
      if (next.has(startIdx)) next.delete(startIdx);
      else next.add(startIdx);
      return next;
    });
  }

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  }

  function handleMouseUp() {
    if (!onSelectSnippet) return;
    const selection = window.getSelection()?.toString().trim();
    if (selection && selection.length > 5) {
      onSelectSnippet(selection.slice(0, 4000));
    }
  }

  const visibleRows: Array<{ lineNo: number; text: string; foldEnd?: number; isCollapsed?: boolean }> = [];
  for (let i = 0; i < lines.length; i++) {
    const foldEnd = foldMap.get(i);
    const isCollapsed = collapsedRanges.has(i);
    visibleRows.push({ lineNo: i + 1, text: lines[i], foldEnd, isCollapsed });
    if (foldEnd !== undefined && isCollapsed) {
      i = foldEnd - 1;
    }
  }

  return (
    <div className="rl-code-viewer" onMouseUp={handleMouseUp}>
      <div className="rl-code-viewer-bar">
        <div className="rl-code-meta">
          {filePath && <code className="rl-code-path">{filePath}</code>}
          {language && <span className="rl-badge">{language}</span>}
          <span className="rl-muted-text">{lines.length} lines</span>
        </div>
        <div className="rl-code-actions">
          <button type="button" className="rl-btn-ghost" onClick={copyAll}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? "Copied" : "Copy"}
          </button>
          {githubUrl && (
            <a href={githubUrl} target="_blank" rel="noreferrer" className="rl-btn-ghost">
              GitHub <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </div>

      <div className="rl-code-scroll" style={{ maxHeight: `${maxHeight}px` }}>
        <table className="rl-code-table">
          <tbody>
            {visibleRows.map((row) => {
              const isHighlighted =
                highlightStart !== undefined &&
                row.lineNo >= highlightStart &&
                row.lineNo <= (highlightEnd ?? highlightStart);
              return (
                <tr key={row.lineNo} className={isHighlighted ? "rl-line-highlight" : undefined}>
                  <td className="rl-line-fold">
                    {row.foldEnd !== undefined && (
                      <button
                        type="button"
                        onClick={() => toggleFold(row.lineNo - 1)}
                        aria-label={row.isCollapsed ? "Expand block" : "Collapse block"}
                      >
                        {row.isCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                      </button>
                    )}
                  </td>
                  <td className="rl-line-num">{row.lineNo}</td>
                  <td className="rl-line-text">
                    {tokenizeLine(row.text)}
                    {row.isCollapsed && row.foldEnd !== undefined && (
                      <span className="rl-fold-pill" onClick={() => toggleFold(row.lineNo - 1)}>
                        … {row.foldEnd - row.lineNo} lines folded
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
