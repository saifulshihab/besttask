import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A grey placeholder in the shape of content that is still loading. Size and
 * shape come from `className`. It pulses only when motion is allowed, and it
 * is hidden from screen readers: wrap a group of them in `LoadingRegion`.
 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block rounded-md bg-hover motion-safe:animate-pulse", className)} />;
}

/**
 * Announces "Loading <label>" once to screen readers and holds the
 * placeholders that stand in for the content.
 */
export function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">Loading {label}…</span>
      {children}
    </div>
  );
}
