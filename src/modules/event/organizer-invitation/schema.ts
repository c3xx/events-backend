import z from "zod";
import { EventOrganizerInvitationIdSchema, RoleIdSchema } from "@/lib/common-schema.js";
import { eventScopedSchema } from "@/modules/event/schema.js";

export const invitationItemScopedSchema = eventScopedSchema
	.extend({
		invitationId: EventOrganizerInvitationIdSchema(),
	})
	.strict();

export const revokeInvitationSchema = z
	.object({
		roleId: RoleIdSchema(),
	})
	.strict();

export type InvitationItemScopedSchema = z.output<typeof invitationItemScopedSchema>;
export type RevokeInvitationSchema = z.output<typeof revokeInvitationSchema>;
