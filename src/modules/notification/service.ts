import { db } from "@/db/index.js";
import { sendEmail } from "@/lib/email/index.js";
import {
	getInvitationReceivedContent,
	getInvitationRespondedContent,
} from "@/lib/email/invitation-email-templates.js";
import {
	getStepActivatedContent,
	getWorkflowApprovedContent,
	getWorkflowDeniedContent,
	getWorkflowSubmittedContent,
} from "@/lib/email/workflow-email-templates.js";
import { env } from "@/lib/env.js";
import { InternalError } from "@/lib/errors.js";
import type { ResolvedNotificationRecipient } from "./repository.js";
import * as repository from "./repository.js";
import { resolveNotificationRecipients } from "./resolver.js";
import { notificationPayloadSchemas } from "./schema.js";

const APPROVALS_URL = `${env.FRONTEND_ORIGIN}/approvals`; //to be confirmed
const INVITATIONS_URL = `${env.FRONTEND_ORIGIN}/invitations`; //to be confirmed

type NotificationPayload = {
	[K in keyof NotificationPayloadMap]: { type: K; data: NotificationPayloadMap[K] };
}[keyof NotificationPayloadMap];

export type CreateNotificationInput = NotificationPayload & {
	scopeType: NotificationScope;
	scopeId: number;
	channels: readonly NotificationChannel[];
	expiresAt?: string | null | undefined;
};

export type CreateNotificationResult = {
	notification: {
		id: id.Notification;
		type: NotificationType;
		data: NotificationData;
		scopeType: NotificationScope;
		scopeId: number;
		expiresAt: string | null;
		createdAt: string;
	} | null;
	recipientCount: number;
	sendEmail?: () => Promise<void>;
};

function getNotificationEmail(
	{ type, data: payload }: NotificationPayload,
	recipient: ResolvedNotificationRecipient,
): {
	subject: string;
	html: string;
} {
	switch (type) {
		case "invitation.received": {
			return {
				subject: `Co-Host Invitation — ${payload.eventName}`,
				html: getInvitationReceivedContent(payload, INVITATIONS_URL),
			};
		}
		case "invitation.responded": {
			const eventUrl = `${env.FRONTEND_ORIGIN}/events/${payload.eventId}`;
			return {
				subject: `Co-Host Invitation ${payload.response === "accepted" ? "Accepted" : "Rejected"} — ${payload.eventName}`,
				html: getInvitationRespondedContent(payload, eventUrl),
			};
		}
		case "workflow.approval_assigned": {
			return {
				subject: `Approval Required — ${payload.eventName} (${payload.stepName})`,
				html: getStepActivatedContent(
					payload.eventName,
					payload.stepName,
					recipient.roleName,
					recipient.scopeName,
					APPROVALS_URL,
				),
			};
		}
		case "workflow.submitted": {
			return {
				subject: `Event Submitted for Approval - ${payload.eventName}`,
				html: getWorkflowSubmittedContent(
					payload.eventName,
					payload.stepName,
					payload.startsAt,
					payload.endsAt,
				),
			};
		}
		case "workflow.step_completed":
			throw new InternalError("Stage completion is in-app only");
		case "workflow.rejected": {
			return {
				subject: `Event Approval Rejected — ${payload.eventName}`,
				html: getWorkflowDeniedContent(payload.eventName, payload.stepName, payload.remarks),
			};
		}
		case "workflow.approved": {
			return {
				subject: `Event Approved — ${payload.eventName}`,
				html: getWorkflowApprovedContent(payload.eventName),
			};
		}
	}
}

async function dispatchNotificationEmails(
	notification: NotificationPayload,
	recipients: ResolvedNotificationRecipient[],
) {
	try {
		const [recipient] = recipients;
		if (!recipient) return;
		const message = getNotificationEmail(notification, recipient);
		await sendEmail({ to: recipients.map((recipient) => recipient.email), ...message });
	} catch (error) {
		console.error("[notification] Failed to send email", notification.type, error);
	}
}

// With an external transaction, the caller awaits result.sendEmail?.() after commit.
export async function createNotification(
	input: CreateNotificationInput,
	tx?: DbTransaction,
): Promise<CreateNotificationResult> {
	const payload = {
		type: input.type,
		data: notificationPayloadSchemas[input.type].parse(input.data),
	} as NotificationPayload;

	const sendMail = input.channels.includes("email");
	const inApp = input.channels.includes("in_app");
	if (payload.type === "workflow.submitted" && inApp)
		throw new InternalError("Workflow submission is email only");
	if (payload.type === "workflow.step_completed" && sendMail)
		throw new InternalError("Stage completion is in-app only");
	if (!sendMail && !inApp) {
		return { notification: null, recipientCount: 0 };
	}

	const executeInTransaction = async (tx: DbTransaction) => {
		const recipients = await resolveNotificationRecipients(
			input.type,
			payload.data,
			input.scopeType,
			input.scopeId,
			tx,
		);

		if (recipients.length === 0 || !inApp || payload.type === "workflow.submitted") {
			return { notification: null, recipients };
		}

		const createdNotification = await repository.insertNotification(
			{
				type: payload.type,
				data: payload.data,
				scopeType: input.scopeType,
				scopeId: input.scopeId,
				expiresAt: input.expiresAt ?? null,
			},
			tx,
		);

		await repository.insertNotificationUserStates(
			createdNotification.id,
			recipients.map((r) => r.userId),
			tx,
		);

		return { notification: createdNotification, recipients };
	};

	const { notification, recipients } = tx
		? await executeInTransaction(tx)
		: await db.transaction(executeInTransaction);
	const result = { notification, recipientCount: recipients.length };
	if (!sendMail || recipients.length === 0) return result;

	const deliver = () => dispatchNotificationEmails(payload, recipients);
	if (tx) return { ...result, sendEmail: deliver };
	await deliver();
	return result;
}
