import * as repository from "./repository.js";
import type * as schemas from "./schema.js";

export async function getPermissions(filters: schemas.GetPermissionSchema) {
	return await repository.getPermissions({
		type: filters.type,
	});
}
