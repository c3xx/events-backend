import z from "zod";
import { FLATTENED_AUTHORITY_PERMISSIONS } from "@/lib/constants.js";

const AUTHORITY_PERMISSIONS = Object.keys(
	FLATTENED_AUTHORITY_PERMISSIONS,
) as AuthorityPermissionCode[];

export const permissionCodeInputSchema = z
	.object({
		permissionCode: z.enum(AUTHORITY_PERMISSIONS, { error: "Invalid permission code" }),
	})
	.strict();

export const setPermissionsInputSchema = z
	.object({
		permissionCodes: z.array(z.enum(AUTHORITY_PERMISSIONS, { error: "Invalid permission code" }), {
			error: "Expected an array of permission codes",
		}),
	})
	.strict();

export type PermissionCodeInputSchema = z.output<typeof permissionCodeInputSchema>;
export type SetPermissionsInputSchema = z.output<typeof setPermissionsInputSchema>;
