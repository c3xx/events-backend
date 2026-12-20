import { orderWorkflowSteps, unreachable } from "@/lib/helpers.js";
import * as workflowInstanceRepository from "@/modules/event/workflow-instance/repository.js";
import * as approvalAssignmentsRepository from "@/modules/me/approval-assignments/repository.js";
import * as repository from "./repository.js";
import {
	DEFAULT_UPCOMING_EVENT_SCOPES,
	DEFAULT_UPCOMING_EVENTS_LIMIT,
	type GetUpcomingEventsQuerySchema,
} from "./schema.js";
import { getVisibility } from "./visibility.js";
import type { DashboardStatistic } from "@/types.js";

type Visibility = repository.Visibility;

function uniqueByUser<T extends { user: { id: number } }>(assignments: T[]): T[] {
	const seen = new Set<number>();
	return assignments.filter((a) => !seen.has(a.user.id) && !!seen.add(a.user.id));
}

async function getPendingEvents(visibility: Visibility) {
	const events = await repository.findEventApprovalStatuses(visibility);
	if (events.length === 0) return [];

	const stepRows = await workflowInstanceRepository.findInstanceStepsByInstanceIds(
		events.map((event) => event.workflowInstanceId),
	);
	const stepRowsByInstance = Map.groupBy(stepRows, (row) => row.instanceId);

	return events.map(({ workflowInstanceId, ...event }) => {
		const rows = stepRowsByInstance.get(workflowInstanceId) ?? [];
		const initialStepId = rows[0]?.initialStepId;
		if (rows.length > 0 && initialStepId == null) unreachable();

		const steps = orderWorkflowSteps(rows, initialStepId ?? null).map((step) => ({
			status: step.status,
			name: step.name,

			pendingAssignments:
				step.status === "active" || step.status === "blocked"
					? uniqueByUser(step.pendingAssignments)
					: [],
		}));

		return { ...event, steps };
	});
}

export async function getDashboard(user: AuthenticatedUser) {
	const visibility = await getVisibility(user);
	const canViewEvents =
		visibility.organizationIds.length > 0 || visibility.authoritySubjectOrganizationIds.length > 0;
	const canViewPendingEvents = visibility.organizationIds.length > 0;

	const [pendingEvents, approvedEvents, pendingReports, pendingEventApprovals] = await Promise.all([
		canViewPendingEvents ? getPendingEvents(visibility) : null,
		canViewEvents ? repository.countApprovedEvents(visibility) : null,
		canViewEvents ? repository.findPendingReports(visibility) : null,
		approvalAssignmentsRepository.countPendingEventsForUser(user.id),
	]);

	const statistics: DashboardStatistic[] = [];

	if (approvedEvents !== null) {
		statistics.push({
			key: "approvedEvents",
			label: "Approved Events",
			value: approvedEvents,
		});
	}

	if (canViewEvents || pendingEventApprovals > 0) {
		statistics.push({
			key: "pendingEventApprovals",
			label: "Pending Approvals",
			value: pendingEventApprovals,
		});
	}

	return { statistics, pendingEvents, pendingReports };
}

export async function getUpcomingEvents(
	user: AuthenticatedUser,
	query: GetUpcomingEventsQuerySchema,
) {
	const scopes = query.scope ?? DEFAULT_UPCOMING_EVENT_SCOPES;

	const visibility = await getVisibility(user);

	return await repository.findUpcomingEvents({
		userId: user.id,
		visibility,
		scopes,
		filters: {
			typeId: query.typeId,
			categoryId: query.categoryId,
			organizationId: query.organizationId,
		},
		limit: query.limit ?? DEFAULT_UPCOMING_EVENTS_LIMIT,
	});
}
