/**
 * How a task opens over the board, list or calendar: docked at the side or
 * centered over the dimmed page. The last choice is remembered on this device
 * and used for every task opened afterwards. `page` is the task's own page
 * (`/t/<key>`), reached by link, not a choice stored here.
 */
export type TaskLayout = "side" | "center" | "page";

const KEY = "bt_task_layout";

export const readTaskLayout = (): Exclude<TaskLayout, "page"> => {
  try {
    return localStorage.getItem(KEY) === "center" ? "center" : "side";
  } catch {
    // Storage blocked (private mode, policy): the side panel, as before.
    return "side";
  }
};

export const saveTaskLayout = (layout: Exclude<TaskLayout, "page">) => {
  try {
    localStorage.setItem(KEY, layout);
  } catch {
    // Not remembered; the layout still changes for this task.
  }
};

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
