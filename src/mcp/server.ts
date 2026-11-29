import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router, type RequestHandler } from "express";
import { actorFromApiToken, isApiToken } from "../lib/apiTokens.js";
import type { Actor } from "../lib/actor.js";
import { logger } from "../lib/logger.js";
import { TOOL } from "./toolNames.js";
import { registerTools } from "./tools.js";

const INSTRUCTIONS = `BestTask is a project and task manager. You act as the person who created this API token, with exactly their permissions.
Start with ${TOOL.listWorkspaces} and ${TOOL.listProjects}. Tasks are referred to by key (such as WEB-12) or id; projects by key (WEB) or id.
Statuses: BACKLOG, TODO, IN_PROGRESS, IN_REVIEW, DONE, CANCELLED. Priorities: LOW, MEDIUM, HIGH, URGENT. Dates are YYYY-MM-DD.
Changes are visible to the team at once, appear in the project's activity and notify the people involved, as if made in the app. Deleted tasks and labels can be restored with ${TOOL.undoDelete} for six seconds only.`;

const createServer = (actor: Actor) => {
  const server = new McpServer(
    { name: "besttask", version: "0.1.0" },
    { instructions: INSTRUCTIONS },
  );
  registerTools(server, actor);
  return server;
};

/** JSON-RPC error for failures before any MCP message is handled. */
const rpcError = (code: number, message: string) => ({
  jsonrpc: "2.0",
  error: { code, message },
  id: null,
});

/**
 * Only personal API tokens are accepted here, never a browser session's
 * access token: MCP clients are long-lived and are set up with a token the
 * person can revoke on its own.
 */
const requireApiToken: RequestHandler = async (req, res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const deny = (message: string) => {
    res
      .status(401)
      .set("WWW-Authenticate", 'Bearer realm="BestTask"')
      .json(rpcError(-32001, message));
  };
  if (!isApiToken(token))
    return deny("Use a BestTask API token: Authorization: Bearer bt_pat_…");
  try {
    req.actor = await actorFromApiToken(token);
    next();
  } catch (error) {
    deny(error instanceof Error ? error.message : "Invalid API token");
  }
};

/**
 * Streamable HTTP in stateless mode: every POST gets a fresh server and
 * transport for the token's owner, so nothing is kept between calls (no
 * sessions to expire, no timers) and the token is checked on every request.
 */
export const mcpRouter = Router();

mcpRouter.post("/", requireApiToken, async (req, res) => {
  const server = createServer(req.actor!);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    logger.error({ err: error }, "MCP request failed");
    if (!res.headersSent) res.status(500).json(rpcError(-32603, "Internal error"));
  }
});

// Stateless: there is no server-initiated stream to open and no session to end.
const notAllowed: RequestHandler = (_req, res) => {
  res.status(405).set("Allow", "POST").json(rpcError(-32000, "Method not allowed"));
};
mcpRouter.get("/", notAllowed);
mcpRouter.delete("/", notAllowed);
