import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { assert } from "vitest";
import { db, schema } from "@/db/index.js";
import { hashPassword } from "@/lib/argon2.js";
import { orderWorkflowSteps } from "@/lib/helpers.js";
import { findEventById } from "@/modules/event/repository.js";
import { createEvent, getEvent, submitEvent } from "@/modules/event/service.js";
import { respondToAssignments } from "@/modules/me/approval-assignments/service.js";

export async function createTestUser(data?: Partial<typeof schema.user.$inferInsert>) {
	const [user] = await db
		.insert(schema.user)
		.values({
			fullName: "Test User",
			email: `test-${nanoid()}@tkmce.ac.in`,
			passwordHash: await hashPassword("password123"),
			type: "admin",
			...data,
		})
		.returning();
	if (!user) throw new Error("Failed to create test user");
	return user;
}

export async function createTestOrganizationType(
	data?: Partial<typeof schema.organizationType.$inferInsert>,
) {
	const [orgType] = await db
		.insert(schema.organizationType)
		.values({
			name: `org-type-${nanoid()}`,
			...data,
		})
		.returning();
	if (!orgType) throw new Error("Failed to create test organization type");
	return orgType;
}

export async function createTestOrganization(data: {
	name?: string;
	organizationTypeId: id.OrganizationType;
	parentOrganizationId?: id.Organization;
}) {
	const [org] = await db
		.insert(schema.organization)
		.values({
			name: data.name ?? `org-${nanoid()}`,
			organizationTypeId: data.organizationTypeId,
			parentOrganizationId: data.parentOrganizationId,
		})
		.returning();
	if (!org) throw new Error("Failed to create test organization");
	return org;
}

export async function getManagedEntity(data: {
	managedEntityType: ManagedEntityType;
	refId: id.Organization | id.Venue | id.Facility;
}) {
	const entity = await db.query.managedEntity.findFirst({
		where: and(
			eq(schema.managedEntity.managedEntityType, data.managedEntityType),
			eq(schema.managedEntity.refId, data.refId),
		),
	});
	return entity;
}

export async function getManagedEntityForOrganization(organizationId: id.Organization) {
	let managedentity = await db.query.managedEntity.findFirst({
		where: and(
			eq(schema.managedEntity.managedEntityType, "organization"),
			eq(schema.managedEntity.refId, organizationId),
		),
	});

	if (!managedentity) {
		[managedentity] = await db
			.insert(schema.managedEntity)
			.values({
				managedEntityType: "organization",
				refId: organizationId,
			})
			.returning();
	}

	if (!managedentity) throw new Error("Failed to create or find managed entity");
	return managedentity;
}

export async function createTestEventType(data: {
	name?: string;
	workflowTemplateId: id.WorkflowTemplate;
}) {
	const [eventType] = await db
		.insert(schema.eventType)
		.values({
			name: data.name ?? `event-type-${nanoid()}`,
			workflowTemplateId: data.workflowTemplateId,
			isActive: true,
			venuePolicy: "optional",
			collaborationPolicy: "optional",
		})
		.returning();
	if (!eventType) throw new Error("Failed to create test event type");
	return eventType;
}

export async function createTestEventCategory(
	data?: Partial<typeof schema.eventCategory.$inferInsert>,
) {
	const [category] = await db
		.insert(schema.eventCategory)
		.values({
			name: `category-${nanoid()}`,
			...data,
		})
		.returning();
	if (!category) throw new Error("Failed to create test event category");
	return category;
}

export async function createTestWorkflowTemplate(
	data?: Partial<typeof schema.workflowTemplate.$inferInsert>,
) {
	const [template] = await db
		.insert(schema.workflowTemplate)
		.values({
			name: `template-${nanoid()}`,
			...data,
		})
		.returning();
	if (!template) throw new Error("Failed to create test workflow template");
	return template;
}

export async function createTestWorkflowStep(data: {
	templateId: id.WorkflowTemplate;
	name?: string;
	nextStepId?: id.WorkflowTemplateStep;
}) {
	const [step] = await db
		.insert(schema.workflowTemplateStep)
		.values({
			templateId: data.templateId,
			name: data.name ?? `step-${nanoid()}`,
			nextStepId: data.nextStepId,
		})
		.returning();
	if (!step) throw new Error("Failed to create test workflow step");
	return step;
}

