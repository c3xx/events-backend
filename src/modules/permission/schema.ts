import z from "zod";
import { PERMISSION_TYPES } from "@/lib/constants.js";

const PERMISSION_TYPE_MAP = {
	authority: "managed_entity_authority",
	user: "user",
} as const satisfies Record<string, PermissionType>;
if (new Set(Object.values(PERMISSION_TYPE_MAP)).size !== PERMISSION_TYPES.length)
	throw new Error("Not all permission types are mapped");
const EXPOSED_PERMISSION_TYPES = Object.keys(
	PERMISSION_TYPE_MAP,
) as (keyof typeof PERMISSION_TYPE_MAP)[];

export const getPermissionsSchema = z
	.object({
		type: z
			.enum(EXPOSED_PERMISSION_TYPES)
			.transform((val) => PERMISSION_TYPE_MAP[val])
			.nullish(),
	})
	.strict();

export type GetPermissionSchema = z.output<typeof getPermissionsSchema>;
