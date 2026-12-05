import { and, asc, desc, eq, exists, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { jsonAggDistinct, jsonBuildObject, jsonBuildObjectNullable } from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction } from "@/lib/helpers.js";

type Visibility = {
	organizationIds: id.Organization[];
	authorityHostOrganizationIds: id.Organization[];
};

const organizerExists = (organizationIds: id.Organization[], hostOnly: boolean) =>
	exists(
		db
			.select({ val: sql`1` })
			.from(schema.eventOrganizer)
			.where(
				and(
					eq(schema.eventOrganizer.eventId, schema.event.id),
					inArray(schema.eventOrganizer.organizationId, organizationIds),
					hostOnly ? eq(schema.eventOrganizer.role, "host") : undefined,
					isNull(schema.eventOrganizer.deletedAt),
				),
			),
	);

const isVisibleTo = (visibility: Visibility) => {
	const conditions = [
		visibility.organizationIds.length > 0
			? organizerExists(visibility.organizationIds, false)
			: undefined,
		visibility.authorityHostOrganizationIds.length > 0
			? organizerExists(visibility.authorityHostOrganizationIds, true)
			: undefined,
	].filter((condition) => condition != null);

	if (conditions.length === 0) return sql`false`;
	return or(...conditions);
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

export const findUpcomingEvents = dbAction(async (data: { limit: number }) => {
	const parentEvent = alias(schema.event, "parent_event");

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
			),
		)
		.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id, parentEvent.id)
		.orderBy(asc(schema.event.startsAt))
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
		.orderBy(desc(schema.event.endsAt));
});

export const findEventApprovalStatuses = dbAction(async (data: Visibility) => {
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
		// only the latest workflow instance of the event matters
		.innerJoin(
			schema.workflowInstance,
			and(
				eq(
					schema.workflowInstance.id,
					sql`(select wi.id from workflow_instance wi where wi.event_id = ${schema.event.id} and wi.deleted_at is null order by wi.created_at desc, wi.id desc limit 1)`,
				),
			),
		)
		.where(
			and(
				isNull(schema.event.deletedAt),
				isVisibleTo(data),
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
		.orderBy(desc(schema.event.createdAt), desc(schema.event.id));
});