export async function createTestRole(data: {
	name?: string;
	managedEntityType: ManagedEntityType;
	typeRefId: id.OrganizationType | id.VenueType | id.FacilityType;
}) {
	const [newRole] = await db
		.insert(schema.role)
		.values({
			name: data.name ?? `role-${nanoid()}`,
			managedEntityType: data.managedEntityType,
			typeRefId: data.typeRefId,
		})
		.returning();
	if (!newRole) throw new Error("Failed to create test role");
	return newRole;
}

export async function createTestManagedEntity(data: {
	managedEntityType: ManagedEntityType;
	refId: id.Organization | id.Venue | id.Facility;
}) {
	const [entity] = await db
		.insert(schema.managedEntity)
		.values({
			managedEntityType: data.managedEntityType,
			refId: data.refId,
		})
		.returning();
	if (!entity) throw new Error("Failed to create test managed entity");
	return entity;
}

export async function createTestUserRole(data: {
	userId: id.User;
	roleId: id.Role;
	managedEntityId: id.ManagedEntity;
}) {
	const [userRole] = await db
		.insert(schema.userRole)
		.values({
			userId: data.userId,
			roleId: data.roleId,
			managedEntityId: data.managedEntityId,
		})
		.returning();
	if (!userRole) throw new Error("Failed to create test user role");
	return userRole;
}

export async function grantPermissionToRole(roleId: id.Role, permissionCode: UserPermissionCode) {
	let [perm] = await db
		.select()
		.from(schema.permission)
		.where(eq(schema.permission.code, permissionCode));

	if (!perm) {
		[perm] = await db
			.insert(schema.permission)
			.values({
				type: "user",
				code: permissionCode,
				description: `Description for ${permissionCode}`,
			})
			.returning();
	}

	if (!perm) throw new Error(`Failed to ensure permission ${permissionCode} exists`);

	await db
		.insert(schema.rolePermission)
		.values({
			roleId,
			permissionId: perm.id,
		})
		.onConflictDoNothing();
}

export async function createTestWorkflowStepRole(data: {
	stepId: id.WorkflowTemplateStep;
	roleId: id.Role;
	targetGroupApprovalCriteria?: (typeof schema.workflowTargetGroupApprovalCriteriaEnum.enumValues)[number];
}) {
	const [stepRole] = await db
		.insert(schema.workflowTemplateStepRole)
		.values({
			stepId: data.stepId,
			roleId: data.roleId,
			targetGroupApprovalCriteria: data.targetGroupApprovalCriteria ?? "all",
		})
		.returning();
	if (!stepRole) throw new Error("Failed to create test workflow step role");
	return stepRole;
}

export async function allowParentType(
	childTypeId: id.OrganizationType,
	parentTypeId: id.OrganizationType,
) {
	await db
		.insert(schema.organizationTypeAllowedParent)
		.values({
			childTypeId,
			parentTypeId,
		})
		.onConflictDoNothing();
}

export async function createBasicEventSetup() {
	const admin = await createTestUser({ type: "admin" });
	const orgType = await createTestOrganizationType();
	const hostOrg = await createTestOrganization({
		organizationTypeId: orgType.id,
	});

	const template = await createTestWorkflowTemplate();
	const initialStep = await createTestWorkflowStep({
		templateId: template.id,
		name: "Initial Step",
	});

	const role = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
	});

	await createTestWorkflowStepRole({
		stepId: initialStep.id,
		roleId: role.id,
		targetGroupApprovalCriteria: "any",
	});

	await db
		.update(schema.workflowTemplate)
		.set({ initialStepId: initialStep.id })
		.where(eq(schema.workflowTemplate.id, template.id));

	const eventType = await createTestEventType({
		workflowTemplateId: template.id,
	});

	const category = await createTestEventCategory();

	const hostME = await getManagedEntity({
		managedEntityType: "organization",
		refId: hostOrg.id,
	});
	if (!hostME) throw new Error("Expected managed entity for host organization");

	const endUser = await createTestUser({ type: "end_user" });
	const endUserRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
	});
	await grantPermissionToRole(endUserRole.id, "event:manage" as UserPermissionCode);
	await createTestUserRole({
		userId: endUser.id,
		roleId: endUserRole.id,
		managedEntityId: hostME.id,
	});

	return {
		admin,
		endUser,
		orgType,
		hostOrg,
		eventType,
		category,
	};
}

