import { z } from "zod";
import type { Actor } from "../lib/actor.js";
import { badRequest, notFound } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { visibleProjects } from "../lib/rbac.js";

/**
 * Tools accept the references people use: a task key such as `WEB-12` or a
 * project key such as `WEB`, as well as ids. Keys are unique only within a
 * workspace, so they are looked up among the projects the actor can see; a key
 * that matches in several workspaces must be given as an id instead.
 * Authorization still happens in the services, which take the resolved id.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_KEY = /^([A-Za-z][A-Za-z0-9]{0,4})-(\d{1,9})$/;
const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9]{0,4}$/;

export const taskRef = z
  .string()
  .trim()
  .describe("Task key such as WEB-12, or the task id");

export const projectRef = z
  .string()
  .trim()
  .describe("Project key such as WEB, or the project id");

const ambiguous = (what: string) =>
  badRequest(
    `${what} matches projects in several workspaces; pass its id instead`,
  );

export const resolveTask = async (actor: Actor, ref: string) => {
  if (UUID.test(ref)) return ref;
  const match = TASK_KEY.exec(ref);
  if (!match) throw badRequest(`"${ref}" is not a task key or id`);
  const tasks = await prisma.task.findMany({
    where: {
      number: Number(match[2]),
      deletedAt: null,
      project: { key: match[1]!.toUpperCase(), ...visibleProjects(actor.id) },
    },
    select: { id: true },
    take: 2,
  });
  if (tasks.length === 0) throw notFound(`Task ${ref}`);
  if (tasks.length > 1) throw ambiguous(`Task ${ref}`);
  return tasks[0]!.id;
};

export const resolveProject = async (actor: Actor, ref: string) => {
  if (UUID.test(ref)) return ref;
  if (!PROJECT_KEY.test(ref)) throw badRequest(`"${ref}" is not a project key or id`);
  const projects = await prisma.project.findMany({
    where: { key: ref.toUpperCase(), ...visibleProjects(actor.id) },
    select: { id: true },
    take: 2,
  });
  if (projects.length === 0) throw notFound(`Project ${ref}`);
  if (projects.length > 1) throw ambiguous(`Project ${ref}`);
  return projects[0]!.id;
};
