import type { Me } from "./types";

/**
 * How a task's details show: in the panel over the board, list or calendar,
 * docked at the side or centered over the dimmed page (the account's
 * `taskLayout`, set in Account settings or by the panel's own button), or as
 * the task's own page (`/t/<key>`), reached by link.
 */
export type TaskLayout = Me["taskLayout"] | "page";

/** The task's own page. Keys read better in a URL than ids, and both resolve. */
export const taskPath = (workspaceId: string, projectId: string, key: string) =>
  `/w/${workspaceId}/p/${projectId}/t/${encodeURIComponent(key)}`;

/**
 * For a link that opens the task panel on a plain click: true when the click
 * should be left to the browser (new tab or window, download, a non-primary
 * button), so the link's href opens the task's page instead.
 */
export const opensElsewhere = (event: React.MouseEvent) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