export async function createOrganizerTestSetup() {
	const setup = await createBasicEventSetup();

	const hostME = await getManagedEntity({
		managedEntityType: "organization",
		refId: setup.hostOrg.id,
	});
	if (!hostME) throw new Error("Expected managed entity for host organization");
	const mockRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: setup.orgType.id,
	});

	await grantPermissionToRole(
		mockRole.id,
		"event_organizer_invitation:respond" as UserPermissionCode,
	);
	await grantPermissionToRole(mockRole.id, "event:manage" as UserPermissionCode);

	const userRole = await createTestUserRole({
		userId: setup.admin.id,
		roleId: mockRole.id,
		managedEntityId: hostME.id,
	});

	const actor = {
		id: setup.admin.id,
		type: "admin" as const,
	};

	const createdEvent = await createEvent(
		actor,
		createTestEventBody({
			organizationId: setup.hostOrg.id,
			title: `Event-${nanoid()}`,
			typeId: setup.eventType.id,
			categoryId: setup.category.id,
			requestDetails: "Setup event",
		}),
	);
	const event = await findEventById(createdEvent.id);
	if (!event) throw new Error("Failed to fetch created event");

	return {
		...setup,
		event,
		userRole,
		mockRole,
	};
}

export function createTestEventBody(overrides: {
	organizationId: id.Organization;
	typeId: id.EventType;
	categoryId: id.EventCategory;
	title?: string;
	// biome-ignore lint/suspicious/noExplicitAny: testing purpose
	expectedParticipants?: any;
	requestDetails?: string;
	startsAt?: string;
	endsAt?: string;
}) {
	return {
		organizationId: overrides.organizationId,
		title: overrides.title ?? "Test Event",
		typeId: overrides.typeId,
		categoryId: overrides.categoryId,
		expectedParticipants:
			overrides.expectedParticipants !== undefined ? overrides.expectedParticipants : 10,
		requestDetails: overrides.requestDetails ?? "Testing host auto-creation",
		startsAt: overrides.startsAt ?? new Date(Date.now() + 86400000).toISOString(),
		endsAt: overrides.endsAt ?? new Date(Date.now() + 172800000).toISOString(),
	};
}

export async function createAndSubmitBasicEvent() {
	const { admin, hostOrg, eventType, category } = await createBasicEventSetup();

	const event = await createEvent(
		{ id: admin.id, type: "admin" },
		{
			organizationId: hostOrg.id,
			title: "Submit Test Event",
			typeId: eventType.id,
			categoryId: category.id,
			expectedParticipants: 10,
			requestDetails: "Testing submission",
			startsAt: new Date(Date.now() + 86400000).toISOString(),
			endsAt: new Date(Date.now() + 172800000).toISOString(),
		},
	);
	const eventFound = await findEventById(event.id);
	if (eventFound == null) throw new Error("Event not found after creation");
	const fullEvent = await getEvent(eventFound);

	await submitEvent({ id: admin.id, type: "admin" }, fullEvent);
	return {
		admin,
		hostOrg,
		eventType,
		category,
		fullEvent,
		event,
		eventFound,
	};
}

// AI CODE FROM HERE. ANALYZE CAREFULLY AND SALVAGE CODE

