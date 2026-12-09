import { lazy, Suspense, type ComponentProps } from "react";
import { cn } from "@/lib/cn";

const load = () => import("./markdown");
const Markdown = lazy(load);

/** Starts loading the Markdown renderer early, e.g. when an editor opens. */
export const preloadMarkdown = () => void load();

/**
 * Rendered Markdown. Until the renderer has loaded (once per session), the
 * source shows as plain text in the same place, so nothing jumps to a
 * skeleton and back.
 */
export function MarkdownView(props: ComponentProps<typeof Markdown>) {
  return (
    <Suspense
      fallback={
        <p className={cn("min-w-0 text-base leading-normal break-words whitespace-pre-wrap text-ink", props.className)}>
          {props.source}
        </p>
      }
    >
      <Markdown {...props} />
    </Suspense>
  );
}
