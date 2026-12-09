import { and, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { jsonAggDistinct, jsonBuildObject, jsonBuildObjectNullable } from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction, unreachable } from "@/lib/helpers.js";
import { resolveStep } from "./progression.js";

export const latestWorkflowInstanceIdOf = (eventId: PgColumn) =>
	sql`(select wi.id from workflow_instance wi where wi.event_id = ${eventId} and wi.deleted_at is null order by wi.created_at desc, wi.id desc limit 1)`;

export const findActiveInstance = dbAction(async (eventId: id.Event) => {
	return await db.query.workflowInstance.findFirst({
		where: and(
			eq(schema.workflowInstance.eventId, eventId),
			eq(schema.workflowInstance.status, "active"),
			isNull(schema.workflowInstance.deletedAt),
		),
		columns: { id: true },
	});
});

// Recursively find all managed entities related to given organizations.
export const findAncestorOrganizationManagedEntities = dbAction(
	async (organizationIds: id.Organization[]) => {
		if (organizationIds.length === 0) return [];

		const rows = await db.execute<{
			managed_entity_id: id.ManagedEntity;
			type_ref_id: id.OrganizationType; // todo: venue / fac?
		}>(sql`
			WITH RECURSIVE ancestors AS (
				SELECT id, parent_organization_id, organization_type_id
				FROM organization
				WHERE id = ANY(${`{${organizationIds.join(",")}}`}::int[])
				  AND deleted_at IS NULL
				UNION ALL
				SELECT o.id, o.parent_organization_id, o.organization_type_id
				FROM organization o
				INNER JOIN ancestors a ON o.id = a.parent_organization_id
				WHERE o.deleted_at IS NULL
			)
			SELECT DISTINCT me.id AS managed_entity_id, anc.organization_type_id AS type_ref_id
			FROM ancestors anc
			INNER JOIN managed_entity me
			  ON me.ref_id = anc.id
			 AND me.managed_entity_type = 'organization'
			 AND me.deleted_at IS NULL
		`);

		return rows.rows.map((r) => ({
			managedEntityId: r.managed_entity_id,
			managedEntityType: "organization" as const,
			typeRefId: r.type_ref_id,
		}));
	},
);

export const findVenueManagedEntities = dbAction(async (ids: id.Venue[]) => {
	if (ids.length === 0) return [];

	const rows = await db
		.select({
			id: schema.managedEntity.id,
			typeRefId: schema.venue.venueTypeId,
			organizationId: schema.venue.organizationId,
		})
		.from(schema.managedEntity)
		.innerJoin(
			schema.venue,
			and(eq(schema.managedEntity.refId, schema.venue.id), isNull(schema.venue.deletedAt)),
		)
		.where(
			and(
				eq(schema.managedEntity.managedEntityType, "venue"),
				inArray(schema.managedEntity.refId, ids),
				isNull(schema.managedEntity.deletedAt),
			),
		);

	return rows.map((r) => ({
		managedEntityId: r.id,
		managedEntityType: "venue" as const,
		typeRefId: r.typeRefId,

		parentOrganizationId: r.organizationId,
	}));
});

