import { type HasDefault, isNull, type NotNull, relations, sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	bigint,
	boolean,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	unique,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import {
	EVENT_ORGANIZER_INVITATION_ROLES,
	EVENT_ORGANIZER_INVITATION_STATUS,
	EVENT_ORGANIZER_ROLES,
	EVENT_STATUS,
	EVENT_TYPE_COLLABORATION_POLICY,
	EVENT_TYPE_VENUE_POLICY,
	FACILITY_ASSOCIATION_METHODS,
	FACILITY_OVERLAP_POLICIES,
	FACILITY_PROVIDER_ENTITY_TYPES,
	FACILITY_WORKFLOW_PARTICIPATION_POLICIES,
	INSTITUTION_DOMAIN,
	MANAGED_ENTITY_TYPES,
	NOTIFICATION_SCOPES,
	NOTIFICATION_TYPES,
	PASSWORD_TOKEN_TYPES,
	PERMISSION_TYPES,
	USER_TYPES,
	VENUE_ACCESS_LEVELS,
	WORKFLOW_INSTANCE_STATUS,
	WORKFLOW_INSTANCE_STEP_ASSIGNMENT_STATUS,
	WORKFLOW_INSTANCE_STEP_STATUS,
	WORKFLOW_TARGET_GROUP_APPROVAL_CRITERIA,
} from "@/lib/constants.js";
import { buildCheck } from "./checks.js";

// todo: how about switching to string based ids?

// === Enums
export const userTypeEnum = pgEnum("user_type", USER_TYPES);
export const managedEntityTypeEnum = pgEnum("managed_entity_type", MANAGED_ENTITY_TYPES);
export const passwordTokenTypeEnum = pgEnum("password_token_type", PASSWORD_TOKEN_TYPES);
export const venueAccessLevelEnum = pgEnum("venue_access_level", VENUE_ACCESS_LEVELS);
export const permissionTypeEnum = pgEnum("permission_type", PERMISSION_TYPES);
export const facilityProviderEntityTypeEnum = pgEnum(
	"facility_provider_entity_type",
	FACILITY_PROVIDER_ENTITY_TYPES,
);
export const facilityOverlapPolicyEnum = pgEnum(
	"facility_overlap_policy",
	FACILITY_OVERLAP_POLICIES,
);
export const facilityAssociationMethodEnum = pgEnum(
	"facility_association_method",
	FACILITY_ASSOCIATION_METHODS,
);
export const facilityWorkflowParticipationPolicyEnum = pgEnum(
	"facility_workflow_participation_policy",
	FACILITY_WORKFLOW_PARTICIPATION_POLICIES,
);
export const eventTypeVenuePolicyEnum = pgEnum("event_type_venue_policy", EVENT_TYPE_VENUE_POLICY);
export const eventTypeCollaborationPolicyEnum = pgEnum(
	"event_type_collaboration_policy",
	EVENT_TYPE_COLLABORATION_POLICY,
);
export const eventStatusEnum = pgEnum("event_status", EVENT_STATUS);
export const eventOrganizerRoleEnum = pgEnum("event_organizer_role", EVENT_ORGANIZER_ROLES);
export const eventOrganizerInvitationRoleEnum = pgEnum(
	"event_organizer_invitation_role",
	EVENT_ORGANIZER_INVITATION_ROLES,
);
export const eventOrganizerInvitationStatusEnum = pgEnum(
	"event_organizer_invitation_status",
	EVENT_ORGANIZER_INVITATION_STATUS,
);
export const workflowInstanceStatusEnum = pgEnum(
	"workflow_instance_status",
	WORKFLOW_INSTANCE_STATUS,
);
export const workflowInstanceStepStatusEnum = pgEnum(
	"workflow_instance_step_status",
	WORKFLOW_INSTANCE_STEP_STATUS,
);
export const workflowInstanceStepAssignmentStatusEnum = pgEnum(
	"workflow_instance_step_assignment_status",
	WORKFLOW_INSTANCE_STEP_ASSIGNMENT_STATUS,
);
export const workflowTargetGroupApprovalCriteriaEnum = pgEnum(
	"workflow_target_group_approval_criteria",
	WORKFLOW_TARGET_GROUP_APPROVAL_CRITERIA,
);
export const notificationScopeTypeEnum = pgEnum("notification_scope_type", NOTIFICATION_SCOPES);
export const notificationTypeEnum = pgEnum("notification_type", NOTIFICATION_TYPES);

// === Tables
export const managedEntity = pgTable(
	"managed_entity",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.ManagedEntity>(),
		managedEntityType: managedEntityTypeEnum().notNull(),
		refId: integer().notNull().$type<id.Organization | id.Venue | id.Facility>(),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.managedEntityType, t.refId).where(isNull(t.deletedAt))],
	// soft-fk(ref_id) -> organization, venue
);

export const managedEntityRelations = relations(managedEntity, (r) => ({
	members: r.many(userRole),
}));

