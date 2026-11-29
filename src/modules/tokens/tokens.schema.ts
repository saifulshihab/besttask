import { z } from "zod";

export const tokenIdParams = z.object({ tokenId: z.uuid() });

export const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(80),
  /** Days until the token stops working; null never expires. */
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.null()]),
});

export type CreateTokenInput = z.infer<typeof createTokenSchema>;
