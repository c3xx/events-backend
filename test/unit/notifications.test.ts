import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/lib/errors.js";
import * as meNotificationRepository from "@/modules/me/notifications/repository.js";
import * as meNotificationService from "@/modules/me/notifications/service.js";
import * as notificationRepository from "@/modules/notification/repository.js";
import { resolveNotificationRecipients } from "@/modules/notification/resolver.js";
import { notificationPayloadSchemas } from "@/modules/notification/schema.js";
import { createNotification } from "@/modules/notification/service.js";

const mockSendEmail = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/lib/email/index.js", () => ({
	sendEmail: mockSendEmail,
}));

vi.mock("@/db/index.js", async () => ({
	db: {
		transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => await fn({})),
	},
	schema: await import("@/db/schema.js"),
}));

describe("Notification unit tests", () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		mockSendEmail.mockReset();
		mockSendEmail.mockResolvedValue(undefined);
	});

	describe("notificationPayloadSchemas", () => {
		it("validates invitation.received and invitation.responded payloads", () => {
			expect(() =>
				notificationPayloadSchemas["invitation.received"].parse({
					invitationId: 1,
					eventId: 2,
					eventName: "Annual Fest",
					senderOrganizationId: 10,
					senderOrganizationName: "Coding Club",
					recipientOrganizationId: 20,
					intendedRole: "co_host",
				}),
			).not.toThrow();

			expect(() =>
				notificationPayloadSchemas["invitation.responded"].parse({
					invitationId: 1,
					eventId: 2,
					eventName: "Annual Fest",
					senderOrganizationId: 10,
					recipientOrganizationId: 20,
					recipientOrganizationName: "IEEE",
					response: "accepted",
				}),
			).not.toThrow();

			expect(() =>
				notificationPayloadSchemas["invitation.responded"].parse({
					invitationId: 1,
					eventId: 2,
					eventName: "Annual Fest",
					senderOrganizationId: 10,
					recipientOrganizationId: 20,
					recipientOrganizationName: "IEEE",
					response: "revoked",
				}),
			).toThrow();
		});

		it("validates workflow counts and allows zero completed steps before the first approval", () => {
			const data = {
				eventId: 2,
				eventName: "Fest",
				workflowInstanceId: 3,
				stepId: 4,
				stepName: "Review",
				completedSteps: 0,
				totalSteps: 3,
			};
			const assigned = notificationPayloadSchemas["workflow.approval_assigned"];
			expect(assigned.parse(data)).toEqual(data);
			for (const invalid of [
				{ completedSteps: -1 },
				{ completedSteps: 1.5 },
				{ totalSteps: 0 },
				{ totalSteps: 2.5 },
				{ completedSteps: 4 },
				{ totalSteps: undefined },
			]) {
				expect(assigned.safeParse({ ...data, ...invalid }).success).toBe(false);
			}
			expect(notificationPayloadSchemas["workflow.step_completed"].safeParse(data).success).toBe(
				false,
			);
			expect(
				notificationPayloadSchemas["workflow.rejected"].safeParse({
					...data,
					remarks: null,
					completedSteps: 4,
				}).success,
			).toBe(false);
		});
		it("validates deferred workflow notification payload schemas", () => {
			expect(() =>
				notificationPayloadSchemas["workflow.approval_assigned"].parse({
					eventId: 2,
					eventName: "Fest",
					workflowInstanceId: 3,
					completedSteps: 0,
					totalSteps: 3,
					stepId: 4,
					stepName: "Advisor Review",
				}),
			).not.toThrow();

			expect(() =>
				notificationPayloadSchemas["workflow.step_completed"].parse({
					eventId: 2,
					eventName: "Fest",
					workflowInstanceId: 3,
					completedSteps: 1,
					totalSteps: 3,
					stepId: 4,
					stepName: "Advisor Review",
					nextStepName: "HOD Review",
				}),
			).not.toThrow();

			expect(() =>
				notificationPayloadSchemas["workflow.rejected"].parse({
					eventId: 2,
					eventName: "Fest",
					workflowInstanceId: 3,
					completedSteps: 1,
					totalSteps: 3,
					stepId: 4,
					stepName: "Advisor Review",
					remarks: null,
				}),
			).not.toThrow();

			expect(() =>
				notificationPayloadSchemas["workflow.approved"].parse({
					eventId: 2,
					eventName: "Fest",
					workflowInstanceId: 3,
				}),
			).not.toThrow();
		});
	});

	describe("resolveNotificationRecipients", () => {
		it("deduplicates recipients returned by repository", async () => {
			const spy = vi
				.spyOn(notificationRepository, "findOrganizationRecipientsWithPermission")
				.mockResolvedValue([
					{ userId: 1 as id.User, email: "a@tkmce.ac.in", fullName: "A" },
					{ userId: 1 as id.User, email: "a@tkmce.ac.in", fullName: "A" },
					{ userId: 2 as id.User, email: "b@tkmce.ac.in", fullName: "B" },
				]);

			const recipients = await resolveNotificationRecipients(
				"invitation.received",
				{
					invitationId: 1,
					eventId: 2,
					eventName: "Hackathon",
					senderOrganizationId: 5,
					senderOrganizationName: "Club A",
					recipientOrganizationId: 6,
					intendedRole: "co_host",
				},
				"organization",
				6,
				{} as DbTransaction,
			);

			expect(spy).toHaveBeenCalledWith(6, "event_organizer_invitation:respond", expect.anything());
			expect(recipients).toHaveLength(2);
			expect(recipients.map((r) => r.userId)).toEqual([1, 2]);
		});

		it("filters workflow.approval_assigned to scope user when scopeType is user", async () => {
			vi.spyOn(notificationRepository, "findPendingApproverRecipientsForStep").mockResolvedValue([
				{
					userId: 11 as id.User,
					email: "u11@tkmce.ac.in",
					fullName: "U11",
					roleName: "HOD",
					scopeName: "CSE",
				},
				{
					userId: 12 as id.User,
					email: "u12@tkmce.ac.in",
					fullName: "U12",
					roleName: "HOD",
					scopeName: "ECE",
				},
			]);

			const recipients = await resolveNotificationRecipients(
				"workflow.approval_assigned",
				{
					eventId: 2,
					eventName: "Tech Talk",
					workflowInstanceId: 3,
					completedSteps: 0,
					totalSteps: 3,
					stepId: 44,
					stepName: "HOD Approval",
				},
				"user",
				12,
				{} as DbTransaction,
			);

			expect(recipients).toHaveLength(1);
			expect(recipients[0]?.userId).toBe(12);
		});
	});

	describe("createNotification", () => {
		const invitation = {
			type: "invitation.received",
			data: {
				invitationId: 1,
				eventId: 2,
				eventName: "Meeting",
				senderOrganizationId: 5,
				senderOrganizationName: "Host",
				recipientOrganizationId: 6,
				intendedRole: "co_host",
			},
			scopeType: "organization",
			scopeId: 6,
			channels: ["email"],
		} as const;

		it("rejects inconsistent invitation scopes before recipient lookup", async () => {
			const lookup = vi.spyOn(notificationRepository, "findOrganizationRecipientsWithPermission");
			await expect(createNotification({ ...invitation, scopeId: 5 })).rejects.toThrow("scope");
			await expect(createNotification({ ...invitation, scopeType: "event" })).rejects.toThrow(
				"scope",
			);
			expect(lookup).not.toHaveBeenCalled();
		});

		it("supports email-only workflow submission without inserting a notification", async () => {
			const lookup = vi
				.spyOn(notificationRepository, "findOrganizerRecipients")
				.mockResolvedValue([{ userId: 1 as id.User, email: "one@example.org", fullName: "One" }]);
			const insert = vi.spyOn(notificationRepository, "insertNotification");
			const submission = {
				type: "workflow.submitted",
				scopeType: "event",
				scopeId: 2,
				data: {
					eventId: 2,
					eventName: "Meeting",
					stepName: null,
					startsAt: "2026-12-22",
					endsAt: "2026-12-23",
				},
			} as const;
			await expect(createNotification({ ...submission, channels: ["in_app"] })).rejects.toThrow(
				"email only",
			);
			await createNotification({ ...submission, channels: ["email"] });
			expect(lookup).toHaveBeenCalledOnce();
			expect(insert).not.toHaveBeenCalled();
			expect(mockSendEmail).toHaveBeenCalledWith(
				expect.objectContaining({ html: expect.stringContaining("Meeting") }),
			);
		});
		it("uses the assigned user's role and scope in approval email", async () => {
			vi.spyOn(notificationRepository, "findPendingApproverRecipientsForStep").mockResolvedValue([
				{
					userId: 12 as id.User,
					email: "lead@example.org",
					fullName: "Lead",
					roleName: "Head",
					scopeName: "CSE",
				},
			]);
			await createNotification({
				type: "workflow.approval_assigned",
				scopeType: "user",
				scopeId: 12,
				data: {
					eventId: 2,
					eventName: "Meeting",
					workflowInstanceId: 3,
					completedSteps: 0,
					totalSteps: 3,
					stepId: 4,
					stepName: "Review",
				},
				channels: ["email"],
			});
			expect(mockSendEmail).toHaveBeenCalledWith(
				expect.objectContaining({
					to: ["lead@example.org"],
					html: expect.stringContaining("Head at CSE"),
				}),
			);
		});
		it("rejects stage completion emails", async () => {
			await expect(
				createNotification({
					type: "workflow.step_completed",
					scopeType: "event",
					scopeId: 2,
					data: {
						eventId: 2,
						eventName: "Meeting",
						workflowInstanceId: 3,
						completedSteps: 1,
						totalSteps: 3,
						stepId: 4,
						stepName: "Review",
					},
					channels: ["email"],
				}),
			).rejects.toThrow("in-app only");
			expect(mockSendEmail).not.toHaveBeenCalled();
		});
		it("groups recipients and handles email delivery failure", async () => {
			vi.spyOn(
				notificationRepository,
				"findOrganizationRecipientsWithPermission",
			).mockResolvedValue([
				{ userId: 1 as id.User, email: "one@example.org", fullName: "One" },
				{ userId: 2 as id.User, email: "two@example.org", fullName: "Two" },
			]);
			mockSendEmail.mockRejectedValueOnce(new Error("Delivery failed"));
			const log = vi.spyOn(console, "error").mockImplementation(() => {});
			const result = await createNotification(invitation);
			expect(result.notification).toBeNull();
			expect(mockSendEmail.mock.calls.map(([message]) => message.to)).toEqual([
				["one@example.org", "two@example.org"],
			]);
			expect(log).toHaveBeenCalledOnce();
			log.mockRestore();
		});

		it("returns email delivery to the transaction owner", async () => {
			vi.spyOn(
				notificationRepository,
				"findOrganizationRecipientsWithPermission",
			).mockResolvedValue([
				{ userId: 7 as id.User, email: "org@tkmce.ac.in", fullName: "Org Lead" },
			]);
			const insertNotifSpy = vi
				.spyOn(notificationRepository, "insertNotification")
				.mockResolvedValue({
					id: 99 as id.Notification,
					type: "invitation.responded",
					data: {
						invitationId: 1,
						eventId: 2,
						eventName: "Symposium",
						senderOrganizationId: 5,
						recipientOrganizationId: 6,
						recipientOrganizationName: "Guest Org",
						response: "accepted",
					},
					scopeType: "organization",
					scopeId: 5,
					expiresAt: null,
					createdAt: "2026-12-16T00:00:00.000Z",
				});
			const insertStatesSpy = vi
				.spyOn(notificationRepository, "insertNotificationUserStates")
				.mockResolvedValue([{ id: 1 as id.NotificationUserState, userId: 7 as id.User }]);

			const fakeTx = {} as DbTransaction;

			const res = await createNotification(
				{
					type: "invitation.responded",
					data: {
						invitationId: 1,
						eventId: 2,
						eventName: "Symposium",
						senderOrganizationId: 5,
						recipientOrganizationId: 6,
						recipientOrganizationName: "Guest Org",
						response: "accepted",
					},
					scopeType: "organization",
					scopeId: 5,
					channels: ["in_app", "email"],
				},
				fakeTx,
			);

			expect(res.notification?.id).toBe(99);
			expect(res.recipientCount).toBe(1);
			expect(insertNotifSpy).toHaveBeenCalledWith(expect.anything(), fakeTx);
			expect(insertStatesSpy).toHaveBeenCalledWith(99, [7], fakeTx);
			expect(mockSendEmail).not.toHaveBeenCalled();
			expect(res.sendEmail).toBeDefined();

			await res.sendEmail?.();
			expect(mockSendEmail).toHaveBeenCalledTimes(1);
		});
	});

	describe("me/notifications service", () => {
		it("rejects stored data that does not match the notification type", async () => {
			vi.spyOn(meNotificationRepository, "findNotificationsForUser").mockResolvedValue([
				{
					id: 1 as id.Notification,
					type: "invitation.responded",
					data: { eventId: 1, eventName: "Review", workflowInstanceId: 1 },
					createdAt: "2026-12-22T10:00:00Z",
					readAt: null,
				},
			]);
			await expect(
				meNotificationService.getNotifications({ id: 1 as id.User, type: "end_user" }),
			).rejects.toThrow("Invalid stored notification payload");
		});
		it("throws NotFoundError when markAsRead finds no matching notification state", async () => {
			vi.spyOn(meNotificationRepository, "markNotificationAsRead").mockResolvedValue(null);

			await expect(
				meNotificationService.markAsRead(
					{ id: 1 as id.User, type: "end_user" },
					42 as id.Notification,
				),
			).rejects.toThrow(NotFoundError);
		});
	});
});
