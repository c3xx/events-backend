import { FacilityIdSchema } from "@/lib/common-schema.js";
import { NotFoundError } from "@/lib/errors.js";
import { scopedParamHandler } from "@/lib/helpers.js";
import * as facilityRepository from "@/modules/facility/repository.js";

export type FacilityScope = {
	facility: {
		id: id.Facility;
		name: string;
		type: {
			id: id.FacilityType;
			name: string;
		};
		association: FacilityAssociationMethod;
		overlapPolicy: FacilityOverlapPolicy;
		workflowParticipationPolicy: FacilityWorkflowParticipationPolicy;
		isAvailable: boolean;
		providers: {
			id: id.FacilityProvider;
			scope: {
				type: FacilityProviderEntityType;
				id: id.Organization | id.Venue;
				name: string;
				kind: {
					id: id.OrganizationType | id.VenueType;
					name: string;
				};
			};
		}[];
	};
};

export const facilityIdParamHandler = scopedParamHandler<FacilityScope, id.Facility>(
	FacilityIdSchema(),
	async (_req, res, _next, facilityId) => {
		// const user = getAuthenticatedUser(req);
		const facility = await facilityRepository.findFacilityById(facilityId);
		if (facility == null) throw new NotFoundError("Could not find the facility");
		// todo:
		// const organizationIds = facility.organizers.map((org) => org.organization.id);
		// const hasPermission = await hasPermissionInManagedEntity(
		// 	user,
		// 	"organization",
		// 	organizationIds,
		// 	"event:view_own",
		// );
		// if (!hasPermission) {
		// 	throw new ForbiddenError("You don't have permission to view this");
		// }
		res.locals.facility = facility;
	},
);
