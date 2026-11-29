import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

/** Avatars are inline image data: never worth sending to a model. */
const omitAvatars = (key: string, value: unknown) =>
  key === "avatar" ? undefined : value;

const text = (value: unknown): CallToolResult => ({
  content: [
    {
      type: "text",
      text:
        typeof value === "string" ? value : JSON.stringify(value, omitAvatars, 2),
    },
  ],
});

const failure = (message: string): CallToolResult => ({
  ...text(message),
  isError: true,
});

/**
 * The same mapping as the HTTP error handler, phrased for a model: what went
 * wrong and, where it helps, what to try. Unknown errors are logged and
 * reported generically so database details never reach the client.
 */
const describe = (error: unknown): string => {
  if (error instanceof AppError) {
    if (error.statusCode === 404)
      return `${error.message}. It may not exist, or you may not have access to it.`;
    return error.message;
  }
  if (error instanceof ZodError)
    return (
      "Invalid input: " +
      error.issues
        .map((i) => (i.path.length ? i.path.join(".") + ": " : "") + i.message)
        .join("; ")
    );
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return "A record with these values already exists";
    if (error.code === "P2025") return "Record not found";
    if (error.code === "P2003") return "Referenced record does not exist";
  }
  logger.error({ err: error }, "MCP tool failed");
  return "Something went wrong";
};

/** Runs a tool body; its return value becomes the tool's JSON text result. */
export const run = async (body: () => Promise<unknown>): Promise<CallToolResult> => {
  try {
    const value = await body();
    return text(value === undefined ? { ok: true } : value);
  } catch (error) {
    return failure(describe(error));
  }
};
