import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { useInfiniteQuery, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Check,
  CheckCheck,
  Link2,
  Ellipsis,
  Maximize2,
  PanelRight,
  Pencil,
  Plus,
  SquareArrowOutUpRight,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast, toastError } from "@/lib/toast";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MenuItem, MenuPopup, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { ColorField } from "@/components/ui/color-picker";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { LabelChip, PriorityIcon, StatusDot, UnassignedIcon } from "./task-badges";
import { describe, describeForTask } from "@/lib/activity";
import { cn } from "@/lib/cn";
import { LABEL_COLOR_PRESETS, labelChipColors, nextLabelColor, PRIORITIES, STATUSES, STATUS_ORDER } from "@/lib/design";
import { relativeTime } from "@/lib/format";
import { useCreateTask, useMoveTask } from "@/lib/mutations";
import {
  meQuery,
  projectLabelsQuery,
  projectMembersQuery,
  projectTasksQuery,
  taskActivityQuery,
  taskCommentsQuery,
  taskQuery,
} from "@/lib/queries";
import {
  useCreateComment,
  useCreateLabel,
  useDeleteComment,
  useDeleteTask,
  useDuplicateTask,
  useEditComment,
  useTaskLabel,
  useSaveDescription,
  useUpdateTask,
  type TaskPatch,
} from "@/lib/task-mutations";
import { taskTextAt, toggleTaskAt, toggleTaskByText } from "@/lib/markdown-tasks";
import type { Comment, Label, Priority, ProjectDetail, Task } from "@/lib/types";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingRegion } from "@/components/ui/skeleton";
import { MarkdownView, preloadMarkdown } from "@/components/ui/markdown-view";
import { Tooltip } from "@/components/ui/tooltip";
import { opensElsewhere, taskPath, type TaskLayout } from "@/lib/task-layout";
import { useUpdateProfile } from "@/lib/workspace-mutations";
import { TaskPanelSkeleton, TimelineRows } from "@/components/skeletons";

const PRIORITY_ORDER: Priority[] = ["URGENT", "HIGH", "MEDIUM", "LOW"];
/** A borderless field inside the properties card; it shows a fill on hover or while open. */
const control =
  "h-9 flex-1 border-transparent bg-transparent px-2 hover:border-transparent hover:bg-hover data-[popup-open]:border-transparent data-[popup-open]:bg-hover";
const propertyLabel = "pl-3 text-sm text-muted";
/** Small uppercase section heading. */
const sectionHeading = "m-0 text-xs font-semibold tracking-[0.05em] text-muted uppercase";
const SAVED_FOR_MS = 60_000;

/**
 * Task detail panel (prototype "Task detail"). Opens over the board, list or
 * calendar from `?task=`, docked at the side or centered (the account's
 * preference, `lib/task-layout.ts`); every field saves as soon as it changes.
 * The same details fill the task's own page (`TaskDetails`, route `t/$taskKey`).
 */
export function TaskPanel({
  workspaceId,
  project,
  taskId,
  onClose,
}: {
  workspaceId: string;
  project: ProjectDetail;
  taskId: string;
  onClose: () => void;
}) {
  // The account's choice, so it follows the person to every device; the
  // panel's own button changes it (optimistically) for every later task too.
  const { data: me } = useSuspenseQuery(meQuery);
  const updateProfile = useUpdateProfile();
  const layout = me.taskLayout === "center" ? "center" : "side";
  const changeLayout = (taskLayout: Exclude<TaskLayout, "page">) => updateProfile.mutate({ taskLayout });
  // Closing slides the panel out first; the URL loses `?task=` (onClose) once
  // that has finished, which unmounts it.
  const [open, setOpen] = useState(true);
  const close = () => setOpen(false);
  const tasks = useQuery(projectTasksQuery(project.id));
  const cached = tasks.data?.find((t) => t.id === taskId);
  // Links can point at a task the list has not loaded (or that was deleted).
  const single = useQuery({ ...taskQuery(taskId), enabled: !cached && !tasks.isPending });
  const task = cached ?? single.data;

  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(next) => !next && onClose()}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop
          className={cn(
            "fixed inset-0 z-30 transition-opacity duration-200 data-[ending-style]:opacity-0 motion-safe:animate-fade-in motion-reduce:transition-none",
            layout === "center" ? "bg-backdrop" : "bg-backdrop-soft",
          )}
        />
        <BaseDialog.Popup
          aria-label={task ? `Task ${task.key}` : "Task"}
          className={cn(
            "fixed z-30 flex flex-col border-raised-edge bg-raised outline-none motion-reduce:transition-none",
            layout === "center"
              ? // Centered over the dimmed page at a comfortable reading
                // width; grows in when it opens and fades out when it closes.
                "inset-0 m-auto h-[min(900px,calc(100dvh-48px))] w-[min(880px,calc(100vw-32px))] overflow-hidden rounded-xl border shadow-[0_24px_64px_rgba(28,25,23,0.28)] transition-[opacity,scale] duration-150 ease-in data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 motion-safe:animate-pop-in"
              : // Slides in from the right edge when it opens and back out
                // when it closes; appears and disappears in place with
                // reduced motion.
                "top-0 right-0 bottom-0 w-[620px] max-w-full border-l shadow-[-12px_0_32px_rgba(28,25,23,0.18)] transition-transform duration-200 ease-in data-[ending-style]:translate-x-full motion-safe:animate-drawer-in",
          )}
        >
          {task ? (
            <TaskDetails
              key={task.id}
              workspaceId={workspaceId}
              project={project}
              task={task}
              allTasks={tasks.data ?? []}
              layout={layout}
              onLayoutChange={changeLayout}
              onClose={close}
            />
          ) : (
            single.isError ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <BaseDialog.Title className="m-0 text-lg font-bold">This task is no longer available</BaseDialog.Title>
                <Button onClick={close}>Close</Button>
              </div>
            ) : (
              <>
                <BaseDialog.Title className="sr-only">Loading task</BaseDialog.Title>
                <TaskPanelSkeleton />
              </>
            )
          )}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/**
 * A task's details and every action on it: the panel's content, and the whole
 * of the task's own page (`layout` "page"), where there is no dialog to title
 * or close and the header stays in view while the page scrolls.
 */
