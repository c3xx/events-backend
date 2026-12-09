import { ok } from "@/lib/helpers.js";
import * as schemas from "./schema.js";
import type { VenueScope } from "./scopes.js";
import * as service from "./service.js";

export const createVenue: ApiRequestHandler<{
	id: number;
}> = async (req, res) => {
	const body = schemas.createVenueSchema.parse(req.body);
	const result = await service.createVenue(body);
	return ok(res, result, 201);
};

export const getVenues: ApiRequestHandler<
	{
		id: number;
		name: string;
		venueTypeId: number;
		organizationId: number | null;
		maxCapacity: number;
		accessLevel: VenueAccessLevel;
		isAvailable: boolean;
		unavailabilityReason: string | null;
		isActive: boolean;
	}[]
> = async (_req, res) => {
	const result = await service.getVenues();
	return ok(res, result);
};

export const getVenue: ScopedApiRequestHandler<
	VenueScope,
	{
		id: number;
		name: string;
		type: {
			id: number;
			name: string;
		};
		venueTypeId: number;
		maxCapacity: number;
		accessLevel: VenueAccessLevel;
		isAvailable: boolean;
		unavailabilityReason: string | null;
		isActive: boolean;
		createdAt: string;
		organization: {
			id: number;
			name: string;
		} | null;
		facilities: {
			id: number;
			name: string;
			type: {
				id: number;
				name: string;
			};
			isAvailable: boolean;
		}[];
	}
> = async (_req, res) => {
	const result = await service.getVenue(res.locals.venue);
	return ok(res, result);
};

export const getVenueAllottedEvents: ScopedApiRequestHandler<
	VenueScope,
	{
		id: id.Event;
		title: string;
		expectedParticipants: number;
		status: EventStatus;
		startsAt: string;
		endsAt: string;
		type: {
			id: id.EventType;
			name: string;
		};
		category: { id: id.EventCategory; name: string };
		parentEvent: { id: number; title: string } | null;
		organizers: {
			id: id.EventOrganizer;
			organization: { id: id.Organization; name: string };
			role: EventOrganizerRole;
		}[];
		venueAllotments: {
			id: id.VenueAllotment;
			startsAt: string;
			endsAt: string;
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
				};
			}[];
		}[];
	}[]
> = async (req, res) => {
	const query = schemas.getVenueAllottedEventsSchema.parse(req.query);
	const result = await service.getVenueAllottedEvents(
		res.locals.venue.id,
		query,
	);
	return ok(res, result);
};