export const user = pgTable(
	"user",
	{
		id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity().$type<id.User>(),
		type: userTypeEnum().notNull(),
		fullName: text().notNull(),
		email: text().notNull(),
		passwordHash: text(),
		isActive: boolean().notNull().default(true),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex().on(t.email).where(isNull(t.deletedAt)),
		buildCheck(
			"user:email_must_belong_to_institution",
			sql`${t.email} LIKE '%@${sql.raw(INSTITUTION_DOMAIN)}'`,
		),
	],
);

export const userRelations = relations(user, (r) => ({
	roles: r.many(userRole),
	passwordTokens: r.many(userPasswordToken),
	createdEvents: r.many(event),
	notifications: r.many(notificationUserState),
}));

export const role = pgTable(
	"role",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.Role>(),
		name: text().notNull(),
		managedEntityType:
			managedEntityTypeEnum() // to which type of managed entity this role belongs to.
				.notNull(),
		typeRefId: integer().notNull().$type<id.OrganizationType | id.VenueType | id.FacilityType>(), // soft-fk(organizationType, venueType), since roles belong under institution, dept, lab, hall, etc.
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex().on(t.name, t.managedEntityType, t.typeRefId).where(isNull(t.deletedAt)),
		// uniqueIndex()
		// 	.on(t.code, t.managedEntityType, t.typeRefId)
		// 	.where(isNull(t.deletedAt)),
		// // check trigger to restrict updating 'code'.
	],
);

export const roleRelations = relations(role, (r) => ({
	users: r.many(userRole),
	permissions: r.many(rolePermission),
}));

export const userRole = pgTable(
	"user_role",
	{
		id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity().$type<id.UserRole>(),
		userId: bigint({ mode: "number" })
			.references(() => user.id)
			.notNull()
			.$type<id.User>(),
		roleId: smallint()
			.references(() => role.id)
			.notNull()
			.$type<id.Role>(),
		managedEntityId: bigint({ mode: "number" })
			.references(() => managedEntity.id)
			.notNull()
			.$type<id.ManagedEntity>(),
		isActive: boolean().notNull().default(true),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.userId, t.roleId, t.managedEntityId).where(isNull(t.deletedAt))],
);

export const userRoleRelations = relations(userRole, (r) => ({
	user: r.one(user, {
		fields: [userRole.userId],
		references: [user.id],
	}),
	role: r.one(role, {
		fields: [userRole.roleId],
		references: [role.id],
	}),
	managedEntity: r.one(managedEntity, {
		fields: [userRole.managedEntityId],
		references: [managedEntity.id],
	}),
	workflowAssignments: r.many(workflowInstanceStepAssignment),
}));

export const userPasswordToken = pgTable(
	"user_password_token",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.UserPasswordToken>(),
		userId: bigint({ mode: "number" })
			.references(() => user.id, { onDelete: "cascade" })
			.notNull()
			.$type<id.User>(),
		tokenHash: text().notNull(),
		type: passwordTokenTypeEnum().notNull(),
		usedAt: timestamp({ mode: "string", withTimezone: true }),
		expiresAt: timestamp({ mode: "string", withTimezone: true }).notNull(),
		...fields("common"),
	},
	(t) => [
		uniqueIndex().on(t.tokenHash),
		uniqueIndex().on(t.userId).where(sql`${t.usedAt} IS NULL`),
	],
);

export const userPasswordTokenRelations = relations(userPasswordToken, (r) => ({
	user: r.one(user, {
		fields: [userPasswordToken.userId],
		references: [user.id],
	}),
}));

export const permission = pgTable(
	"permission",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.Permission>(),
		type: permissionTypeEnum().notNull(),
		code: text().notNull(),
		description: text().notNull(),
		...fields("common"), // hard delete
	},
	(t) => [unique().on(t.type, t.code)],
);

export const permissionRelations = relations(permission, (r) => ({
	associatedRoles: r.many(rolePermission),
	associatedAuthorityPermissions: r.many(managedEntityAuthorityPermission),
}));