export const findFacilityManagedEntities = dbAction(async (ids: id.Facility[]) => {
	if (ids.length === 0) return [];

	const rows = await db
		.select({
			id: schema.managedEntity.id,
			typeRefId: schema.facility.typeId,
			workflowParticipationPolicy: schema.facility.workflowParticipationPolicy,
			providers: jsonAggDistinct(
				jsonBuildObject({
					scope: sql<
						| { type: "organization"; id: id.Organization; name: string }
						| { type: "venue"; id: id.Venue; name: string }
					>`case
					when ${schema.facilityProvider.providerEntityType} = 'organization'
					then (
						select
							json_build_object(
								'type', ${schema.facilityProvider.providerEntityType},
								'id', o.id,
								'name', o.name
							)
						from organization o
						where o.id = ${schema.facilityProvider.providerEntityRefId}
						limit 1
					)
					when ${schema.facilityProvider.providerEntityType} = 'venue'
					then (
						select
							json_build_object(
								'type', ${schema.facilityProvider.providerEntityType},
								'id', v.id,
								'name', v.name
							)
						from venue v
						where v.id = ${schema.facilityProvider.providerEntityRefId}
						limit 1
					)
					else null
				end`,
				}),
				schema.facilityProvider.id,
			),
		})
		.from(schema.managedEntity)
		.innerJoin(
			schema.facility,
			and(
				eq(schema.managedEntity.refId, schema.facility.id),
				eq(schema.facility.workflowParticipationPolicy, "include"),
				isNull(schema.facility.deletedAt),
			),
		)
		.leftJoin(
			schema.facilityProvider,
			and(
				eq(schema.facilityProvider.facilityId, schema.facility.id),
				isNull(schema.facilityProvider.deletedAt),
			),
		)
		.where(
			and(
				eq(schema.managedEntity.managedEntityType, "facility"),
				inArray(schema.managedEntity.refId, ids),
				isNull(schema.managedEntity.deletedAt),
			),
		)
		.groupBy(
			schema.managedEntity.id,
			schema.facility.typeId,
			schema.facility.workflowParticipationPolicy,
		);

	return rows.map((r) => ({
		managedEntityId: r.id,
		managedEntityType: "facility" as const,
		typeRefId: r.typeRefId,

		workflowParticipationPolicy: r.workflowParticipationPolicy,
		providers: r.providers.map((provider) => provider.scope),
	}));
});

export const insertWorkflowInstance = dbAction(
	async (data: {
		eventId: id.Event;
		submittedBy: id.User;
		steps: {
			name: string;
			roles: {
				roleId: id.Role;
				targetGroupApprovalCriteria: WorkflowTargetGroupApprovalCriteria;
				targetGroups: {
					managedEntityId: id.ManagedEntity;
					userRoleIds: id.UserRole[];
				}[];
			}[];
		}[];
	}) => {
		return await db.transaction(async (tx) => {
			const [instance] = await tx
				.insert(schema.workflowInstance)
				.values({
					eventId: data.eventId,
					submittedBy: data.submittedBy,
					status: "active",
				})
				.returning({ id: schema.workflowInstance.id });
			if (instance == null) unreachable();

			await tx
				.update(schema.event)
				.set({ status: "pending" })
				.where(eq(schema.event.id, data.eventId));

			const insertedSteps = await tx
				.insert(schema.workflowInstanceStep)
				.values(
					data.steps.map((step) => ({
						instanceId: instance.id,
						name: step.name,
						status: "pending" as const,
						nextStepId: null,
					})),
				)
				.returning({ id: schema.workflowInstanceStep.id });

			if (insertedSteps.length !== data.steps.length) return unreachable();

			if (insertedSteps.length > 1) {
				const sqlChunks: SQL[] = [];
				const ids: id.WorkflowInstanceStep[] = [];

				sqlChunks.push(sql`(case`);

				for (let i = 0; i < insertedSteps.length - 1; i++) {
					const current = insertedSteps[i];
					const next = insertedSteps[i + 1];
					if (current == null || next == null) unreachable();
					sqlChunks.push(
						sql`when ${schema.workflowInstanceStep.id} = ${current.id} then ${next.id}`,
					);
					ids.push(current.id);
				}

				sqlChunks.push(sql`end)`);

				await tx
					.update(schema.workflowInstanceStep)
					.set({ nextStepId: sql`(${sql.join(sqlChunks, sql.raw(" "))})::bigint` })
					.where(inArray(schema.workflowInstanceStep.id, ids));
			}

			const firstStep = insertedSteps[0];
			if (firstStep == null) return unreachable();

			await tx
				.update(schema.workflowInstance)
				.set({ initialStepId: firstStep.id })
				.where(eq(schema.workflowInstance.id, instance.id));

			await tx
				.update(schema.workflowInstanceStep)
				.set({ status: "active" })
				.where(eq(schema.workflowInstanceStep.id, firstStep.id));

			for (let i = 0; i < data.steps.length; i++) {
				const step = data.steps[i];
				const insertedStep = insertedSteps[i];
				if (step == null || insertedStep == null) return unreachable();

				const insertedRoles = await tx
					.insert(schema.workflowInstanceStepRole)
					.values(
						step.roles.map((role) => ({
							stepId: insertedStep.id,
							roleId: role.roleId,
							targetGroupApprovalCriteria: role.targetGroupApprovalCriteria,
						})),
					)
					.returning({ id: schema.workflowInstanceStepRole.id });

				if (insertedRoles.length !== step.roles.length) return unreachable();

				for (let j = 0; j < step.roles.length; j++) {
					const role = step.roles[j];
					const insertedRole = insertedRoles[j];
					if (role == null || insertedRole == null) return unreachable();

					if (role.targetGroups.length === 0) continue;

					const insertedGroups = await tx
						.insert(schema.workflowInstanceStepTargetGroup)
						.values(
							role.targetGroups.map((group) => ({
								stepRoleId: insertedRole.id,
								managedEntityId: group.managedEntityId,
							})),
						)
						.returning({ id: schema.workflowInstanceStepTargetGroup.id });

					if (insertedGroups.length !== role.targetGroups.length) return unreachable();

					const allAssignments = role.targetGroups.flatMap((group, i) => {
						const insertedGroup = insertedGroups[i];
						if (insertedGroup == null) return unreachable();
						return group.userRoleIds.map((userRoleId) => ({
							targetGroupId: insertedGroup.id,
							userRoleId,
							status: "pending" as const,
						}));
					});

					if (allAssignments.length > 0) {
						await tx.insert(schema.workflowInstanceStepAssignment).values(allAssignments);
					}
				}
			}

			await resolveStep(tx, firstStep.id);

			return { id: instance.id };
		});
	},
);

