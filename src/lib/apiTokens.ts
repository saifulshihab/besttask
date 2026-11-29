import { createHmac, randomBytes } from "node:crypto";
import { env } from "../env.js";
import type { Actor } from "./actor.js";
import { unauthorized } from "./errors.js";
import { logger } from "./logger.js";
import { prisma } from "./prisma.js";

/**
 * Personal API tokens authenticate the MCP endpoint as their owner. They are
 * opaque random strings: only the HMAC is stored, so a database dump cannot be
 * replayed without the secret. The prefix makes them recognisable (and
 * findable by secret scanners).
 */
export const API_TOKEN_PREFIX = "bt_pat_";

/** How often `lastUsedAt` is written: tool calls must not each cost a write. */
const LAST_USED_RESOLUTION_MS = 60 * 60 * 1000;

export const hashApiToken = (token: string) =>
  createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update("api-token:" + token)
    .digest("hex");

export const createApiTokenValue = () => {
  const token = API_TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashApiToken(token),
    // Enough to tell tokens apart in a list, far too little to guess the rest.
    prefix: token.slice(0, API_TOKEN_PREFIX.length + 4),
  };
};

export const isApiToken = (value: string) => value.startsWith(API_TOKEN_PREFIX);

/** Resolves a presented token to its owner, or throws 401. */
export const actorFromApiToken = async (token: string): Promise<Actor> => {
  const stored = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    include: { user: { select: { id: true, email: true } } },
  });
  if (!stored) throw unauthorized("Invalid API token");
  if (stored.expiresAt && stored.expiresAt <= new Date())
    throw unauthorized("API token expired");

  const now = Date.now();
  if (
    !stored.lastUsedAt ||
    now - stored.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS
  ) {
    // Best effort: a failed bookkeeping write must not fail the call, and a
    // token revoked meanwhile simply matches no row.
    void prisma.apiToken
      .updateMany({ where: { id: stored.id }, data: { lastUsedAt: new Date(now) } })
      .catch((error: unknown) =>
        logger.warn({ error }, "Could not record API token use"),
      );
  }
  return { id: stored.user.id, email: stored.user.email };
};
