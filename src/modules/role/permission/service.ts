import * as repository from "./repository.js";
import type * as schemas from "./schema.js";

export async function getRolePermissions(roleId: id.Role) {
	return await repository.getRolePermissions(roleId);
}

export async function setRolePermissions(roleId: id.Role, input: schemas.SetRolePermissionSchema) {
	if (input.permissionIds.length === 0) {
		await repository.deleteAll(roleId);
		return [];
	}

	return await repository.setRolePermissions(roleId, {
		permissionIds: input.permissionIds,
	});
}
