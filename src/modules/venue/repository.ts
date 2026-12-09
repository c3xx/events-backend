import { and, eq, exists, gt, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
	jsonAggDistinct,
	jsonBuildObject,
	jsonBuildObjectNullable,
} from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction, unreachable } from "@/lib/helpers.js";

export const createVenue = dbAction(
	async (data: {
		name: string;
		venueTypeId: id.VenueType;
		maxCapacity: number;
		accessLevel: VenueAccessLevel;
		isAvailable: boolean;
		organizationId?: id.Organization | null | undefined;
		unavailabilityReason?: string | undefined;
	}) => {
		const [inserted] = await db
			.insert(schema.venue)
			.values({
				name: data.name,
				venueTypeId: data.venueTypeId,
				organizationId: data.organizationId,
				accessLevel: data.accessLevel,
				isAvailable: data.isAvailable,
				unavailabilityReason: data.unavailabilityReason,
				maxCapacity: data.maxCapacity,
			})
			.returning({ id: schema.venue.id });

		if (inserted == null) unreachable();

		return inserted;
	},
);

export const getVenues = dbAction(async () => {
	return await db.query.venue.findMany({
		where: isNull(schema.venue.deletedAt),
		columns: {
			id: true,
			name: true,
			accessLevel: true,
			isAvailable: true,
			unavailabilityReason: true,
			maxCapacity: true,
			organizationId: true,
			venueTypeId: true,
			isActive: true,
		},
	});
});

export const findVenueById = dbAction(async (venueId: id.Venue) => {
	const [venue] = await db
		.select({
			id: schema.venue.id,
			name: schema.venue.name,
			type: jsonBuildObject({
				id: schema.venueType.id,
				name: schema.venueType.name,
			}),
			venueTypeId: schema.venue.venueTypeId,
			maxCapacity: schema.venue.maxCapacity,
			accessLevel: schema.venue.accessLevel,
			isAvailable: schema.venue.isAvailable,
			unavailabilityReason: schema.venue.unavailabilityReason,
			isActive: schema.venue.isActive,
			createdAt: schema.venue.createdAt,
			organization: jsonBuildObjectNullable(
				{
					id: schema.organization.id,
					name: schema.organization.name,
				},
				schema.venue.organizationId,
			),
			facilities: jsonAggDistinct(
				jsonBuildObject(
					{
						id: schema.facility.id,
						name: schema.facility.name,
						type: jsonBuildObject({
							id: schema.facilityType.id,
							name: schema.facilityType.name,
						}),
						isAvailable: schema.facility.isAvailable,
					},
					// schema.facility.id,
				),
				schema.facility.id,
			),
			managedEntity: jsonBuildObject({
				id: schema.managedEntity.id,
			}),
		})
		.from(schema.venue)
		.innerJoin(
			schema.managedEntity,
			and(
				eq(schema.managedEntity.managedEntityType, "venue"),
				eq(schema.managedEntity.refId, schema.venue.id),
				isNull(schema.managedEntity.deletedAt),
			),
		)
		.innerJoin(
			schema.venueType,
			and(
				eq(schema.venue.venueTypeId, schema.venueType.id),
				isNull(schema.venueType.deletedAt),
			),
		)
		.leftJoin(
			schema.organization,
			and(
				eq(schema.venue.organizationId, schema.organization.id),
				isNull(schema.organization.deletedAt),
			),
		)
		.leftJoin(
			schema.facilityProvider,
			and(
				eq(schema.venue.id, schema.facilityProvider.providerEntityRefId),
				eq(schema.facilityProvider.providerEntityType, "venue"),
				isNull(schema.facilityProvider.deletedAt),
			),
		)
		.leftJoin(
			schema.facility,
			and(
				eq(schema.facilityProvider.facilityId, schema.facility.id),
				isNull(schema.facility.deletedAt),
			),
		)
		.leftJoin(
			schema.facilityType,
			and(
				eq(schema.facility.typeId, schema.facilityType.id),
				isNull(schema.facilityType.deletedAt),
			),
		)
		.where(and(eq(schema.venue.id, venueId), isNull(schema.venue.deletedAt)))
		.groupBy(
			schema.venue.id,
			schema.venueType.id,
			schema.organization.id,
			schema.managedEntity.id,
		)
		.limit(1);

	return venue;
});

export const findVenueManagedEntity = dbAction(async (venueId: id.Venue) => {
	const [relatedManagedEntity] = await db
		.select({ id: schema.managedEntity.id })
		.from(schema.managedEntity)
		.where(
			and(
				eq(schema.managedEntity.managedEntityType, "venue"),
				eq(schema.managedEntity.refId, venueId),
				isNull(schema.managedEntity.deletedAt),
			),
		)
		.limit(1);

	return relatedManagedEntity;
});

