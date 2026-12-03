import { NotFoundError } from "@/lib/errors.js";
import * as userRepository from "@/modules/user/repository.js";
import * as venueRepository from "@/modules/venue/repository.js";
import type { VenueScope } from "../scopes.js";
import * as repository from "./repository.js";
import type * as schemas from "./schema.js";

export async function getVenueMembers(
	venue: VenueScope["venue"],
	filters: schemas.GetVenueMembersQuerySchema,
) {
	// ?email={$email}: Find member by email
	if (filters.email != null) {
		const user = await userRepository.findUserByEmail(filters.email);
		if (user == null) {
			throw new NotFoundError(`Could not find the user with email ${filters.email}`);
		} else {
			return await repository.getVenueMembers(venue.managedEntity.id, {
				userId: user.id,
			});
		}
	}

	return await repository.getVenueMembers(venue.managedEntity.id, {});
}

export async function addVenueMember(
	venue: VenueScope["venue"],
	input: schemas.AddVenueMemberSchema,
) {
	const user = await userRepository.findUserById(input.userId);
	if (user == null) throw new NotFoundError(`Could not find the user with ID ${input.userId}`);

	const assignedRoles = await repository.assignVenueMemberRoles({
		managedEntityId: venue.managedEntity.id,
		roleIds: input.roleIds,
		userId: input.userId,
	});

	return assignedRoles;
}

export async function assignVenueMemberRoles(
	venue: VenueScope["venue"],
	userId: id.User,
	input: schemas.AssignVenueMemberRolesSchema,
) {
	const user = await userRepository.findUserById(userId);
	if (user == null) throw new NotFoundError(`Could not find the user with ID ${userId}`);

	const assignedRoles = await repository.assignVenueMemberRoles({
		managedEntityId: venue.managedEntity.id,
		roleIds: input.roleIds,
		userId: userId,
	});

	return assignedRoles;
}

export async function deleteVenueMember(venue: VenueScope["venue"], userId: id.User) {
	const user = await userRepository.findUserById(userId);
	if (user == null) throw new NotFoundError(`Could not find the user with ID ${userId}`);

	const removedRoles = await repository.deleteVenueMember({
		managedEntityId: venue.managedEntity.id,
		userId: userId,
	});

	return removedRoles;
}
