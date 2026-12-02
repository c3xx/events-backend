import z from "zod";
import { RoleIdSchema, UserIdSchema, VenueIdSchema } from "@/lib/common-schema.js";

export const venueMemberScopedSchema = z
	.object({
		id: VenueIdSchema(),
		userId: UserIdSchema(),
	})
	.strict();

export const getVenueMembersQuerySchema = z.object({
	email: z.string().optional(),
});

export const addVenueMemberSchema = z.object({
	userId: UserIdSchema(),
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export const assignVenueMemberRolesSchema = z.object({
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export type GetVenueMembersQuerySchema = z.output<typeof getVenueMembersQuerySchema>;
export type AddVenueMemberSchema = z.output<typeof addVenueMemberSchema>;
export type AssignVenueMemberRolesSchema = z.output<typeof assignVenueMemberRolesSchema>;
