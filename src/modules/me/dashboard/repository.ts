import { and, asc, eq, exists, gt, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { jsonAggDistinct, jsonBuildObject, jsonBuildObjectNullable } from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction } from "@/lib/helpers.js";
import { latestWorkflowInstanceIdOf } from "@/modules/event/workflow-instance/repository.js";
import { hasAssignmentInLatestWorkflow } from "@/modules/me/approval-assignments/repository.js";
import type { UpcomingEventMatchedScope, UpcomingEventScope } from "./schema.js";

export type Visibility = {
	organizationIds: id.Organization[];
	authoritySubjectOrganizationIds: id.Organization[];
};

const organizerExists = (organizationIds: id.Organization[]) =>
	exists(
		db
			.select({ val: sql`1` })
			.from(schema.eventOrganizer)
			.where(
				and(
					eq(schema.eventOrganizer.eventId, schema.event.id),
					inArray(schema.eventOrganizer.organizationId, organizationIds),
					isNull(schema.eventOrganizer.deletedAt),
				),
			),
	);

export const hasApprovalAssignments = dbAction(async (userId: id.User) => {
	const [row] = await db
		.select({ val: sql`1` })
		.from(schema.event)
		.where(and(isNull(schema.event.deletedAt), hasAssignmentInLatestWorkflow(userId)))
		.limit(1);
	return row != null;
});

const isVisibleTo = (visibility: Visibility) => {
	const organizationIds = [
		...new Set([...visibility.organizationIds, ...visibility.authoritySubjectOrganizationIds]),
	];
	if (organizationIds.length === 0) return sql`false`;
	return organizerExists(organizationIds);
};

export const countApprovedEvents = dbAction(async (data: Visibility) => {
	const [row] = await db
		.select({ count: sql<number>`count(*)::integer` })
		.from(schema.event)
		.where(
			and(eq(schema.event.status, "approved"), isNull(schema.event.deletedAt), isVisibleTo(data)),
		);
	return row?.count ?? 0;
});

type UpcomingEventsInput = {
	userId: id.User;
	visibility: Visibility;
	scopes: UpcomingEventScope[];
	filters: {
		typeId?: id.EventType | undefined;
		categoryId?: id.EventCategory | undefined;
		organizationId?: id.Organization | undefined;
	};
	limit: number;
};

export const findUpcomingEvents = dbAction(async (data: UpcomingEventsInput) => {
	const parentEvent = alias(schema.event, "parent_event");

	const scopePredicates: Record<UpcomingEventMatchedScope, SQL | null> = {
		own:
			data.visibility.organizationIds.length > 0
				? organizerExists(data.visibility.organizationIds)
				: null,
		authority:
			data.visibility.authoritySubjectOrganizationIds.length > 0
				? organizerExists(data.visibility.authoritySubjectOrganizationIds)
				: null,
		approval: hasAssignmentInLatestWorkflow(data.userId),
	};

	let scopeCondition: SQL | undefined;
	if (!data.scopes.includes("all")) {
		const selected = data.scopes
			.filter((scope): scope is UpcomingEventMatchedScope => scope !== "all")
			.map((scope) => scopePredicates[scope])
			.filter((predicate): predicate is SQL => predicate != null);

		if (selected.length === 0) return [];
		scopeCondition = or(...selected);
	}

	const matchedScopes = sql<UpcomingEventMatchedScope[]>`to_jsonb(array_remove(array[${
		scopePredicates.own ? sql`case when ${scopePredicates.own} then 'own' end` : sql`null`
	}, ${
		scopePredicates.authority
			? sql`case when ${scopePredicates.authority} then 'authority' end`
			: sql`null`
	}, ${
		scopePredicates.approval
			? sql`case when ${scopePredicates.approval} then 'approval' end`
			: sql`null`
	}]::text[], null))`;

	return await db
		.select({
			id: schema.event.id,
			title: schema.event.title,
			parentEvent: jsonBuildObjectNullable(
				{
					id: parentEvent.id,
					title: parentEvent.title,
				},
				parentEvent.id,
			),
			type: jsonBuildObject({
				id: schema.eventType.id,
				name: schema.eventType.name,
			}),
			category: jsonBuildObject({
				id: schema.eventCategory.id,
				name: schema.eventCategory.name,
			}),
			startsAt: schema.event.startsAt,
			endsAt: schema.event.endsAt,
			organizers: jsonAggDistinct(
				jsonBuildObject({
					id: schema.organization.id,
					name: schema.organization.name,
				}),
			),

			venueAllotments: jsonAggDistinct(
				jsonBuildObjectNullable(
					{
						id: schema.venueAllotment.id,
						venue: jsonBuildObject({
							id: schema.venue.id,
							name: schema.venue.name,
						}),
					},
					schema.venue.id,
				),
				schema.venue.id,
			),
			matchedScopes,
		})
		.from(schema.event)
		.innerJoin(schema.eventType, eq(schema.event.typeId, schema.eventType.id))

		.innerJoin(schema.eventCategory, eq(schema.event.categoryId, schema.eventCategory.id))
		.leftJoin(
			parentEvent,
			and(eq(schema.event.parentEventId, parentEvent.id), isNull(parentEvent.deletedAt)),
		)
		.innerJoin(
			schema.eventOrganizer,
			and(
				eq(schema.eventOrganizer.eventId, schema.event.id),
				isNull(schema.eventOrganizer.deletedAt),
			),
		)
		.innerJoin(
			schema.organization,
			and(
				eq(schema.organization.id, schema.eventOrganizer.organizationId),
				isNull(schema.organization.deletedAt),
			),
		)
		.leftJoin(
			schema.venueAllotment,
			and(
				eq(schema.venueAllotment.eventId, schema.event.id),
				isNull(schema.venueAllotment.deletedAt),
			),
		)
		.leftJoin(
			schema.venue,
			and(eq(schema.venue.id, schema.venueAllotment.venueId), isNull(schema.venue.deletedAt)),
		)
		.where(
			and(
				eq(schema.event.status, "approved"),
				gt(schema.event.startsAt, sql`now()`),
				isNull(schema.event.deletedAt),
				scopeCondition,
				data.filters.typeId != null ? eq(schema.event.typeId, data.filters.typeId) : undefined,
				data.filters.categoryId != null
					? eq(schema.event.categoryId, data.filters.categoryId)
					: undefined,
				data.filters.organizationId != null
					? organizerExists([data.filters.organizationId])
					: undefined,
			),
		)
		.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id, parentEvent.id)
		.orderBy(asc(schema.event.startsAt), asc(schema.event.id))
		.limit(data.limit);
});

