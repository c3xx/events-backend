import { and, eq, exists, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { jsonAgg, jsonBuildObject, makeAliases } from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { InternalError } from "@/lib/errors.js";
import { dbAction, unreachable } from "@/lib/helpers.js";

type ScopeDetails<T extends ManagedEntityType> = {
	organization: {
		type: "organization"; // todo: find a better way than just plain literal
		id: id.Organization;
		name: string;
		kind: { id: id.OrganizationType; name: string };
	};
	venue: {
		type: "venue";
		id: id.Venue;
		name: string;
		kind: { id: id.VenueType; name: string };
	};
	facility: {
		type: "facility";
		id: id.Facility;
		name: string;
		kind: { id: id.FacilityType; name: string };
	};
}[T];

// todo: reuse this globally
function matchingScopeDetailsQuery<T extends ManagedEntityType>(
	typeCol: PgColumn,
	refIdCol: PgColumn,
	typesFilter: T[],
): SQL<ScopeDetails<T>> {
	if (typesFilter.length === 0)
		throw new Error("filter list should either be undefined or have at least one value.");

	const cases: SQL[] = [];

	const filter: readonly ManagedEntityType[] = typesFilter;

	if (filter.includes("organization")) {
		cases.push(sql`when ${typeCol} = 'organization' then (
			select json_build_object(
				'type', 'organization',
				'id', o.id,
				'name', o.name,
				'kind', json_build_object('id', ot.id, 'name', ot.name)
			)
			from organization o
			inner join organization_type ot on o.organization_type_id = ot.id and ot.deleted_at is null
			where o.id = ${refIdCol} and o.deleted_at is null
			limit 1
		)`);
	}
	if (filter.includes("venue")) {
		cases.push(sql`when ${typeCol} = 'venue' then (
			select json_build_object(
				'type', 'venue',
				'id', v.id,
				'name', v.name,
				'kind', json_build_object('id', vt.id, 'name', vt.name)
			)
			from venue v
			inner join venue_type vt on v.venue_type_id = vt.id and vt.deleted_at is null
			where v.id = ${refIdCol} and v.deleted_at is null
			limit 1
		)`);
	}
	if (filter.includes("facility")) {
		cases.push(sql`when ${typeCol} = 'facility' then (
			select json_build_object(
				'type', 'facility',
				'id', f.id,
				'name', f.name,
				'kind', json_build_object('id', ft.id, 'name', ft.name)
			)
			from facility f
			inner join facility_type ft on f.type_id = ft.id and ft.deleted_at is null
			where f.id = ${refIdCol} and f.deleted_at is null
			limit 1
		)`);
	}

	// todo: handle this null?
	return sql<ScopeDetails<T>>`case ${sql.join(cases, sql.raw(" "))} else null end`;
}

const aliases = makeAliases({
	holderManagedEntity: schema.managedEntity,
	subjectManagedEntity: schema.managedEntity,
});

const hasPermission = (code: AuthorityPermissionCode) =>
	exists(
		db
			.select({ id: schema.managedEntityAuthorityPermission.id })
			.from(schema.managedEntityAuthorityPermission)
			.innerJoin(
				schema.permission,
				eq(schema.permission.id, schema.managedEntityAuthorityPermission.permissionId),
			)
			.where(
				and(
					eq(schema.managedEntityAuthorityPermission.authorityId, schema.managedEntityAuthority.id),
					eq(schema.permission.code, code),
				),
			),
	);

/** Find all authority holders of the given subject, optionally with permissions required */
export const findAllAuthorityHolders = dbAction(
	async (
		data: {
			subjectType: ManagedEntityType;
			subjectRefId: id.Organization | id.Venue | id.Facility;
		},
		filters?: {
			// if undefined, then not considered in filters. if empty, matches
			// exactly = no holders.
			holderScopes?: {
				type: ManagedEntityType;
				// if undefined, every holder of the type matches. if empty, this entry
				// matches nothing (other entries in holderScopes still apply). otherwise
				// only holders with these ref-ids match.
				refIds?: (id.Organization | id.Venue | id.Facility)[];
			}[];
			// if undefined, returns every holder without considering their
			// permissions. if defined, only the holders with ALL the required
			// permissions are returned.
			withPermissions?: AuthorityPermissionCode[];
		},
	) => {
		if (filters?.holderScopes?.length === 0) return [];

		const scopes = filters?.holderScopes?.filter((s) => s.refIds?.length !== 0);
		if (scopes != null && scopes.length === 0) return [];

		const requiredPermissions = filters?.withPermissions?.length
			? [...new Set(filters.withPermissions)]
			: undefined;

		return await db
			.select({
				id: schema.managedEntityAuthority.id,
				scope: matchingScopeDetailsQuery(
					aliases.holderManagedEntity.managedEntityType,
					aliases.holderManagedEntity.refId,
					scopes != null
						? scopes.map((holder) => holder.type)
						: ["organization", "venue", "facility"],
				),
			})
			.from(schema.managedEntityAuthority)
			.innerJoin(
				aliases.holderManagedEntity,
				and(
					eq(schema.managedEntityAuthority.holderId, aliases.holderManagedEntity.id),
					scopes != null
						? or(
								...scopes.map((holder) =>
									and(
										eq(aliases.holderManagedEntity.managedEntityType, holder.type),
										holder.refIds != null
											? inArray(aliases.holderManagedEntity.refId, holder.refIds)
											: undefined,
									),
								),
							)
						: undefined,
					isNull(aliases.holderManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				aliases.subjectManagedEntity,
				and(
					eq(schema.managedEntityAuthority.subjectId, aliases.subjectManagedEntity.id),
					eq(aliases.subjectManagedEntity.managedEntityType, data.subjectType),
					eq(aliases.subjectManagedEntity.refId, data.subjectRefId),
					isNull(aliases.subjectManagedEntity.deletedAt),
				),
			)
			.where(
				and(
					isNull(schema.managedEntityAuthority.deletedAt),
					...(requiredPermissions ?? []).map((permissionCode) => hasPermission(permissionCode)),
				),
			);
	},
);

/**
 * Find all organizations that are subject to an authority held by the given organizations
 * (optionally only authorities carrying all of `withPermissions`).
 */
export const findAllAuthoritySubjectOrganizations = dbAction(
	async (
		data: { holderOrganizationIds: id.Organization[] },
		filters?: {
			// if defined, only the authorities with ALL the required permissions are considered.
			withPermissions?: AuthorityPermissionCode[];
		},
	) => {
		if (data.holderOrganizationIds.length === 0) return [];

		const requiredPermissions = filters?.withPermissions?.length
			? [...new Set(filters.withPermissions)]
			: undefined;

		return await db
			.selectDistinct({ id: schema.organization.id, name: schema.organization.name })
			.from(schema.managedEntityAuthority)
			.innerJoin(
				aliases.holderManagedEntity,
				and(
					eq(schema.managedEntityAuthority.holderId, aliases.holderManagedEntity.id),
					eq(aliases.holderManagedEntity.managedEntityType, "organization"),
					inArray(aliases.holderManagedEntity.refId, data.holderOrganizationIds),
					isNull(aliases.holderManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				aliases.subjectManagedEntity,
				and(
					eq(schema.managedEntityAuthority.subjectId, aliases.subjectManagedEntity.id),
					eq(aliases.subjectManagedEntity.managedEntityType, "organization"),
					isNull(aliases.subjectManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				schema.organization,
				and(
					eq(schema.organization.id, aliases.subjectManagedEntity.refId),
					isNull(schema.organization.deletedAt),
				),
			)
			.where(
				and(
					isNull(schema.managedEntityAuthority.deletedAt),
					...(requiredPermissions ?? []).map((permissionCode) => hasPermission(permissionCode)),
				),
			);
	},
);

export const hasAuthorityHolder = dbAction(
	async (
		data:
			| { subjectType: "organization"; subjectRefId: id.Organization }
			| { subjectType: "venue"; subjectRefId: id.Venue }
			| { subjectType: "facility"; subjectRefId: id.Facility },
		filters?: {
			holderScopes?: (
				| { type: "organization"; refIds?: id.Organization[] }
				| { type: "venue"; refIds?: id.Venue[] }
				| { type: "facility"; refIds?: id.Facility[] }
			)[];
			withPermissions?: AuthorityPermissionCode[];
		},
	) => {
		if (filters?.holderScopes?.length === 0) return false;

		const scopes = filters?.holderScopes?.filter((s) => s.refIds?.length !== 0);
		if (scopes != null && scopes.length === 0) return false;

		const requiredPermissions = filters?.withPermissions?.length
			? [...new Set(filters.withPermissions)]
			: undefined;

		const [result] = await db
			.select({
				id: schema.managedEntityAuthority.id,
			})
			.from(schema.managedEntityAuthority)
			.innerJoin(
				aliases.holderManagedEntity,
				and(
					eq(schema.managedEntityAuthority.holderId, aliases.holderManagedEntity.id),
					scopes != null
						? or(
								...scopes.map((holder) =>
									and(
										eq(aliases.holderManagedEntity.managedEntityType, holder.type),
										holder.refIds != null
											? inArray(aliases.holderManagedEntity.refId, holder.refIds)
											: undefined,
									),
								),
							)
						: undefined,
					isNull(aliases.holderManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				aliases.subjectManagedEntity,
				and(
					eq(schema.managedEntityAuthority.subjectId, aliases.subjectManagedEntity.id),
					eq(aliases.subjectManagedEntity.managedEntityType, data.subjectType),
					eq(aliases.subjectManagedEntity.refId, data.subjectRefId),
					isNull(aliases.subjectManagedEntity.deletedAt),
				),
			)
			.where(
				and(
					isNull(schema.managedEntityAuthority.deletedAt),
					...(requiredPermissions ?? []).map((permissionCode) => hasPermission(permissionCode)),
				),
			)
			.limit(1);

		return result != null;
	},
);

export const insertAuthorityRelation = dbAction(
	async (data: { subjectId: id.ManagedEntity; holderId: id.ManagedEntity }) => {
		const [inserted] = await db
			.insert(schema.managedEntityAuthority)
			.values({
				subjectId: data.subjectId,
				holderId: data.holderId,
			})
			.returning({ id: schema.managedEntityAuthority.id });
		if (inserted == null) unreachable();
		return inserted;
	},
);

export const findAuthorityRelation = dbAction(
	async (
		data: {
			authorityId: id.ManagedEntityAuthority;
		} & (
			| { subjectType: "organization"; subjectRefId: id.Organization }
			| { subjectType: "venue"; subjectRefId: id.Venue }
			| { subjectType: "facility"; subjectRefId: id.Facility }
		),
	) => {
		const [authority] = await db
			.select({
				id: schema.managedEntityAuthority.id,
				scope: matchingScopeDetailsQuery(
					aliases.holderManagedEntity.managedEntityType,
					aliases.holderManagedEntity.refId,
					["organization", "venue", "facility"],
				),
				permissions: jsonAgg(
					jsonBuildObject({
						code: sql<AuthorityPermissionCode>`${schema.permission.code}`,
						description: schema.permission.description,
					}),
					schema.permission.id,
				),
			})
			.from(schema.managedEntityAuthority)
			.innerJoin(
				aliases.holderManagedEntity,
				and(
					eq(schema.managedEntityAuthority.holderId, aliases.holderManagedEntity.id),
					isNull(aliases.holderManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				aliases.subjectManagedEntity,
				and(
					eq(schema.managedEntityAuthority.subjectId, aliases.subjectManagedEntity.id),
					eq(aliases.subjectManagedEntity.managedEntityType, data.subjectType),
					eq(aliases.subjectManagedEntity.refId, data.subjectRefId),
					isNull(aliases.subjectManagedEntity.deletedAt),
				),
			)
			.leftJoin(
				schema.managedEntityAuthorityPermission,
				eq(schema.managedEntityAuthorityPermission.authorityId, schema.managedEntityAuthority.id),
			)
			.leftJoin(
				schema.permission,
				eq(schema.managedEntityAuthorityPermission.permissionId, schema.permission.id),
			)
			.groupBy(schema.managedEntityAuthority.id, aliases.holderManagedEntity.id)
			.where(
				and(
					eq(schema.managedEntityAuthority.id, data.authorityId),
					// eq(schema.managedEntityAuthority.subjectType, data.subjectType),
					// eq(schema.managedEntityAuthority.subjectRefId, data.subjectRefId),
					isNull(schema.managedEntityAuthority.deletedAt),
				),
			)
			.limit(1);

		return authority;
	},
);

export const removeAuthorityRelation = dbAction(
	async (data: { subjectId: id.ManagedEntity; authorityId: id.ManagedEntityAuthority }) => {
		await db.transaction(async (tx) => {
			await tx
				.delete(schema.managedEntityAuthorityPermission)
				.where(and(eq(schema.managedEntityAuthorityPermission.authorityId, data.authorityId)));

			await tx
				.update(schema.managedEntityAuthority)
				.set({ deletedAt: sql`now()` })
				.where(
					and(
						eq(schema.managedEntityAuthority.id, data.authorityId),
						eq(schema.managedEntityAuthority.subjectId, data.subjectId),
						isNull(schema.managedEntityAuthority.deletedAt),
					),
				);
		});

		// todo: thinking about it now, shouldn't i return whether this was
		// successful or not? by simply comparing the affected row count to 1 or
		// something?
	},
);

export const setAuthorityPermissions = dbAction(
	async (data: {
		authorityId: id.ManagedEntityAuthority;
		permissionCodes: {
			toDelete: AuthorityPermissionCode[];
			toAdd: AuthorityPermissionCode[];
		};
	}) => {
		await db.transaction(async (tx) => {
			if (data.permissionCodes.toDelete.length === 0 && data.permissionCodes.toAdd.length === 0) {
				return;
			}

			// nice lock
			await tx
				.select({ id: schema.managedEntityAuthority.id })
				.from(schema.managedEntityAuthority)
				.where(eq(schema.managedEntityAuthority.id, data.authorityId))
				.for("update");

			if (data.permissionCodes.toDelete.length > 0) {
				await tx.delete(schema.managedEntityAuthorityPermission).where(
					and(
						eq(schema.managedEntityAuthorityPermission.authorityId, data.authorityId),
						inArray(
							schema.managedEntityAuthorityPermission.permissionId,
							tx
								.select({ id: schema.permission.id })
								.from(schema.permission)
								.where(
									and(
										eq(schema.permission.type, "managed_entity_authority"),
										inArray(schema.permission.code, data.permissionCodes.toDelete),
									),
								),
						),
					),
				);
			}

			if (data.permissionCodes.toAdd.length > 0) {
				const uniqueCodesToAdd = [...new Set(data.permissionCodes.toAdd)];

				const permissionsToAdd = await tx
					.select({ id: schema.permission.id })
					.from(schema.permission)
					.where(
						and(
							inArray(schema.permission.code, uniqueCodesToAdd),
							eq(schema.permission.type, "managed_entity_authority"),
						),
					);

				if (permissionsToAdd.length !== uniqueCodesToAdd.length)
					throw new InternalError("Could not find all the permissions as expected");

				await tx
					.insert(schema.managedEntityAuthorityPermission)
					.values(
						permissionsToAdd.map((permission) => ({
							authorityId: data.authorityId,
							permissionId: permission.id,
						})),
					)
					.onConflictDoNothing();
			}
		});
	},
);

export const assignPermissionToAuthority = dbAction(
	async (data: {
		authorityId: id.ManagedEntityAuthority;
		permissionCode: AuthorityPermissionCode;
	}) => {
		const [permission] = await db
			.select({ id: schema.permission.id })
			.from(schema.permission)
			.where(
				and(
					eq(
						schema.permission.code,
						data.permissionCode,
					) /* , eq(schema.permission.type, <authority type>) */,
				),
			);
		if (!permission)
			throw new InternalError(`Could not find the expected permission: ${data.permissionCode}`);

		const inserted = await db
			.insert(schema.managedEntityAuthorityPermission)
			.values({
				authorityId: data.authorityId,
				permissionId: permission.id,
			})
			.onConflictDoNothing()
			.returning({ id: schema.managedEntityAuthorityPermission.id });

		if (inserted.length === 0)
			throw new InternalError(`Could not find the expected permission: ${data.permissionCode}`);
	},
);

export const revokeAllPermissionsFromAuthority = dbAction(
	async (data: { authorityId: id.ManagedEntityAuthority }) => {
		const deleted = await db
			.delete(schema.managedEntityAuthorityPermission)
			.where(and(eq(schema.managedEntityAuthorityPermission.authorityId, data.authorityId)))
			.returning({ id: schema.managedEntityAuthorityPermission.id });

		return deleted.length > 0;
	},
);

export const revokePermissionFromAuthority = dbAction(
	async (data: {
		authorityId: id.ManagedEntityAuthority;
		permissionCode: AuthorityPermissionCode;
	}) => {
		const deleted = await db
			.delete(schema.managedEntityAuthorityPermission)
			.where(
				and(
					eq(schema.managedEntityAuthorityPermission.authorityId, data.authorityId),
					inArray(
						schema.managedEntityAuthorityPermission.permissionId,
						db
							.select({ id: schema.permission.id })
							.from(schema.permission)
							.where(eq(schema.permission.code, data.permissionCode)),
					),
				),
			)
			.returning({ id: schema.managedEntityAuthorityPermission.id });

		return deleted.length > 0;
	},
);
