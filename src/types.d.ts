import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgEnum, PgTransaction } from "drizzle-orm/pg-core";
import type * as express from "express";
import type { JWTPayload } from "jose";
import type z from "zod";
import type { schema } from "@/db/index.ts";
import type {
	AUTHORITY_PERMISSIONS,
	NOTIFICATION_CHANNELS,
	USER_PERMISSIONS,
} from "@/lib/constants.ts";
import type { ErrorCode } from "@/lib/errors.ts";
import type * as CommonSchemas from "./lib/common-schema.ts";

type EValues<E extends PgEnum> = E["enumValues"][number];

type ZodBrandedReturn<T extends () => z.core.$ZodBranded> = z.infer<ReturnType<T>>;

declare global {
	// schema types
	export type ManagedEntityType = EValues<typeof schema.managedEntityTypeEnum>;
	export type User = typeof schema.user.$inferSelect;
	export type UserType = EValues<typeof schema.userTypeEnum>;
	export type Role = typeof schema.role.$inferSelect;
	export type Permission = typeof schema.permission.$inferSelect;
	export type PermissionType = EValues<typeof schema.permissionTypeEnum>;
	export type VenueAccessLevel = EValues<typeof schema.venueAccessLevelEnum>;
	export type FacilityProviderEntityType = EValues<typeof schema.facilityProviderEntityTypeEnum>;
	export type FacilityAssociationMethod = EValues<typeof schema.facilityAssociationMethodEnum>;
	export type FacilityOverlapPolicy = EValues<typeof schema.facilityOverlapPolicyEnum>;
	export type FacilityWorkflowParticipationPolicy = EValues<
		typeof schema.facilityWorkflowParticipationPolicyEnum
	>;
	export type PasswordTokenType = EValues<typeof schema.passwordTokenTypeEnum>;

	// -- events
	export type EventStatus = EValues<typeof schema.eventStatusEnum>;
	export type EventOrganizerRole = EValues<typeof schema.eventOrganizerRoleEnum>;
	export type EventOrganizerInvitationRole = EValues<
		typeof schema.eventOrganizerInvitationRoleEnum
	>;
	export type EventOrganizerInvitationStatus = EValues<
		typeof schema.eventOrganizerInvitationStatusEnum
	>;

	export type EventTypeVenuePolicy = EValues<typeof schema.eventTypeVenuePolicyEnum>;
	export type EventTypeCollaborationPolicy = EValues<
		typeof schema.eventTypeCollaborationPolicyEnum
	>;

	// -- workflows
	export type WorkflowTargetGroupApprovalCriteria = EValues<
		typeof schema.workflowTargetGroupApprovalCriteriaEnum
	>;
	export type WorkflowInstanceStatus = EValues<typeof schema.workflowInstanceStatusEnum>;
	export type WorkflowInstanceStepStatus = EValues<typeof schema.workflowInstanceStepStatusEnum>;
	export type WorkflowInstanceStepAssignmentStatus = EValues<
		typeof schema.workflowInstanceStepAssignmentStatusEnum
	>;

	// -- notifications
	export type NotificationScope = EValues<typeof schema.notificationScopeTypeEnum>;
	export type NotificationType = EValues<typeof schema.notificationTypeEnum>;
	export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

	export type NotificationPayloadMap = {
		"workflow.submitted": {
			eventId: number;
			eventName: string;
			stepName: string | null;
			startsAt: string;
			endsAt: string;
		};

		"invitation.received": {
			invitationId: number;
			eventId: number;
			eventName: string;
			senderOrganizationId: number;
			senderOrganizationName: string;
			recipientOrganizationId: number;
			intendedRole: EventOrganizerInvitationRole;
		};
		"invitation.responded": {
			invitationId: number;
			eventId: number;
			eventName: string;
			senderOrganizationId: number;
			recipientOrganizationId: number;
			recipientOrganizationName: string;
			response: "accepted" | "rejected";
		};
		"workflow.approval_assigned": {
			eventId: number;
			eventName: string;
			workflowInstanceId: number;
			completedSteps: number;
			totalSteps: number;
			stepId: number;
			stepName: string;
		};
		"workflow.step_completed": {
			eventId: number;
			eventName: string;
			workflowInstanceId: number;
			completedSteps: number;
			totalSteps: number;
			stepId: number;
			stepName: string;
			nextStepName?: string | null | undefined;
		};
		"workflow.rejected": {
			eventId: number;
			eventName: string;
			workflowInstanceId: number;
			completedSteps: number;
			totalSteps: number;
			stepId: number;
			stepName: string;
			remarks: string | null;
		};
		"workflow.approved": {
			eventId: number;
			eventName: string;
			workflowInstanceId: number;
		};
	};

	export type NotificationData<T extends NotificationType = NotificationType> =
		NotificationPayloadMap[T];

	// system types

	// keep in sync with src/lib/common-schema.ts.
	export namespace id {
		// internal
		export type ManagedEntity = ZodBrandedReturn<typeof CommonSchemas.ManagedEntityIdSchema>;

		// exposed
		export type User = ZodBrandedReturn<typeof CommonSchemas.UserIdSchema>;
		export type Role = ZodBrandedReturn<typeof CommonSchemas.RoleIdSchema>;
		export type UserRole = ZodBrandedReturn<typeof CommonSchemas.UserRoleIdSchema>;
		export type UserPasswordToken = ZodBrandedReturn<
			typeof CommonSchemas.UserPasswordTokenIdSchema
		>;
		export type Permission = ZodBrandedReturn<typeof CommonSchemas.PermissionIdSchema>;
		export type RolePermission = ZodBrandedReturn<typeof CommonSchemas.RolePermissionIdSchema>;
		export type OrganizationType = ZodBrandedReturn<typeof CommonSchemas.OrganizationTypeIdSchema>;
		export type Organization = ZodBrandedReturn<typeof CommonSchemas.OrganizationIdSchema>;
		export type ManagedEntityAuthority = ZodBrandedReturn<
			typeof CommonSchemas.ManagedEntityAuthorityIdSchema
		>;
		export type ManagedEntityAuthorityPermission = ZodBrandedReturn<
			typeof CommonSchemas.ManagedEntityAuthorityPermissionIdSchema
		>;
		export type VenueType = ZodBrandedReturn<typeof CommonSchemas.VenueTypeIdSchema>;
		export type Venue = ZodBrandedReturn<typeof CommonSchemas.VenueIdSchema>;
		export type FacilityType = ZodBrandedReturn<typeof CommonSchemas.FacilityTypeIdSchema>;
		export type Facility = ZodBrandedReturn<typeof CommonSchemas.FacilityIdSchema>;
		export type FacilityProvider = ZodBrandedReturn<typeof CommonSchemas.FacilityProviderIdSchema>;
		export type EventFacility = ZodBrandedReturn<typeof CommonSchemas.EventFacilityIdSchema>;
		export type EventType = ZodBrandedReturn<typeof CommonSchemas.EventTypeIdSchema>;
		export type EventCategory = ZodBrandedReturn<typeof CommonSchemas.EventCategoryIdSchema>;
		export type Event = ZodBrandedReturn<typeof CommonSchemas.EventIdSchema>;
		export type VenueAllotment = ZodBrandedReturn<typeof CommonSchemas.VenueAllotmentIdSchema>;
		export type EventOrganizer = ZodBrandedReturn<typeof CommonSchemas.EventOrganizerIdSchema>;
		export type EventOrganizerInvitation = ZodBrandedReturn<
			typeof CommonSchemas.EventOrganizerInvitationIdSchema
		>;
		export type EventReport = ZodBrandedReturn<typeof CommonSchemas.EventReportIdSchema>;
		export type WorkflowTemplate = ZodBrandedReturn<typeof CommonSchemas.WorkflowTemplateIdSchema>;
		export type WorkflowTemplateStep = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowTemplateStepIdSchema
		>;
		export type WorkflowTemplateStepRole = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowTemplateStepRoleIdSchema
		>;
		export type WorkflowInstance = ZodBrandedReturn<typeof CommonSchemas.WorkflowInstanceIdSchema>;
		export type WorkflowInstanceStep = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowInstanceStepIdSchema
		>;
		export type WorkflowInstanceStepRole = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowInstanceStepRoleIdSchema
		>;
		export type WorkflowInstanceStepTargetGroup = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowInstanceStepTargetGroupIdSchema
		>;
		export type WorkflowInstanceStepAssignment = ZodBrandedReturn<
			typeof CommonSchemas.WorkflowInstanceStepAssignmentIdSchema
		>;
		export type Notification = ZodBrandedReturn<typeof CommonSchemas.NotificationIdSchema>;
		export type NotificationUserState = ZodBrandedReturn<
			typeof CommonSchemas.NotificationUserStateIdSchema
		>;
	}

	type SchemaId<Name extends string> = `${Name}IdSchema` extends keyof typeof CommonSchemas
		? ZodBrandedReturn<(typeof CommonSchemas)[`${Name}IdSchema`]>
		: never;

	type ZodExhaustiveBranches<T extends readonly string[], Key extends string> = {
		[K in keyof T]: z.ZodObject<{ [P in Key]: z.ZodLiteral<T[K]> } & z.ZodRawShape>;
	};

	export type WorkflowInstance = {
		id: number;
		createdAt: string;
		initialStepId: number | null;
		status: WorkflowInstanceStatus;
		completedAt: string | null;
		submitter: {
			id: number;
			fullName: string;
		};
		steps: {
			id: number;
			name: string;
			nextStepId: number | null;
			status: WorkflowInstanceStepStatus;
			completedAt: string | null;
			roles: {
				id: number;
				targetGroupApprovalCriteria: WorkflowTargetGroupApprovalCriteria;
				role: {
					id: number;
					name: string;
					scope: {
						type: ManagedEntityType;
						kindId: number;
						kindName: string;
					};
				};
				targetGroups: {
					id: number;
					scope: {
						type: ManagedEntityType;
						id: number;
						name: string;
					};
					assignments: {
						id: number;
						status: WorkflowInstanceStepAssignmentStatus;
						completedAt: string | null;
						remarks: string | null;
						userRole: {
							id: number;
							user: {
								id: number;
								fullName: string;
							};
						};
					}[];
				}[];
			}[];
		}[];
	};

	type AuthenticatedUser = Pick<User, "id" | "type">;

	export type PermissionSet<T extends { description: string }> = Record<string, Record<string, T>>;
	export type FlattenedPermissionSet<PC extends string, O extends { description: string }> = Record<
		PC,
		O
	>;

	export type SimplePermissionSetOptions = { description: string };
	export type AuthorityPermissionSetOptions = {
		description: string;
		subject: ManagedEntityType;
		holder: ManagedEntityType;
	};

	export type UserPermissionCode = FlattenScopeObject<typeof USER_PERMISSIONS>;
	export type AuthorityPermissionCode = FlattenScopeObject<typeof AUTHORITY_PERMISSIONS>;

	export type IJWTPayload = JWTPayload & AuthenticatedUser;

	// frontend types:
	// types that are re-used in frontend.
	export namespace Frontend {
		export type Notification = {
			[T in NotificationType]: {
				id: number;
				type: T;
				data: NotificationPayloadMap[T];
				createdAt: string;
				readAt: string | null;
			};
		}[NotificationType];

		export type AuthenticatedUser = {
			id: number;
			email: string;
			type: UserType;
			fullName: string;
			memberships: {
				id: number;
				type: ManagedEntityType;
				name: string;
				kind: {
					id: number;
					name: string;
				};
				roles: {
					id: number;
					name: string;
					permissions: string[];
				}[];
			}[];
		};
	}

	// utility types
	export type MaybePromise<T> = T | Promise<T>;
	type FlattenScopeObject<T> = {
		[K in keyof T]: `${K & string}:${keyof T[K] & string}`;
	}[keyof T];

	export type ApiResponse<T = unknown> = express.Response<ApiError | ApiSuccess<T>>;
	export type ApiSuccess<T> = {
		success: true;
		data: T;
		// todo: meta and stuff
	};

	export type ApiError = {
		success: false;
		code: ErrorCode;
		message: string;
		errors: {
			path: PropertyKey[];
			message: string;
			code: string;
		}[];
	};

	export type ApiRequestHandler<T = unknown, P = unknown, B = unknown> = express.RequestHandler<
		P,
		ApiSuccess<T> | ApiError,
		B,
		express.core.ParsedQs,
		never
	>;

	export type ScopedApiRequestHandler<
		S extends Record<string, unknown>,
		T = unknown,
		P = express.core.ParamsDictionary,
		B = unknown,
	> = express.RequestHandler<P, ApiSuccess<T> | ApiError, B, express.core.ParsedQs, S>;

	export type ApiRequestParamsHandler<T, S extends Record<string, unknown>> = (
		req: express.Request,
		res: express.Response<unknown, S>,
		next: express.NextFunction,
		value: T,
	) => void | Promise<void>;

	type DbTransaction = PgTransaction<
		NodePgQueryResultHKT,
		typeof schema,
		ExtractTablesWithRelations<typeof schema>
	>;

	type ParsedDate = {
		date: number;
		month: number;
		year: number;
	};

	type CalculatedCalendarDayEvent = {
		id: number;
		title: string;
		status: "draft" | "pending" | "approved" | "cancelled" | "overridden";
		startsAt: string;
		endsAt: string;
		parentEvent: {
			id: number;
			title: string;
		} | null;
		hostOrganization: {
			id: number;
			name: string;
			type: {
				id: number;
				name: string;
			};
		};
		category: {
			id: number;
			name: string;
		};
		timings: {
			startsAt: string;
			endsAt: string;
		};
		venueAllotments: {
			id: number;
			venue: {
				id: number;
				name: string;
				type: {
					id: number;
					name: string;
				};
			};
			startsAt: string;
			endsAt: string;
			timings: {
				startsAt: string;
				endsAt: string;
			};
		}[];
		allVenueAllotments: {
			id: number;
			venue: {
				id: number;
				name: string;
			};
			startsAt: string;
			endsAt: string;
		}[];
	};
}