export const getLatestWorkflowInstance = dbAction(async (eventId: id.Event) => {
	return await db.query.workflowInstance.findFirst({
		where: and(
			eq(schema.workflowInstance.eventId, eventId),
			isNull(schema.workflowInstance.deletedAt),
		),
		orderBy: (t, { desc }) => [desc(t.createdAt)],
		columns: {
			id: true,
			createdAt: true,
			initialStepId: true,
			status: true,
			completedAt: true,
		},
		with: workflowInstanceWith,
	});
});

export const getAllWorkflowInstances = dbAction(async (eventId: id.Event) => {
	return await db
		.select({
			id: schema.workflowInstance.id,
			status: schema.workflowInstance.status,
			createdAt: schema.workflowInstance.createdAt,
			completedAt: schema.workflowInstance.completedAt,
			submitter: {
				id: schema.user.id,
				fullName: schema.user.fullName,
			},
		})
		.from(schema.workflowInstance)
		.innerJoin(schema.user, eq(schema.user.id, schema.workflowInstance.submittedBy))
		.where(
			and(eq(schema.workflowInstance.eventId, eventId), isNull(schema.workflowInstance.deletedAt)),
		)
		.orderBy(desc(schema.workflowInstance.createdAt));
});

export const getWorkflowInstance = dbAction(
	async (eventId: id.Event, workflowInstanceId: id.WorkflowInstance) => {
		return await db.query.workflowInstance.findFirst({
			where: and(
				eq(schema.workflowInstance.eventId, eventId),
				eq(schema.workflowInstance.id, workflowInstanceId),
				isNull(schema.workflowInstance.deletedAt),
			),
			columns: {
				id: true,
				createdAt: true,
				initialStepId: true,
				status: true,
				completedAt: true,
			},
			with: workflowInstanceWith,
		});
	},
);

