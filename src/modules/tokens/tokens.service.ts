import { createApiTokenValue } from "../../lib/apiTokens.js";
import type { Actor } from "../../lib/actor.js";
import { badRequest, notFound } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import type { CreateTokenInput } from "./tokens.schema.js";

/** Plenty for a person's clients and machines; stops runaway creation. */
const MAX_TOKENS = 20;

const select = {
  id: true,
  name: true,
  prefix: true,
  lastUsedAt: true,
  expiresAt: true,
  createdAt: true,
} as const;

/** The actor's own tokens (C14). Nobody can see or manage another's. */
export const list = (actor: Actor) =>
  prisma.apiToken.findMany({
    where: { userId: actor.id },
    select,
    orderBy: { createdAt: "desc" },
  });

/** Returns the token value once; only its hash is kept. */
export const create = async (actor: Actor, input: CreateTokenInput) => {
  if ((await prisma.apiToken.count({ where: { userId: actor.id } })) >= MAX_TOKENS)
    throw badRequest(`You can have at most ${MAX_TOKENS} API tokens`);
  const { token, tokenHash, prefix } = createApiTokenValue();
  const created = await prisma.apiToken.create({
    data: {
      userId: actor.id,
      name: input.name,
      tokenHash,
      prefix,
      expiresAt:
        input.expiresInDays === null
          ? null
          : new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000),
    },
    select,
  });
  return { ...created, token };
};

/** Revoking deletes the row, so the token stops working at once. */
export const revoke = async (actor: Actor, tokenId: string) => {
  const { count } = await prisma.apiToken.deleteMany({
    where: { id: tokenId, userId: actor.id },
  });
  if (!count) throw notFound("API token");
};
