import { ManagedEntityAuthorityIdSchema, VenueIdSchema } from "@/lib/common-schema.js";
import { NotFoundError } from "@/lib/errors.js";
import { scopedParamHandler } from "@/lib/helpers.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import * as repository from "./repository.js";

export type VenueScope = {
	venue: {
		id: id.Venue;
		name: string;
		type: {
			id: id.VenueType;
			name: string;
		};
		venueTypeId: id.VenueType;
		maxCapacity: number;
		accessLevel: VenueAccessLevel;
		isAvailable: boolean;
		unavailabilityReason: string | null;
		isActive: boolean;
		createdAt: string;
		organization: {
			id: id.Organization;
			name: string;
		} | null;
		facilities: {
			id: id.Facility;
			name: string;
			type: {
				id: id.FacilityType;
				name: string;
			};
			isAvailable: boolean;
		}[];
		managedEntity: {
			id: id.ManagedEntity;
		};
	};
};

export const venueIdParamHandler = scopedParamHandler<VenueScope, id.Venue>(
	VenueIdSchema(),
	async (_req, res, _next, venueId) => {
		const venue = await repository.findVenueById(venueId);
		if (venue == null) throw new NotFoundError("Could not find the venue");
		res.locals.venue = venue;
	},
);

export type VenueAuthorityHolderScope = VenueScope & {
	authorityHolder: {
		id: id.ManagedEntityAuthority;
		scope: {
			// todo: separate scope.
			type: ManagedEntityType;
			id: id.Organization | id.Venue | id.Facility;
			name: string;
			kind: {
				id: id.OrganizationType | id.VenueType | id.FacilityType;
				name: string;
			};
		};
		permissions: {
			code: AuthorityPermissionCode;
			description: string;
		}[];
	};
};

export const authorityIdParamHandler = scopedParamHandler<
	VenueAuthorityHolderScope,
	id.ManagedEntityAuthority
>(ManagedEntityAuthorityIdSchema(), async (_req, res, _next, authorityId) => {
	const authorityHolder = await authorityRepository.findAuthorityRelation({
		subjectType: "venue",
		subjectRefId: res.locals.venue.id,
		authorityId: authorityId,
	});
	if (authorityHolder == null) throw new NotFoundError("Could not find the authority holder");
	res.locals.authorityHolder = authorityHolder;
});
