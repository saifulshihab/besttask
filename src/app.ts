import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { mcpRouter } from "./mcp/server.js";
import { apiRouter } from "./routes.js";

/** Browser origins allowed to call the API and open chat sockets. */
export const corsOrigins = () =>
  (process.env.CORS_ORIGIN ?? "http://localhost:3100")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

export const createApp = () => {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins(),
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ logger }));

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", database: "up" });
    } catch {
      res.status(503).json({ status: "degraded", database: "down" });
    }
  });

  app.use("/api", apiRouter);
  // MCP clients (Claude Code, Cursor, …) connect here with a personal API
  // token; see src/mcp/server.ts.
  app.use("/mcp", mcpRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
