-- How a task opens over the board, list or calendar: "side" (default) or "center".
ALTER TABLE "User" ADD COLUMN "taskLayout" TEXT NOT NULL DEFAULT 'side';
