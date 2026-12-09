import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Priority, TaskStatus } from "../generated/prisma/enums.js";
import type { Actor } from "../lib/actor.js";
import { AppError, badRequest, conflict } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { undo } from "../lib/recovery.js";
import * as activity from "../modules/activity/activity.service.js";
import * as comments from "../modules/comments/comments.service.js";
import * as labels from "../modules/labels/labels.service.js";
import { createLabelSchema } from "../modules/labels/labels.schema.js";
import * as notifications from "../modules/notifications/notifications.service.js";
import * as projects from "../modules/projects/projects.service.js";
import * as tasks from "../modules/tasks/tasks.service.js";
import {
  createTaskSchema,
  listTasksQuery,
  updateTaskSchema,
} from "../modules/tasks/tasks.schema.js";
import * as workspaces from "../modules/workspaces/workspaces.service.js";
import { projectRef, resolveProject, resolveTask, taskRef } from "./refs.js";
import { run } from "./result.js";
import { TOOL } from "./toolNames.js";

/**
 * Every tool is a thin wrapper over a service call made as the token's owner,
 * so MCP has exactly the permissions that person has in the app (the feature
 * matrix applies unchanged): inaccessible things are "not found", archived
 * projects are read-only, and actions show up in Activity and notify people
 * as if made in the app.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const DELETE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .describe("A calendar day, YYYY-MM-DD");
// Due dates are calendar days stored at UTC midnight, as the web app does.
const dayToDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

const workspaceRef = z
  .uuid()
  .optional()
  .describe("Workspace id; may be omitted when you belong to one workspace");

const page = {
  page: z.number().int().positive().optional().describe("Page number, from 1"),
  pageSize: z.number().int().positive().max(100).optional().describe("Up to 100, default 20"),
};

const resolveWorkspace = async (actor: Actor, id: string | undefined) => {
  if (id) return id;
  const memberships = await prisma.membership.findMany({
    where: { userId: actor.id, active: true, deletedAt: null },
    select: { workspaceId: true },
    take: 2,
  });
  if (memberships.length === 1) return memberships[0]!.workspaceId;
  if (memberships.length === 0) throw badRequest("You don't belong to any workspace");
  throw badRequest(`You belong to several workspaces: pass workspaceId (see ${TOOL.listWorkspaces})`);
};

/** "me", a user id, or the email of someone on the project. */
const resolveAssignee = async (
  actor: Actor,
  projectId: string,
  ref: string | null | undefined,
) => {
  if (ref === undefined || ref === null) return ref;
  if (ref === "me") return actor.id;
  if (UUID.test(ref)) return ref;
  const members = await projects.members(actor, projectId);
  const match = members.find(
    (m) => m.active && m.user.email.toLowerCase() === ref.toLowerCase(),
  );
  if (!match) throw badRequest(`${ref} is not an active member of this project`);
  return match.userId;
};

/** Label names (case-insensitive) or ids, from the task's project. */
const resolveLabels = async (actor: Actor, projectId: string, refs: string[]) => {
  if (refs.length === 0) return [];
  const available = await labels.list(actor, projectId);
  return refs.map((ref) => {
    const label = available.find(
      (l) => l.id === ref || l.name.toLowerCase() === ref.toLowerCase(),
    );
    if (!label)
      throw badRequest(
        `No label "${ref}" in this project. Labels: ${available.map((l) => l.name).join(", ") || "none"}`,
      );
    return label.id;
  });
};

type Task = Awaited<ReturnType<typeof tasks.get>>;

/** A list row: enough to pick a task, without descriptions. */
const summary = (t: Task) => ({
  id: t.id,
  key: t.key,
  title: t.title,
  status: t.status,
  priority: t.priority,
  assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
  dueDate: t.dueDate?.toISOString().slice(0, 10) ?? null,
  labels: t.labels.map((l) => l.name),
  parentTaskId: t.parentTaskId,
  subtasks: t._count.subtasks,
  comments: t._count.comments,
  updatedAt: t.updatedAt,
});

