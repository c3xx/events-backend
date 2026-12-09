import z from "zod";
import { EventTypeIdSchema } from "@/lib/common-schema.js";

export const allowedParentParamsSchema = z
	.object({
		id: EventTypeIdSchema(),
		childId: EventTypeIdSchema("Invalid child event type ID"),
	})
	.strict();

export type AllowedParentParamsSchema = z.output<typeof allowedParentParamsSchema>;
