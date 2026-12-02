import * as repository from "./repository.js";
import type * as schemas from "./schema.js";

export async function getVenueTypeRoles(venueTypeId: id.VenueType) {
	return await repository.getVenueTypeRoles(venueTypeId);
}

export async function createVenueTypeRole(
	venueTypeId: id.VenueType,
	input: schemas.CreateVenueTypeRoleSchema,
) {
	return await repository.createVenueTypeRole(venueTypeId, {
		name: input.name,
	});
}