export function TaskDetails({
  workspaceId,
  project,
  task,
  allTasks,
  layout,
  onLayoutChange,
  onClose,
}: {
  workspaceId: string;
  project: ProjectDetail;
  task: Task;
  allTasks: Task[];
  layout: TaskLayout;
  /** Switches the panel between side and center; not offered on the page. */
  onLayoutChange?: (layout: Exclude<TaskLayout, "page">) => void;
  /** Leaves the task: closes the panel, or goes back to the board from the page (after a delete). */
  onClose: () => void;
}) {
  const { data: me } = useSuspenseQuery(meQuery);
  const { data: people = [] } = useQuery(projectMembersQuery(project.id));
  const { data: labels = [] } = useQuery(projectLabelsQuery(project.id));
  const update = useUpdateTask(workspaceId, project.id);
  const move = useMoveTask(workspaceId, project.id);
  const remove = useDeleteTask(workspaceId, project.id);
  const duplicate = useDuplicateTask(workspaceId, project.id);
  const [savedAt, setSavedAt] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editable = !project.archivedAt;
  const active = people.filter((p) => p.active);
  const subtasks = allTasks.filter((t) => t.parentTaskId === task.id);

  // Hide "Saved" once it is a minute old.
  useEffect(() => {
    if (!savedAt) return;
    const timer = setTimeout(() => setSavedAt(0), SAVED_FOR_MS);
    return () => clearTimeout(timer);
  }, [savedAt]);

  const save = (patch: TaskPatch) =>
    update.mutate({ id: task.id, patch }, { onSuccess: () => setSavedAt(Date.now()) });

  // The copy button shows a check mark for a moment after it copies.
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    const text = `${task.key}: ${task.title}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast(`Copied “${text}”`);
    } catch {
      toast.error("Couldn’t copy to the clipboard");
    }
  };

  const navigate = useNavigate();
  const pagePath = taskPath(workspaceId, project.id, task.key);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(new URL(pagePath, window.location.origin).href);
      toast(`Copied the link to ${task.key}`);
    } catch {
      toast.error("Couldn’t copy to the clipboard");
    }
  };
  const page = layout === "page";
  const crumb = (
    <>
      <span
        className="inline-flex size-4 items-center justify-center rounded-[4px] text-[8px] font-bold text-white"
        style={{ background: project.color }}
      >
        {project.key.slice(0, 2)}
      </span>
      {page ? (
        <Link
          to="/w/$workspaceId/p/$projectId/board"
          params={{ workspaceId, projectId: project.id }}
          className="text-muted no-underline hover:text-ink hover:underline"
        >
          {project.name}
        </Link>
      ) : (
        project.name
      )}{" "}
      <span aria-hidden>/</span>
      <span className="font-semibold text-ink">{task.key}</span>
    </>
  );

  const iconButton =
    "flex size-9 items-center justify-center rounded-md border-0 bg-transparent text-ink-2 hover:bg-hover";

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 border-b border-line py-2.5 pr-4 pl-5",
          // On the page, the actions stay in reach while it scrolls.
          page && "sticky top-0 z-10 bg-canvas",
        )}
      >
        {page ? (
          <nav aria-label="Breadcrumb" className="inline-flex items-center gap-1.5 text-sm text-muted">
            {crumb}
          </nav>
        ) : (
          <BaseDialog.Title className="m-0 inline-flex items-center gap-1.5 text-sm font-normal text-muted">
            {crumb}
          </BaseDialog.Title>
        )}
        <span className="flex-1" />
        {savedAt ? (
          <span role="status" className="mr-1.5 inline-flex items-center gap-1 text-xs text-success">
            <Check size={13} aria-hidden />
            Saved
          </span>
        ) : null}
        <button
          type="button"
          aria-label={copied ? "Copied task reference" : "Copy task reference"}
          onClick={copy}
          className={iconButton}
        >
          {copied ? (
            <CheckCheck size={16} className="text-success" aria-hidden />
          ) : (
            <Link2 size={16} aria-hidden />
          )}
        </button>
        {onLayoutChange && !page ? (
          <Tooltip content={layout === "center" ? "Dock to the side" : "Open in the center"}>
            <button
              type="button"
              aria-label={layout === "center" ? "Dock to the side" : "Open in the center"}
              onClick={() => onLayoutChange(layout === "center" ? "side" : "center")}
              className={iconButton}
            >
              {layout === "center" ? <PanelRight size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
            </button>
          </Tooltip>
        ) : null}
        {page ? null : (
          <Tooltip content="Open as a page">
            <a
              href={pagePath}
              aria-label="Open as a page"
              onClick={(e) => {
                if (opensElsewhere(e)) return;
                e.preventDefault();
                void navigate({
                  to: "/w/$workspaceId/p/$projectId/t/$taskKey",
                  params: { workspaceId, projectId: project.id, taskKey: task.key },
                });
              }}
              className={iconButton}
            >
              <SquareArrowOutUpRight size={16} aria-hidden />
            </a>
          </Tooltip>
        )}
        {editable ? (
          <MenuRoot>
            <MenuTrigger aria-label="More actions" className={iconButton}>
              <Ellipsis size={16} aria-hidden />
            </MenuTrigger>
            <MenuPopup align="end" className="min-w-[190px]">
              <MenuItem onClick={() => void copyLink()}>Copy link</MenuItem>
              <MenuItem
                onClick={() =>
                  duplicate.mutate(task.id, { onSuccess: (copy) => toast(`Duplicated as ${copy.key}`) })
                }
              >
                Duplicate task
              </MenuItem>
              <MenuSeparator />
              <MenuItem tone="danger" onClick={() => setConfirmDelete(true)}>
                Delete task…
              </MenuItem>
            </MenuPopup>
          </MenuRoot>
        ) : null}
        {page ? null : (
          <BaseDialog.Close aria-label="Close panel" className={iconButton}>
            <X size={16} aria-hidden />
          </BaseDialog.Close>
        )}
      </div>

      <div className={cn("flex flex-1 flex-col gap-[22px] px-7 py-[22px]", page ? "pb-16" : "overflow-y-auto")}>
        {project.archivedAt ? (
          <p className="m-0 rounded-md border border-line bg-menu-hover px-3 py-2 text-sm text-ink-2">
            This project is archived. Restore it to edit tasks.
          </p>
        ) : null}
        <TitleField task={task} disabled={!editable} onSave={(title) => save({ title })} />

        <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-1 rounded-xl border border-line bg-sidebar p-1">
          <label htmlFor="p-status" className={propertyLabel}>Status</label>
          <Select
            id="p-status"
            size="sm"
            value={task.status}
            disabled={!editable}
            onValueChange={(status) => save({ status })}
            className={control}
            options={STATUS_ORDER.map((s) => ({ value: s, label: STATUSES[s].name, icon: <StatusDot status={s} /> }))}
          />

          <label htmlFor="p-pri" className={propertyLabel}>Priority</label>
          <Select
            id="p-pri"
            size="sm"
            value={task.priority}
            disabled={!editable}
            onValueChange={(priority) => save({ priority })}
            className={control}
            options={PRIORITY_ORDER.map((p) => ({ value: p, label: PRIORITIES[p].name, icon: <PriorityIcon priority={p} /> }))}
          />

          <label htmlFor="p-asg" className={propertyLabel}>Assignee</label>
          <div className="flex items-center gap-1">
            <Select
              id="p-asg"
              size="sm"
              value={task.assigneeId ?? ""}
              disabled={!editable}
              onValueChange={(id) => save({ assigneeId: id || null })}
              className={control}
              options={[
                { value: "", label: "Unassigned", icon: <UnassignedIcon /> },
                ...active.map((p) => ({
                  value: p.userId,
                  label: p.userId === me.id ? `${p.user.name} (you)` : p.user.name,
                  icon: <Avatar user={p.user} size="xs" />,
                })),
              ]}
            />
            {editable && task.assigneeId !== me.id && active.some((p) => p.userId === me.id) ? (
              <button
                type="button"
                onClick={() => save({ assigneeId: me.id })}
                className="h-8 shrink-0 rounded-md px-2 text-sm font-medium whitespace-nowrap text-accent-hover hover:bg-hover"
              >
                Assign to me
              </button>
            ) : null}
          </div>

          <label htmlFor="p-due" className={propertyLabel}>Due date</label>
          <div className="flex items-center gap-1">
            <DatePicker
              id="p-due"
              size="sm"
              value={task.dueDate?.slice(0, 10) ?? null}
              disabled={!editable}
              placeholder="No due date"
              onChange={(day) => save({ dueDate: day ? `${day}T00:00:00.000Z` : null })}
              className={control}
            />
            {editable && task.dueDate ? (
              <button
                type="button"
                onClick={() => save({ dueDate: null })}
                className="h-8 shrink-0 rounded-md px-2 text-sm text-muted hover:bg-hover"
              >
                Clear
              </button>
            ) : null}
          </div>

          <span className={propertyLabel}>Labels</span>
          <LabelsField
            projectId={project.id}
            task={task}
            labels={labels}
            editable={editable}
            onSaved={() => setSavedAt(Date.now())}
          />
        </div>

        <DescriptionField
          workspaceId={workspaceId}
          projectId={project.id}
          task={task}
          disabled={!editable}
          onSaved={() => setSavedAt(Date.now())}
        />

        <Subtasks
          workspaceId={workspaceId}
          project={project}
          task={task}
          subtasks={subtasks}
          editable={editable}
          onToggle={(sub) => move.mutate({ id: sub.id, status: sub.status === "DONE" ? "TODO" : "DONE" })}
        />

        <Timeline project={project} task={task} meId={me.id} />
      </div>

      {/* Archived projects are read-only, comments included (S15). */}
      {editable ? <CommentComposer projectId={project.id} taskId={task.id} me={me} /> : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${task.key}?`}
        body={`“${task.title}” and its subtasks and comments will be removed. You can undo right after.`}
        confirmLabel="Delete task"
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(task, {
            onSuccess: () => {
              setConfirmDelete(false);
              onClose();
            },
          })
        }
      />
    </>
  );
}

