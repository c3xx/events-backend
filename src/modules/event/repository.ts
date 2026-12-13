import { and, eq, exists, gt, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
	jsonAggDistinct,
	jsonBuildObject,
	jsonBuildObjectNullable,
	makeAliases,
} from "@/db/helpers.js";
import { db, schema } from "@/db/index.js";
import { dbAction, unreachable } from "@/lib/helpers.js";

const EVENT_ASSOCIATED_FACILITIES_KEY = Symbol("event associated facilities");

export const createEvent = dbAction(
	async (data: {
		organizationId: id.Organization;
		title: string;
		typeId: id.EventType;
		categoryId: id.EventCategory;
		expectedParticipants: number;
		requestDetails: string;
		startsAt: string;
		endsAt: string;
		parentEventId: id.Event | null | undefined;
		createdBy: id.User;
	}) => {
		return await db.transaction(async (tx) => {
			const [event] = await tx
				.insert(schema.event)
				.values({
					title: data.title,
					typeId: data.typeId,
					categoryId: data.categoryId,
					expectedParticipants: data.expectedParticipants,
					requestDetails: data.requestDetails,
					status: "draft",
					startsAt: data.startsAt,
					endsAt: data.endsAt,
					parentEventId: data.parentEventId,
					createdBy: data.createdBy,
				})
				.returning({
					id: schema.event.id,
				});
			if (event == null) unreachable();

			const [organizer] = await tx
				.insert(schema.eventOrganizer)
				.values({
					eventId: event.id,
					organizationId: data.organizationId,
					role: "host",
				})
				.returning({ id: schema.eventOrganizer.id });
			if (organizer == null) unreachable();

			return event;
		});
	},
);

export const findEvents = dbAction(
	async (filter: {
		organizationIds: id.Organization[];
		status?: EventStatus[] | undefined;
		typeId?: id.EventType | undefined;
	}) => {
		const parentEvent = alias(schema.event, "parentEvent");

		return await db
			.select({
				id: schema.event.id,
				title: schema.event.title,
				status: schema.event.status,
				createdAt: schema.event.createdAt,
				startsAt: schema.event.startsAt,
				type: {
					id: schema.eventType.id,
					name: schema.eventType.name,
				},
				category: {
					id: schema.eventCategory.id,
					name: schema.eventCategory.name,
				},
				parentEvent: {
					id: parentEvent.id,
					title: parentEvent.title,
				},
				organizers: sql<
					{
						id: number;
						role: EventOrganizerRole;
						organization: {
							id: number;
							name: string;
						};
					}[]
				>`json_agg(json_build_object('id', ${schema.eventOrganizer.id}, 'role', ${schema.eventOrganizer.role}, 'organization', json_build_object('id', ${schema.organization.id}, 'name', ${schema.organization.name})))`,
			})
			.from(schema.event)
			.innerJoin(schema.eventCategory, eq(schema.event.categoryId, schema.eventCategory.id))
			.innerJoin(schema.eventType, eq(schema.event.typeId, schema.eventType.id))
			.leftJoin(parentEvent, eq(schema.event.parentEventId, parentEvent.id))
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
			.where(
				and(
					inArray(
						schema.organization.id,
						filter.organizationIds,
						// db
						// 	.selectDistinct({ id: schema.organization.id })
						// 	.from(schema.userRole)
						// 	.innerJoin(
						// 		schema.managedEntity,
						// 		and(
						// 			eq(schema.managedEntity.id, schema.userRole.managedEntityId),
						// 			eq(schema.managedEntity.managedEntityType, "organization"),
						// 		),
						// 	)
						// 	.innerJoin(
						// 		schema.organization,
						// 		eq(schema.organization.id, schema.managedEntity.refId),
						// 	)
						// 	.where(eq(schema.userRole.userId, 7)),
					),

					filter.status != null ? inArray(schema.event.status, filter.status) : undefined,
					filter.typeId != null ? eq(schema.event.typeId, filter.typeId) : undefined,

					isNull(schema.event.deletedAt),
				),
			)
			.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id, parentEvent.id)
			.orderBy(schema.event.startsAt);
	},
);