export const rolePermission = pgTable(
	"role_permission",
	{
		permissionId: integer()
			.references(() => permission.id, { onDelete: "cascade" })
			.notNull()
			.$type<id.Permission>(),
		roleId: smallint()
			.references(() => role.id, { onDelete: "cascade" }) // note: but roles can be soft-deleted, so, will need to handle it there.
			.notNull()
			.$type<id.Role>(),
		...fields("common"), // goes hard
	},
	(t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const rolePermissionRelations = relations(rolePermission, (r) => ({
	permission: r.one(permission, {
		fields: [rolePermission.permissionId],
		references: [permission.id],
	}),
	role: r.one(role, {
		fields: [rolePermission.roleId],
		references: [role.id],
	}),
}));

export const organizationType = pgTable(
	"organization_type",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.OrganizationType>(),
		name: text().notNull(), // institution, department, club, cgpu
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(isNull(t.deletedAt))],
);

export const organizationTypeRelations = relations(organizationType, (r) => ({
	organizations: r.many(organization),
	parents: r.many(organizationTypeAllowedParent, {
		relationName: "as_child",
	}),
	children: r.many(organizationTypeAllowedParent, {
		relationName: "as_parent",
	}),
	// soft-fk(roles), roles that comes under this type of organization
}));

export const organizationTypeAllowedParent = pgTable(
	"organization_type_allowed_parent",
	{
		childTypeId: smallint()
			.references(() => organizationType.id)
			.notNull()
			.$type<id.OrganizationType>(),
		parentTypeId: smallint()
			.references(() => organizationType.id)
			.notNull()
			.$type<id.OrganizationType>(),
		...fields("common"), // no soft-deletes :)
	},
	(t) => [primaryKey({ columns: [t.childTypeId, t.parentTypeId] })],
);

export const organizationTypeAllowedParentRelations = relations(
	organizationTypeAllowedParent,
	(r) => ({
		childType: r.one(organizationType, {
			fields: [organizationTypeAllowedParent.childTypeId],
			references: [organizationType.id],
			relationName: "as_child",
		}),
		parentType: r.one(organizationType, {
			fields: [organizationTypeAllowedParent.parentTypeId],
			references: [organizationType.id],
			relationName: "as_parent",
		}),
	}),
);

export const organization = pgTable(
	"organization",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.Organization>(),
		name: text().notNull(),
		organizationTypeId: smallint()
			.references(() => organizationType.id)
			.notNull()
			.$type<id.OrganizationType>(),
		parentOrganizationId: integer()
			.references((): AnyPgColumn => organization.id)
			.$type<id.Organization>(),
		isActive: boolean().notNull().default(true),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.organizationTypeId, t.name).where(isNull(t.deletedAt))],
);

export const organizationRelations = relations(organization, (r) => ({
	type: r.one(organizationType, {
		fields: [organization.organizationTypeId],
		references: [organizationType.id],
	}),
	parentOrganization: r.one(organization, {
		fields: [organization.parentOrganizationId],
		references: [organization.id],
		relationName: "parent",
	}),
	childOrganizations: r.many(organization, {
		relationName: "parent",
	}),
	// soft-fk(managed_entity)
}));

// note at the time of implementation: this could've easily been just simply
// focused on organizations alone, but when i thought of it, extending this to
// abstractly support any managed entity type, might actually benefit in the
// future, in case needed? maybe organizations can finally manage venues &
// facilities?? >> BUT ANYWAY, CURRENTLY just simply restrict to just
// "organization".

export const managedEntityAuthority = pgTable(
	"managed_entity_authority",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.ManagedEntityAuthority>(),
		holderId: bigint({ mode: "number" })
			.references(() => managedEntity.id)
			.notNull()
			.$type<id.ManagedEntity>(),
		subjectId: bigint({ mode: "number" })
			.references(() => managedEntity.id)
			.notNull()
			.$type<id.ManagedEntity>(),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex().on(t.holderId, t.subjectId).where(sql`${t.deletedAt} IS NULL`),
		index().on(t.subjectId).where(sql`${t.deletedAt} IS NULL`),
	],
);

export const managedEntityAuthorityRelations = relations(managedEntityAuthority, (r) => ({
	authorityPermissions: r.many(managedEntityAuthorityPermission),
}));

export const managedEntityAuthorityPermission = pgTable(
	"managed_entity_authority_permission",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.ManagedEntityAuthorityPermission>(),
		authorityId: bigint({ mode: "number" })
			.references(() => managedEntityAuthority.id)
			.notNull()
			.$type<id.ManagedEntityAuthority>(),
		permissionId: integer()
			.references(() => permission.id)
			.notNull()
			.$type<id.Permission>(),
		...fields("common"), // it is also hard just like role-permissions
	},
	(t) => [unique().on(t.authorityId, t.permissionId)],
);

export const managedEntityAuthorityPermissionRelations = relations(
	managedEntityAuthorityPermission,
	(r) => ({
		authority: r.one(managedEntityAuthority, {
			fields: [managedEntityAuthorityPermission.authorityId],
			references: [managedEntityAuthority.id],
		}),
		permission: r.one(permission, {
			fields: [managedEntityAuthorityPermission.permissionId],
			references: [permission.id],
		}),
	}),
);

export const venueType = pgTable(
	"venue_type",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.VenueType>(),
		name: text().notNull(), // lab, hall, auditorium, seminar hall
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(isNull(t.deletedAt))],
);

export const venueTypeRelations = relations(venueType, (r) => ({
	venues: r.many(venue),
	// soft-fk(roles), roles that comes under this type of venue
}));