/** Large title; saves on blur or Enter, and reverts if left empty. */
function TitleField({
  task,
  disabled,
  onSave,
}: {
  task: Task;
  disabled: boolean;
  onSave: (title: string) => void;
}) {
  const [draft, setDraft] = useState(task.title);
  const [synced, setSynced] = useState(task.title);
  if (task.title !== synced) {
    setSynced(task.title);
    setDraft(task.title);
  }
  const commit = () => {
    const title = draft.trim();
    if (!title) setDraft(task.title);
    else if (title !== task.title) onSave(title);
  };
  return (
    <label className="flex flex-col">
      <span className="sr-only">Title</span>
      <textarea
        rows={2}
        value={draft}
        disabled={disabled}
        maxLength={200}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className="-mx-1.5 field-sizing-content resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[24px] leading-[1.3] font-semibold tracking-[-0.01em] text-ink hover:border-line focus:border-accent focus:outline-none disabled:opacity-100"
      />
    </label>
  );
}

const DESCRIPTION_MAX = 10_000;

/**
 * The task's description, written in Markdown. It shows rendered; clicking it
 * (or Edit) opens an editor with Write and Preview tabs. The draft saves when
 * focus leaves the editor, on Save or ⌘/Ctrl+Enter, on Escape (which keeps the
 * panel open), and when the panel closes. Checklist boxes tick in place.
 *
 * Every save names the text it started from, so the API refuses it if someone
 * else changed the description meanwhile. A ticked box then retries on the
 * new text; an edit reopens with the draft and asks before replacing theirs.
 */
