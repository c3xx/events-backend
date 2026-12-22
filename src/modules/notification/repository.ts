import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db/index.js";
import { dbAction, unreachable } from "@/lib/helpers.js";

export type DbOrTx = typeof db | DbTransaction;

export type ResolvedNotificationRecipient = {
	userId: id.User;
	email: string;
	fullName: string;
	roleName?: string;
	scopeName?: string | null;
};

/**
 * Returns the user ID, email, and full name of all active users who have the
 * `event:manage` permission in any of the event's organizer organizations.
 */
export const findOrganizerRecipients = dbAction(
	async (eventId: id.Event, tx: DbOrTx = db): Promise<ResolvedNotificationRecipient[]> => {
		return await tx
			.selectDistinct({
				userId: schema.user.id,
				email: schema.user.email,
				fullName: schema.user.fullName,
			})
			.from(schema.eventOrganizer)
			.innerJoin(
				schema.organization,
				and(
					eq(schema.organization.id, schema.eventOrganizer.organizationId),
					isNull(schema.organization.deletedAt),
				),
			)
			.innerJoin(
				schema.managedEntity,
				and(
					eq(schema.managedEntity.refId, schema.organization.id),
					eq(schema.managedEntity.managedEntityType, "organization"),
					isNull(schema.managedEntity.deletedAt),
				),
			)
			.innerJoin(
				schema.userRole,
				and(
					eq(schema.userRole.managedEntityId, schema.managedEntity.id),
					eq(schema.userRole.isActive, true),
					isNull(schema.userRole.deletedAt),
				),
			)
			.innerJoin(
				schema.role,
				and(eq(schema.role.id, schema.userRole.roleId), isNull(schema.role.deletedAt)),
			)
			.innerJoin(schema.rolePermission, eq(schema.rolePermission.roleId, schema.role.id))
			.innerJoin(
				schema.permission,
				and(
					eq(schema.permission.id, schema.rolePermission.permissionId),
					eq(schema.permission.code, "event:manage"),
				),
			)
			.innerJoin(
				schema.user,
				and(
					eq(schema.user.id, schema.userRole.userId),
					eq(schema.user.isActive, true),
					isNull(schema.user.deletedAt),
				),
			)
			.where(
				and(eq(schema.eventOrganizer.eventId, eventId), isNull(schema.eventOrganizer.deletedAt)),
			);
	},
);

/**
 * Returns the email and full name of all users who have the `event:manage`
 * permission in any of the event's organizer organizations.
 */
export const findOrganizerEmails = dbAction(async (eventId: id.Event) => {
	const recipients = await findOrganizerRecipients(eventId);
	return recipients.map(({ email, fullName }) => ({ email, fullName }));
});

/**
 * Returns active users with a pending assignment on the given workflow instance step,
 * matching both the assigned role and managed entity relationship.
 */
export const findPendingApproverRecipientsForStep = dbAction(
	async (stepId: id.WorkflowInstanceStep, tx: DbOrTx = db) => {
		return await tx
			.selectDistinct({
				userId: schema.user.id,
				email: schema.user.email,
				fullName: schema.user.fullName,
				roleName: schema.role.name,
				scopeName: sql<string>`case
				when ${schema.managedEntity.managedEntityType} = 'organization' then (
					select o.name from organization o where o.id = ${schema.managedEntity.refId} limit 1
				)
				when ${schema.managedEntity.managedEntityType} = 'venue' then (
					select v.name from venue v where v.id = ${schema.managedEntity.refId} limit 1
				)
				when ${schema.managedEntity.managedEntityType} = 'facility' then (
					select f.name from facility f where f.id = ${schema.managedEntity.refId} limit 1
				)
				else null
			end`.as("scope_name"),
			})
			.from(schema.workflowInstanceStepAssignment)
			.innerJoin(
				schema.workflowInstanceStepTargetGroup,
				and(
					eq(
						schema.workflowInstanceStepTargetGroup.id,
						schema.workflowInstanceStepAssignment.targetGroupId,
					),
					isNull(schema.workflowInstanceStepTargetGroup.deletedAt),
				),
			)
			.innerJoin(
				schema.workflowInstanceStepRole,
				and(
					eq(schema.workflowInstanceStepRole.id, schema.workflowInstanceStepTargetGroup.stepRoleId),
					eq(schema.workflowInstanceStepRole.stepId, stepId),
					isNull(schema.workflowInstanceStepRole.deletedAt),
				),
			)
			.innerJoin(
				schema.managedEntity,
				and(
					eq(schema.managedEntity.id, schema.workflowInstanceStepTargetGroup.managedEntityId),
					isNull(schema.managedEntity.deletedAt),
				),
			)
			.innerJoin(
				schema.role,
				and(
					eq(schema.role.id, schema.workflowInstanceStepRole.roleId),
					isNull(schema.role.deletedAt),
				),
			)
			.innerJoin(
				schema.userRole,
				and(
					eq(schema.userRole.id, schema.workflowInstanceStepAssignment.userRoleId),
					eq(schema.userRole.roleId, schema.workflowInstanceStepRole.roleId),
					eq(
						schema.userRole.managedEntityId,
						schema.workflowInstanceStepTargetGroup.managedEntityId,
					),
					eq(schema.userRole.isActive, true),
					isNull(schema.userRole.deletedAt),
				),
			)
			.innerJoin(
				schema.user,
				and(
					eq(schema.user.id, schema.userRole.userId),
					eq(schema.user.isActive, true),
					isNull(schema.user.deletedAt),
				),
			)
			.where(
				and(
					eq(schema.workflowInstanceStepAssignment.status, "pending"),
					isNull(schema.workflowInstanceStepAssignment.deletedAt),
				),
			);
	},
);

