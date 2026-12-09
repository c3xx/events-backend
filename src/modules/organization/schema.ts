import z from "zod";
import { OrganizationIdSchema, OrganizationTypeIdSchema } from "@/lib/common-schema.js";

export const createOrganizationSchema = z
	.object({
		name: z
			.string({ error: "Invalid name value" })
			.trim()
			.nonempty({ error: "Name cannot be empty" })
			.max(256, { error: "Name cannot exceed 256 characters" }),
		organizationTypeId: OrganizationTypeIdSchema(),
		parentOrganizationId: OrganizationIdSchema().nullish(), // note: do this everywhere
	})
	.strict();

export const organizationScopedSchema = z
	.object({ organizationId: OrganizationIdSchema() })
	.strict();

export type CreateOrganizationSchema = z.output<typeof createOrganizationSchema>;
export type OrganizationScopedSchema = z.output<typeof organizationScopedSchema>;
