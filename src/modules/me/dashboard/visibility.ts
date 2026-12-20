import * as userRepository from "@/modules/user/repository.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import type { Visibility } from "./repository.js";

export async function getVisibility(user: AuthenticatedUser): Promise<Visibility> {
	const ownOrganizations = await userRepository.getUserOrganizations(user.id, "event:view_own", {
		activeOnly: true,
	});

	const authorityHolderOrganizations = await userRepository.getUserOrganizations(
		user.id,
		"authority_organization:view_organization_events",
		{ activeOnly: true },
	);
	const authoritySubjectOrganizations =
		await authorityRepository.findAllAuthoritySubjectOrganizations(
			{ holderOrganizationIds: authorityHolderOrganizations.map((org) => org.id) },
			{ withPermissions: ["event:view"] },
		);

	return {
		organizationIds: [...new Set(ownOrganizations.map((org) => org.id))],
		authoritySubjectOrganizationIds: [
			...new Set(authoritySubjectOrganizations.map((org) => org.id)),
		],
	};
}
