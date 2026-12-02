import z from "zod";
import { FacilityIdSchema, RoleIdSchema, UserIdSchema } from "@/lib/common-schema.js";

export const facilityMemberScopedSchema = z
	.object({
		facilityId: FacilityIdSchema(),
		userId: UserIdSchema(),
	})
	.strict();

export const getFacilityMembersQuerySchema = z.object({
	email: z.string().optional(),
});

export const addFacilityMemberSchema = z.object({
	userId: UserIdSchema(),
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export const assignFacilityMemberRolesSchema = z.object({
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export type GetFacilityMembersQuerySchema = z.output<typeof getFacilityMembersQuerySchema>;
export type AddFacilityMemberSchema = z.output<typeof addFacilityMemberSchema>;
export type AssignFacilityMemberRolesSchema = z.output<typeof assignFacilityMemberRolesSchema>;
