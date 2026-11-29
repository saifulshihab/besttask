import { recordActivity } from "./activity.js";
import { logger } from "./logger.js";
import { prisma } from "./prisma.js";
import { requireMembership } from "./rbac.js";
import { projectScope } from "./scope.js";
import { badRequest, notFound, forbidden } from "./errors.js";
import { realtime } from "./realtime.js";
import { Role } from "../generated/prisma/enums.js";
import type { Actor } from "./actor.js";
import type { Prisma } from "../generated/prisma/client.js";
const mutate = async (
  tx: Prisma.TransactionClient,
  type: string,
  id: string,
  deletedAt: Date | null,
) => {
  if (type === "project")
    await tx.project.update({ where: { id }, data: { deletedAt } });
  else if (type === "task")
    await tx.task.update({ where: { id }, data: { deletedAt } });
  else if (type === "label")
    await tx.label.update({ where: { id }, data: { deletedAt } });
  else if (type === "channel")
    await tx.channel.update({ where: { id }, data: { deletedAt } });
  else if (type === "membership")
    await tx.membership.update({ where: { id }, data: { deletedAt } });
  else throw badRequest("Unknown recovery type");
};
/** Labels and channels are managed by project admins; tasks by any role. */
const minimumFor = (type: string) =>
  type === "label" || type === "channel" ? Role.ADMIN : Role.MEMBER;