function DescriptionField({
  workspaceId,
  projectId,
  task,
  disabled,
  onSaved,
}: {
  workspaceId: string;
  projectId: string;
  task: Task;
  disabled: boolean;
  onSaved: () => void;
}) {
  const saveDescription = useSaveDescription(workspaceId, projectId);
  const current = task.description ?? "";
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"write" | "preview" | "latest">("write");
  const [draft, setDraft] = useState(current);
  // The description the edit started from: what the save expects to replace.
  const [base, setBase] = useState(current);
  // Someone else saved first; the draft waits for "Save mine" or "Discard mine".
  const [conflict, setConflict] = useState(false);
  const [synced, setSynced] = useState(current);
  if (current !== synced) {
    setSynced(current);
    // Someone else's edit arrives: take it, unless this is mid-edit.
    if (!editing) setDraft(current);
  }
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const persist = async (text: string, from: string) => {
    const result = await saveDescription(task.id, text.trim() || null, from);
    if (result.status === "saved") onSaved();
    return result;
  };

  const changed = (text: string) => text.trim() !== current.trim();
  const start = () => {
    if (disabled) return;
    preloadMarkdown();
    setDraft(current);
    setBase(current);
    setTab("write");
    setEditing(true);
  };
  const close = () => {
    setEditing(false);
    setConflict(false);
  };
  const finish = () => {
    const text = draft;
    const from = base;
    close();
    if (!changed(text)) return;
    void persist(text, from).then((result) => {
      if (result.status !== "conflict") return;
      const latest = result.latest.description ?? "";
      if (!mounted.current) return keepLostDraft(text);
      // Back to the editor with the draft, now measured against their text.
      setDraft(text);
      setBase(latest);
      setConflict(true);
      setTab("write");
      setEditing(true);
    });
  };
  const cancel = () => {
    setDraft(current);
    close();
  };

  // Ticks a box in the saved text; if someone changed the description first,
  // ticks the same item (found by its text) in theirs.
  const tick = (offset: number, checked: boolean) => {
    const from = current;
    const next = toggleTaskAt(from, offset, checked);
    if (next === from) return;
    const item = taskTextAt(from, offset);
    const failed = () =>
      toast.error(`Couldn’t ${checked ? "tick" : "untick"} that item: the description just changed. Try again.`);
    void persist(next, from).then(async (result) => {
      if (result.status !== "conflict") return;
      const latest = result.latest.description ?? "";
      const again = item === null ? null : toggleTaskByText(latest, item, checked);
      if (again === null) return failed();
      if (again === latest) return; // Already that way in their version.
      if ((await persist(again, latest)).status === "conflict") failed();
    });
  };

  // Caret at the end when the editor opens or returns to Write.
  useEffect(() => {
    const el = textarea.current;
    if (!editing || tab !== "write" || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing, tab]);

  // Closing the panel mid-edit keeps the draft, as leaving the field does;
  // after a conflict it is not saved over their text unasked.
  const latest = useRef({ editing, conflict, draft, base, current, persist });
  useEffect(() => {
    latest.current = { editing, conflict, draft, base, current, persist };
  });
  useEffect(
    () => () => {
      const { editing, conflict, draft, base, current, persist } = latest.current;
      if (!editing || draft.trim() === current.trim()) return;
      if (conflict) return keepLostDraft(draft);
      void persist(draft, base).then((result) => {
        if (result.status === "conflict") keepLostDraft(draft);
      });
    },
    [],
  );

  if (!editing)
    return (
      <section className="flex flex-col gap-2" aria-labelledby={`description-${task.id}`}>
        <div className="flex min-h-7 items-center justify-between gap-2">
          <h3 id={`description-${task.id}`} className={sectionHeading}>
            Description
          </h3>
          {!disabled && current ? (
            <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={start}>
              <Pencil size={12} aria-hidden />
              Edit
            </Button>
          ) : null}
        </div>
        {current ? (
          <div
            // Clicking the text edits it, except on a link or checkbox, or
            // after selecting text to copy.
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a, input, button")) return;
              if (window.getSelection()?.toString()) return;
              start();
            }}
            className={cn("-mx-2.5 rounded-lg px-2.5 py-1.5", !disabled && "cursor-text hover:bg-row-hover")}
          >
            <MarkdownView source={current} onToggle={disabled ? undefined : tick} />
          </div>
        ) : disabled ? (
          <p className="m-0 text-sm text-muted">No description.</p>
        ) : (
          <button
            type="button"
            onClick={start}
            onFocus={preloadMarkdown}
            onPointerEnter={preloadMarkdown}
            className="min-h-19 rounded-lg border border-line px-3.5 py-3 text-left text-base leading-normal text-faint hover:border-line-strong"
          >
            Add details, links or acceptance criteria…
          </button>
        )}
      </section>
    );

  const tabButton = (id: typeof tab, label: string) => (
    <button
      type="button"
      aria-pressed={tab === id}
      onClick={() => setTab(id)}
      className="h-6 rounded-[5px] px-2.5 text-xs font-medium text-muted hover:text-ink aria-pressed:bg-canvas aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgba(28,25,23,0.12)]"
    >
      {label}
    </button>
  );

  return (
    <section
      aria-labelledby={`description-${task.id}`}
      // Focusable, so a click inside (even where nothing takes focus) does
      // not count as leaving the editor.
      tabIndex={-1}
      onBlur={(e) => {
        // After a conflict, only Save mine or Discard mine decides.
        if (!conflict && !e.currentTarget.contains(e.relatedTarget as Node | null)) finish();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !conflict) {
          // Leave the editor, not the panel.
          e.stopPropagation();
          e.preventDefault();
          finish();
        } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          finish();
        }
      }}
      className="flex flex-col gap-2 outline-none"
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 id={`description-${task.id}`} className={sectionHeading}>
          Description
        </h3>
        <div className="flex items-center gap-0.5 rounded-md bg-hover p-0.5" role="group" aria-label="Editor view">
          {tabButton("write", "Write")}
          {tabButton("preview", "Preview")}
          {conflict ? tabButton("latest", "Their version") : null}
        </div>
      </div>
      {conflict ? (
        <p role="alert" className="m-0 rounded-lg border border-warn-line bg-warn-soft px-3 py-2.5 text-sm text-warn-ink">
          Someone else changed this description while you were editing. Your text is kept below: compare it with{" "}
          <button type="button" onClick={() => setTab("latest")} className="font-semibold underline underline-offset-2">
            their version
          </button>
          , then save yours over it or discard yours.
        </p>
      ) : null}
      <div className="rounded-lg border border-accent bg-transparent">
        {tab === "write" ? (
          <textarea
            ref={textarea}
            aria-labelledby={`description-${task.id}`}
            value={draft}
            maxLength={DESCRIPTION_MAX}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={"Add details, links or acceptance criteria…\n\nMarkdown works: **bold**, _italic_, `code`, lists, - [ ] checklists, [links](https://…)"}
            className="field-sizing-content block max-h-[520px] min-h-36 w-full resize-none rounded-lg bg-transparent px-3.5 py-3 text-base leading-normal text-ink placeholder:text-faint focus:outline-none"
          />
        ) : (
          <div className="max-h-[520px] min-h-36 overflow-y-auto px-3.5 py-3">
            {tab === "latest" ? (
              current.trim() ? (
                <MarkdownView source={current} />
              ) : (
                <p className="m-0 text-sm text-muted">They cleared the description.</p>
              )
            ) : draft.trim() ? (
              <MarkdownView source={draft} onToggle={(offset, checked) => setDraft((d) => toggleTaskAt(d, offset, checked))} />
            ) : (
              <p className="m-0 text-sm text-muted">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">
          Markdown supported · {navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+"}Enter to save
          {draft.length > DESCRIPTION_MAX * 0.9 ? (
            <span className={cn("ml-2 tabular-nums", draft.length >= DESCRIPTION_MAX && "text-danger")}>
              {draft.length.toLocaleString()} / {DESCRIPTION_MAX.toLocaleString()}
            </span>
          ) : null}
        </span>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={cancel}>
            {conflict ? "Discard mine" : "Cancel"}
          </Button>
          <Button variant="primary" size="sm" onClick={finish}>
            {conflict ? "Save mine" : "Save"}
          </Button>
        </div>
      </div>
    </section>
  );
}

/**
 * A draft that could not be saved after its editor closed (the panel closed,
 * and someone else had changed the description): offer it for copying rather
 * than lose it or overwrite theirs.
 */
const keepLostDraft = (text: string) => {
  toast.error("Your description edit wasn’t saved: someone else changed the description first.", {
    duration: 20_000,
    action: {
      label: "Copy my text",
      onClick: () => void navigator.clipboard.writeText(text).then(() => toast("Copied your text")),
    },
  });
};

function LabelsField({
  projectId,
  task,
  labels,
  editable,
  onSaved,
}: {
  projectId: string;
  task: Task;
  labels: Label[];
  editable: boolean;
  onSaved: () => void;
}) {
  const toggle = useTaskLabel(projectId);
  const create = useCreateLabel(projectId);
  const [query, setQuery] = useState("");
  // null = the automatic next preset; set once the user picks a color.
  const [newColor, setNewColor] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query.trim();
  const options = labels.filter((l) => !q || l.name.toLowerCase().includes(q.toLowerCase()));
  const canCreate = !!q && !labels.some((l) => l.name.toLowerCase() === q.toLowerCase());
  const has = (id: string) => task.labels.some((l) => l.id === id);

  const set = (label: Label, on: boolean) =>
    toggle.mutate({ taskId: task.id, label, on }, { onSuccess: onSaved });

  const createAndAdd = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canCreate) {
      const match = options[0];
      if (match && !has(match.id)) set(match, true);
      return;
    }
    create.mutate(
      { name: q, color: newColor ?? nextLabelColor(labels) },
      {
        onSuccess: (label) => {
          setQuery("");
          setNewColor(null);
          set(label, true);
          // The Create button disappears; keep focus (and Escape) in the picker.
          inputRef.current?.focus();
        },
        onError: (error) => toastError(error),
      },
    );
  };

  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 px-2 py-1.5">
      {task.labels.map((l) => (
        <span
          key={l.id}
          className="inline-flex h-[26px] items-center gap-0.5 rounded-sm pr-0.5 pl-[9px] text-xs font-medium"
          style={labelChipColors(l.color)}
        >
          {l.name}
          {editable ? (
            <button
              type="button"
              aria-label={`Remove label ${l.name}`}
              onClick={() => set(l, false)}
              className="inline-flex size-[22px] items-center justify-center rounded-[4px] text-inherit hover:bg-black/5"
            >
              <X size={11} strokeWidth={2.6} aria-hidden />
            </button>
          ) : null}
        </span>
      ))}
      {editable ? (
        <Popover.Root onOpenChange={(open) => !open && (setQuery(""), setNewColor(null))}>
          <Popover.Trigger className="h-[26px] rounded-sm border border-dashed border-line-strong bg-canvas px-[9px] text-xs text-ink-2 hover:bg-hover">
            + Add or create label
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={8} className="z-40">
              <Popover.Popup className="flex max-h-(--available-height) w-[260px] flex-col gap-1 overflow-y-auto rounded-lg border border-line bg-raised p-2 shadow-popover outline-none">
                <form onSubmit={createAndAdd} className="flex">
                  <label className="flex flex-1">
                    <span className="sr-only">Find or create label</span>
                    <input
                      ref={inputRef}
                      autoFocus
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Find or create…"
                      maxLength={40}
                      className="h-8 flex-1 rounded-sm border border-line-strong px-2 text-sm outline-none focus:border-accent"
                    />
                  </label>
                </form>
                <div className="flex max-h-[240px] flex-col overflow-y-auto">
                  {options.map((l) => {
                    const on = has(l.id);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={on}
                        onClick={() => set(l, !on)}
                        className="flex min-h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm text-ink hover:bg-menu-hover"
                      >
                        <span
                          className={cn(
                            "box-border flex size-4 items-center justify-center rounded-[4px] border-[1.5px]",
                            on ? "border-accent bg-accent" : "border-faint bg-canvas",
                          )}
                        >
                          {on ? <Check size={11} strokeWidth={3.4} className="text-white" aria-hidden /> : null}
                        </span>
                        <span
                          className="inline-flex h-[22px] items-center rounded-sm px-2 text-xs font-medium"
                          style={labelChipColors(l.color)}
                        >
                          {l.name}
                        </span>
                      </button>
                    );
                  })}
                  {labels.length === 0 && !q ? (
                    <span className="px-2 py-1.5 text-xs text-muted">No labels yet. Type a name to create one.</span>
                  ) : null}
                </div>
                {canCreate ? (
                  <div className="flex flex-col gap-2 border-t border-line-soft px-2 pt-2 pb-1">
                    <span className="text-2xs font-semibold text-muted">Color for “{q}”</span>
                    <ColorField
                      inline
                      size="sm"
                      label={`Color for ${q}`}
                      value={newColor ?? nextLabelColor(labels)}
                      presets={LABEL_COLOR_PRESETS}
                      onChange={setNewColor}
                      preview={(hex) => <LabelChip label={{ name: q, color: hex }} />}
                    />
                  </div>
                ) : null}
                {canCreate ? (
                  <button
                    type="button"
                    disabled={create.isPending}
                    onClick={() => createAndAdd()}
                    className="flex min-h-8 w-full items-center rounded-sm px-2 text-left text-sm font-medium text-accent-hover hover:bg-menu-hover"
                  >
                    + Create “{q}”
                  </button>
                ) : null}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ) : task.labels.length === 0 ? (
        <span className="text-sm text-faint">None</span>
      ) : null}
    </div>
  );
}