const workflowInstanceWith = {
	submitter: {
		columns: {
			id: true,
			fullName: true,
		},
	},
	steps: {
		columns: {
			id: true,
			name: true,
			status: true,
			nextStepId: true,
			completedAt: true,
		},
		with: {
			roles: {
				columns: {
					id: true,
					targetGroupApprovalCriteria: true,
				},
				with: {
					role: {
						columns: {
							id: true,
							name: true,
						},
						extras: {
							scope: sql<{
								type: ManagedEntityType;
								kindId: number;
								kindName: string;
							}>`case
								when ${schema.role.managedEntityType} = 'organization'
								then (
									select json_build_object('type', ${schema.role.managedEntityType}, 'kindId', ot.id, 'kindName', ot.name)
									from organization_type ot where ot.id = ${schema.role.typeRefId} limit 1
								)
								when ${schema.role.managedEntityType} = 'venue'
								then (
									select json_build_object('type', ${schema.role.managedEntityType}, 'kindId', vt.id, 'kindName', vt.name)
									from venue_type vt where vt.id = ${schema.role.typeRefId} limit 1
								)
								when ${schema.role.managedEntityType} = 'facility'
								then (
									select json_build_object('type', ${schema.role.managedEntityType}, 'kindId', ft.id, 'kindName', ft.name)
									from facility_type ft where ft.id = ${schema.role.typeRefId} limit 1
								)
								else null
							end`.as("scope"),
						},
					},
					targetGroups: {
						columns: {
							id: true,
						},
						extras: {
							scope: sql<{
								type: ManagedEntityType;
								id: number;
								name: string;
							}>`(SELECT CASE
								WHEN me.managed_entity_type = 'organization' THEN json_build_object('type', me.managed_entity_type, 'id', o.id, 'name', o.name)
								WHEN me.managed_entity_type = 'venue' THEN json_build_object('type', me.managed_entity_type, 'id', v.id, 'name', v.name)
								WHEN me.managed_entity_type = 'facility' THEN json_build_object('type', me.managed_entity_type, 'id', f.id, 'name', f.name)
								ELSE null
							END
							FROM managed_entity me
							LEFT JOIN organization o ON me.managed_entity_type = 'organization' AND o.id = me.ref_id
							LEFT JOIN venue v ON me.managed_entity_type = 'venue' AND v.id = me.ref_id
							LEFT JOIN facility f ON me.managed_entity_type = 'facility' AND f.id = me.ref_id
							WHERE me.id = ${schema.workflowInstanceStepTargetGroup.managedEntityId}
							LIMIT 1)`.as("scope"),
						},

						with: {
							assignments: {
								columns: {
									id: true,
									status: true,
									completedAt: true,
									remarks: true,
								},
								with: {
									userRole: {
										columns: {
											id: true,
										},
										with: {
											user: {
												columns: {
													id: true,
													fullName: true,
												},
											},
										},
									},
								},
							},
						},
					},
				},
			},
		},
	},
} as const;

