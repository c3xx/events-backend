import { ManagedEntityAuthorityIdSchema, OrganizationIdSchema } from "@/lib/common-schema.js";
import { NotFoundError } from "@/lib/errors.js";
import { scopedParamHandler } from "@/lib/helpers.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import * as repository from "./repository.js";

export type OrganizationScope = {
	organization: {
		id: id.Organization;
		name: string;
		isActive: boolean;
		createdAt: string;
		type: {
			id: id.OrganizationType;
			name: string;
		};
		parentOrganization: {
			id: id.Organization;
			name: string;
			type: {
				id: id.OrganizationType;
				name: string;
			};
		} | null;
		managedEntity: {
			id: id.ManagedEntity;
		};
		organizationTypeId: id.OrganizationType;
		parentOrganizationId: id.Organization | null;
	};
};

export const organizationIdParamHandler = scopedParamHandler<OrganizationScope, id.Organization>(
	OrganizationIdSchema(),
	async (_req, res, _next, organizationId) => {
		const organization = await repository.getOrganization(organizationId);
		if (organization == null) throw new NotFoundError("Could not find the organization");
		res.locals.organization = organization;
	},
);

export type OrganizationAuthorityHolderScope = OrganizationScope & {
	authorityHolder: {
		id: id.ManagedEntityAuthority;
		scope: {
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
	OrganizationAuthorityHolderScope,
	id.ManagedEntityAuthority
>(ManagedEntityAuthorityIdSchema(), async (_req, res, _next, authorityId) => {
	const authorityHolder = await authorityRepository.findAuthorityRelation({
		subjectType: "organization",
		subjectRefId: res.locals.organization.id,
		authorityId: authorityId,
	});
	if (authorityHolder == null) throw new NotFoundError("Could not find the authority holder");
	res.locals.authorityHolder = authorityHolder;
});
