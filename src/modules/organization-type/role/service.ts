import * as repository from "./repository.js";
import type * as schemas from "./schema.js";

export async function getOrganizationTypeRoles(organizationTypeId: id.OrganizationType) {
	return await repository.getOrganizationTypeRoles(organizationTypeId);
}

export async function createOrganizationTypeRole(
	organizationTypeId: id.OrganizationType,
	input: schemas.CreateOrganizationTypeRoleSchema,
) {
	return await repository.createOrganizationTypeRole(organizationTypeId, {
		name: input.name,
	});
}