type RecoverableType = "task" | "label" | "project" | "membership" | "channel";
/** Live clients follow deletes and restores: rooms for access, lists for channels. */
const announce = (
  type: string,
  workspaceId: string,
  projectId?: string | null,
) => {
  if (type === "project" || type === "membership")
    realtime.syncWorkspace(workspaceId);
  if (type === "channel" && projectId) realtime.channelsChanged(projectId);
};
export const scheduleDeletion = async (
  actor: Actor,
  workspaceId: string,
  entityType: string,
  entityId: string,
  projectId?: string,
  /** What was deleted (title or name), so the activity entry can name it. */
  metadata?: Prisma.InputJsonValue,
) => {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
    if (entityType === "membership" || entityType === "project")
      await requireMembership(
        actor.id,
        workspaceId,
        Role.WORKSPACE_OWNER,
        "Workspace",
        tx,
      );
    else if (projectId)
      await projectScope(actor.id, projectId, minimumFor(entityType), tx);
    const existing = await tx.recovery.findFirst({
      where: { entityId, entityType },
    });
    if (existing) throw badRequest("Already pending deletion");
    const expiresAt = new Date(Date.now() + 6000);
    await mutate(tx, entityType, entityId, new Date());
    if (entityType === "membership") {
      const m = await tx.membership.findUniqueOrThrow({
        where: { id: entityId },
      });
      await tx.task.updateMany({
        where: { project: { workspaceId }, assigneeId: m.userId },
        data: { assigneeId: null },
      });
    }
    // Workspace member removals have no project, and so no activity entry.
    if (projectId)
      await recordActivity(
        {
          workspaceId,
          projectId,
          actorId: actor.id,
          entityType: entityType as RecoverableType,
          entityId,
          action: entityType + ".deleted",
          ...(metadata === undefined ? {} : { metadata }),
        },
        tx,
      );
    const record = await tx.recovery.create({
      data: {
        actorId: actor.id,
        workspaceId,
        projectId,
        entityId,
        entityType,
        expiresAt,
      },
    });
    return { recoveryId: record.id, expiresAt: record.expiresAt };
  });
  schedulePurge(result.expiresAt);
  announce(entityType, workspaceId, projectId);
  return result;
};
export const undo = async (actor: Actor, id: string) => {
  const r = await prisma.recovery.findUnique({ where: { id } });
  if (!r) throw notFound("Recovery");
  if (r.actorId !== actor.id) throw forbidden();
  if (r.entityType === "project" || r.entityType === "membership")
    await requireMembership(actor.id, r.workspaceId, Role.WORKSPACE_OWNER);
  else if (r.projectId)
    await projectScope(actor.id, r.projectId, minimumFor(r.entityType));
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${r.workspaceId} FOR UPDATE`;
    if (r.entityType === "membership" || r.entityType === "project")
      await requireMembership(
        actor.id,
        r.workspaceId,
        Role.WORKSPACE_OWNER,
        "Workspace",
        tx,
      );
    else if (r.projectId)
      await projectScope(actor.id, r.projectId, minimumFor(r.entityType), tx);
    const current = await tx.recovery.findUnique({ where: { id } });
    if (!current || current.expiresAt.getTime() <= Date.now())
      throw badRequest("The six-second Undo window has expired");
    await mutate(tx, current.entityType, current.entityId, null);
    await tx.recovery.delete({ where: { id } });
    if (r.projectId)
      await recordActivity(
        {
          workspaceId: r.workspaceId,
          projectId: r.projectId,
          actorId: actor.id,
          entityType: r.entityType as RecoverableType,
          entityId: r.entityId,
          action: r.entityType + ".restored",
        },
        tx,
      );
    return { restored: true };
  });
  announce(r.entityType, r.workspaceId, r.projectId);
  return result;
};
/*
 * Cleanup hard-deletes items whose Undo window has passed. Undo checks expiry
 * itself, so cleanup only has to happen eventually. Rather than polling the
 * database, it runs when the earliest pending deletion expires (a timer set by
 * `scheduleDeletion`, and after each run for whatever is still pending), plus
 * a slow backstop. Timers live in process memory, like realtime, which
 * assumes one API instance; the startup run and backstop cover restarts.
 */
const PURGE_DELAY_MS = 250; // fire just after expiry, not on its edge
const BACKSTOP_MS = 10 * 60_000;
let purgeTimer: NodeJS.Timeout | undefined;
let purgeDueAt = Infinity;
let purging = false;
let purgeAgain = false;

const runPurge = async () => {
  if (purging) {
    purgeAgain = true;
    return;
  }
  purging = true;
  try {
    await purgeExpired();
    const next = await prisma.recovery.findFirst({
      orderBy: { expiresAt: "asc" },
      select: { expiresAt: true },
    });
    if (next) schedulePurge(next.expiresAt);
  } catch (error) {
    logger.error({ error }, "Recovery cleanup failed");
  } finally {
    purging = false;
    if (purgeAgain) {
      purgeAgain = false;
      void runPurge();
    }
  }
};

/** Makes sure a cleanup runs once `expiresAt` has passed. */
const schedulePurge = (expiresAt: Date) => {
  const dueAt = expiresAt.getTime() + PURGE_DELAY_MS;
  if (purgeTimer && purgeDueAt <= dueAt) return;
  clearTimeout(purgeTimer);
  purgeDueAt = dueAt;
  purgeTimer = setTimeout(() => {
    purgeTimer = undefined;
    purgeDueAt = Infinity;
    void runPurge();
  }, Math.max(0, dueAt - Date.now()));
  purgeTimer.unref();
};

/** Called once on server start: clears leftovers, then keeps the backstop. */
export const startRecoveryCleanup = () => {
  void runPurge();
  setInterval(() => void runPurge(), BACKSTOP_MS).unref();
};

// Expiry is checked by Undo even if this cleanup worker has not run yet.
const purgeExpired = async () => {
  const records = await prisma.recovery.findMany({
    where: { expiresAt: { lte: new Date() } },
  });
  for (const r of records)
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${r.workspaceId} FOR UPDATE`;
      const current = await tx.recovery.findUnique({ where: { id: r.id } });
      if (!current || current.expiresAt.getTime() > Date.now()) return;
      if (r.entityType === "project") {
        const { count } = await tx.project.deleteMany({
          where: { id: r.entityId, deletedAt: { not: null } },
        });
        // Activity has no foreign key to its project; nothing could read a
        // deleted project's events, so they go with it.
        if (count)
          await tx.activityEvent.deleteMany({ where: { projectId: r.entityId } });
      }
      if (r.entityType === "task")
        await tx.task.deleteMany({
          where: { id: r.entityId, deletedAt: { not: null } },
        });
      if (r.entityType === "label")
        await tx.label.deleteMany({
          where: { id: r.entityId, deletedAt: { not: null } },
        });
      if (r.entityType === "channel")
        await tx.channel.deleteMany({
          where: { id: r.entityId, deletedAt: { not: null } },
        });
      if (r.entityType === "membership")
        await tx.membership.deleteMany({
          where: { id: r.entityId, deletedAt: { not: null } },
        });
      await tx.recovery.deleteMany({ where: { id: r.id } });
    });
};