/**
 * Returns the email, full name, role name, and resolved entity name of all
 * users who have a pending assignment on the given workflow instance step.
 */
export const findPendingApproverEmailsForStep = dbAction(
	async (stepId: id.WorkflowInstanceStep) => {
		const recipients = await findPendingApproverRecipientsForStep(stepId);
		return recipients.map(({ email, fullName, roleName, scopeName }) => ({
			email,
			fullName,
			roleName,
			scopeName,
		}));
	},
);

/**
 * Returns active users in an organization who hold an active role granting `permissionCode`.
 */
export const findOrganizationRecipientsWithPermission = dbAction(
	async (
		organizationId: id.Organization,
		permissionCode: UserPermissionCode,
		tx: DbOrTx = db,
	): Promise<ResolvedNotificationRecipient[]> => {
		return await tx
			.selectDistinct({
				userId: schema.user.id,
				email: schema.user.email,
				fullName: schema.user.fullName,
			})
			.from(schema.organization)
			.innerJoin(
				schema.managedEntity,
				and(
					eq(schema.managedEntity.managedEntityType, "organization"),
					eq(schema.managedEntity.refId, schema.organization.id),
					isNull(schema.managedEntity.deletedAt),
				),
			)
			.innerJoin(
				schema.userRole,
				and(
					eq(schema.userRole.managedEntityId, schema.managedEntity.id),
					eq(schema.userRole.isActive, true),
					isNull(schema.userRole.deletedAt),
				),
			)
			.innerJoin(
				schema.role,
				and(eq(schema.role.id, schema.userRole.roleId), isNull(schema.role.deletedAt)),
			)
			.innerJoin(schema.rolePermission, eq(schema.rolePermission.roleId, schema.role.id))
			.innerJoin(
				schema.permission,
				and(
					eq(schema.permission.id, schema.rolePermission.permissionId),
					eq(schema.permission.code, permissionCode),
				),
			)
			.innerJoin(
				schema.user,
				and(
					eq(schema.user.id, schema.userRole.userId),
					eq(schema.user.isActive, true),
					isNull(schema.user.deletedAt),
				),
			)
			.where(
				and(eq(schema.organization.id, organizationId), isNull(schema.organization.deletedAt)),
			);
	},
);

export const insertNotification = dbAction(
	async (
		data: {
			type: NotificationType;
			data: NotificationData;
			scopeType: NotificationScope;
			scopeId: number;
			expiresAt?: string | null | undefined;
		},
		tx: DbOrTx = db,
	) => {
		const [inserted] = await tx
			.insert(schema.notification)
			.values({
				type: data.type,
				data: data.data,
				scopeType: data.scopeType,
				scopeId: data.scopeId,
				expiresAt: data.expiresAt ?? null,
			})
			.returning({
				id: schema.notification.id,
				type: schema.notification.type,
				data: schema.notification.data,
				scopeType: schema.notification.scopeType,
				scopeId: schema.notification.scopeId,
				expiresAt: schema.notification.expiresAt,
				createdAt: schema.notification.createdAt,
			});

		if (inserted == null) unreachable();
		return inserted;
	},
);

export const insertNotificationUserStates = dbAction(
	async (notificationId: id.Notification, userIds: id.User[], tx: DbOrTx = db) => {
		const uniqueUserIds = Array.from(new Set(userIds));
		if (uniqueUserIds.length === 0) return [];

		return await tx
			.insert(schema.notificationUserState)
			.values(
				uniqueUserIds.map((userId) => ({
					notificationId,
					userId,
				})),
			)
			.onConflictDoNothing({
				target: [schema.notificationUserState.notificationId, schema.notificationUserState.userId],
			})
			.returning({
				id: schema.notificationUserState.id,
				userId: schema.notificationUserState.userId,
			});
	},
);