export const findEventById = dbAction(async (eventId: id.Event) => {
	const parentEvent = alias(schema.event, "parent_event");

	const [eventDetails] = await db
		.select({
			id: schema.event.id,
			title: schema.event.title,
			expectedParticipants: schema.event.expectedParticipants,
			requestDetails: schema.event.requestDetails,
			status: schema.event.status,
			createdAt: schema.event.createdAt,
			startsAt: schema.event.startsAt,
			endsAt: schema.event.endsAt,

			type: jsonBuildObject({
				id: schema.eventType.id,
				name: schema.eventType.name,
				collaborationPolicy: schema.eventType.collaborationPolicy,
				venuePolicy: schema.eventType.venuePolicy,
				parentable: sql<boolean>`${exists(
					db
						.select({ value: sql`1` })
						.from(schema.eventTypeAllowedParent)
						.where(eq(schema.eventTypeAllowedParent.parentTypeId, schema.eventType.id)),
				)}`,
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
			),
			venueAllotments: jsonAggDistinct(
				jsonBuildObject({
					id: schema.venueAllotment.id,
					startsAt: schema.venueAllotment.startsAt,
					endsAt: schema.venueAllotment.endsAt,
					venue: jsonBuildObject({
						id: schema.venue.id,
						name: schema.venue.name,
					}),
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
						isAvailable: schema.facility.isAvailable,
					}),
				}),
				schema.eventFacility.id,
			),
		})
		.from(schema.event)
		.innerJoin(
			schema.eventType,
			and(eq(schema.event.typeId, schema.eventType.id), isNull(schema.eventType.deletedAt)),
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
			and(eq(schema.event.parentEventId, parentEvent.id), isNull(parentEvent.deletedAt)),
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
		.leftJoin(
			schema.venueAllotment,
			and(
				eq(schema.venueAllotment.eventId, schema.event.id),
				isNull(schema.venueAllotment.deletedAt),
			),
		)
		.leftJoin(
			schema.venue,
			and(eq(schema.venueAllotment.venueId, schema.venue.id), isNull(schema.venue.deletedAt)),
		)
		.leftJoin(
			schema.eventFacility,
			and(
				eq(schema.eventFacility.eventId, schema.event.id),
				isNull(schema.eventFacility.deletedAt),
			),
		)
		.leftJoin(
			schema.facility,
			and(
				eq(schema.facility.id, schema.eventFacility.facilityId),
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
		.where(and(eq(schema.event.id, eventId), isNull(schema.event.deletedAt)))
		.limit(1)
		.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id, parentEvent.id);

	if (eventDetails == null) return eventDetails;

	const { facilityAssignments, ...event } = eventDetails;

	const grouped = facilityAssignments.reduce(
		(grouped, facilityAssignment) => {
			const key = facilityAssignment.venueAllotmentId ?? EVENT_ASSOCIATED_FACILITIES_KEY;
			grouped[key] ??= [];
			grouped[key].push(facilityAssignment);
			return grouped;
		},
		{} as Record<
			id.VenueAllotment | symbol,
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
					isAvailable: boolean;
				};
			}[]
		>,
	);

	return {
		...event,
		venueAllotments: eventDetails.venueAllotments.map((venueAllotment) => ({
			...venueAllotment,
			facilities: grouped[venueAllotment.id] ?? [],
		})),
		facilities: grouped[EVENT_ASSOCIATED_FACILITIES_KEY] ?? [],
	};
});

export const findEventOrganizerOrgIds = dbAction(async (eventId: id.Event) => {
	const rows = await db
		.select({ organizationId: schema.eventOrganizer.organizationId })
		.from(schema.eventOrganizer)
		.where(
			and(eq(schema.eventOrganizer.eventId, eventId), isNull(schema.eventOrganizer.deletedAt)),
		);
	return rows.map((r) => r.organizationId);
});

export const updateEvent = dbAction(
	async (data: {
		id: id.Event;
		title?: string | undefined;
		typeId?: id.EventType | undefined;
		categoryId?: id.EventCategory | undefined;
		expectedParticipants?: number | undefined;
		requestDetails?: string | undefined;
		parentEventId?: id.Event | null | undefined;
		startsAt?: string | undefined;
		endsAt?: string | undefined;
	}) => {
		const [updated] = await db
			.update(schema.event)
			.set({
				title: data.title,
				typeId: data.typeId,
				categoryId: data.categoryId,
				expectedParticipants: data.expectedParticipants,
				requestDetails: data.requestDetails,
				parentEventId: data.parentEventId,
				startsAt: data.startsAt,
				endsAt: data.endsAt,
			})
			.where(
				and(
					eq(schema.event.id, data.id),
					eq(schema.event.status, "draft"),
					isNull(schema.event.deletedAt),
				),
			)
			.returning({ id: schema.event.id });

		if (updated == null) unreachable();

		return updated;
	},
);

