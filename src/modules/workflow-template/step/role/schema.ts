import z from "zod";
import { RoleIdSchema } from "@/lib/common-schema.js";
import { WORKFLOW_TARGET_GROUP_APPROVAL_CRITERIA } from "@/lib/constants.js";

export const stepRoleScopedSchema = z.object({ roleId: RoleIdSchema() }).strict();

export const assignRoleToWorkflowTemplateStepSchema = z
	.object({
		roleId: RoleIdSchema(),
		targetGroupApprovalCriteria: z.enum(WORKFLOW_TARGET_GROUP_APPROVAL_CRITERIA, {
			error: "Invalid target group approval criteria",
		}),
	})
	.strict();

export type AssignRoleToWorkflowTemplateStepSchema = z.output<
	typeof assignRoleToWorkflowTemplateStepSchema
>;