export async function createApprovalWorkflowSetup() {
	const admin = await createTestUser({ type: "admin" });

	//
	// Users
	//

	const advisor = await createTestUser();

	const hod1 = await createTestUser();
	const hod2 = await createTestUser();

	const principal1 = await createTestUser();
	const principal2 = await createTestUser();

	//
	// Organization
	//

	const orgType = await createTestOrganizationType();

	const hostOrg = await createTestOrganization({
		organizationTypeId: orgType.id,
	});

	const managedEntity = await getManagedEntityForOrganization(hostOrg.id);

	assert(managedEntity != null);

	//
	// Workflow Template
	//

	const template = await createTestWorkflowTemplate();

	const advisorStep = await createTestWorkflowStep({
		templateId: template.id,
		name: "Faculty Advisor",
	});

	const hodStep = await createTestWorkflowStep({
		templateId: template.id,
		name: "HOD",
	});

	const principalStep = await createTestWorkflowStep({
		templateId: template.id,
		name: "Principal",
	});

	await db
		.update(schema.workflowTemplateStep)
		.set({
			nextStepId: hodStep.id,
		})
		.where(eq(schema.workflowTemplateStep.id, advisorStep.id));

	await db
		.update(schema.workflowTemplateStep)
		.set({
			nextStepId: principalStep.id,
		})
		.where(eq(schema.workflowTemplateStep.id, hodStep.id));

	await db
		.update(schema.workflowTemplate)
		.set({
			initialStepId: advisorStep.id,
		})
		.where(eq(schema.workflowTemplate.id, template.id));

	//
	// Roles
	//

	const advisorRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
		name: "Faculty Advisor",
	});

	const hodRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
		name: "HOD",
	});

	const principalRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
		name: "Principal",
	});

	//
	// Step Roles
	//

	await createTestWorkflowStepRole({
		stepId: advisorStep.id,
		roleId: advisorRole.id,
		targetGroupApprovalCriteria: "all",
	});

	await createTestWorkflowStepRole({
		stepId: hodStep.id,
		roleId: hodRole.id,
		targetGroupApprovalCriteria: "all",
	});

	await createTestWorkflowStepRole({
		stepId: principalStep.id,
		roleId: principalRole.id,
		targetGroupApprovalCriteria: "any",
	});

	//
	// User Roles
	//

	await createTestUserRole({
		userId: advisor.id,
		roleId: advisorRole.id,
		managedEntityId: managedEntity.id,
	});

	await createTestUserRole({
		userId: hod1.id,
		roleId: hodRole.id,
		managedEntityId: managedEntity.id,
	});

	await createTestUserRole({
		userId: hod2.id,
		roleId: hodRole.id,
		managedEntityId: managedEntity.id,
	});

	await createTestUserRole({
		userId: principal1.id,
		roleId: principalRole.id,
		managedEntityId: managedEntity.id,
	});

	await createTestUserRole({
		userId: principal2.id,
		roleId: principalRole.id,
		managedEntityId: managedEntity.id,
	});

	//
	// Event
	//

	const eventType = await createTestEventType({
		workflowTemplateId: template.id,
	});

	const category = await createTestEventCategory();

	const event = await createEvent(
		{ id: admin.id, type: "admin" },
		{
			organizationId: hostOrg.id,
			title: "Workflow Progression Test",
			typeId: eventType.id,
			categoryId: category.id,
			expectedParticipants: 100,
			requestDetails: "Workflow testing",
			startsAt: new Date(Date.now() + 86400000).toISOString(),
			endsAt: new Date(Date.now() + 172800000).toISOString(),
		},
	);

	const eventFound = await findEventById(event.id);
	assert(eventFound != null);

	const fullEvent = await getEvent(eventFound);

	await submitEvent(
		{
			id: admin.id,
			type: "admin",
		},
		fullEvent,
	);

	return {
		admin,

		event,
		eventFound,
		fullEvent,

		hostOrg,
		eventType,
		category,

		template,

		approvers: {
			advisor,

			hod1,
			hod2,

			principal1,
			principal2,
		},

		roles: {
			advisor: advisorRole,
			hod: hodRole,
			principal: principalRole,
		},

		steps: {
			advisor: advisorStep,
			hod: hodStep,
			principal: principalStep,
		},
	};
}
export async function getWorkflowForEvent(eventId: id.Event) {
	const instance = await db.query.workflowInstance.findFirst({
		where: eq(schema.workflowInstance.eventId, eventId),
		with: {
			steps: {
				with: {
					roles: {
						with: {
							targetGroups: {
								with: {
									assignments: {
										columns: {
											id: true,
											userRoleId: true,
											status: true,
											remarks: true,
											completedAt: true,
										},
									},
								},
							},
						},
					},
				},
			},
		},
	});

	assert(instance != null);
	assert(instance.initialStepId != null);

	const orderedSteps = orderWorkflowSteps(instance.steps, instance.initialStepId);

	return {
		instance,
		steps: orderedSteps,
		activeStep: orderedSteps.find((s) => s.status === "active") ?? null,
	};
}

