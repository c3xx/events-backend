import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors.js";
import { orderWorkflowSteps, unreachable } from "@/lib/helpers.js";
import * as eventTypeRepository from "@/modules/event-type/repository.js";
import * as notificationService from "@/modules/notification/service.js";
import * as organizationRepository from "@/modules/organization/repository.js";
import * as permissionRepository from "@/modules/permission/repository.js";
import * as roleRepository from "@/modules/role/repository.js";
import * as userRepository from "@/modules/user/repository.js";
import * as workflowTemplateRepository from "@/modules/workflow-template/repository.js";
import * as authorityRepository from "@/repositories/managed-entity-authority.js";
import * as repository from "./repository.js";
import type * as schemas from "./schema.js";
import type { EventScope } from "./scopes.js";
import * as workflowInstanceRepository from "./workflow-instance/repository.js";

export async function createEvent(user: AuthenticatedUser, input: schemas.CreateEventSchema) {
	if (new Date(input.startsAt) < new Date()) {
		throw new ForbiddenError("Event cannot start in the past");
	}

	if (
		!(await permissionRepository.hasPermissionInManagedEntity(
			user,
			"organization",
			[input.organizationId],
			"event:manage",
		))
	) {
		throw new ForbiddenError("You do not have any required permission for this");
	}

	if ((await organizationRepository.getOrganization(input.organizationId)) == null) {
		throw new NotFoundError("Organization not found");
	}
	const eventType = await eventTypeRepository.getEventType(input.typeId);
	if (eventType == null) {
		throw new NotFoundError("Event type not found");
	} else if (eventType.isActive === false) {
		throw new ConflictError("Event type is inactive");
	}
	if (
		input.parentEventId != null &&
		(await repository.findEventById(input.parentEventId)) == null
	) {
		throw new NotFoundError("Parent event not found");
	}
	if (Date.parse(input.startsAt) < Date.now() || Date.parse(input.endsAt) < Date.now()) {
		throw new BadRequestError("Must not be able to create events in the past");
	}

	return await repository.createEvent({
		organizationId: input.organizationId,
		title: input.title,
		typeId: input.typeId,
		categoryId: input.categoryId,
		expectedParticipants: input.expectedParticipants,
		requestDetails: input.requestDetails,
		startsAt: input.startsAt,
		endsAt: input.endsAt,
		parentEventId: input.parentEventId,
		createdBy: user.id,
	});
}

export async function updateEvent(
	user: AuthenticatedUser,
	event: EventScope["event"],
	input: schemas.UpdateEventSchema,
) {
	if (event.status !== "draft") throw new BadRequestError("Only draft events can be modified");

	const hostOrganizers = event.organizers.filter((organizer) => organizer.role === "host");
	if (hostOrganizers.length !== 1 || hostOrganizers[0] == null) unreachable();
	const hostOrganizer = hostOrganizers[0]; // note: only host can do stuff.

	const hasAccess = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[hostOrganizer.organization.id],
		"event:manage",
	);

	if (!hasAccess) {
		throw new ForbiddenError("You do not have permission to update this event");
	}

	const result = await repository.updateEvent({
		id: event.id,
		title: input.title,
		typeId: input.typeId,
		categoryId: input.categoryId,
		expectedParticipants: input.expectedParticipants,
		requestDetails: input.requestDetails,
		startsAt: input.startsAt,
		endsAt: input.endsAt,
		parentEventId: input.parentEventId,
	});
	return result;
}

export async function getEvent(event: EventScope["event"]) {
	return event;
}

export async function getEvents(user: AuthenticatedUser, filter: schemas.GetEventsQuerySchema) {
	const userOrganizations = await userRepository.getUserOrganizations(user.id, "event:view_own");
	if (userOrganizations.length === 0) return [];
	const userOrganizationsIds = userOrganizations.map((org) => org.id);

	return await repository.findEvents({
		organizationIds: userOrganizationsIds,
		status: filter.status,
		typeId: filter.typeId,
	});
}

type InstanceInsertData = {
	eventId: id.Event;
	submittedBy: id.UserRole;
	steps: {
		name: string;
		roles: {
			roleId: id.Role;
			targetGroupApprovalCriteria: WorkflowTargetGroupApprovalCriteria;
			targetGroups: {
				managedEntityId: id.ManagedEntity;
				userRoleIds: id.UserRole[];
			}[];
		}[];
	}[];
};

