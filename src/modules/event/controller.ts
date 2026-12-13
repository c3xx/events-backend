import { getAuthenticatedUser, ok } from "@/lib/helpers.js";
import * as schemas from "./schema.js";
import type { EventScope } from "./scopes.js";
import * as service from "./service.js";

export const createEvent: ApiRequestHandler<{
	id: number;
}> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const body = schemas.createEventSchema.parse(req.body);
	const result = await service.createEvent(user, body);
	return ok(res, result);
};

export const getEvents: ApiRequestHandler<
	{
		id: number;
		title: string;
		type: { id: number; name: string };
		category: { id: number; name: string };
		status: EventStatus;
		parentEvent: { id: number; title: string } | null;
		createdAt: string;
		startsAt: string;
		organizers: {
			id: number;
			organization: {
				id: number;
				name: string;
			};
			role: EventOrganizerRole;
		}[];
	}[]
> = async (req, res) => {
	const query = schemas.getEventsQuerySchema.parse(req.query);
	const user = getAuthenticatedUser(req);
	const result = await service.getEvents(user, query);
	return ok(res, result);
};

export const getEvent: ScopedApiRequestHandler<
	EventScope,
	{
		id: number;
		title: string;
		expectedParticipants: number;
		requestDetails: string;
		status: EventStatus;
		createdAt: string;
		startsAt: string;
		endsAt: string;
		type: {
			id: number;
			name: string;
			collaborationPolicy: EventTypeCollaborationPolicy;
			venuePolicy: EventTypeVenuePolicy;
			parentable: boolean;
		};
		category: { id: number; name: string };
		parentEvent: { id: number; title: string } | null;
		organizers: {
			id: number;
			organization: { id: number; name: string };
			role: EventOrganizerRole;
		}[];
		venueAllotments: {
			id: number;
			startsAt: string;
			endsAt: string;
			venue: { id: number; name: string };
			facilities: {
				id: number;
				venueAllotmentId: number | null;
				facility: {
					id: number;
					name: string;
					type: {
						id: number;
						name: string;
					};
					isAvailable: boolean;
				};
			}[];
		}[];
		facilities: {
			id: number;
			venueAllotmentId: number | null;
			facility: {
				id: number;
				name: string;
				type: {
					id: number;
					name: string;
				};
				isAvailable: boolean;
			};
		}[];
	}
> = async (_req, res) => {
	const result = await service.getEvent(res.locals.event);
	return ok(res, result);
};

export const updateEvent: ScopedApiRequestHandler<
	EventScope,
	{
		id: number;
	}
> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const body = schemas.updateEventSchema.parse(req.body);
	const result = await service.updateEvent(user, res.locals.event, body);
	return ok(res, result);
};

export const submitEvent: ScopedApiRequestHandler<
	EventScope,
	{
		id: number;
	}
> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const result = await service.submitEvent(user, res.locals.event);
	return ok(res, result);
};

export const getParentableEvents: ApiRequestHandler<
	{
		id: number;
		title: string;
	}[]
> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const query = schemas.getParentableEventsSchema.parse(req.query);
	const result = await service.getParentableEvents(user, query);
	return ok(res, result);
};

export const getVenueCandidates: ScopedApiRequestHandler<
	EventScope,
	{
		id: number;
		name: string;
		type: {
			id: number;
			name: string;
		};
		accessLevel: VenueAccessLevel;
		maxCapacity: number;
		isAvailable: boolean;
		unavailabilityReason: string | null;
		ownerOrganization: {
			id: number;
			name: string;
			type: {
				id: number;
				name: string;
			};
			isActive: boolean;
		} | null;
		isActive: boolean;
	}[]
> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	// todo: take time as input query and use it to filter the available venues.
	const result = await service.getVenueCandidates(user, res.locals.event);
	return ok(res, result);
};

export const discardEvent: ScopedApiRequestHandler<EventScope, true> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	await service.discardDraftEvent(user, res.locals.event);
	return ok(res, true);
};

export const cancelEvent: ScopedApiRequestHandler<EventScope, true> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	await service.cancelApprovedEvent(user, res.locals.event);
	return ok(res, true);
};

export const getChildEvents: ScopedApiRequestHandler<
	EventScope,
	{
		id: id.Event;
		title: string;
		type: { id: id.EventType; name: string };
		category: { id: id.EventCategory; name: string };
		status: EventStatus;
		startsAt: string;
		endsAt: string;
		organizers: {
			id: id.Organization;
			name: string;
		}[];
		venueAllotments: {
			id: id.VenueAllotment;
			venue: {
				id: id.Venue;
				name: string;
			};
		}[];
	}[]
> = async (_req, res) => {
	const result = await service.getChildEvents(res.locals.event.id);
	return ok(res, result);
};
