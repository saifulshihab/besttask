import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { tokensController } from "./tokens.controller.js";

/**
 * Personal API tokens, managed from a signed-in browser session only: an API
 * token cannot be used here (requireAuth accepts session tokens), so a leaked
 * token cannot mint more.
 */
export const tokensRouter = Router();

tokensRouter.use(requireAuth);
tokensRouter.get("/", tokensController.list);
tokensRouter.post("/", tokensController.create);
tokensRouter.delete("/:tokenId", tokensController.revoke);