export const findPendingReports = dbAction(async (data: Visibility) => {
	return await db
		.select({
			id: schema.event.id,
			title: schema.event.title,
			type: jsonBuildObject({
				id: schema.eventType.id,
				name: schema.eventType.name,
			}),
			category: jsonBuildObject({
				id: schema.eventCategory.id,
				name: schema.eventCategory.name,
			}),
			organizers: jsonAggDistinct(
				jsonBuildObject({
					id: schema.organization.id,
					name: schema.organization.name,
				}),
			),
			completed_at: schema.event.endsAt,
		})
		.from(schema.event)
		.innerJoin(schema.eventType, eq(schema.event.typeId, schema.eventType.id))
		.innerJoin(schema.eventCategory, eq(schema.event.categoryId, schema.eventCategory.id))
		.innerJoin(
			schema.eventOrganizer,
			and(
				eq(schema.eventOrganizer.eventId, schema.event.id),
				isNull(schema.eventOrganizer.deletedAt),
			),
		)
		.innerJoin(
			schema.organization,
			and(
				eq(schema.organization.id, schema.eventOrganizer.organizationId),
				isNull(schema.organization.deletedAt),
			),
		)
		.leftJoin(
			schema.eventReport,
			and(eq(schema.eventReport.eventId, schema.event.id), isNull(schema.eventReport.deletedAt)),
		)
		.where(
			and(
				eq(schema.event.status, "approved"),
				lt(schema.event.endsAt, sql`now()`),
				isNull(schema.eventReport.id),
				isNull(schema.event.deletedAt),
				isVisibleTo(data),
			),
		)
		.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id)
		.orderBy(asc(schema.event.endsAt));
});

export const findEventApprovalStatuses = dbAction(
	async (data: Visibility & { userId: id.User }) => {
		const parentEvent = alias(schema.event, "parent_event");

		return await db
			.select({
				id: schema.event.id,
				title: schema.event.title,
				type: jsonBuildObject({
					id: schema.eventType.id,
					name: schema.eventType.name,
				}),
				category: jsonBuildObject({
					id: schema.eventCategory.id,
					name: schema.eventCategory.name,
				}),
				parentEvent: jsonBuildObjectNullable(
					{
						id: parentEvent.id,
						title: parentEvent.title,
					},
					parentEvent.id,
				),
				organizers: jsonAggDistinct(
					jsonBuildObject({
						id: schema.organization.id,
						name: schema.organization.name,
					}),
				),
				workflowInstanceId: schema.workflowInstance.id,
			})
			.from(schema.event)
			.innerJoin(schema.eventType, eq(schema.event.typeId, schema.eventType.id))

			.innerJoin(schema.eventCategory, eq(schema.event.categoryId, schema.eventCategory.id))
			.leftJoin(
				parentEvent,
				and(eq(schema.event.parentEventId, parentEvent.id), isNull(parentEvent.deletedAt)),
			)
			.innerJoin(
				schema.eventOrganizer,
				and(
					eq(schema.eventOrganizer.eventId, schema.event.id),
					isNull(schema.eventOrganizer.deletedAt),
				),
			)
			.innerJoin(
				schema.organization,
				and(
					eq(schema.organization.id, schema.eventOrganizer.organizationId),
					isNull(schema.organization.deletedAt),
				),
			)
			.innerJoin(
				schema.workflowInstance,
				and(eq(schema.workflowInstance.id, latestWorkflowInstanceIdOf(schema.event.id))),
			)
			.where(
				and(
					isNull(schema.event.deletedAt),
					or(isVisibleTo(data), hasAssignmentInLatestWorkflow(data.userId)),
					or(
						eq(schema.event.status, "pending"),
						and(eq(schema.event.status, "draft"), eq(schema.workflowInstance.status, "denied")),
					),
				),
			)
			.groupBy(
				schema.event.id,
				schema.eventType.id,
				schema.eventCategory.id,
				parentEvent.id,
				schema.workflowInstance.id,
			)
			.orderBy(asc(schema.event.createdAt), asc(schema.event.id));
	},
);
