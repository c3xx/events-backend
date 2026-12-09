import z from "zod";
import { EventOrganizerInvitationIdSchema, RoleIdSchema } from "@/lib/common-schema.js";

export const invitationScopedSchema = z
	.object({
		invitationId: EventOrganizerInvitationIdSchema(),
	})
	.strict();

export const respondToInvitationSchema = z
	.object({
		roleId: RoleIdSchema(),
		status: z.enum(["accepted", "rejected"], {
			error: "Status must be either accepted or rejected",
		}),
	})
	.strict();

export type RespondToInvitationSchema = z.output<typeof respondToInvitationSchema>;