export const findParentableEvents = dbAction(
	async (data: { typeId: id.EventType; organizationId: id.Organization }) => {
		return await db
			.select({ id: schema.event.id, title: schema.event.title })
			.from(schema.event)
			.innerJoin(
				schema.eventOrganizer,
				and(
					eq(schema.event.id, schema.eventOrganizer.eventId),
					eq(schema.eventOrganizer.organizationId, data.organizationId),
					inArray(schema.eventOrganizer.role, ["host", "co_host"]),
					isNull(schema.eventOrganizer.deletedAt),
				),
			)
			.innerJoin(
				schema.eventTypeAllowedParent,
				and(
					eq(schema.eventTypeAllowedParent.parentTypeId, schema.event.typeId),
					eq(schema.eventTypeAllowedParent.childTypeId, data.typeId),
				),
			)
			.where(
				and(
					eq(schema.event.status, "approved"),
					gt(schema.event.endsAt, sql`now()`),
					isNull(schema.event.deletedAt),
				),
			);
	},
);

// export const getOrganizationEvents = dbAction(async (organizationId: number) => {
// 	return await db
// 		.select({
// 			id: schema.event.id,
// 			eventTitle: schema.event.eventTitle,
// 			eventType: schema.eventType.name,
// 			status: schema.event.status,
// 			parentEventId: schema.event.parentEventId,
// 			parentEventTitle: parentEvent.eventTitle,
// 			startsAt: schema.event.startsAt,
// 		})
// 		.from(schema.eventOrganizer)
// 		.innerJoin(schema.event, eq(schema.eventOrganizer.eventId, schema.event.id))
// 		.innerJoin(schema.eventType, eq(schema.event.eventTypeId, schema.eventType.id))
// 		.leftJoin(parentEvent, eq(schema.event.parentEventId, parentEvent.id))
// 		.where(eq(schema.eventOrganizer.organizationId, organizationId))
// 		.orderBy(schema.event.startsAt);
// });

export const discardDraftEvent = dbAction(async (eventId: id.Event) => {
	await db.transaction(async (tx) => {
		await tx
			.update(schema.event)
			.set({ deletedAt: sql`now()` })
			.where(and(eq(schema.event.id, eventId), isNull(schema.event.deletedAt)));

		await tx
			.update(schema.eventOrganizer)
			.set({ deletedAt: sql`now()` })
			.where(
				and(eq(schema.eventOrganizer.eventId, eventId), isNull(schema.eventOrganizer.deletedAt)),
			);

		await tx
			.update(schema.venueAllotment)
			.set({ deletedAt: sql`now()` })
			.where(
				and(eq(schema.venueAllotment.eventId, eventId), isNull(schema.venueAllotment.deletedAt)),
			);

		await tx
			.update(schema.eventOrganizerInvitation)
			.set({ deletedAt: sql`now()` })
			.where(
				and(
					eq(schema.eventOrganizerInvitation.eventId, eventId),
					isNull(schema.eventOrganizerInvitation.deletedAt),
				),
			);
	});
});

export const cancelApprovedEvent = dbAction(async (eventId: id.Event) => {
	const [updated] = await db
		.update(schema.event)
		.set({ status: "cancelled" })
		.where(
			and(
				eq(schema.event.id, eventId),
				eq(schema.event.status, "approved"),
				isNull(schema.event.deletedAt),
			),
		)
		.returning({ id: schema.event.id });
	return updated;
});

const venueCandidatesAliases = makeAliases({
	ownerOrganization: schema.organization,
	ownerOrganizationType: schema.organizationType,
	holderManagedEntity: schema.managedEntity,
	subjectManagedEntity: schema.managedEntity,
});

