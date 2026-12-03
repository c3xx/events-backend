import { and, eq, inArray, isNull } from "drizzle-orm";
import { jsonBuildObject, jsonBuildObjectNullable, makeAliases } from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction, unreachable } from "@/lib/helpers.js";

export const createOrganization = dbAction(
	async (data: {
		name: string;
		organizationTypeId: id.OrganizationType;
		parentOrganizationId: id.Organization | null | undefined;
	}) => {
		const [inserted] = await db
			.insert(schema.organization)
			.values({
				name: data.name,
				organizationTypeId: data.organizationTypeId,
				parentOrganizationId: data.parentOrganizationId ?? null,
			})
			.returning({ id: schema.organization.id });

		if (inserted == null) unreachable();

		return inserted;
	},
);

const aliases = makeAliases({
	parentOrganization: schema.organization,
	parentOrganizationType: schema.organizationType,
});

export const getOrganizations = dbAction(async () => {
	return await db
		.select({
			id: schema.organization.id,
			name: schema.organization.name,
			type: jsonBuildObject({
				id: schema.organizationType.id,
				name: schema.organizationType.name,
			}),
			parentOrganization: jsonBuildObjectNullable(
				{
					id: aliases.parentOrganization.id,
					name: aliases.parentOrganization.name,
					type: jsonBuildObject({
						id: aliases.parentOrganizationType.id,
						name: aliases.parentOrganizationType.name,
					}),
				},
				aliases.parentOrganization.id,
			),

			isActive: schema.organization.isActive,
			createdAt: schema.organization.createdAt,

			// deprecated:
			parentOrganizationId: schema.organization.parentOrganizationId,
			organizationTypeId: schema.organization.organizationTypeId,
		})
		.from(schema.organization)
		.innerJoin(
			schema.organizationType,
			and(
				eq(schema.organizationType.id, schema.organization.organizationTypeId),
				isNull(schema.organizationType.deletedAt),
			),
		)
		.leftJoin(
			aliases.parentOrganization,
			and(
				eq(aliases.parentOrganization.id, schema.organization.parentOrganizationId),
				isNull(aliases.parentOrganization.deletedAt),
			),
		)
		.leftJoin(
			aliases.parentOrganizationType,
			and(
				eq(aliases.parentOrganizationType.id, aliases.parentOrganization.organizationTypeId),
				isNull(aliases.parentOrganizationType.deletedAt),
			),
		)
		.where(isNull(schema.organization.deletedAt));
});

export const getOrganization = dbAction(async (organizationId: id.Organization) => {
	const [organization] = await db
		.select({
			id: schema.organization.id,
			name: schema.organization.name,
			type: jsonBuildObject({
				id: schema.organizationType.id,
				name: schema.organizationType.name,
			}),
			parentOrganization: jsonBuildObjectNullable(
				{
					id: aliases.parentOrganization.id,
					name: aliases.parentOrganization.name,
					type: jsonBuildObject({
						id: aliases.parentOrganizationType.id,
						name: aliases.parentOrganizationType.name,
					}),
				},
				aliases.parentOrganization.id,
			),
			managedEntity: jsonBuildObject({
				id: schema.managedEntity.id,
			}),

			isActive: schema.organization.isActive,
			createdAt: schema.organization.createdAt,

			// todo: legacy, get rid of these after updating frontend
			organizationTypeId: schema.organization.organizationTypeId,
			parentOrganizationId: schema.organization.parentOrganizationId,
		})
		.from(schema.organization)
		.innerJoin(
			schema.managedEntity,
			and(
				eq(schema.managedEntity.managedEntityType, "organization"),
				eq(schema.managedEntity.refId, schema.organization.id),
				isNull(schema.managedEntity.deletedAt),
			),
		)
		.innerJoin(
			schema.organizationType,
			and(
				eq(schema.organizationType.id, schema.organization.organizationTypeId),
				isNull(schema.organizationType.deletedAt),
			),
		)
		.leftJoin(
			aliases.parentOrganization,
			and(
				eq(aliases.parentOrganization.id, schema.organization.parentOrganizationId),
				isNull(aliases.parentOrganization.deletedAt),
			),
		)
		.leftJoin(
			aliases.parentOrganizationType,
			and(
				eq(aliases.parentOrganizationType.id, aliases.parentOrganization.organizationTypeId),
				isNull(aliases.parentOrganizationType.deletedAt),
			),
		)
		.where(and(eq(schema.organization.id, organizationId), isNull(schema.organization.deletedAt)));

	return organization;
});

export const findOrganizationManagedEntity = dbAction(async (organizationId: id.Organization) => {
	const [relatedManagedEntity] = await db
		.select({ id: schema.managedEntity.id })
		.from(schema.managedEntity)
		.where(
			and(
				eq(schema.managedEntity.managedEntityType, "organization"),
				eq(schema.managedEntity.refId, organizationId),
				isNull(schema.managedEntity.deletedAt),
			),
		)
		.limit(1);

	return relatedManagedEntity;
});

export const getOrganizationsByIds = dbAction(async (organizationIds: id.Organization[]) => {
	return await db.query.organization.findMany({
		where: and(
			inArray(schema.organization.id, organizationIds),
			isNull(schema.organization.deletedAt),
		),
		columns: {
			id: true,
			isActive: true,
		},
	});
});
