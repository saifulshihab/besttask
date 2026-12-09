import { createContext, useContext, type ComponentProps } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/cn";

/**
 * Renders Markdown (GitHub flavored: tables, checklists, strikethrough,
 * autolinks). Raw HTML in the source shows as text and is never rendered, and
 * react-markdown drops unsafe link protocols such as `javascript:`. Import it
 * through `MarkdownView` (`markdown-view.tsx`), which loads it lazily: the
 * parser is most of its weight.
 */
export default function Markdown({
  source,
  onChange,
  className,
}: {
  source: string;
  /** Makes checklist boxes tickable: called with the source with that box ticked or unticked. */
  onChange?: (next: string) => void;
  className?: string;
}) {
  const toggle = onChange
    ? (offset: number, checked: boolean) => {
        const next = toggleTaskAt(source, offset, checked);
        if (next !== source) onChange(next);
      }
    : null;
  return (
    <ToggleContext.Provider value={toggle}>
      <div
        className={cn(
          "min-w-0 text-base leading-normal break-words text-ink",
          // Space between blocks, more above a heading and less below it.
          "[&>*+*]:mt-3 [&>*+:is(h3,h4,h5,h6)]:mt-5 [&>:is(h3,h4,h5,h6)+*]:mt-1.5",
          className,
        )}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {source}
        </ReactMarkdown>
      </div>
    </ToggleContext.Provider>
  );
}

const ToggleContext = createContext<((offset: number, checked: boolean) => void) | null>(null);
/** Where the enclosing checklist item starts in the source, and its text for the checkbox's label. */
const ItemContext = createContext<{ offset: number; label: string } | null>(null);

type Props<T extends keyof React.JSX.IntrinsicElements> = ComponentProps<T> & ExtraProps;

// Headings sit under the panel's own title, so they start a level lower and
// stay small.
const heading = "font-semibold text-ink";

const components: Components = {
  h1: ({ node: _, ...props }) => <h3 className={cn(heading, "text-lg")} {...props} />,
  h2: ({ node: _, ...props }) => <h4 className={cn(heading, "text-base")} {...props} />,
  h3: ({ node: _, ...props }) => <h5 className={cn(heading, "text-sm")} {...props} />,
  h4: ({ node: _, ...props }) => <h6 className={cn(heading, "text-sm")} {...props} />,
  h5: ({ node: _, ...props }) => <h6 className={cn(heading, "text-sm text-ink-2")} {...props} />,
  h6: ({ node: _, ...props }) => <h6 className={cn(heading, "text-sm text-muted")} {...props} />,
  // A link whose URL was dropped as unsafe stays as its text.
  a: ({ node: _, href, ...props }) =>
    href ? (
      <a
        href={href}
        {...props}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="font-medium text-accent-hover underline decoration-accent-line underline-offset-2 hover:decoration-current"
      />
    ) : (
      <span>{props.children}</span>
    ),
  ul: ({ node: _, className, ...props }: Props<"ul">) => (
    <ul
      className={cn(
        "list-disc pl-5 marker:text-faint [&_:is(ul,ol)]:mt-1",
        // A checklist: the boxes stand where the bullets were.
        className?.includes("contains-task-list") && "list-none pl-0",
      )}
      {...props}
    />
  ),
  ol: ({ node: _, ...props }) => (
    <ol className="list-decimal pl-5 marker:text-muted [&_:is(ul,ol)]:mt-1" {...props} />
  ),
  li: ({ node, className, children, ...props }: Props<"li">) => {
    const offset = node?.position?.start.offset;
    if (!className?.includes("task-list-item") || offset === undefined)
      return (
        <li className="pl-0.5 [&+li]:mt-1 [&>p+*]:mt-1" {...props}>
          {children}
        </li>
      );
    return (
      <ItemContext.Provider value={{ offset, label: textOf(node).trim() }}>
        <li className="relative pl-6 [&+li]:mt-1 [&>p]:inline" {...props}>
          {children}
        </li>
      </ItemContext.Provider>
    );
  },
  input: ({ node: _, type, checked }: Props<"input">) =>
    type === "checkbox" ? <TaskCheckbox checked={!!checked} /> : null,
  blockquote: ({ node: _, ...props }) => (
    <blockquote className="border-l-[3px] border-line-strong pl-3 text-ink-2 [&>*+*]:mt-2" {...props} />
  ),
  code: ({ node: _, className, ...props }) => (
    <code className={cn("rounded-[4px] bg-hover px-1 py-px font-mono text-[0.85em]", className)} {...props} />
  ),
  pre: ({ node: _, ...props }) => (
    <pre
      className="overflow-x-auto rounded-lg border border-line bg-sidebar px-3.5 py-3 font-mono text-[13px] leading-relaxed [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-[length:inherit]"
      {...props}
    />
  ),
  hr: () => <hr className="border-0 border-t border-line" />,
  table: ({ node: _, ...props }) => (
    <div className="overflow-x-auto">
      <table className="w-max min-w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: ({ node: _, ...props }) => (
    <th className="border border-line bg-sidebar px-2.5 py-1.5 text-left font-semibold" {...props} />
  ),
  td: ({ node: _, ...props }) => <td className="border border-line px-2.5 py-1.5 align-top" {...props} />,
  img: ({ node: _, alt, ...props }) => (
    <img alt={alt ?? ""} loading="lazy" className="max-h-[480px] max-w-full rounded-md" {...props} />
  ),
  del: ({ node: _, ...props }) => <del className="text-muted" {...props} />,
};

/** A checklist item's box: tickable when the description is editable. */
function TaskCheckbox({ checked }: { checked: boolean }) {
  const toggle = useContext(ToggleContext);
  const item = useContext(ItemContext);
  return (
    <Checkbox
      checked={checked}
      disabled={!toggle || !item}
      aria-label={item?.label || "Checklist item"}
      onChange={(e) => item && toggle?.(item.offset, e.target.checked)}
      // In the item's left padding, level with its first line.
      className="absolute top-[3px] left-0"
    />
  );
}

/** A node's text, leaving out nested lists, for the item's label. */
function textOf(node: unknown): string {
  const n = node as { type?: string; tagName?: string; value?: string; children?: unknown[] };
  if (n.type === "text") return n.value ?? "";
  if (n.tagName === "ul" || n.tagName === "ol") return "";
  return (n.children ?? []).map(textOf).join("");
}

/**
 * `source` with the checklist box of the list item starting at `offset`
 * ticked or unticked, or unchanged when no box is there.
 */
function toggleTaskAt(source: string, offset: number, checked: boolean): string {
  const match = /^((?:[-*+]|\d{1,9}[.)])[ \t]+\[)[ xX]\]/.exec(source.slice(offset));
  const prefix = match?.[1];
  if (prefix === undefined) return source;
  const at = offset + prefix.length;
  return source.slice(0, at) + (checked ? "x" : " ") + source.slice(at + 1);
}