export function getAssignmentsForStep(
	workflow: Awaited<ReturnType<typeof getWorkflowForEvent>>,
	stepIndex: number,
) {
	return workflow.steps[stepIndex]?.roles[0]?.targetGroups[0]?.assignments;
}

export async function getWorkflowAssignmentForUser(userId: number, eventId: number) {
	const assignments = await db.query.workflowInstanceStepAssignment.findMany({
		where: (t, { isNull }) => isNull(t.deletedAt),
		with: {
			userRole: true,
			targetGroup: {
				with: {
					stepRole: {
						with: {
							step: {
								with: {
									instance: true,
								},
							},
						},
					},
				},
			},
		},
	});

	const assignment = assignments.find(
		(a) => a.userRole.userId === userId && a.targetGroup.stepRole.step.instance.eventId === eventId,
	);

	assert(assignment != null);

	return assignment;
}
export async function approveCurrentAssignment(approver: AuthenticatedUser, eventId: id.Event) {
	const assignment = await getWorkflowAssignmentForUser(approver.id, eventId);

	await respondToAssignments(approver, eventId, {
		assignmentIds: [assignment.id],
		decision: "approved",
	});

	return assignment;
}
export async function setupRecipientUser(
	organizationId: id.Organization,
	organizationTypeId: id.OrganizationType,
) {
	const user = await createTestUser({ type: "end_user" });
	const role = await createTestRole({
		managedEntityType: "organization",
		typeRefId: organizationTypeId,
	});
	await grantPermissionToRole(role.id, "event_organizer_invitation:respond" as UserPermissionCode);

	const me = await getManagedEntity({
		managedEntityType: "organization",
		refId: organizationId,
	});
	if (me == null) throw new Error("Expected managed entity for recipient organization");

	await createTestUserRole({
		userId: user.id,
		roleId: role.id,
		managedEntityId: me.id,
	});

	return { user, role };
}

export async function createTestVenueType(data?: Partial<typeof schema.venueType.$inferInsert>) {
	const [venueType] = await db
		.insert(schema.venueType)
		.values({
			name: `venue-type-${nanoid()}`,
			...data,
		})
		.returning();
	if (!venueType) throw new Error("Failed to create test venue type");
	return venueType;
}

export async function createTestVenue(data: {
	venueTypeId: id.VenueType;
	name?: string;
	accessLevel?: "public" | "private";
	isAvailable?: boolean;
	unavailabilityReason?: string;
	maxCapacity?: number;
}) {
	const [venue] = await db
		.insert(schema.venue)
		.values({
			name: data.name ?? `venue-${nanoid()}`,
			venueTypeId: data.venueTypeId,
			accessLevel: data.accessLevel ?? "public",
			isAvailable: data.isAvailable ?? true,
			unavailabilityReason: data.unavailabilityReason ?? null,
			maxCapacity: data.maxCapacity ?? 100,
		})
		.returning();
	if (!venue) throw new Error("Failed to create test venue");
	return venue;
}

