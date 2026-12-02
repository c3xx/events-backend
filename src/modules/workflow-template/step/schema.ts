import z from "zod";
import { WorkflowTemplateStepIdSchema } from "@/lib/common-schema.js";

export const createWorkflowTemplateStepSchema = z
	.object({
		name: z
			.string({ error: "Invalid workflow template step name" })
			.trim()
			.min(3, { error: "Invalid workflow template step name" })
			.max(256, { error: "Invalid workflow template step name" }),
		previousStepId: WorkflowTemplateStepIdSchema().nullish(),
	})
	.strict();

export type CreateWorkflowTemplateStepSchema = z.output<typeof createWorkflowTemplateStepSchema>;
