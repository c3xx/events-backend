import z from "zod";
import { PermissionIdSchema } from "@/lib/common-schema.js";

export const setRolePermissionsSchema = z
	.object({
		permissionIds: z.array(PermissionIdSchema(), { error: "Invalid set of permission IDs" }),
	})
	.strict();

export type SetRolePermissionSchema = z.output<typeof setRolePermissionsSchema>;
