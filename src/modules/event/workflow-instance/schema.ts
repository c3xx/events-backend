import z from "zod";
import { WorkflowInstanceIdSchema } from "@/lib/common-schema.js";

export const workflowScopedSchema = z
	.object({
		workflowInstanceId: WorkflowInstanceIdSchema(),
	})
	.strict();

export type WorkflowScopedSchema = z.output<typeof workflowScopedSchema>;