export const venue = pgTable(
	"venue",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.Venue>(),
		name: text().notNull(),
		venueTypeId: smallint()
			.references(() => venueType.id)
			.notNull()
			.$type<id.VenueType>(),
		organizationId: integer()
			.references(() => organization.id)
			.$type<id.Organization>(),
		accessLevel: venueAccessLevelEnum().notNull(),
		isAvailable: boolean().notNull(),
		unavailabilityReason: text(),
		maxCapacity: integer().notNull(),
		isActive: boolean().notNull().default(true),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex().on(t.venueTypeId, t.name).where(isNull(t.deletedAt)),
		buildCheck(
			"venue:unavailability_reason_presence",
			sql`${t.isAvailable} = (NULLIF(${t.unavailabilityReason}, '') IS NULL)`,
		),
	],
);

export const venueRelations = relations(venue, (r) => ({
	type: r.one(venueType, {
		fields: [venue.venueTypeId],
		references: [venueType.id],
	}),
	organization: r.one(organization, {
		fields: [venue.organizationId],
		references: [organization.id],
	}),
	// soft-fk(managed_entity)
}));

export const facilityType = pgTable(
	"facility_type",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.FacilityType>(),
		name: text().notNull(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(isNull(t.deletedAt))],
);

export const facilityTypeRelations = relations(facilityType, (r) => ({
	facilities: r.many(facility),
	// soft-fk(roles), roles that comes under this type of facility
}));

export const facility = pgTable(
	"facility",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.Facility>(),
		name: text().notNull(),
		typeId: smallint()
			.references(() => facilityType.id)
			.notNull()
			.$type<id.FacilityType>(),
		isAvailable: boolean().notNull(),
		// unavailabilityReason: text(), // todo

		association: facilityAssociationMethodEnum().notNull(),
		workflowParticipationPolicy: facilityWorkflowParticipationPolicyEnum().notNull(),
		overlapPolicy: facilityOverlapPolicyEnum().notNull(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(sql`${t.deletedAt} IS NULL`)],
);

export const facilityRelations = relations(facility, (r) => ({
	providers: r.many(facilityProvider),
	// soft-fk(managed_entity)
}));

export const facilityProvider = pgTable(
	"facility_provider",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.FacilityProvider>(),
		facilityId: smallint()
			.references(() => facility.id)
			.notNull()
			.$type<id.Facility>(),
		providerEntityType: facilityProviderEntityTypeEnum().notNull(),
		providerEntityRefId: integer().notNull().$type<id.Organization | id.Venue>(),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex()
			.on(t.facilityId, t.providerEntityType, t.providerEntityRefId)
			.where(sql`${t.deletedAt} IS NULL`),
	],
);

export const facilityProviderRelations = relations(facilityProvider, (r) => ({
	facility: r.one(facility, {
		fields: [facilityProvider.facilityId],
		references: [facility.id],
	}),
	// soft-fk(provider-entity-ref-id) -> organization, venue
}));

export const eventFacility = pgTable(
	"event_facility",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.EventFacility>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		facilityId: integer()
			.references(() => facility.id)
			.notNull()
			.$type<id.Facility>(),
		venueAllotmentId: bigint({ mode: "number" })
			.references(() => venueAllotment.id)
			.$type<id.VenueAllotment>(),

		...fields("common", "soft-delete"),
	},
	// (t) => [
	// todo: write trigger to check the uniqueness based on the facility->facility_type(overlap_policy)
	// todo: write trigger to check whether the venue_allotment_id is related with event_id (of the same event)
	//
	// uniqueIndex()
	// 	.on(t.eventId, t.facilityId)
	// 	.where(sql`${t.deletedAt} IS NULL AND ${t.venueAllotmentId} IS NULL`),
	// uniqueIndex()
	// 	.on(t.eventId, t.facilityId, t.venueAllotmentId)
	// 	.where(sql`${t.deletedAt} IS NULL AND ${t.venueAllotmentId} IS NOT NULL`),
	// ],
);

export const eventType = pgTable(
	"event_type",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.EventType>(),
		name: text().notNull(),
		workflowTemplateId: integer()
			.references(() => workflowTemplate.id)
			.notNull()
			.$type<id.WorkflowTemplate>(),
		isActive: boolean().notNull().default(true),

		// attributes
		venuePolicy: eventTypeVenuePolicyEnum().notNull(),
		collaborationPolicy: eventTypeCollaborationPolicyEnum().notNull(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(sql`${t.deletedAt} IS NULL AND ${t.isActive} = true`)],
);

export const eventTypeRelations = relations(eventType, (r) => ({
	workflowTemplate: r.one(workflowTemplate, {
		fields: [eventType.workflowTemplateId],
		references: [workflowTemplate.id],
	}),
	events: r.many(event),
	parents: r.many(eventTypeAllowedParent, { relationName: "as_child" }),
	children: r.many(eventTypeAllowedParent, { relationName: "as_parent" }),
}));

export const eventTypeAllowedParent = pgTable(
	"event_type_allowed_parent",
	{
		childTypeId: smallint()
			.references(() => eventType.id)
			.notNull()
			.$type<id.EventType>(),
		parentTypeId: smallint()
			.references(() => eventType.id)
			.notNull()
			.$type<id.EventType>(),
		...fields("common"),
	},
	(t) => [primaryKey({ columns: [t.childTypeId, t.parentTypeId] })],
);

