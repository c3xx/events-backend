import z from "zod";
import { EventIdSchema, WorkflowInstanceStepAssignmentIdSchema } from "@/lib/common-schema.js";

export const respondToAssignmentsSchema = z
	.object({
		assignmentIds: z
			.array(WorkflowInstanceStepAssignmentIdSchema())
			.nonempty({ error: "Expected at least one assignment ID" }),
		decision: z.enum(["approved", "denied"], {
			error: "Decision must be either approved or denied",
		}),
		remarks: z.string({ error: "Invalid remarks" }).trim().optional(),
	})
	.strict();

export const eventParamsSchema = z
	.object({
		eventId: EventIdSchema(),
	})
	.strict();

export type RespondToAssignmentsSchema = z.output<typeof respondToAssignmentsSchema>;
export type EventParamsSchema = z.output<typeof eventParamsSchema>;
