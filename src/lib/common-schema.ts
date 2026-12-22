import { idLike } from "./helpers.js";

const usedBrands = new Set<PropertyKey>();

function bid<T extends PropertyKey>(brandName: T, defaultError: string) {
	if (usedBrands.has(brandName)) {
		throw new Error("Duplicate brand IDs");
	}
	usedBrands.add(brandName);
	return (error: string = defaultError) => idLike(error).brand<T>();
}

// internal
export const ManagedEntityIdSchema = bid("managed-entity-id", "Invalid managed entity ID");

// exposed
export const UserIdSchema = bid("user-id", "Invalid user ID");
export const RoleIdSchema = bid("role-id", "Invalid role ID");
export const UserRoleIdSchema = bid("user-role-id", "Invalid user role ID");
export const UserPasswordTokenIdSchema = bid(
	"user-password-token-id",
	"Invalid user password token ID",
);
export const PermissionIdSchema = bid("permission-id", "Invalid permission ID");
export const RolePermissionIdSchema = bid("role-permission-id", "Invalid role permission ID");
export const OrganizationTypeIdSchema = bid("organization-type-id", "Invalid organization type ID");
export const OrganizationIdSchema = bid("organization-id", "Invalid organization ID");
export const ManagedEntityAuthorityIdSchema = bid(
	"managed-entity-authority-id",
	"Invalid authority ID",
);
export const ManagedEntityAuthorityPermissionIdSchema = bid(
	"managed-entity-authority-permission-id",
	"Invalid authority permission ID",
);
export const VenueTypeIdSchema = bid("venue-type-id", "Invalid venue type ID");
export const VenueIdSchema = bid("venue-id", "Invalid venue ID");
export const FacilityTypeIdSchema = bid("facility-type-id", "Invalid facility type ID");
export const FacilityIdSchema = bid("facility-id", "Invalid facility ID");
export const FacilityProviderIdSchema = bid("facility-provider-id", "Invalid facility provider ID");
export const EventFacilityIdSchema = bid("event-facility-id", "Invalid event facility ID");
export const EventTypeIdSchema = bid("event-type-id", "Invalid event type ID");
export const EventCategoryIdSchema = bid("event-category-id", "Invalid event category ID");
export const EventIdSchema = bid("event-id", "Invalid event ID");
export const VenueAllotmentIdSchema = bid("venue-allotment-id", "Invalid venue allotment ID");
export const EventOrganizerIdSchema = bid("event-organizer-id", "Invalid event organizer ID");
export const EventOrganizerInvitationIdSchema = bid(
	"event-organizer-invitation-id",
	"Invalid event organizer invitation ID",
);
export const EventReportIdSchema = bid("event-report-id", "Invalid event report ID");
export const WorkflowTemplateIdSchema = bid("workflow-template-id", "Invalid workflow template ID");
export const WorkflowTemplateStepIdSchema = bid(
	"workflow-template-step-id",
	"Invalid workflow template step ID",
);
export const WorkflowTemplateStepRoleIdSchema = bid(
	"workflow-template-step-role-id",
	"Invalid workflow template step role ID",
);
export const WorkflowInstanceIdSchema = bid("workflow-instance-id", "Invalid workflow instance ID");
export const WorkflowInstanceStepIdSchema = bid(
	"workflow-instance-step-id",
	"Invalid workflow instance step ID",
);
export const WorkflowInstanceStepRoleIdSchema = bid(
	"workflow-instance-step-role-id",
	"Invalid workflow instance step role ID",
);
export const WorkflowInstanceStepTargetGroupIdSchema = bid(
	"workflow-instance-step-target-group-id",
	"Invalid workflow instance step target group ID",
);
export const WorkflowInstanceStepAssignmentIdSchema = bid(
	"workflow-instance-step-assignment-id",
	"Invalid workflow instance step assignment ID",
);
export const NotificationIdSchema = bid("notification-id", "Invalid notification ID");
export const NotificationUserStateIdSchema = bid(
	"notification-user-state-id",
	"Invalid notification user state ID",
);