export const eventTypeAllowedParentRelations = relations(eventTypeAllowedParent, (r) => ({
	childType: r.one(eventType, {
		fields: [eventTypeAllowedParent.childTypeId],
		references: [eventType.id],
		relationName: "as_child",
	}),
	parentType: r.one(eventType, {
		fields: [eventTypeAllowedParent.parentTypeId],
		references: [eventType.id],
		relationName: "as_parent",
	}),
}));

export const eventCategory = pgTable(
	"event_category",
	{
		id: smallint().primaryKey().generatedAlwaysAsIdentity().$type<id.EventCategory>(),
		name: text().notNull(),
		isActive: boolean().notNull().default(true),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.name).where(isNull(t.deletedAt))],
);

export const eventCategoryRelations = relations(eventCategory, (r) => ({
	events: r.many(event),
}));

export const event = pgTable(
	"event",
	{
		id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity().$type<id.Event>(),
		title: text().notNull(),
		typeId: smallint()
			.references(() => eventType.id)
			.notNull()
			.$type<id.EventType>(),
		categoryId: smallint()
			.references(() => eventCategory.id)
			.notNull()
			.$type<id.EventCategory>(),
		expectedParticipants: integer().notNull(),
		requestDetails: text().notNull(),
		status: eventStatusEnum().notNull(),
		parentEventId: bigint({ mode: "number" })
			.references((): AnyPgColumn => event.id)
			.$type<id.Event>(),
		startsAt: timestamp({ mode: "string", withTimezone: true }).notNull(),
		endsAt: timestamp({ mode: "string", withTimezone: true }).notNull(),
		createdBy: bigint({ mode: "number" })
			.references(() => user.id)
			.notNull()
			.$type<id.User>(),
		...fields("common", "soft-delete"),
	},
	(t) => [
		buildCheck("event:ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
		buildCheck("event:min_participants", sql`${t.expectedParticipants}>0`),
		buildCheck(
			"event:unique_to_program",
			sql`${t.parentEventId} IS NULL OR ${t.parentEventId} != ${t.id}`,
		),
	],
);

export const eventRelations = relations(event, (r) => ({
	type: r.one(eventType, {
		fields: [event.typeId],
		references: [eventType.id],
	}),
	category: r.one(eventCategory, {
		fields: [event.categoryId],
		references: [eventCategory.id],
	}),
	parentEvent: r.one(event, {
		fields: [event.parentEventId],
		references: [event.id],
		relationName: "parent_child",
	}),
	venueAllotments: r.many(venueAllotment),
	organizers: r.many(eventOrganizer),
	invitations: r.many(eventOrganizerInvitation),
	report: r.one(eventReport, {
		fields: [event.id],
		references: [eventReport.eventId],
	}),
	workflowInstances: r.many(workflowInstance),
	creator: r.one(user, {
		fields: [event.createdBy],
		references: [user.id],
	}),
}));

export const venueAllotment = pgTable(
	"venue_allotment",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.VenueAllotment>(),
		venueId: integer()
			.references(() => venue.id)
			.notNull()
			.$type<id.Venue>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		startsAt: timestamp({ mode: "string", withTimezone: true }).notNull(),
		endsAt: timestamp({ mode: "string", withTimezone: true }).notNull(),
		...fields("common", "soft-delete"),
	},
	(t) => [buildCheck("venue_allotment:ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`)],
);

export const venueAllotmentRelations = relations(venueAllotment, (r) => ({
	event: r.one(event, {
		fields: [venueAllotment.eventId],
		references: [event.id],
	}),
	venue: r.one(venue, {
		fields: [venueAllotment.venueId],
		references: [venue.id],
	}),
}));

export const eventOrganizer = pgTable(
	"event_organizer",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.EventOrganizer>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		organizationId: integer()
			.references(() => organization.id)
			.notNull()
			.$type<id.Organization>(),
		role: eventOrganizerRoleEnum().notNull(),
		invitationId: bigint({ mode: "number" })
			.references(() => eventOrganizerInvitation.id)
			.$type<id.EventOrganizerInvitation>(),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.eventId, t.organizationId).where(isNull(t.deletedAt))],
);

export const eventOrganizerRelations = relations(eventOrganizer, (r) => ({
	event: r.one(event, {
		fields: [eventOrganizer.eventId],
		references: [event.id],
	}),
	organization: r.one(organization, {
		fields: [eventOrganizer.organizationId],
		references: [organization.id],
	}),
	invitation: r.one(eventOrganizerInvitation, {
		fields: [eventOrganizer.invitationId],
		references: [eventOrganizerInvitation.id],
		relationName: "organizer_invitation",
	}),
}));