export async function submitEvent(user: AuthenticatedUser, event: EventScope["event"]) {
	const host = event.organizers.find((o) => o.role === "host");
	if (!host) {
		throw new NotFoundError("Host organizer not found");
	}

	const organizerOrganizationIds = event.organizers.map((organizer) => organizer.organization.id);

	const organizerOrganization =
		await organizationRepository.getOrganizationsByIds(organizerOrganizationIds);

	const inactiveOrganizerOrganizations = organizerOrganization.filter((org) => !org.isActive);

	if (inactiveOrganizerOrganizations.length > 0) {
		throw new ConflictError(
			`Cannot submit an event with inactive organizer organizations. Remove them and re-submit.`,
			inactiveOrganizerOrganizations,
		);
	}

	// Only host organization can submit event
	const hasPermission = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[host.organization.id],
		"event:manage",
	);
	if (!hasPermission) {
		throw new ForbiddenError("You do not have any required permission for this");
	}

	const existing = await workflowInstanceRepository.findActiveInstance(event.id);
	if (existing) {
		throw new ConflictError("An active workflow instance already exists for this event");
	}

	const eventType = await eventTypeRepository.getEventType(event.type.id);
	if (!eventType) {
		throw new NotFoundError("Event type not found");
	}

	if (!eventType.isActive) {
		throw new ForbiddenError("Event cannot be submitted as the event type is inactive.");
	}

	const template = await workflowTemplateRepository.findByIdWithRoles(
		eventType.workflowTemplate.id,
	);
	if (!template) {
		throw new NotFoundError("Workflow template not found");
	}
	if (template.initialStepId == null || template.steps.length === 0) {
		throw new ConflictError("Workflow template has no steps configured");
	}

	const orderedSteps = orderWorkflowSteps(template.steps, template.initialStepId);

	const organizerOrgIds = event.organizers.map((o) => o.organization.id);
	const venueIds = event.venueAllotments.map((va) => va.venue.id);
	const facilityIds = event.facilities
		.map((f) => f.facility.id)
		.concat(event.venueAllotments.flatMap((va) => va.facilities.map((f) => f.facility.id)));

	const facilities = await workflowInstanceRepository
		.findFacilityManagedEntities(facilityIds)
		.then((facilities) =>
			facilities.filter((facility) => facility.workflowParticipationPolicy === "include"),
		);

	const allVenueIds = venueIds.concat(
		facilities.flatMap(({ providers }) =>
			providers.filter((provider) => provider.type === "venue").map((provider) => provider.id),
		),
	);
	const venues = await workflowInstanceRepository.findVenueManagedEntities(allVenueIds);

	const allOrganizationIds = organizerOrgIds.concat(
		venues.map((venue) => venue.parentOrganizationId).filter((pid) => pid != null),
		facilities.flatMap(({ providers }) =>
			providers
				.filter((provider) => provider.type === "organization")
				.map((provider) => provider.id),
		),
	);

	const orgManagedEntities =
		await workflowInstanceRepository.findAncestorOrganizationManagedEntities(allOrganizationIds); // all responsible organizations + their ancestors

	const allManagedEntities: {
		managedEntityId: id.ManagedEntity;
		managedEntityType: ManagedEntityType;
		typeRefId: id.OrganizationType | id.VenueType | id.FacilityType;
	}[] = [
		...orgManagedEntities,
		...venues.map((v) => ({
			managedEntityId: v.managedEntityId,
			managedEntityType: v.managedEntityType,
			typeRefId: v.typeRefId,
		})),
		...facilities.map((f) => ({
			managedEntityId: f.managedEntityId,
			managedEntityType: f.managedEntityType,
			typeRefId: f.typeRefId,
		})),
	];
	const allManagedEntityIds = allManagedEntities.map((e) => e.managedEntityId);

	const roleIds = Array.from(
		new Set(orderedSteps.flatMap((step) => step.stepRoles.map((stepRole) => stepRole.role.id))),
	);

	const assignments = await roleRepository.findAssignmentsForRoles(roleIds, allManagedEntityIds); // Find the userRole of all roles in the related managed entities

	const entitiesByTypeAndKind = new Map<string, id.ManagedEntity[]>();
	// create a map for storing (enityType,typeRef)=>managedEnitityIds[]
	// e.g (Organization, club)=>[CodingClub, CSI]

	for (const entity of allManagedEntities) {
		const key = `${entity.managedEntityType}:${entity.typeRefId}`;

		if (!entitiesByTypeAndKind.has(key)) {
			entitiesByTypeAndKind.set(key, []);
		}

		const managedEntityIds = entitiesByTypeAndKind.get(key);
		if (managedEntityIds == null) unreachable();
		managedEntityIds.push(entity.managedEntityId);
	}

	const assignmentMap = new Map<string, id.UserRole[]>();
	//create a map for storing (roleId,enityId)=>userRoleIds[]
	// e.g (clubHead, CodingClub)=>[userRole A,userRole B]
	for (const assignment of assignments) {
		const key = `${assignment.roleId}:${assignment.managedEntityId}`;

		if (!assignmentMap.has(key)) {
			assignmentMap.set(key, []);
		}

		const userRoleIds = assignmentMap.get(key);
		if (userRoleIds == null) unreachable();
		userRoleIds.push(assignment.userRoleId);
	}

	const steps: InstanceInsertData["steps"] = [];

	for (const step of orderedSteps) {
		const resolvedRoles: InstanceInsertData["steps"][number]["roles"] = [];

		for (const stepRole of step.stepRoles) {
			//A step can have multiple roles
			const role = stepRole.role;

			const matchingEntityIds =
				entitiesByTypeAndKind.get(`${role.managedEntityType}:${role.typeRefId}`) ?? []; //get enities which has the given role

			const targetGroups = matchingEntityIds.map((managedEntityId) => ({
				managedEntityId,
				userRoleIds: assignmentMap.get(`${role.id}:${managedEntityId}`) ?? [], //get userRole with the role under the given entity
			}));

			resolvedRoles.push({
				roleId: role.id,
				targetGroupApprovalCriteria: stepRole.targetGroupApprovalCriteria,
				targetGroups,
			});
		}

		steps.push({
			name: step.name,
			roles: resolvedRoles,
		});
	}

	const result = await workflowInstanceRepository.insertWorkflowInstance({
		eventId: event.id,
		submittedBy: user.id,
		steps,
	});

	const firstStepName = orderedSteps[0]?.name ?? "";

	// O1: notify organizers — event submitted + first stage is now active
	notificationService
		.sendWorkflowSubmittedNotification(
			event.id,
			event.title,
			firstStepName,
			event.startsAt,
			event.endsAt,
		)
		.catch(() => {});

	// F1: notify approvers who have pending assignments on the first step
	notificationService
		.sendStepActivatedNotification(
			result.initialStepId,
			event.title,
			firstStepName,
			event.startsAt,
			event.endsAt,
		)
		.catch(() => {});

	return result;
}

