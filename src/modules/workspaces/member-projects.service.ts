import { recordActivity } from "../../lib/activity.js";
import type { Actor } from "../../lib/actor.js";
import { badRequest, conflict } from "../../lib/errors.js";
import { Role } from "../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { realtime } from "../../lib/realtime.js";
import { requireMembership } from "../../lib/rbac.js";
import type { ManageMemberProjectsInput } from "./workspaces.schema.js";

/**
 * Replace a member's assignments for the active projects in one workspace.
 * Archived projects are deliberately left alone because the workspace member
 * screen doesn't expose them for management.
 */
export const manageMemberProjects = async (
  actor: Actor,
  workspaceId: string,
  userId: string,
  { assignments }: ManageMemberProjectsInput,
) => {
  if (new Set(assignments.map((assignment) => assignment.projectId)).size !== assignments.length)
    throw badRequest("Duplicate project assignment");

  await requireMembership(actor.id, workspaceId, Role.WORKSPACE_OWNER);

  await prisma.$transaction(async (tx) => {
    // Serialize project seat changes with other membership updates.
    await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
    const owner = await requireMembership(
      actor.id,
      workspaceId,
      Role.WORKSPACE_OWNER,
      "Workspace",
      tx,
    );
    if (userId === owner.workspace.ownerId)
      throw badRequest("The workspace owner has inherent project access");

    const target = await tx.membership.findUnique({
      where: { userId_workspaceId: { userId, workspaceId } },
    });
    if (!target || target.deletedAt || !target.active)
      throw badRequest("Choose an active workspace user");

    const projects = await tx.project.findMany({
      where: {
        id: { in: assignments.map((assignment) => assignment.projectId) },
        workspaceId,
        deletedAt: null,
        archivedAt: null,
      },
      select: { id: true, seats: true },
    });
    if (projects.length !== assignments.length)
      throw badRequest("Choose active projects in this workspace");
    const projectById = new Map(projects.map((project) => [project.id, project]));

    for (const assignment of assignments) {
      const project = projectById.get(assignment.projectId)!;
      const where = {
        projectId_membershipId: {
          projectId: assignment.projectId,
          membershipId: target.id,
        },
      };
      const existing = await tx.projectMembership.findUnique({ where });

      if (assignment.role === null) {
        if (!existing) continue;
        await tx.projectMembership.delete({ where });
        await tx.task.updateMany({
          where: { projectId: assignment.projectId, assigneeId: userId },
          data: { assigneeId: null },
        });
        await recordActivity(
          {
            workspaceId,
            projectId: assignment.projectId,
            actorId: actor.id,
            entityType: "membership",
            entityId: target.id,
            action: "project.member_removed",
            metadata: { userId },
          },
          tx,
        );
        continue;
      }

      if (existing?.role === assignment.role) continue;
      if (!existing) {
        const used = await tx.projectMembership.count({
          where: { projectId: assignment.projectId },
        });
        if (used >= project.seats)
          throw conflict(`Project seat limit reached for ${assignment.projectId}`);
      }

      await tx.projectMembership.upsert({
        where,
        create: {
          projectId: assignment.projectId,
          membershipId: target.id,
          role: assignment.role,
        },
        update: { role: assignment.role },
      });
      await recordActivity(
        {
          workspaceId,
          projectId: assignment.projectId,
          actorId: actor.id,
          entityType: "membership",
          entityId: target.id,
          action: existing ? "project.member_role_changed" : "project.member_added",
          metadata: { userId, role: assignment.role },
        },
        tx,
      );
    }
  });

  realtime.syncWorkspace(workspaceId);
  return { updated: true };
};
