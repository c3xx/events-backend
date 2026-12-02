import z from "zod";
import { OrganizationTypeIdSchema } from "@/lib/common-schema.js";

export const addAllowedParentParamsSchema = z
	.object({
		id: OrganizationTypeIdSchema(),
		childId: OrganizationTypeIdSchema("Invalid child organization type ID"),
	})
	.strict();

export type AddAllowedParentParamsSchema = z.output<typeof addAllowedParentParamsSchema>;