export const findVenueCandidates = dbAction(
	async (data: { organizationIds: id.Organization[] }) => {
		if (data.organizationIds.length === 0) return [];

		const aliases = venueCandidatesAliases;

		const venueCandidates = await db
			.selectDistinctOn([schema.venue.id], {
				id: schema.venue.id,
				name: schema.venue.name,
				type: jsonBuildObject({
					id: schema.venueType.id,
					name: schema.venueType.name,
				}),
				accessLevel: schema.venue.accessLevel,
				maxCapacity: schema.venue.maxCapacity,
				isAvailable: schema.venue.isAvailable,
				unavailabilityReason: schema.venue.unavailabilityReason,
				ownerOrganization: jsonBuildObjectNullable(
					{
						id: aliases.ownerOrganization.id,
						name: aliases.ownerOrganization.name,
						type: jsonBuildObject({
							id: aliases.ownerOrganizationType.id,
							name: aliases.ownerOrganizationType.name,
						}),
						isActive: aliases.ownerOrganization.isActive,
					},
					aliases.ownerOrganizationType.id,
				),
				isActive: schema.venue.isActive,
			})
			.from(schema.managedEntityAuthority)
			.innerJoin(
				aliases.subjectManagedEntity,
				and(
					eq(aliases.subjectManagedEntity.id, schema.managedEntityAuthority.subjectId),
					eq(aliases.subjectManagedEntity.managedEntityType, "venue"),
					isNull(aliases.subjectManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				aliases.holderManagedEntity,
				and(
					eq(aliases.holderManagedEntity.id, schema.managedEntityAuthority.holderId),
					eq(aliases.holderManagedEntity.managedEntityType, "organization"),
					isNull(aliases.holderManagedEntity.deletedAt),
				),
			)
			.innerJoin(
				schema.venue,
				and(
					eq(aliases.subjectManagedEntity.managedEntityType, "venue"),
					eq(aliases.subjectManagedEntity.refId, schema.venue.id),
					isNull(schema.venue.deletedAt),
				),
			)
			.innerJoin(
				schema.venueType,
				and(eq(schema.venueType.id, schema.venue.venueTypeId), isNull(schema.venueType.deletedAt)),
			)
			.leftJoin(
				aliases.ownerOrganization,
				and(
					eq(aliases.ownerOrganization.id, schema.venue.organizationId),
					isNull(aliases.ownerOrganization.deletedAt),
				),
			)
			.leftJoin(
				aliases.ownerOrganizationType,
				and(
					eq(aliases.ownerOrganization.organizationTypeId, aliases.ownerOrganizationType.id),
					isNull(aliases.ownerOrganizationType.deletedAt),
				),
			)
			.where(
				and(
					isNull(schema.managedEntityAuthority.deletedAt), // find all non-deleted...
					// eq(aliases.subjectManagedEntity.managedEntityType, "venue"), // ...venue access definitions...
					//
					// eq(aliases.holderManagedEntity.managedEntityType, "organization"), // ...owned by organizations...
					inArray(aliases.holderManagedEntity.refId, data.organizationIds), // ...in the list (any)...

					exists(
						// ...with permission to...
						db
							.select({ id: schema.managedEntityAuthorityPermission.id })
							.from(schema.managedEntityAuthorityPermission)
							.innerJoin(
								schema.permission,
								eq(schema.permission.id, schema.managedEntityAuthorityPermission.permissionId),
							)
							.where(
								and(
									eq(
										schema.managedEntityAuthorityPermission.authorityId,
										schema.managedEntityAuthority.id,
									),
									eq(schema.permission.code, "venue:request" satisfies AuthorityPermissionCode), // ...request the venue...
								),
							),
					),
				),
			);

		return venueCandidates;
	},
);

export const findChildEvents = dbAction(async (parentEventId: id.Event) => {
	return await db
		.select({
			id: schema.event.id,
			title: schema.event.title,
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
			organizers: jsonAggDistinct(
				jsonBuildObject({
					id: schema.organization.id,
					name: schema.organization.name,
				}),
			),
			venueAllotments: jsonAggDistinct(
				jsonBuildObject({
					id: schema.venueAllotment.id,
					venue: jsonBuildObject({
						id: schema.venue.id,
						name: schema.venue.name,
					}),
				}),
			),
		})
		.from(schema.event)
		.innerJoin(
			schema.eventType,
			and(eq(schema.event.typeId, schema.eventType.id), isNull(schema.eventType.deletedAt)),
		)
		.innerJoin(
			schema.eventCategory,
			and(
				eq(schema.event.categoryId, schema.eventCategory.id),
				isNull(schema.eventCategory.deletedAt),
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
		.innerJoin(schema.venueAllotment, eq(schema.venueAllotment.eventId, schema.event.id))
		.innerJoin(schema.venue, eq(schema.venue.id, schema.venueAllotment.venueId))
		.where(and(eq(schema.event.parentEventId, parentEventId), isNull(schema.event.deletedAt)))

		.orderBy(schema.event.startsAt)
		.groupBy(schema.event.id, schema.eventType.id, schema.eventCategory.id);
});
