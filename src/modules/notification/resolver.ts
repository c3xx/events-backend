import {
	EventIdSchema,
	OrganizationIdSchema,
	UserIdSchema,
	WorkflowInstanceStepIdSchema,
} from "@/lib/common-schema.js";
import { InternalError } from "@/lib/errors.js";
import type { DbOrTx, ResolvedNotificationRecipient } from "./repository.js";
import * as repository from "./repository.js";

function deduplicateRecipients(
	recipients: ResolvedNotificationRecipient[],
): ResolvedNotificationRecipient[] {
	const seen = new Set<id.User>();
	const unique: ResolvedNotificationRecipient[] = [];
	for (const recipient of recipients) {
		if (seen.has(recipient.userId)) continue;
		seen.add(recipient.userId);
		unique.push(recipient);
	}
	return unique;
}

/**
 * Resolves the eligible active recipients at notification creation time
 * based on the notification type and payload/scope.
 */
export async function resolveNotificationRecipients<T extends keyof NotificationPayloadMap>(
	type: T,
	data: NotificationPayloadMap[T],
	scopeType: NotificationScope,
	scopeId: number,
	tx: DbOrTx,
): Promise<ResolvedNotificationRecipient[]> {
	switch (type) {
		case "invitation.received": {
			const payload = data as NotificationPayloadMap["invitation.received"];
			if (scopeType !== "organization" || scopeId !== payload.recipientOrganizationId) {
				throw new InternalError(
					"Invitation notification scope does not match the target organization",
				);
			}
			const orgId = OrganizationIdSchema().parse(scopeId);
			return deduplicateRecipients(
				await repository.findOrganizationRecipientsWithPermission(
					orgId,
					"event_organizer_invitation:respond",
					tx,
				),
			);
		}

		case "invitation.responded": {
			const payload = data as NotificationPayloadMap["invitation.responded"];
			if (scopeType !== "organization" || scopeId !== payload.senderOrganizationId) {
				throw new InternalError(
					"Invitation notification scope does not match the target organization",
				);
			}
			const orgId = OrganizationIdSchema().parse(scopeId);
			return deduplicateRecipients(
				await repository.findOrganizationRecipientsWithPermission(orgId, "event:manage", tx),
			);
		}

		case "workflow.approval_assigned": {
			const payload = data as NotificationPayloadMap["workflow.approval_assigned"];
			const stepId = WorkflowInstanceStepIdSchema().parse(payload.stepId);
			if (scopeType !== "user")
				throw new InternalError("Approval assignments require a user scope");
			const stepApprovers = await repository.findPendingApproverRecipientsForStep(stepId, tx);

			const targetUserId = UserIdSchema().parse(scopeId);
			return deduplicateRecipients(
				stepApprovers.filter((approver) => approver.userId === targetUserId),
			);
		}

		case "workflow.submitted":
		case "workflow.step_completed":
		case "workflow.rejected":
		case "workflow.approved": {
			if (scopeType !== "event" || scopeId !== data.eventId)
				throw new InternalError("Workflow notification scope does not match the event");
			const eventId = EventIdSchema().parse(scopeId);
			return deduplicateRecipients(await repository.findOrganizerRecipients(eventId, tx));
		}
	}
}
