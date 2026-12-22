import z from "zod";
import {
	EventIdSchema,
	EventOrganizerInvitationIdSchema,
	OrganizationIdSchema,
	WorkflowInstanceIdSchema,
	WorkflowInstanceStepIdSchema,
} from "@/lib/common-schema.js";
import { EVENT_ORGANIZER_INVITATION_ROLES } from "@/lib/constants.js";

// Count required stages, excluding skipped steps. Only completed stages contribute to the numerator.
const workflowStep = z
	.object({
		eventId: EventIdSchema(),
		eventName: z.string().min(1),
		workflowInstanceId: WorkflowInstanceIdSchema(),
		stepId: WorkflowInstanceStepIdSchema(),
		stepName: z.string().min(1),
		completedSteps: z.int().nonnegative(),
		totalSteps: z.int().positive(),
	})
	.strict()
	.refine(({ completedSteps, totalSteps }) => completedSteps <= totalSteps, {
		path: ["completedSteps"],
		message: "Completed steps cannot exceed total steps",
	});

export const notificationPayloadSchemas = {
	"workflow.submitted": z
		.object({
			eventId: EventIdSchema(),
			eventName: z.string().min(1),
			stepName: z.string().min(1).nullable(),
			startsAt: z.string().min(1),
			endsAt: z.string().min(1),
		})
		.strict(),
	"invitation.received": z
		.object({
			invitationId: EventOrganizerInvitationIdSchema(),
			eventId: EventIdSchema(),
			eventName: z.string().min(1),
			senderOrganizationId: OrganizationIdSchema(),
			senderOrganizationName: z.string().min(1),
			recipientOrganizationId: OrganizationIdSchema(),
			intendedRole: z.enum(EVENT_ORGANIZER_INVITATION_ROLES),
		})
		.strict(),
	"invitation.responded": z
		.object({
			invitationId: EventOrganizerInvitationIdSchema(),
			eventId: EventIdSchema(),
			eventName: z.string().min(1),
			senderOrganizationId: OrganizationIdSchema(),
			recipientOrganizationId: OrganizationIdSchema(),
			recipientOrganizationName: z.string().min(1),
			response: z.enum(["accepted", "rejected"]),
		})
		.strict(),
	"workflow.approval_assigned": workflowStep,
	"workflow.step_completed": workflowStep
		.safeExtend({ nextStepName: z.string().min(1).nullable().optional() })
		.refine((data) => data.completedSteps > 0, {
			path: ["completedSteps"],
			message: "At least one step must be complete",
		}),
	"workflow.rejected": workflowStep.safeExtend({ remarks: z.string().nullable() }),
	"workflow.approved": z
		.object({
			eventId: EventIdSchema(),
			eventName: z.string().min(1),
			workflowInstanceId: WorkflowInstanceIdSchema(),
		})
		.strict(),
} as const satisfies { [K in keyof NotificationPayloadMap]: z.ZodType<NotificationPayloadMap[K]> };