export const eventOrganizerInvitation = pgTable(
	"event_organizer_invitation",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.EventOrganizerInvitation>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		intendedRole: eventOrganizerInvitationRoleEnum().notNull(),
		invitedAt: timestamp({ mode: "string", withTimezone: true }).defaultNow().notNull(),
		invitedByUserId: bigint({ mode: "number" })
			.references(() => userRole.id)
			.notNull()
			.$type<id.UserRole>(),
		senderOrganizationId: integer()
			.references(() => organization.id)
			.notNull()
			.$type<id.Organization>(),
		recipientOrganizationId: integer()
			.references(() => organization.id)
			.notNull()
			.$type<id.Organization>(),
		respondedByUserId: bigint({ mode: "number" })
			.references(() => userRole.id)
			.$type<id.UserRole>(),
		status: eventOrganizerInvitationStatusEnum().default("pending").notNull(),
		closedAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex()
			.on(t.eventId, t.recipientOrganizationId)
			.where(sql`${t.closedAt} IS NULL AND ${t.deletedAt} IS NULL`),
		buildCheck(
			"event_organizer_invitation:to_self",
			sql`${t.senderOrganizationId} !=${t.recipientOrganizationId}`,
		),
		buildCheck(
			"event_organizer_invitation:status_update",
			sql`
			(${t.status} = 'pending' AND ${t.closedAt} is NULL)
			OR
			(${t.status} IN ('accepted', 'rejected', 'revoked', 'expired') AND ${t.closedAt} IS NOT NULL)`,
		),
	],
);

export const eventOrganizerInvitationRelations = relations(eventOrganizerInvitation, (r) => ({
	event: r.one(event, {
		fields: [eventOrganizerInvitation.eventId],
		references: [event.id],
	}),
	invitedByUser: r.one(userRole, {
		fields: [eventOrganizerInvitation.invitedByUserId],
		references: [userRole.id],
	}),
	senderOrganization: r.one(organization, {
		fields: [eventOrganizerInvitation.senderOrganizationId],
		references: [organization.id],
	}),
	recipientOrganization: r.one(organization, {
		fields: [eventOrganizerInvitation.recipientOrganizationId],
		references: [organization.id],
	}),
	respondedByUser: r.one(userRole, {
		fields: [eventOrganizerInvitation.respondedByUserId],
		references: [userRole.id],
	}),
}));

export const eventReport = pgTable(
	"event_report",
	{
		id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity().$type<id.EventReport>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		details: text().notNull(),
		submittedAt: timestamp({ mode: "string", withTimezone: true }).defaultNow().notNull(),
		...fields("common", "soft-delete"),
	},
	(t) => [unique().on(t.eventId)],
);

export const eventReportRelations = relations(eventReport, (r) => ({
	event: r.one(event, {
		fields: [eventReport.eventId],
		references: [event.id],
	}),
}));

// WORKFLOWS

// Workflow templates
export const workflowTemplate = pgTable(
	"workflow_template",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.WorkflowTemplate>(),

		name: text().notNull(),
		initialStepId: integer()
			.references(() => workflowTemplateStep.id)
			.$type<id.WorkflowTemplateStep>(),

		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex("workflow_template_unique_name")
			.on(sql`lower(${t.name})`)
			.where(sql`${t.deletedAt} IS NULL`),
		uniqueIndex().on(t.initialStepId).where(sql`${t.deletedAt} IS NULL`),
	],
);

export const workflowTemplateRelations = relations(workflowTemplate, (r) => ({
	initialStep: r.one(workflowTemplateStep, {
		fields: [workflowTemplate.initialStepId],
		references: [workflowTemplateStep.id],
		relationName: "initial_step",
	}),
	steps: r.many(workflowTemplateStep, { relationName: "steps" }),
	eventTypes: r.many(eventType),
}));

export const workflowTemplateStep = pgTable(
	"workflow_template_step",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.WorkflowTemplateStep>(),
		templateId: integer()
			.references((): AnyPgColumn => workflowTemplate.id)
			.notNull()
			.$type<id.WorkflowTemplate>(),

		name: text().notNull(),
		nextStepId: integer()
			.references((): AnyPgColumn => workflowTemplateStep.id)
			.$type<id.WorkflowTemplateStep>(),

		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex("workflow_template_step_unique_name")
			.on(t.templateId, sql`lower(${t.name})`)
			.where(sql`${t.deletedAt} IS NULL`),
		uniqueIndex().on(t.templateId, t.nextStepId).where(sql`${t.deletedAt} IS NULL`),
	],
);

export const workflowTemplateStepRelations = relations(workflowTemplateStep, (r) => ({
	template: r.one(workflowTemplate, {
		fields: [workflowTemplateStep.templateId],
		references: [workflowTemplate.id],
		relationName: "steps",
	}),
	nextStep: r.one(workflowTemplateStep, {
		fields: [workflowTemplateStep.nextStepId],
		references: [workflowTemplateStep.id],
	}),
	stepRoles: r.many(workflowTemplateStepRole),
}));

