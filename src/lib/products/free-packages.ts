import { z } from 'zod';

/** Items given free together, such as a case and a cloth. */
export const freePackageSchema = z.object({
  name: z.string().trim().min(1, 'Give the package a name').max(60),
  isActive: z.boolean().default(true),
  items: z.array(z.object({ productId: z.string().min(1), name: z.string(), quantity: z.number().int().min(1).max(99) })).min(1, 'Add at least one item').max(20),
});
export interface FreePackage extends z.infer<typeof freePackageSchema> { id: string; createdAt: string; updatedAt: string }