function Subtasks({
  workspaceId,
  project,
  task,
  subtasks,
  editable,
  onToggle,
}: {
  workspaceId: string;
  project: ProjectDetail;
  task: Task;
  subtasks: Task[];
  editable: boolean;
  onToggle: (sub: Task) => void;
}) {
  const create = useCreateTask(workspaceId, project.id);
  const remove = useDeleteTask(workspaceId, project.id);
  const [draft, setDraft] = useState("");
  const done = subtasks.filter((s) => s.status === "DONE").length;

  const add = (event: FormEvent) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title) return;
    setDraft("");
    create.mutate(
      { title, status: "TODO", priority: task.priority, assigneeId: null, parentTaskId: task.id },
      { onError: (error) => (setDraft(title), toastError(error)) },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 className={sectionHeading}>Subtasks</h2>
        <span className="text-xs text-muted">
          {subtasks.length ? `${done} of ${subtasks.length} done` : "None yet"}
        </span>
      </div>
      {subtasks.map((sub) => {
        const closed = sub.status === "DONE";
        return (
          <div key={sub.id} className="group flex min-h-9 items-center gap-2 rounded-sm px-1 hover:bg-row-hover">
            <label className="flex flex-1 cursor-pointer items-center gap-2.5 text-base">
              <Checkbox
                checked={closed}
                disabled={!editable}
                onChange={() => onToggle(sub)}
              />
              <span className={cn(closed ? "text-muted line-through" : "text-ink")}>{sub.title}</span>
            </label>
            {editable ? (
              <button
                type="button"
                aria-label={`Delete subtask ${sub.title}`}
                onClick={() => remove.mutate(sub)}
                className="flex size-7 items-center justify-center rounded-sm text-muted opacity-0 group-hover:opacity-100 hover:bg-hover focus:opacity-100"
              >
                <X size={14} aria-hidden />
              </button>
            ) : null}
          </div>
        );
      })}
      {editable ? (
        <form onSubmit={add} className="flex gap-2">
          <label className="flex h-11 flex-1 items-center gap-2.5 rounded-lg border border-dashed border-line-strong px-3.5 text-muted focus-within:border-accent">
            <Plus size={14} aria-hidden />
            <span className="sr-only">New subtask</span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a subtask and press Enter"
              maxLength={200}
              className="flex-1 border-0 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
            />
          </label>
        </form>
      ) : null}
    </div>
  );
}

