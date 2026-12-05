import { orderWorkflowSteps, unreachable } from "@/lib/helpers.js";
import * as workflowInstanceRepository from "@/modules/event/workflow-instance/repository.js";
import * as approvalAssignmentsRepository from "@/modules/me/approval-assignments/repository.js";
import * as userRepository from "@/modules/user/repository.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import * as repository from "./repository.js";

const UPCOMING_EVENTS_LIMIT = 10;

type Visibility = Parameters<typeof repository.countApprovedEvents>[0];

async function getVisibility(user: AuthenticatedUser) {
	const ownOrganizations = await userRepository.getUserOrganizations(user.id, "event:view_own", {
		activeOnly: true,
	});

	const authorityHolderOrganizations = await userRepository.getUserOrganizations(
		user.id,
		"authority_organization:view_organization_events",
		{ activeOnly: true },
	);
	const authoritySubjectOrganizations =
		await authorityRepository.findAllAuthoritySubjectOrganizations(
			{ holderOrganizationIds: authorityHolderOrganizations.map((org) => org.id) },
			{ withPermissions: ["event:view"] },
		);

	return {
		organizationIds: [...new Set(ownOrganizations.map((org) => org.id))],
		authorityHostOrganizationIds: [...new Set(authoritySubjectOrganizations.map((org) => org.id))],
	};
}

function uniqueByUser<T extends { user: { id: number } }>(assignments: T[]): T[] {
	const seen = new Set<number>();
	return assignments.filter((a) => !seen.has(a.user.id) && !!seen.add(a.user.id));
}

// Approval progress of the events of the given organizations (pending, or recently denied).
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
		visibility.organizationIds.length > 0 || visibility.authorityHostOrganizationIds.length > 0;

	const [pendingEvents, approvedEvents, upcomingEvents, pendingReports, pendingEventApprovals] =
		await Promise.all([
			canViewEvents ? getPendingEvents(visibility) : null,
			canViewEvents ? repository.countApprovedEvents(visibility) : 0,
			repository.findUpcomingEvents({ limit: UPCOMING_EVENTS_LIMIT }),
			canViewEvents ? repository.findPendingReports(visibility) : null,
			// events awaiting this user's own approval
			approvalAssignmentsRepository.countPendingEventsForUser(user.id),
		]);

	return {
		statistics:
			canViewEvents || pendingEventApprovals > 0 ? { approvedEvents, pendingEventApprovals } : null,
		pendingEvents,
		upcomingEvents,
		pendingReports,
	};
}
