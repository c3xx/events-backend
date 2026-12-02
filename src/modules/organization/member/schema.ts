import z from "zod";
import { RoleIdSchema, UserIdSchema } from "@/lib/common-schema.js";
import { organizationScopedSchema } from "../schema.js";

export const organizationMemberScopedSchema = organizationScopedSchema
	.extend({ userId: UserIdSchema() })
	.strict();

export const getOrganizationMembersQuerySchema = z.object({
	email: z.string().optional(),
});

export const addOrganizationMemberSchema = z.object({
	userId: UserIdSchema(),
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export const assignOrganizationMemberRolesSchema = z.object({
	roleIds: z
		.array(RoleIdSchema(), { error: "Expected an array of role IDs" })
		.nonempty({ error: "Expected at least one role to be assigned to the user" }),
});

export type GetOrganizationMembersQuerySchema = z.output<typeof getOrganizationMembersQuerySchema>;
export type AddOrganizationMemberSchema = z.output<typeof addOrganizationMemberSchema>;
export type AssignOrganizationMemberRolesSchema = z.output<
	typeof assignOrganizationMemberRolesSchema
>;
