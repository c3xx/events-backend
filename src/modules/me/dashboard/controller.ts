import { getAuthenticatedUser, ok } from "@/lib/helpers.js";
import * as schemas from "./schema.js";
import * as service from "./service.js";

export const getDashboard: ApiRequestHandler<{
	statistics: {
		approvedEvents: number;
		pendingEventApprovals: number;
	} | null;

	pendingEvents:
		| {
				id: id.Event;
				title: string;
				type: { id: number; name: string };
				category: { id: number; name: string };
				organizers: {
					id: number;
					name: string;
				}[];
				parentEvent: {
					id: id.Event;
					title: string;
				} | null;
				steps: {
					status: WorkflowInstanceStepStatus;
					name: string;
					pendingAssignments: {
						id: id.WorkflowInstanceStepAssignment;
						user: { id: id.User; fullName: string };
					}[];
				}[];
		  }[]
		| null;

	pendingReports:
		| {
				id: id.Event;
				title: string;
				type: { id: number; name: string };
				category: { id: number; name: string };
				organizers: {
					id: id.Organization;
					name: string;
				}[];
				completed_at: string;
		  }[]
		| null;
}> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const result = await service.getDashboard(user);
	return ok(res, result);
};

export const getUpcomingEvents: ApiRequestHandler<
	{
		id: id.Event;
		title: string;
		parentEvent: {
			id: id.Event;
			title: string;
		} | null;
		type: { id: number; name: string };
		category: { id: number; name: string };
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
		matchedScopes: ("own" | "authority" | "approval")[];
	}[]
> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const query = schemas.getUpcomingEventsQuerySchema.parse(req.query);
	const result = await service.getUpcomingEvents(user, query);
	return ok(res, result);
};
