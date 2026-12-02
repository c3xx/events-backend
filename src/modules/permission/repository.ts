import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db/index.js";
import { dbAction } from "@/lib/helpers.js";

export const getPermissions = dbAction(
	async (filters: { type?: PermissionType | null | undefined }) => {
		return await db
			.select({
				id: schema.permission.id,
				type: schema.permission.type,
				code: schema.permission.code,
				description: schema.permission.description,
			})
			.from(schema.permission)
			.where(filters.type != null ? eq(schema.permission.type, filters.type) : undefined);
	},
);

export const hasPermissionInManagedEntity = dbAction(
	async (
		user: {
			id: id.User;
			type: UserType;
		},
		managedEntityType: ManagedEntityType,
		refId: (id.Organization | id.Venue | id.Facility)[],
		permission: UserPermissionCode,
		userRoleId?: id.UserRole,
	) => {
		if (user.type === "admin") return true;
		const [found] = await db
			.select({ val: sql`1` })
			.from(schema.userRole)
			.innerJoin(schema.managedEntity, eq(schema.managedEntity.id, schema.userRole.managedEntityId))
			.innerJoin(schema.rolePermission, eq(schema.rolePermission.roleId, schema.userRole.roleId))
			.innerJoin(schema.permission, eq(schema.permission.id, schema.rolePermission.permissionId))
			.where(
				and(
					...(userRoleId != null ? [eq(schema.userRole.id, userRoleId)] : []),
					eq(schema.userRole.userId, user.id),
					inArray(schema.managedEntity.refId, refId),
					eq(schema.managedEntity.managedEntityType, managedEntityType),
					eq(schema.permission.code, permission),
					eq(schema.userRole.isActive, true),
					isNull(schema.userRole.deletedAt),
				),
			)
			.limit(1);

		return found != null;
	},
);