/** Timeline items shown at first and added by each "Load more". */
const TIMELINE_STEP = 15;

function Timeline({
  project,
  task,
  meId,
}: {
  project: ProjectDetail;
  task: Task;
  meId: string;
}) {
  const [tab, setTab] = useState<"all" | "comments">("all");
  // Items shown; "Load more" adds TIMELINE_STEP. Reset when the tab changes.
  const [shown, setShown] = useState({ tab, limit: TIMELINE_STEP });
  if (shown.tab !== tab) setShown({ tab, limit: TIMELINE_STEP });
  const comments = useQuery(taskCommentsQuery(task.id));
  const activity = useInfiniteQuery(taskActivityQuery(task.projectId, task.id));
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = activity;

  type Item =
    | { kind: "comment"; at: string; comment: Comment }
    | { kind: "event"; at: string; id: string; actor: string; text: string };

  const items = useMemo<Item[]>(() => {
    const events = activity.data?.pages.flatMap((page) => page.data) ?? [];
    // While older events are still unloaded, a comment older than the oldest
    // loaded event could land out of order; hold it back until they load.
    const oldest = hasNextPage ? events.at(-1)?.createdAt : undefined;
    const list: Item[] = (comments.data ?? [])
      .filter((c) => tab === "comments" || !oldest || c.createdAt >= oldest)
      .map((c) => ({ kind: "comment", at: c.createdAt, comment: c }));
    if (tab === "all") {
      const seen = new Set<string>();
      for (const event of events) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        for (const entry of describe(event))
          list.push({
            kind: "event",
            at: event.createdAt,
            id: entry.id,
            actor: event.actor?.name.split(" ")[0] ?? "Someone",
            text: describeForTask(entry),
          });
      }
    }
    return list.sort((a, b) => b.at.localeCompare(a.at));
  }, [comments.data, activity.data, hasNextPage, tab]);

  const visible = items.slice(0, shown.limit);
  const needEvents = tab === "all" && items.length < shown.limit && hasNextPage;
  useEffect(() => {
    if (needEvents && !isFetchingNextPage) void fetchNextPage();
  }, [needEvents, isFetchingNextPage, fetchNextPage]);
  const hasMore = items.length > shown.limit || (tab === "all" && hasNextPage);
  const loadingMore = isFetchingNextPage || needEvents;

  const count = comments.data?.length ?? 0;
  // "All" mixes comments and events, so it waits for both; Comments only for
  // its own list. Showing either half first would reorder the list under you.
  const loading = comments.isPending || (tab === "all" && activity.isPending);
  const failed = comments.isError || (tab === "all" && activity.isError);
  const tabClass = (on: boolean) =>
    cn(
      "h-7 rounded-md border-0 px-2.5 text-xs",
      on ? "bg-canvas font-semibold text-ink shadow-card" : "bg-transparent font-medium text-muted hover:text-ink",
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <h2 className={sectionHeading}>Activity</h2>
        <span className="flex-1" />
        <div role="tablist" aria-label="Task timeline" className="flex gap-0.5 rounded-lg bg-hover p-0.5">
        <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")} className={tabClass(tab === "all")}>
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "comments"}
          onClick={() => setTab("comments")}
          className={tabClass(tab === "comments")}
        >
          Comments{count ? ` (${count})` : ""}
        </button>
        </div>
      </div>
      {failed ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-muted">
          {comments.isError ? "Couldn’t load the comments." : "Couldn’t load the activity."}
          <Button
            size="sm"
            onClick={() => {
              if (comments.isError) void comments.refetch();
              if (activity.isError) void activity.refetch();
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
      {loading ? (
        <LoadingRegion label="activity">
          <TimelineRows />
        </LoadingRegion>
      ) : failed && items.length === 0 ? null : (
      <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm text-ink-2">
          {visible.map((item) =>
            item.kind === "comment" ? (
              <CommentItem
                key={item.comment.id}
                projectId={project.id}
                taskId={task.id}
                comment={item.comment}
                mine={item.comment.author.id === meId}
                editable={!project.archivedAt}
              />
            ) : (
              <li key={item.id} className="flex items-start gap-2.5">
                <span aria-hidden className="mx-2 my-1.5 size-2 shrink-0 rounded-full bg-faint" />
                <span className="flex-1 leading-normal">
                  <b className="font-semibold text-ink">{item.actor}</b> {item.text}
                </span>
                <span className="text-xs whitespace-nowrap text-muted">{relativeTime(item.at)}</span>
              </li>
            ),
          )}
          {items.length === 0 ? <li className="text-muted">Nothing here yet.</li> : null}
        </ol>
      )}
      {hasMore && !loading ? (
        <button
          type="button"
          onClick={() => setShown((s) => ({ ...s, limit: s.limit + TIMELINE_STEP }))}
          disabled={loadingMore}
          className="h-8 self-start rounded-md px-2.5 text-sm font-medium text-accent-hover hover:bg-hover disabled:opacity-60"
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}

function CommentItem({
  projectId,
  taskId,
  comment,
  mine,
  editable,
}: {
  projectId: string;
  taskId: string;
  comment: Comment;
  mine: boolean;
  editable: boolean;
}) {
  const edit = useEditComment(taskId);
  const remove = useDeleteComment(projectId, taskId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);

  const saveEdit = () => {
    const body = draft.trim();
    if (!body || body === comment.body) return setEditing(false);
    edit.mutate({ id: comment.id, body }, { onSuccess: () => setEditing(false) });
  };

  return (
    <li className="flex items-start gap-2.5">
      <Avatar user={comment.author} size="sm" className="mt-0.5" />
      <div className="flex flex-1 flex-col gap-1 rounded-lg bg-sidebar px-3 py-2.5">
        <span className="text-xs text-muted">
          <b className="font-semibold text-ink">{comment.author.name}</b> · {relativeTime(comment.createdAt)}
          {comment.editedAt ? " · edited" : ""}
        </span>
        {editing ? (
          <div className="flex flex-col gap-2">
            <textarea
              autoFocus
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveEdit();
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(false);
                  setDraft(comment.body);
                }
              }}
              className="field-sizing-content resize-none max-h-[260px] min-h-[76px] rounded-md border border-line-strong bg-canvas px-2.5 py-2 text-base outline-none focus:border-accent"
            />
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => (setEditing(false), setDraft(comment.body))}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" disabled={edit.isPending} onClick={saveEdit}>
                Save
              </Button>
            </div>
          </div>
        ) : (
          <span className="text-base leading-normal whitespace-pre-wrap text-ink">{comment.body}</span>
        )}
      </div>
      {mine && editable && !editing ? (
        <MenuRoot>
          <MenuTrigger
            aria-label="Comment actions"
            className="flex size-7 items-center justify-center rounded-sm text-muted hover:bg-hover"
          >
            <Ellipsis size={14} aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => setEditing(true)}>Edit comment</MenuItem>
            <MenuItem tone="danger" onClick={() => remove.mutate(comment.id)}>
              Delete comment
            </MenuItem>
          </MenuPopup>
        </MenuRoot>
      ) : null}
    </li>
  );
}

function CommentComposer({
  projectId,
  taskId,
  me,
}: {
  projectId: string;
  taskId: string;
  me: { id: string; name: string; email: string; avatar: string | null };
}) {
  const create = useCreateComment(projectId, taskId);
  const [draft, setDraft] = useState("");
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    create.mutate(body, { onSuccess: () => setDraft("") });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
  };
  return (
    <form
      onSubmit={submit}
      className="mx-4 mb-4 flex items-end gap-2 rounded-xl border border-line-strong bg-sidebar p-1 pl-1.5 focus-within:border-accent"
    >
      <Avatar user={me} className="mb-2 ml-1" />
      <label className="flex flex-1 flex-col">
        <span className="sr-only">Comment</span>
        <textarea
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Leave a comment…"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          className="field-sizing-content resize-none max-h-[200px] min-h-11 border-0 bg-transparent px-1.5 py-3 text-base text-ink placeholder:text-faint focus:outline-none"
        />
      </label>
      <Button type="submit" variant="primary" className="h-11 text-sm" disabled={!draft.trim() || create.isPending}>
        Comment
      </Button>
    </form>
  );
}