export const findVenueAllottedEvents = dbAction(
	async (data: { venueId: id.Venue; filter: "all" | "upcoming" }) => {
		const parentEvent = alias(schema.event, "parent_event");

		const events = await db
			.select({
				id: schema.event.id,
				title: schema.event.title,
				expectedParticipants: schema.event.expectedParticipants,
				status: schema.event.status,
				startsAt: schema.event.startsAt,
				endsAt: schema.event.endsAt,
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
						id: schema.eventOrganizer.id,
						role: schema.eventOrganizer.role,
						organization: jsonBuildObject({
							id: schema.organization.id,
							name: schema.organization.name,
						}),
					}),
					schema.eventOrganizer.id,
				),
				venueAllotments: jsonAggDistinct(
					jsonBuildObject({
						id: schema.venueAllotment.id,
						startsAt: schema.venueAllotment.startsAt,
						endsAt: schema.venueAllotment.endsAt,
					}),
					schema.venueAllotment.id,
				),
				facilityAssignments: jsonAggDistinct(
					jsonBuildObject({
						id: schema.eventFacility.id,
						venueAllotmentId: schema.eventFacility.venueAllotmentId,
						facility: jsonBuildObject({
							id: schema.facility.id,
							name: schema.facility.name,
							type: jsonBuildObject({
								id: schema.facilityType.id,
								name: schema.facilityType.name,
							}),
						}),
					}),
					schema.eventFacility.id,
				),
			})
			.from(schema.event)
			.innerJoin(
				schema.eventType,
				and(
					eq(schema.event.typeId, schema.eventType.id),
					isNull(schema.eventType.deletedAt),
				),
			)
			.innerJoin(
				schema.eventCategory,
				and(
					eq(schema.event.categoryId, schema.eventCategory.id),
					isNull(schema.eventCategory.deletedAt),
				),
			)
			.leftJoin(
				parentEvent,
				and(
					eq(schema.event.parentEventId, parentEvent.id),
					isNull(parentEvent.deletedAt),
				),
			)
			.innerJoin(
				schema.eventOrganizer,
				and(
					eq(schema.event.id, schema.eventOrganizer.eventId),
					isNull(schema.eventOrganizer.deletedAt),
				),
			)
			.innerJoin(
				schema.organization,
				and(
					eq(schema.eventOrganizer.organizationId, schema.organization.id),
					isNull(schema.organization.deletedAt),
				),
			)
			.innerJoin(
				schema.venueAllotment,
				and(
					eq(schema.venueAllotment.eventId, schema.event.id),
					isNull(schema.venueAllotment.deletedAt),
				),
			)
			.innerJoin(
				schema.venue,
				and(
					eq(schema.venueAllotment.venueId, schema.venue.id),
					isNull(schema.venue.deletedAt),
				),
			)
			.leftJoin(
				schema.eventFacility,
				and(
					eq(schema.eventFacility.eventId, schema.event.id),
					eq(schema.eventFacility.venueAllotmentId, schema.venueAllotment.id),
					isNull(schema.eventFacility.deletedAt),
				),
			)
			.leftJoin(
				schema.facility,
				and(
					eq(schema.eventFacility.facilityId, schema.facility.id),
					isNull(schema.facility.deletedAt),
				),
			)
			.leftJoin(
				schema.facilityType,
				and(
					eq(schema.facilityType.id, schema.facility.typeId),
					isNull(schema.facilityType.deletedAt),
				),
			)
			.where(
				and(
					exists(
						db
							.select({ val: sql`1` })
							.from(schema.venueAllotment)
							.where(
								and(
									eq(schema.venueAllotment.eventId, schema.event.id),
									eq(schema.venueAllotment.venueId, data.venueId),
									data.filter === "upcoming"
										? gt(schema.venueAllotment.endsAt, sql`now()`)
										: undefined,
									isNull(schema.venueAllotment.deletedAt),
								),
							),
					),
					isNull(schema.event.deletedAt),
				),
			)
			.groupBy(
				schema.event.id,
				schema.eventType.id,
				schema.eventCategory.id,
				parentEvent.id,
			)
			.orderBy(schema.event.startsAt);

		return events.map(({ facilityAssignments, ...event }) => {
			const grouped = new Map<
				id.VenueAllotment,
				{
					id: id.EventFacility;
					venueAllotmentId: id.VenueAllotment | null;
					facility: {
						id: id.Facility;
						name: string;
						type: {
							id: id.FacilityType;
							name: string;
						};
					};
				}[]
			>();

			for (const assignment of facilityAssignments) {
				if (assignment.venueAllotmentId == null) continue;
				const existing = grouped.get(assignment.venueAllotmentId);
				if (existing) {
					existing.push(assignment);
				} else {
					grouped.set(assignment.venueAllotmentId, [assignment]);
				}
			}

			return {
				...event,
				venueAllotments: event.venueAllotments.map((venueAllotment) => ({
					...venueAllotment,
					facilities: grouped.get(venueAllotment.id) ?? [],
				})),
			};
		});
	},
);