const detail = (t: Task) => ({
  ...summary(t),
  description: t.description,
  project: { id: t.project.id, key: t.project.key, name: t.project.name },
  creator: { id: t.creator.id, name: t.creator.name },
  completedAt: t.completedAt,
  createdAt: t.createdAt,
});

const deletion = (what: string, r: { recoveryId: string; expiresAt: Date }) => ({
  deleted: what,
  recoveryId: r.recoveryId,
  undoUntil: r.expiresAt,
  note: `Call ${TOOL.undoDelete} with this recoveryId within six seconds to restore it; after that the deletion is permanent.`,
});

export const registerTools = (server: McpServer, actor: Actor) => {
  // ── Orientation ──────────────────────────────────────────────────────────

  server.registerTool(
    TOOL.whoami,
    {
      title: "Who am I",
      description: "The BestTask account this connection acts as.",
      annotations: READ,
    },
    () =>
      run(async () =>
        prisma.user.findUniqueOrThrow({
          where: { id: actor.id },
          select: { id: true, name: true, email: true, timezone: true },
        }),
      ),
  );

  server.registerTool(
    TOOL.listWorkspaces,
    {
      title: "List workspaces",
      description: "Workspaces you belong to, with your role in each.",
      inputSchema: page,
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const result = await workspaces.list(actor, {
          page: args.page ?? 1,
          pageSize: args.pageSize ?? 20,
        });
        return {
          ...result,
          data: result.data.map((w) => ({
            id: w.id,
            name: w.name,
            slug: w.slug,
            role: w.role,
            projects: w._count.projects,
          })),
        };
      }),
  );

  server.registerTool(
    TOOL.listProjects,
    {
      title: "List projects",
      description:
        "Projects you can open in a workspace, with your role, key (used in task keys such as WEB-12) and open task count.",
      inputSchema: {
        workspaceId: workspaceRef,
        search: z.string().max(120).optional().describe("Filter by name or key"),
        includeArchived: z.boolean().optional(),
        ...page,
      },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const workspaceId = await resolveWorkspace(actor, args.workspaceId);
        const result = await projects.list(actor, workspaceId, {
          page: args.page ?? 1,
          pageSize: args.pageSize ?? 20,
          includeArchived: args.includeArchived ?? false,
          ...(args.search ? { search: args.search } : {}),
        });
        return {
          ...result,
          data: result.data.map((p) => ({
            id: p.id,
            key: p.key,
            name: p.name,
            description: p.description,
            status: p.status,
            archived: !!p.archivedAt,
            role: p.role,
            openTasks: p._count.tasks,
            defaultStatus: p.defaultStatus,
            defaultPriority: p.defaultPriority,
          })),
        };
      }),
  );

  server.registerTool(
    TOOL.listProjectMembers,
    {
      title: "List project members",
      description: "People on a project and their roles: the people tasks can be assigned to.",
      inputSchema: { project: projectRef },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const members = await projects.members(actor, await resolveProject(actor, args.project));
        return members.map((m) => ({
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          role: m.role,
          active: m.active,
        }));
      }),
  );

  // ── Tasks ────────────────────────────────────────────────────────────────

  server.registerTool(
    TOOL.listTasks,
    {
      title: "List tasks",
      description:
        `Tasks in a project, newest first by default. Subtasks are included unless topLevelOnly is set. Use ${TOOL.getTask} for a task's description and comments.`,
      inputSchema: {
        project: projectRef,
        status: z.array(z.enum(TaskStatus)).optional(),
        priority: z.array(z.enum(Priority)).optional(),
        assignee: z
          .string()
          .optional()
          .describe('"me", "unassigned", or a user id'),
        label: z.string().optional().describe("Label name or id"),
        search: z.string().max(200).optional().describe("Matches title and description"),
        dueBefore: day.optional(),
        dueAfter: day.optional(),
        parentTask: taskRef.optional().describe("Only the subtasks of this task"),
        topLevelOnly: z.boolean().optional(),
        sort: listTasksQuery.shape.sort.optional(),
        ...page,
      },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const projectId = await resolveProject(actor, args.project);
        const [labelId] = args.label
          ? await resolveLabels(actor, projectId, [args.label])
          : [];
        const query = listTasksQuery.parse({
          page: args.page,
          pageSize: args.pageSize,
          status: args.status,
          priority: args.priority,
          assigneeId: args.assignee,
          labelId,
          search: args.search,
          dueBefore: args.dueBefore,
          dueAfter: args.dueAfter,
          parentTaskId: args.parentTask
            ? await resolveTask(actor, args.parentTask)
            : undefined,
          topLevelOnly: args.topLevelOnly ? "true" : "false",
          sort: args.sort,
        });
        const result = await tasks.listForProject(actor, projectId, query);
        return { ...result, data: result.data.map(summary) };
      }),
  );

  server.registerTool(
    TOOL.getTask,
    {
      title: "Get task",
      description: "A task with its description, subtasks and comments.",
      inputSchema: { task: taskRef },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const id = await resolveTask(actor, args.task);
        const [task, subtasks, thread] = await Promise.all([
          tasks.get(actor, id),
          tasks.listSubtasks(actor, id),
          comments.list(actor, id, { page: 1, pageSize: 100 }),
        ]);
        return {
          ...detail(task),
          subtasks: subtasks.map(summary),
          comments: thread.data.map((c) => ({
            id: c.id,
            author: c.author.name,
            authorId: c.author.id,
            body: c.body,
            createdAt: c.createdAt,
            editedAt: c.editedAt,
          })),
          ...(thread.meta.total > thread.data.length
            ? { moreComments: `Showing the first 100; use ${TOOL.listComments} for the rest.` }
            : {}),
        };
      }),
  );

  server.registerTool(
    TOOL.createTask,
    {
      title: "Create task",
      description:
        "Creates a task in a project, or a subtask when parentTask is given. Status and priority default to the project's defaults.",
      inputSchema: {
        project: projectRef,
        title: z.string().min(1).max(200),
        description: z.string().max(10_000).optional().describe("Markdown (GitHub flavored)"),
        status: z.enum(TaskStatus).optional(),
        priority: z.enum(Priority).optional(),
        assignee: z.string().optional().describe('"me", a user id, or a project member\'s email'),
        dueDate: day.optional(),
        labels: z.array(z.string()).max(20).optional().describe("Label names or ids"),
        parentTask: taskRef.optional().describe("Create as a subtask of this task"),
      },
      annotations: WRITE,
    },
    (args) =>
      run(async () => {
        const projectId = await resolveProject(actor, args.project);
        const [assigneeId, labelIds, parentTaskId] = await Promise.all([
          resolveAssignee(actor, projectId, args.assignee),
          resolveLabels(actor, projectId, args.labels ?? []),
          args.parentTask ? resolveTask(actor, args.parentTask) : undefined,
        ]);
        const input = createTaskSchema.parse({
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          assigneeId,
          dueDate: args.dueDate ? dayToDate(args.dueDate) : undefined,
          labelIds,
          parentTaskId,
        });
        return detail(await tasks.create(actor, projectId, input));
      }),
  );

  server.registerTool(
    TOOL.updateTask,
    {
      title: "Update task",
      description:
        `Changes a task's fields. Only the fields you pass change; pass null to clear description, assignee or due date. A new status puts the task at the end of that board column. When you rewrite a description you read earlier, pass that text as expectedDescription so you don't overwrite someone else's newer edit.`,
      inputSchema: {
        task: taskRef,
        title: z.string().min(1).max(200).optional(),
        description: z
          .string()
          .max(10_000)
          .nullable()
          .optional()
          .describe("Markdown (GitHub flavored); null clears it"),
        expectedDescription: z
          .string()
          .max(10_000)
          .nullable()
          .optional()
          .describe(
            `With description: the description as ${TOOL.getTask} returned it (null if it had none). If it has changed since, nothing is updated and the call fails; read the task again and reapply your edit.`,
          ),
        status: z.enum(TaskStatus).optional(),
        priority: z.enum(Priority).optional(),
        assignee: z
          .string()
          .nullable()
          .optional()
          .describe('"me", a user id, a project member\'s email, or null to unassign'),
        dueDate: day.nullable().optional(),
        addLabels: z.array(z.string()).max(20).optional().describe("Label names or ids"),
        removeLabels: z.array(z.string()).max(20).optional().describe("Label names or ids"),
      },
      annotations: WRITE,
    },
    (args) =>
      run(async () => {
        const id = await resolveTask(actor, args.task);
        const current = await tasks.get(actor, id);
        const [assigneeId, add, remove] = await Promise.all([
          resolveAssignee(actor, current.projectId, args.assignee),
          resolveLabels(actor, current.projectId, args.addLabels ?? []),
          resolveLabels(actor, current.projectId, args.removeLabels ?? []),
        ]);
        const fields = {
          ...(args.title === undefined ? {} : { title: args.title }),
          ...(args.description === undefined ? {} : { description: args.description }),
          ...(args.expectedDescription === undefined
            ? {}
            : { expectedDescription: args.expectedDescription }),
          ...(args.status === undefined ? {} : { status: args.status }),
          ...(args.priority === undefined ? {} : { priority: args.priority }),
          ...(assigneeId === undefined ? {} : { assigneeId }),
          ...(args.dueDate === undefined
            ? {}
            : { dueDate: args.dueDate === null ? null : dayToDate(args.dueDate) }),
        };
        if (Object.keys(fields).length === 0 && add.length === 0 && remove.length === 0)
          throw badRequest("Pass at least one field to change");

        let task = current;
        if (Object.keys(fields).length > 0)
          task = await tasks.update(actor, id, updateTaskSchema.parse(fields)).catch((error: unknown) => {
            if (error instanceof AppError && error.statusCode === 409 && args.expectedDescription !== undefined)
              throw conflict(
                `The description changed since you read it, so nothing was updated (labels included). Call ${TOOL.getTask} for its current text, reapply your edit to that, and pass it as expectedDescription.`,
              );
            throw error;
          });
        const attached = new Set(task.labels.map((l) => l.id));
        for (const labelId of add)
          if (!attached.has(labelId)) task = await tasks.attachLabel(actor, id, labelId);
        for (const labelId of remove)
          if (attached.has(labelId)) task = await tasks.detachLabel(actor, id, labelId);
        return detail(task);
      }),
  );

  server.registerTool(
    TOOL.deleteTask,
    {
      title: "Delete task",
      description:
        `Deletes a task and its subtasks and comments. It can be restored with ${TOOL.undoDelete} for six seconds, then it is gone for good.`,
      inputSchema: { task: taskRef },
      annotations: DELETE,
    },
    (args) =>
      run(async () => {
        const id = await resolveTask(actor, args.task);
        const task = await tasks.get(actor, id);
        return deletion(`${task.key} ${task.title}`, await tasks.remove(actor, id));
      }),
  );

  server.registerTool(
    TOOL.undoDelete,
    {
      title: "Undo delete",
      description:
        "Restores something you deleted (task or label) within six seconds, using the recoveryId the delete returned.",
      inputSchema: { recoveryId: z.uuid() },
      annotations: WRITE,
    },
    (args) =>
      run(async () => {
        await undo(actor, args.recoveryId);
        return { restored: true };
      }),
  );

  // ── Comments ─────────────────────────────────────────────────────────────

  server.registerTool(
    TOOL.listComments,
    {
      title: "List comments",
      description: "A task's comments, oldest first.",
      inputSchema: { task: taskRef, ...page },
      annotations: READ,
    },
    (args) =>
      run(async () =>
        comments.list(actor, await resolveTask(actor, args.task), {
          page: args.page ?? 1,
          pageSize: args.pageSize ?? 20,
        }),
      ),
  );

  server.registerTool(
    TOOL.addComment,
    {
      title: "Add comment",
      description:
        "Comments on a task as you. The assignee, creator and earlier commenters are notified.",
      inputSchema: { task: taskRef, body: z.string().min(1).max(10_000) },
      annotations: WRITE,
    },
    (args) =>
      run(async () =>
        comments.create(actor, await resolveTask(actor, args.task), {
          body: args.body.trim(),
        }),
      ),
  );

  server.registerTool(
    TOOL.editComment,
    {
      title: "Edit comment",
      description: "Edits one of your own comments.",
      inputSchema: { commentId: z.uuid(), body: z.string().min(1).max(10_000) },
      annotations: WRITE,
    },
    (args) => run(() => comments.update(actor, args.commentId, args.body.trim())),
  );

  server.registerTool(
    TOOL.deleteComment,
    {
      title: "Delete comment",
      description: "Deletes one of your own comments. This cannot be undone.",
      inputSchema: { commentId: z.uuid() },
      annotations: DELETE,
    },
    (args) =>
      run(async () => {
        await comments.remove(actor, args.commentId);
        return { deleted: true };
      }),
  );

  // ── Labels ───────────────────────────────────────────────────────────────

  server.registerTool(
    TOOL.listLabels,
    {
      title: "List labels",
      description: "A project's labels.",
      inputSchema: { project: projectRef },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const list = await labels.list(actor, await resolveProject(actor, args.project));
        return list.map((l) => ({ id: l.id, name: l.name, color: l.color }));
      }),
  );

  server.registerTool(
    TOOL.createLabel,
    {
      title: "Create label",
      description: "Adds a label to a project.",
      inputSchema: {
        project: projectRef,
        name: z.string().min(1).max(40),
        color: z.string().optional().describe("Hex color such as #6b7280"),
      },
      annotations: WRITE,
    },
    (args) =>
      run(async () => {
        const projectId = await resolveProject(actor, args.project);
        const label = await labels.create(
          actor,
          projectId,
          createLabelSchema.parse({ name: args.name, color: args.color }),
        );
        return { id: label.id, name: label.name, color: label.color };
      }),
  );

  server.registerTool(
    TOOL.deleteLabel,
    {
      title: "Delete label",
      description:
        `Deletes a project label and removes it from its tasks (project admins and the workspace owner). Restorable with ${TOOL.undoDelete} for six seconds.`,
      inputSchema: { project: projectRef, label: z.string().describe("Label name or id") },
      annotations: DELETE,
    },
    (args) =>
      run(async () => {
        const projectId = await resolveProject(actor, args.project);
        const [labelId] = await resolveLabels(actor, projectId, [args.label]);
        return deletion(`label ${args.label}`, await labels.remove(actor, labelId!));
      }),
  );

  // ── Awareness ────────────────────────────────────────────────────────────

  server.registerTool(
    TOOL.listNotifications,
    {
      title: "List notifications",
      description:
        "Your notifications in a workspace, newest first: assignments, comments and status changes on your tasks.",
      inputSchema: {
        workspaceId: workspaceRef,
        unreadOnly: z.boolean().optional(),
        ...page,
      },
      annotations: READ,
    },
    (args) =>
      run(async () =>
        notifications.list(actor, await resolveWorkspace(actor, args.workspaceId), {
          page: args.page ?? 1,
          pageSize: args.pageSize ?? 20,
          unread: args.unreadOnly ?? false,
        }),
      ),
  );

  server.registerTool(
    TOOL.markNotificationsRead,
    {
      title: "Mark notifications read",
      description: "Marks the given notifications read, or all of them in the workspace when ids is omitted.",
      inputSchema: {
        workspaceId: workspaceRef,
        ids: z.array(z.uuid()).max(100).optional(),
      },
      annotations: WRITE,
    },
    (args) =>
      run(async () => {
        if (!args.ids)
          return notifications.markAllRead(actor, await resolveWorkspace(actor, args.workspaceId));
        for (const id of args.ids) await notifications.mark(actor, id, true);
        return { updated: args.ids.length };
      }),
  );

  server.registerTool(
    TOOL.projectActivity,
    {
      title: "Project activity",
      description: "A project's activity feed, newest first; pass task for one task's history.",
      inputSchema: { project: projectRef, task: taskRef.optional(), ...page },
      annotations: READ,
    },
    (args) =>
      run(async () => {
        const projectId = await resolveProject(actor, args.project);
        const entityId = args.task ? await resolveTask(actor, args.task) : undefined;
        return activity.list(actor, projectId, {
          page: args.page ?? 1,
          pageSize: args.pageSize ?? 20,
          ...(entityId ? { entityId } : {}),
        });
      }),
  );
};
