import z from "zod";
import { OrganizationTypeIdSchema } from "@/lib/common-schema.js";

export const createOrganizationTypeSchema = z
	.object({
		name: z
			.string({ error: "Invalid name type" })
			.trim()
			.nonempty({ error: "Name must not be empty" })
			.max(256, { error: "Name cannot be longer than 256 characters" }),
	})
	.strict();

export const organizationTypeScopedSchema = z
	.object({
		id: OrganizationTypeIdSchema(),
	})
	.strict();

export type CreateOrganizationTypeSchema = z.output<typeof createOrganizationTypeSchema>;
export type OrganizationTypeScopedSchema = z.output<typeof organizationTypeScopedSchema>;