export const workflowTemplateStepRole = pgTable(
	"workflow_template_step_role",
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity().$type<id.WorkflowTemplateStepRole>(),
		stepId: integer()
			.references(() => workflowTemplateStep.id)
			.notNull()
			.$type<id.WorkflowTemplateStep>(),

		roleId: smallint()
			.references(() => role.id)
			.notNull()
			.$type<id.Role>(),

		targetGroupApprovalCriteria: workflowTargetGroupApprovalCriteriaEnum().notNull(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.stepId, t.roleId).where(sql`${t.deletedAt} IS NULL`)],
);

export const workflowTemplateStepRoleRelations = relations(workflowTemplateStepRole, (r) => ({
	step: r.one(workflowTemplateStep, {
		fields: [workflowTemplateStepRole.stepId],
		references: [workflowTemplateStep.id],
	}),
	role: r.one(role, {
		fields: [workflowTemplateStepRole.roleId],
		references: [role.id],
	}),
}));

// Workflow instances
export const workflowInstance = pgTable(
	"workflow_instance",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.WorkflowInstance>(),
		eventId: bigint({ mode: "number" })
			.references(() => event.id)
			.notNull()
			.$type<id.Event>(),
		submittedBy: bigint({ mode: "number" })
			.references(() => user.id)
			.notNull()
			.$type<id.User>(),

		initialStepId: bigint({ mode: "number" })
			.references(() => workflowInstanceStep.id)
			.$type<id.WorkflowInstanceStep>(),
		status: workflowInstanceStatusEnum().notNull(),

		completedAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common", "soft-delete"),
	},
	(t) => [
		// only one active instance per event
		uniqueIndex().on(t.eventId).where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'active'`),
	],
);

export const workflowInstanceRelations = relations(workflowInstance, (r) => ({
	event: r.one(event, {
		fields: [workflowInstance.eventId],
		references: [event.id],
	}),
	submitter: r.one(user, {
		fields: [workflowInstance.submittedBy],
		references: [user.id],
	}),
	initialStep: r.one(workflowInstanceStep, {
		fields: [workflowInstance.initialStepId],
		references: [workflowInstanceStep.id],
		relationName: "initial_step",
	}),
	steps: r.many(workflowInstanceStep, { relationName: "steps" }),
}));

export const workflowInstanceStep = pgTable(
	"workflow_instance_step",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.WorkflowInstanceStep>(),
		instanceId: bigint({ mode: "number" })
			.references((): AnyPgColumn => workflowInstance.id)
			.notNull()
			.$type<id.WorkflowInstance>(),

		nextStepId: bigint({ mode: "number" })
			.references((): AnyPgColumn => workflowInstanceStep.id)
			.$type<id.WorkflowInstanceStep>(),
		status: workflowInstanceStepStatusEnum().notNull(),
		name: text().notNull(),

		completedAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common", "soft-delete"),
	},
	(t) => [
		uniqueIndex("workflow_instance_step_unique_name")
			.on(t.instanceId, sql`lower(${t.name})`)
			.where(sql`${t.deletedAt} IS NULL`),
		uniqueIndex().on(t.instanceId, t.nextStepId).where(sql`${t.deletedAt} IS NULL`),
	],
);

export const workflowInstanceStepRelations = relations(workflowInstanceStep, (r) => ({
	instance: r.one(workflowInstance, {
		fields: [workflowInstanceStep.instanceId],
		references: [workflowInstance.id],
		relationName: "steps",
	}),
	nextStep: r.one(workflowInstanceStep, {
		fields: [workflowInstanceStep.nextStepId],
		references: [workflowInstanceStep.id],
	}),
	roles: r.many(workflowInstanceStepRole),
}));

export const workflowInstanceStepRole = pgTable(
	"workflow_instance_step_role",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.WorkflowInstanceStepRole>(),
		stepId: bigint({ mode: "number" })
			.references(() => workflowInstanceStep.id)
			.notNull()
			.$type<id.WorkflowInstanceStep>(),

		roleId: smallint()
			.references(() => role.id)
			.notNull()
			.$type<id.Role>(),

		targetGroupApprovalCriteria: workflowTargetGroupApprovalCriteriaEnum().notNull(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.stepId, t.roleId).where(sql`${t.deletedAt} IS NULL`)],
);

export const workflowInstanceStepRoleRelations = relations(workflowInstanceStepRole, (r) => ({
	step: r.one(workflowInstanceStep, {
		fields: [workflowInstanceStepRole.stepId],
		references: [workflowInstanceStep.id],
	}),
	role: r.one(role, {
		fields: [workflowInstanceStepRole.roleId],
		references: [role.id],
	}),
	targetGroups: r.many(workflowInstanceStepTargetGroup),
}));

export const workflowInstanceStepTargetGroup = pgTable(
	"workflow_instance_step_target_group",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.WorkflowInstanceStepTargetGroup>(),
		stepRoleId: bigint({ mode: "number" })
			.references(() => workflowInstanceStepRole.id)
			.notNull()
			.$type<id.WorkflowInstanceStepRole>(),

		managedEntityId: bigint({ mode: "number" })
			.references(() => managedEntity.id)
			.notNull()
			.$type<id.ManagedEntity>(),

		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.stepRoleId, t.managedEntityId).where(sql`${t.deletedAt} IS NULL`)],
);

export const workflowInstanceStepTargetGroupRelations = relations(
	workflowInstanceStepTargetGroup,
	(r) => ({
		stepRole: r.one(workflowInstanceStepRole, {
			fields: [workflowInstanceStepTargetGroup.stepRoleId],
			references: [workflowInstanceStepRole.id],
		}),
		managedEntity: r.one(managedEntity, {
			fields: [workflowInstanceStepTargetGroup.managedEntityId],
			references: [managedEntity.id],
		}),
		assignments: r.many(workflowInstanceStepAssignment),
	}),
);

export const workflowInstanceStepAssignment = pgTable(
	"workflow_instance_step_assignment",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.WorkflowInstanceStepAssignment>(),
		targetGroupId: bigint({ mode: "number" })
			.references(() => workflowInstanceStepTargetGroup.id)
			.notNull()
			.$type<id.WorkflowInstanceStepTargetGroup>(),

		userRoleId: bigint({ mode: "number" })
			.references(() => userRole.id)
			.notNull()
			.$type<id.UserRole>(),
		status: workflowInstanceStepAssignmentStatusEnum().notNull(),
		remarks: text(),

		completedAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common", "soft-delete"),
	},
	(t) => [uniqueIndex().on(t.targetGroupId, t.userRoleId).where(sql`${t.deletedAt} IS NULL`)],
);

export const workflowInstanceStepAssignmentRelations = relations(
	workflowInstanceStepAssignment,
	(r) => ({
		targetGroup: r.one(workflowInstanceStepTargetGroup, {
			fields: [workflowInstanceStepAssignment.targetGroupId],
			references: [workflowInstanceStepTargetGroup.id],
		}),
		userRole: r.one(userRole, {
			fields: [workflowInstanceStepAssignment.userRoleId],
			references: [userRole.id],
		}),
	}),
);

// NOTIFICATIONS

export const notification = pgTable(
	"notification",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.Notification>(),
		type: notificationTypeEnum().notNull(),
		data: jsonb().$type<NotificationData>().notNull(),
		scopeType: notificationScopeTypeEnum().notNull(),
		scopeId: bigint({ mode: "number" }).notNull(),
		expiresAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common"),
	},
	(t) => [index().on(t.scopeType, t.scopeId), index().on(t.type, t.scopeType, t.scopeId)],
);

export const notificationRelations = relations(notification, (r) => ({
	userStates: r.many(notificationUserState),
}));

export const notificationUserState = pgTable(
	"notification_user_state",
	{
		id: bigint({ mode: "number" })
			.primaryKey()
			.generatedAlwaysAsIdentity()
			.$type<id.NotificationUserState>(),
		notificationId: bigint({ mode: "number" })
			.references(() => notification.id, { onDelete: "cascade" })
			.notNull()
			.$type<id.Notification>(),
		userId: bigint({ mode: "number" })
			.references(() => user.id, { onDelete: "cascade" })
			.notNull()
			.$type<id.User>(),
		readAt: timestamp({ mode: "string", withTimezone: true }),
		...fields("common"),
	},
	(t) => [uniqueIndex().on(t.notificationId, t.userId), index().on(t.userId, t.readAt)],
);

export const notificationUserStateRelations = relations(notificationUserState, (r) => ({
	notification: r.one(notification, {
		fields: [notificationUserState.notificationId],
		references: [notification.id],
	}),
	user: r.one(user, {
		fields: [notificationUserState.userId],
		references: [user.id],
	}),
}));

// === Helpers
type PgStringTimestamp = ReturnType<typeof timestamp<"string">>;
type Scope = "common" | "soft-delete";
type CommonFields = {
	createdAt: NotNull<HasDefault<PgStringTimestamp>>;
	updatedAt: NotNull<HasDefault<PgStringTimestamp>>;
};
type SoftDeleteFields = {
	deletedAt: PgStringTimestamp;
};
type FieldsFor<T extends readonly Scope[]> = ("common" extends T[number]
	? CommonFields
	: Record<never, never>) &
	("soft-delete" extends T[number] ? SoftDeleteFields : Record<never, never>);

function fields<const T extends readonly Scope[]>(...scopes: T): FieldsFor<T> {
	return {
		...(scopes.includes("common") && {
			createdAt: timestamp({ mode: "string", withTimezone: true }).defaultNow().notNull(),
			updatedAt: timestamp({ mode: "string", withTimezone: true })
				.defaultNow()
				.$onUpdate(() => sql`now()`)
				.notNull(),
		}),
		...(scopes.includes("soft-delete") && {
			deletedAt: timestamp({
				mode: "string",
				withTimezone: true,
			}),
		}),
	} as FieldsFor<T>;
}
