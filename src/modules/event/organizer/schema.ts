import z from "zod";
import { EventOrganizerIdSchema, OrganizationIdSchema, RoleIdSchema } from "@/lib/common-schema.js";
import { eventScopedSchema } from "@/modules/event/schema.js";

export const organizerScopedSchema = eventScopedSchema
	.extend({
		organizerId: EventOrganizerIdSchema(),
	})
	.strict();

export const addEventOrganizerSchema = z
	.object({
		roleId: RoleIdSchema(),
		organizationId: OrganizationIdSchema(),
		intendedRole: z.enum(["co_host", "resource_provider"], {
			error: "Type must be either co_host or resource_provider",
		}),
	})
	.strict();

export type OrganizerScopedSchema = z.output<typeof organizerScopedSchema>;
export type AddEventOrganizerSchema = z.output<typeof addEventOrganizerSchema>;