export async function getParentableEvents(
	user: AuthenticatedUser,
	parentableFor: schemas.GetParentableEventsSchema,
) {
	const hasPermission = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[parentableFor.organizationId],
		"event:manage",
	);
	if (!hasPermission) throw new ForbiddenError("You don't have permission to view this");

	return repository.findParentableEvents(parentableFor);
}

export async function getVenueCandidates(user: AuthenticatedUser, event: EventScope["event"]) {
	const host = event.organizers.find((o) => o.role === "host");
	if (host == null) throw new NotFoundError("Host organizer not found");

	const hasDirectPermission = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[host.organization.id],
		"event:manage",
	);
	if (!hasDirectPermission)
		throw new ForbiddenError("You don't have permission to manage this event");

	const associatedOrganizationIds = event.organizers
		.filter((organizer) => organizer.role === "host" || organizer.role === "co_host")
		.map((organizer) => organizer.organization.id);

	// todo: include reasons as to why the venue cannot be chosen. already
	// booked in the same event, take time as input and say its booked on that
	// day or something. make conflict TYPE + REASON.
	return await repository.findVenueCandidates({
		organizationIds: associatedOrganizationIds,
	});
}

export async function discardDraftEvent(user: AuthenticatedUser, event: EventScope["event"]) {
	const host = event.organizers.find((o) => o.role === "host");
	if (host == null) throw new NotFoundError("Host organizer not found");

	const hasDirectPermission = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[host.organization.id],
		"event:manage",
	);
	if (!hasDirectPermission) {
		throw new ForbiddenError("You do not have the permission to discard this draft event");
	}

	if (event.status !== "draft") {
		throw new ConflictError("Only draft events can be discarded");
	}

	await repository.discardDraftEvent(event.id);
}

// todo: mj pillai cancels ACM's event in behalf of CGPU or ACM? must provide a input for that.
export async function cancelApprovedEvent(user: AuthenticatedUser, event: EventScope["event"]) {
	const host = event.organizers.find((o) => o.role === "host");
	if (host == null) {
		throw new NotFoundError("Host organizer not found");
	}

	// todo: should exrtact this into some function that resolves the permission
	const hasDirectPermission = await permissionRepository.hasPermissionInManagedEntity(
		user,
		"organization",
		[host.organization.id],
		"event:manage", // todo: separate to event:cancel
	);
	if (!hasDirectPermission) {
		// that's the fast fail, now check for any authoritative rights. find
		// authority holding organizations of the host organization with the
		// permission to cancel.

		const err = new ForbiddenError("You do not have the permission to cancel this event");

		// todo: could probably merge both findAllAuthorityHolders() +
		// hasPermissionInManagedEntity() as a single repository function to
		// make the queries faster.
		const authorityHoldingOrganizations = await authorityRepository.findAllAuthorityHolders(
			{
				subjectType: "organization",
				subjectRefId: host.organization.id,
			},
			{
				holderScopes: [{ type: "organization" }],
				withPermissions: ["event:cancel"],
			},
		);
		if (authorityHoldingOrganizations.length === 0) throw err;

		// okay, there is at least one authority holding organization. but, do i have the permission in it?
		const canExerciseAuthority = await permissionRepository.hasPermissionInManagedEntity(
			user,
			"organization",
			authorityHoldingOrganizations.map(({ scope }) => scope.id),
			"authority_organization:cancel_organization_events",
		);
		if (!canExerciseAuthority) throw err;
	}

	if (event.status !== "approved") {
		throw new ConflictError("Only approved events can be cancelled");
	}

	const now = new Date();
	const endsAt = new Date(event.endsAt);
	if (endsAt <= now) {
		throw new ConflictError("Cannot cancel an event that has already ended");
	}

	const result = await repository.cancelApprovedEvent(event.id);
	if (result == null) {
		throw new NotFoundError("Event not found");
	}
}
