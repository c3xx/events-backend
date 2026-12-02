import z from "zod";
import { EventTypeIdSchema, WorkflowTemplateIdSchema } from "@/lib/common-schema.js";
import { EVENT_TYPE_COLLABORATION_POLICY, EVENT_TYPE_VENUE_POLICY } from "@/lib/constants.js";

export const createEventTypeSchema = z
	.object({
		name: z
			.string({ error: "Invalid name value" })
			.trim()
			.nonempty({ error: "Name cannot be empty" })
			.max(256, { error: "Name cannot exceed 256 characters" }),
		workflowTemplateId: WorkflowTemplateIdSchema(),
		venuePolicy: z.enum(EVENT_TYPE_VENUE_POLICY, {
			error: "Event type must specify it's venue policy",
		}),
		collaborationPolicy: z.enum(EVENT_TYPE_COLLABORATION_POLICY, {
			error: "Event type must specify it's collaboration policy",
		}),
	})
	.strict();

export const eventTypeScopedSchema = z
	.object({
		id: EventTypeIdSchema(),
	})
	.strict();

export type CreateEventTypeSchema = z.output<typeof createEventTypeSchema>;
