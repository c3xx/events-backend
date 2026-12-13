import { EventIdSchema } from "@/lib/common-schema.js";
import { ForbiddenError, NotFoundError } from "@/lib/errors.js";
import { getAuthenticatedUser, scopedParamHandler } from "@/lib/helpers.js";
import * as eventRepository from "@/modules/event/repository.js";
import * as permissionRepository from "@/modules/permission/repository.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import { hasPermissionInManagedEntity } from "../permission/repository.js";

export type EventScope = {
	event: {
		id: id.Event;
		title: string;
		expectedParticipants: number;
		requestDetails: string;
		status: EventStatus;
		createdAt: string;
		startsAt: string;
		endsAt: string;
		type: {
			id: id.EventType;
			name: string;
			collaborationPolicy: EventTypeCollaborationPolicy;
			venuePolicy: EventTypeVenuePolicy;
			parentable: boolean;
		};
		category: {
			id: id.EventCategory;
			name: string;
		};
		parentEvent: {
			id: id.Event;
			title: string;
		} | null;
		organizers: {
			id: id.EventOrganizer;
			organization: {
				id: id.Organization;
				name: string;
			};
			role: EventOrganizerRole;
		}[];
		venueAllotments: {
			id: id.VenueAllotment;
			startsAt: string;
			endsAt: string;
			venue: {
				id: id.Venue;
				name: string;
			};
			facilities: {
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
			}[];
		}[];
		facilities: {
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
		}[];
	};
};

export const eventIdParamHandler = scopedParamHandler<EventScope, id.Event>(
	EventIdSchema(),
	async (_req, res, _next, eventId) => {
		const user = getAuthenticatedUser(_req);
		const event = await eventRepository.findEventById(eventId);
		if (event == null) throw new NotFoundError("Could not find the event");

		const hasDirectPermission = await hasPermissionInManagedEntity(
			user,
			"organization",
			event.organizers.map((org) => org.organization.id),
			"event:view_own",
		);
		if (!hasDirectPermission) {
			const err = new ForbiddenError("You don't have permission to view this event");

			const host = event.organizers.find((organizer) => organizer.role === "host");
			if (host == null) throw err;

			// no direct permission, but what are the authority holders of this host organization, with permission to view these events?
			const authorityHoldingOrganizations = await authorityRepository.findAllAuthorityHolders(
				{
					subjectType: "organization",
					subjectRefId: host.organization.id,
				},
				{
					holderScopes: [{ type: "organization" }],
					withPermissions: ["event:view"],
				},
			);
			if (authorityHoldingOrganizations.length === 0) throw err;

			// and is, auth user, a member of any of these authority holding organizations with the permission to view this event?
			const canExerciseAuthority = await permissionRepository.hasPermissionInManagedEntity(
				user,
				"organization",
				authorityHoldingOrganizations.map(({ scope }) => scope.id),
				"authority_organization:view_organization_events",
			);
			if (!canExerciseAuthority) throw err;
		}

		res.locals.event = event;
	},
);