export async function setupWorkflowTestEnvironment(options?: { noInitialStep?: boolean }) {
	const admin = await createTestUser({ type: "admin" });

	const orgType = await createTestOrganizationType();
	const eventOrg = await createTestOrganization({ organizationTypeId: orgType.id });
	const orgME = await getManagedEntity({ managedEntityType: "organization", refId: eventOrg.id });
	if (!orgME) throw new Error("Org ME missing");

	const roleCoord = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
		name: "coordinator",
	});
	const roleFaculty = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
		name: "faculty",
	});

	// Workflow Template
	const template = await createTestWorkflowTemplate();
	const step1 = await createTestWorkflowStep({ templateId: template.id, name: "Step1 ANY" });
	const step2 = await createTestWorkflowStep({ templateId: template.id, name: "Step2 ALL" });

	await db
		.update(schema.workflowTemplateStep)
		.set({ nextStepId: step2.id })
		.where(eq(schema.workflowTemplateStep.id, step1.id));

	if (!options?.noInitialStep) {
		await db
			.update(schema.workflowTemplate)
			.set({ initialStepId: step1.id })
			.where(eq(schema.workflowTemplate.id, template.id));
	}

	await createTestWorkflowStepRole({
		stepId: step1.id,
		roleId: roleCoord.id,
		targetGroupApprovalCriteria: "any",
	});
	await createTestWorkflowStepRole({
		stepId: step2.id,
		roleId: roleFaculty.id,
		targetGroupApprovalCriteria: "all",
	});

	const eventType = await createTestEventType({ workflowTemplateId: template.id });
	const category = await createTestEventCategory();

	// Assignees
	const coord1 = await createTestUser({ type: "end_user" });
	const coord2 = await createTestUser({ type: "end_user" });
	const faculty1 = await createTestUser({ type: "end_user" });
	const faculty2 = await createTestUser({ type: "end_user" });

	await createTestUserRole({ userId: coord1.id, roleId: roleCoord.id, managedEntityId: orgME.id });
	await createTestUserRole({ userId: coord2.id, roleId: roleCoord.id, managedEntityId: orgME.id });
	await createTestUserRole({
		userId: faculty1.id,
		roleId: roleFaculty.id,
		managedEntityId: orgME.id,
	});
	await createTestUserRole({
		userId: faculty2.id,
		roleId: roleFaculty.id,
		managedEntityId: orgME.id,
	});

	// Add manage event permission to hostUser so they can act as host
	const hostUser = await createTestUser({ type: "end_user" });
	const hostRole = await createTestRole({
		managedEntityType: "organization",
		typeRefId: orgType.id,
	});
	await createTestUserRole({ userId: hostUser.id, roleId: hostRole.id, managedEntityId: orgME.id });

	// Provide permission to hostUser to prevent setup failures
	await grantPermissionToRole(hostRole.id, "event:manage");

	return {
		admin,
		hostUser,
		eventOrg,
		eventType,
		category,
		template,
		coord1,
		coord2,
		faculty1,
		faculty2,
	};
}

export function createMockExpressContext(headers: Record<string, string> = {}) {
	const req = {
		headers,
		user: undefined,
		// biome-ignore lint/suspicious/noExplicitAny: Mocks
	} as any;
	const res = {
		status: () => res,
		json: () => res,
		clearCookie: () => res,
		cookie: () => res,
		sendStatus: () => res,
		// biome-ignore lint/suspicious/noExplicitAny: Mocks
	} as any;
	return { req, res };
}

export async function createTestPermission(data?: {
	code?: UserPermissionCode;
	description?: string;
}) {
	const [p] = await db
		.insert(schema.permission)
		.values({
			type: "user",
			code: data?.code ?? (`PERM_${nanoid()}` as UserPermissionCode),
			description: data?.description ?? "Test permission",
		})
		.returning();
	if (!p) throw new Error("Failed to create test permission");
	return p;
}

export async function assignUserRole(data: {
	userId: id.User;
	roleId: id.Role;
	managedEntityId: id.ManagedEntity;
	isActive?: boolean;
}) {
	const [ur] = await db
		.insert(schema.userRole)
		.values({
			userId: data.userId,
			roleId: data.roleId,
			managedEntityId: data.managedEntityId,
			isActive: data.isActive ?? true,
		})
		.returning();
	if (!ur) throw new Error("Failed to assign user role");
	return ur;
}

export async function assignRolePermission(data: { roleId: id.Role; permissionId: id.Permission }) {
	const [rp] = await db
		.insert(schema.rolePermission)
		.values({
			roleId: data.roleId,
			permissionId: data.permissionId,
		})
		.returning();
	if (!rp) throw new Error("Failed to assign role permission");
	return rp;
}

export async function createTestFacilityType(
	data?: Partial<typeof schema.facilityType.$inferInsert>,
) {
	const [type] = await db
		.insert(schema.facilityType)
		.values({
			name: data?.name ?? `TestFacilityType-${nanoid()}`,
			...data,
		})
		.returning();

	if (!type) throw new Error("Failed to create facility type in test helper");
	return type;
}

export async function createTestFacilityProvider(
	data: typeof schema.facilityProvider.$inferInsert,
) {
	const [provider] = await db.insert(schema.facilityProvider).values(data).returning();

	if (!provider) throw new Error("Failed to create facility provider in test helper");
	return provider;
}

export async function createTestVenueAllotment(data: typeof schema.venueAllotment.$inferInsert) {
	const [allotment] = await db.insert(schema.venueAllotment).values(data).returning();

	if (!allotment) throw new Error("Failed to create venue allotment in test helper");
	return allotment;
}
