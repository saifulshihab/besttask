import { actorOf } from "../../lib/actor.js";
import { route } from "../../lib/http.js";
import { createTokenSchema, tokenIdParams } from "./tokens.schema.js";
import * as service from "./tokens.service.js";

export const tokensController = {
  list: route({}, ({ req }) => service.list(actorOf(req))),

  create: route(
    { body: createTokenSchema },
    ({ req, body }) => service.create(actorOf(req), body),
    201,
  ),

  revoke: route({ params: tokenIdParams }, async ({ req, params }) => {
    await service.revoke(actorOf(req), params.tokenId);
  }),
};
