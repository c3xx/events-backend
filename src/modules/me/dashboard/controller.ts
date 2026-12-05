import { getAuthenticatedUser, ok } from "@/lib/helpers.js";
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

	upcomingEvents: {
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
	}[];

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