export const abortWorkflowInstance = dbAction(
	async (instanceId: id.WorkflowInstance, eventId: id.Event) => {
		await db.transaction(async (tx) => {
			await tx
				.update(schema.workflowInstance)
				.set({ status: "aborted", completedAt: sql`now()` })
				.where(
					and(
						eq(schema.workflowInstance.id, instanceId),
						isNull(schema.workflowInstance.deletedAt),
					),
				);

			await tx
				.update(schema.workflowInstanceStep)
				.set({ status: "skipped", completedAt: sql`now()` })
				.where(
					and(
						eq(schema.workflowInstanceStep.instanceId, instanceId),
						inArray(schema.workflowInstanceStep.status, ["pending", "active", "blocked"]),
						isNull(schema.workflowInstanceStep.deletedAt),
					),
				);

			await tx
				.update(schema.workflowInstanceStepAssignment)
				.set({ status: "skipped", completedAt: sql`now()` })
				.where(
					and(
						eq(schema.workflowInstanceStepAssignment.status, "pending"),
						isNull(schema.workflowInstanceStepAssignment.deletedAt),
						inArray(
							schema.workflowInstanceStepAssignment.targetGroupId,
							tx
								.select({ id: schema.workflowInstanceStepTargetGroup.id })
								.from(schema.workflowInstanceStepTargetGroup)
								.innerJoin(
									schema.workflowInstanceStepRole,
									eq(
										schema.workflowInstanceStepTargetGroup.stepRoleId,
										schema.workflowInstanceStepRole.id,
									),
								)
								.innerJoin(
									schema.workflowInstanceStep,
									eq(schema.workflowInstanceStepRole.stepId, schema.workflowInstanceStep.id),
								)
								.where(
									and(
										eq(schema.workflowInstanceStep.instanceId, instanceId),
										isNull(schema.workflowInstanceStepTargetGroup.deletedAt),
										isNull(schema.workflowInstanceStepRole.deletedAt),
										isNull(schema.workflowInstanceStep.deletedAt),
									),
								),
						),
					),
				);

			await tx
				.update(schema.event)
				.set({ status: "draft" })
				.where(and(eq(schema.event.id, eventId), isNull(schema.event.deletedAt)));
		});
	},
);

export const findInstanceStepsByInstanceIds = dbAction(
	async (instanceIds: id.WorkflowInstance[]) => {
		if (instanceIds.length === 0) return [];

		return await db
			.select({
				instanceId: schema.workflowInstance.id,
				initialStepId: schema.workflowInstance.initialStepId,
				id: schema.workflowInstanceStep.id,
				nextStepId: schema.workflowInstanceStep.nextStepId,
				name: schema.workflowInstanceStep.name,
				status: schema.workflowInstanceStep.status,
				// keyed on the user (not the assignment): an assignment whose user_role/user was removed
				// would otherwise be emitted with user: { id: null, fullName: null }
				pendingAssignments: jsonAggDistinct(
					jsonBuildObjectNullable(
						{
							id: schema.workflowInstanceStepAssignment.id,
							user: jsonBuildObject({
								id: schema.user.id,
								fullName: schema.user.fullName,
							}),
						},
						schema.user.id,
					),
					schema.user.id,
				),
			})
			.from(schema.workflowInstance)
			.innerJoin(
				schema.workflowInstanceStep,
				and(
					eq(schema.workflowInstanceStep.instanceId, schema.workflowInstance.id),
					isNull(schema.workflowInstanceStep.deletedAt),
				),
			)
			.leftJoin(
				schema.workflowInstanceStepRole,
				and(
					eq(schema.workflowInstanceStepRole.stepId, schema.workflowInstanceStep.id),
					isNull(schema.workflowInstanceStepRole.deletedAt),
				),
			)
			.leftJoin(
				schema.workflowInstanceStepTargetGroup,
				and(
					eq(schema.workflowInstanceStepTargetGroup.stepRoleId, schema.workflowInstanceStepRole.id),
					isNull(schema.workflowInstanceStepTargetGroup.deletedAt),
				),
			)
			.leftJoin(
				schema.workflowInstanceStepAssignment,
				and(
					eq(
						schema.workflowInstanceStepAssignment.targetGroupId,
						schema.workflowInstanceStepTargetGroup.id,
					),
					eq(schema.workflowInstanceStepAssignment.status, "pending"),
					isNull(schema.workflowInstanceStepAssignment.deletedAt),
				),
			)
			.leftJoin(
				schema.userRole,
				and(
					eq(schema.userRole.id, schema.workflowInstanceStepAssignment.userRoleId),
					isNull(schema.userRole.deletedAt),
				),
			)
			.leftJoin(
				schema.user,
				and(eq(schema.user.id, schema.userRole.userId), isNull(schema.user.deletedAt)),
			)
			.where(
				and(
					inArray(schema.workflowInstance.id, instanceIds),
					isNull(schema.workflowInstance.deletedAt),
				),
			)
			.groupBy(schema.workflowInstance.id, schema.workflowInstanceStep.id);
	},
);
