import { and, eq } from "drizzle-orm";
import request from "supertest";
import { assert, beforeEach, describe, expect, test, vi } from "vitest";
import app from "@/app.js";
import { db, schema } from "@/db/index.js";
import { generateAccessToken } from "@/lib/jwt.js";
import { addEventOrganizer } from "@/modules/event/organizer/service.js";
import { respondToInvitation } from "@/modules/me/invitation/service.js";
import * as notificationRepository from "@/modules/notification/repository.js";
import { createNotification } from "@/modules/notification/service.js";
import {
	createOrganizerTestSetup,
	createTestOrganization,
	createTestOrganizationType,
	createTestRole,
	createTestUser,
	createTestUserRole,
	getManagedEntity,
	grantPermissionToRole,
	setupRecipientUser,
} from "./integration-test-helpers.js";

const mockSendEmail = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/lib/email/index.js", () => ({
	sendEmail: mockSendEmail,
}));

function bearer(token: string) {
	return `Bearer ${token}`;
}

describe("Notification System Integration Tests", () => {
	beforeEach(() => {
		mockSendEmail.mockReset();
		mockSendEmail.mockResolvedValue(undefined);
	});

	describe("Notification creation & recipient resolution", () => {
		test("creates one shared notification and per-user states without duplicating multi-role users", async () => {
			const orgType = await createTestOrganizationType();
			const senderOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const recipientOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const recipientME = await getManagedEntity({
				managedEntityType: "organization",
				refId: recipientOrg.id,
			});
			assert(recipientME != null);

			// User 1 holds TWO distinct roles that both have event_organizer_invitation:respond
			const user1 = await createTestUser({ type: "end_user", isActive: true });
			const roleA = await createTestRole({
				managedEntityType: "organization",
				typeRefId: orgType.id,
			});
			const roleB = await createTestRole({
				managedEntityType: "organization",
				typeRefId: orgType.id,
			});
			await grantPermissionToRole(roleA.id, "event_organizer_invitation:respond");
			await grantPermissionToRole(roleB.id, "event_organizer_invitation:respond");
			await createTestUserRole({
				userId: user1.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
			});
			await createTestUserRole({
				userId: user1.id,
				roleId: roleB.id,
				managedEntityId: recipientME.id,
			});

			// User 2 holds roleA
			const user2 = await createTestUser({ type: "end_user", isActive: true });
			await createTestUserRole({
				userId: user2.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
			});

			// User 3 is inactive -> must be excluded
			const inactiveUser = await createTestUser({ type: "end_user", isActive: false });
			await createTestUserRole({
				userId: inactiveUser.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
			});

			// User 4 is soft-deleted -> must be excluded
			const deletedUser = await createTestUser({
				type: "end_user",
				isActive: true,
				deletedAt: new Date().toISOString(),
			});
			await createTestUserRole({
				userId: deletedUser.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
			});

			// User 5 has inactive userRole -> must be excluded
			const inactiveRoleUser = await createTestUser({ type: "end_user", isActive: true });
			await db.insert(schema.userRole).values({
				userId: inactiveRoleUser.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
				isActive: false,
			});

			// User 6 has soft-deleted userRole -> must be excluded
			const deletedRoleUser = await createTestUser({ type: "end_user", isActive: true });
			await db.insert(schema.userRole).values({
				userId: deletedRoleUser.id,
				roleId: roleA.id,
				managedEntityId: recipientME.id,
				deletedAt: new Date().toISOString(),
			});

			// User 7 lacks required permission -> must be excluded
			const otherRole = await createTestRole({
				managedEntityType: "organization",
				typeRefId: orgType.id,
			});
			await grantPermissionToRole(otherRole.id, "event:view_own");
			const powerlessUser = await createTestUser({ type: "end_user", isActive: true });
			await createTestUserRole({
				userId: powerlessUser.id,
				roleId: otherRole.id,
				managedEntityId: recipientME.id,
			});

			const result = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 101,
					eventId: 202,
					eventName: "Tech Fest",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app"],
			});

			assert(result.notification != null);
			expect(result.recipientCount).toBe(2);

			const states = await db
				.select()
				.from(schema.notificationUserState)
				.where(eq(schema.notificationUserState.notificationId, result.notification.id));

			expect(states).toHaveLength(2);
			expect(states.map((s) => s.userId).sort((a, b) => a - b)).toEqual(
				[user1.id, user2.id].sort((a, b) => a - b),
			);
			expect(mockSendEmail).not.toHaveBeenCalled();
		});

		test("handles zero eligible recipients gracefully without creating rows or throwing", async () => {
			const orgType = await createTestOrganizationType();
			const senderOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const emptyOrg = await createTestOrganization({ organizationTypeId: orgType.id });

			const result = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 301,
					eventId: 401,
					eventName: "Empty Org Event",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: emptyOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: emptyOrg.id,
				channels: ["in_app", "email"],
			});

			expect(result.notification).toBeNull();
			expect(result.recipientCount).toBe(0);
			expect(mockSendEmail).not.toHaveBeenCalled();
		});

		test("dispatches email via existing sendEmail when email channel is requested", async () => {
			const orgType = await createTestOrganizationType();
			const senderOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const recipientOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const { user: recipientUser } = await setupRecipientUser(recipientOrg.id, orgType.id);

			const result = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 501,
					eventId: 601,
					eventName: "Email Channel Event",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app", "email"],
			});

			assert(result.notification != null);
			expect(result.recipientCount).toBe(1);
			expect(mockSendEmail).toHaveBeenCalledTimes(1);
			expect(mockSendEmail).toHaveBeenCalledWith(
				expect.objectContaining({
					to: [recipientUser.email],
					subject: expect.stringContaining("Email Channel Event"),
					html: expect.stringContaining(senderOrg.name),
				}),
			);
		});

		test("email delivery failure does not roll back in-app notification or throw", async () => {
			const orgType = await createTestOrganizationType();
			const senderOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const recipientOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const { user: recipientUser } = await setupRecipientUser(recipientOrg.id, orgType.id);

			mockSendEmail.mockRejectedValueOnce(new Error("Resend outage"));
			const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

			const result = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 701,
					eventId: 801,
					eventName: "Resilient Event",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app", "email"],
			});

			consoleErrorSpy.mockRestore();

			assert(result.notification != null);
			const states = await db
				.select()
				.from(schema.notificationUserState)
				.where(
					and(
						eq(schema.notificationUserState.notificationId, result.notification.id),
						eq(schema.notificationUserState.userId, recipientUser.id),
					),
				);
			expect(states).toHaveLength(1);
		});

		test("inserting duplicate notification_user_state is prevented by repository onConflictDoNothing", async () => {
			const orgType = await createTestOrganizationType();
			const org = await createTestOrganization({ organizationTypeId: orgType.id });
			const { user } = await setupRecipientUser(org.id, orgType.id);

			const created = await notificationRepository.insertNotification({
				type: "invitation.received",
				data: {
					invitationId: 901,
					eventId: 902,
					eventName: "Dedup Test",
					senderOrganizationId: org.id,
					senderOrganizationName: org.name,
					recipientOrganizationId: org.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: org.id,
			});

			await notificationRepository.insertNotificationUserStates(created.id, [user.id, user.id]);
			await notificationRepository.insertNotificationUserStates(created.id, [user.id]);

			const states = await db
				.select()
				.from(schema.notificationUserState)
				.where(eq(schema.notificationUserState.notificationId, created.id));
			expect(states).toHaveLength(1);
		});
	});

	describe("Co-host invitation integrations", () => {
		test("creating a co-host invitation generates invitation.received for eligible recipient org users", async () => {
			const { admin, hostOrg, event, mockRole } = await createOrganizerTestSetup();

			const guestOrgType = await createTestOrganizationType();
			const coHostOrg = await createTestOrganization({ organizationTypeId: guestOrgType.id });
			const { user: recipientUser } = await setupRecipientUser(coHostOrg.id, guestOrgType.id);

			const invitation = await addEventOrganizer(
				event,
				{
					roleId: mockRole.id,
					organizationId: coHostOrg.id,
					intendedRole: "co_host",
				},
				{ id: admin.id, type: "admin" },
			);

			const createdNotifications = await db
				.select()
				.from(schema.notification)
				.where(
					and(
						eq(schema.notification.type, "invitation.received"),
						eq(schema.notification.scopeType, "organization"),
						eq(schema.notification.scopeId, coHostOrg.id),
					),
				);

			expect(createdNotifications).toHaveLength(1);
			const notif = createdNotifications[0];
			assert(notif != null);
			expect(notif.data).toEqual({
				invitationId: invitation.id,
				eventId: event.id,
				eventName: event.title,
				senderOrganizationId: hostOrg.id,
				senderOrganizationName: hostOrg.name,
				recipientOrganizationId: coHostOrg.id,
				intendedRole: "co_host",
			});

			const userStates = await db
				.select()
				.from(schema.notificationUserState)
				.where(eq(schema.notificationUserState.notificationId, notif.id));
			expect(userStates).toHaveLength(1);
			expect(userStates[0]?.userId).toBe(recipientUser.id);
			expect(mockSendEmail).toHaveBeenCalledWith(
				expect.objectContaining({ to: [recipientUser.email] }),
			);
		});

		test("failed invitation creation does not leave notification records behind", async () => {
			const { admin, event, mockRole } = await createOrganizerTestSetup();
			const guestOrgType = await createTestOrganizationType();
			const coHostOrg = await createTestOrganization({ organizationTypeId: guestOrgType.id });
			await setupRecipientUser(coHostOrg.id, guestOrgType.id);

			await addEventOrganizer(
				event,
				{
					roleId: mockRole.id,
					organizationId: coHostOrg.id,
					intendedRole: "co_host",
				},
				{ id: admin.id, type: "admin" },
			);

			// Second invite fails because a pending invite already exists
			await expect(
				addEventOrganizer(
					event,
					{
						roleId: mockRole.id,
						organizationId: coHostOrg.id,
						intendedRole: "co_host",
					},
					{ id: admin.id, type: "admin" },
				),
			).rejects.toThrow();

			const notificationsForCoHost = await db
				.select()
				.from(schema.notification)
				.where(
					and(
						eq(schema.notification.type, "invitation.received"),
						eq(schema.notification.scopeType, "organization"),
						eq(schema.notification.scopeId, coHostOrg.id),
					),
				);
			expect(notificationsForCoHost).toHaveLength(1);
		});

		test("accepting and rejecting an invitation generate invitation.responded for sender org event:manage users", async () => {
			const {
				admin,
				hostOrg,
				event,
				mockRole,
				endUser: senderUser,
			} = await createOrganizerTestSetup();

			const guestOrgType = await createTestOrganizationType();
			const coHostOrg1 = await createTestOrganization({ organizationTypeId: guestOrgType.id });
			const coHostOrg2 = await createTestOrganization({ organizationTypeId: guestOrgType.id });

			const { user: responder1, role: responderRole1 } = await setupRecipientUser(
				coHostOrg1.id,
				guestOrgType.id,
			);
			const { user: responder2, role: responderRole2 } = await setupRecipientUser(
				coHostOrg2.id,
				guestOrgType.id,
			);

			const invite1 = await addEventOrganizer(
				event,
				{ roleId: mockRole.id, organizationId: coHostOrg1.id, intendedRole: "co_host" },
				{ id: admin.id, type: "admin" },
			);
			const invite2 = await addEventOrganizer(
				event,
				{ roleId: mockRole.id, organizationId: coHostOrg2.id, intendedRole: "co_host" },
				{ id: admin.id, type: "admin" },
			);

			assert(!("role" in invite1));
			assert(!("role" in invite2));

			mockSendEmail.mockClear();
			await respondToInvitation({ id: responder1.id, type: "end_user" }, invite1.id, {
				roleId: responderRole1.id,
				status: "accepted",
			});

			await respondToInvitation({ id: responder2.id, type: "end_user" }, invite2.id, {
				roleId: responderRole2.id,
				status: "rejected",
			});
			expect(mockSendEmail).toHaveBeenCalledTimes(2);

			// Repeated response fails without creating duplicate notifications
			await expect(
				respondToInvitation({ id: responder1.id, type: "end_user" }, invite1.id, {
					roleId: responderRole1.id,
					status: "rejected",
				}),
			).rejects.toThrow();

			const respondedNotifications = await db
				.select()
				.from(schema.notification)
				.where(
					and(
						eq(schema.notification.type, "invitation.responded"),
						eq(schema.notification.scopeType, "organization"),
						eq(schema.notification.scopeId, hostOrg.id),
					),
				);

			expect(respondedNotifications).toHaveLength(2);
			expect(respondedNotifications.map((n) => n.data)).toEqual(
				expect.arrayContaining([
					{
						invitationId: invite1.id,
						eventId: event.id,
						eventName: event.title,
						senderOrganizationId: hostOrg.id,
						recipientOrganizationId: coHostOrg1.id,
						recipientOrganizationName: coHostOrg1.name,
						response: "accepted",
					},
					{
						invitationId: invite2.id,
						eventId: event.id,
						eventName: event.title,
						senderOrganizationId: hostOrg.id,
						recipientOrganizationId: coHostOrg2.id,
						recipientOrganizationName: coHostOrg2.name,
						response: "rejected",
					},
				]),
			);

			for (const notif of respondedNotifications) {
				const states = await db
					.select()
					.from(schema.notificationUserState)
					.where(eq(schema.notificationUserState.notificationId, notif.id));
				expect(states.map((s) => s.userId)).toContain(senderUser.id);
			}
		});

		test("rolls back invitation when notification creation inside transaction fails", async () => {
			const { admin, event, mockRole } = await createOrganizerTestSetup();
			const guestOrgType = await createTestOrganizationType();
			const coHostOrg = await createTestOrganization({ organizationTypeId: guestOrgType.id });
			await setupRecipientUser(coHostOrg.id, guestOrgType.id);
			const insert = vi
				.spyOn(notificationRepository, "insertNotificationUserStates")
				.mockRejectedValueOnce(new Error("Simulated notification failure"));
			try {
				await expect(
					addEventOrganizer(
						event,
						{ roleId: mockRole.id, organizationId: coHostOrg.id, intendedRole: "co_host" },
						{ id: admin.id, type: "admin" },
					),
				).rejects.toThrow("Simulated notification failure");
			} finally {
				insert.mockRestore();
			}
			expect(mockSendEmail).not.toHaveBeenCalled();
			const notifications = await db
				.select()
				.from(schema.notification)
				.where(
					and(
						eq(schema.notification.type, "invitation.received"),
						eq(schema.notification.scopeId, coHostOrg.id),
					),
				);
			expect(notifications).toHaveLength(0);
			const invitations = await db
				.select()
				.from(schema.eventOrganizerInvitation)
				.where(
					and(
						eq(schema.eventOrganizerInvitation.eventId, event.id),
						eq(schema.eventOrganizerInvitation.recipientOrganizationId, coHostOrg.id),
					),
				);
			expect(invitations).toHaveLength(0);
		});
	});

	describe("Notification HTTP API & Authorization (/api/me/notifications)", () => {
		test("requires authentication for both read endpoints", async () => {
			await request(app).patch("/api/me/notifications/1/read").expect(401);
			await request(app).patch("/api/me/notifications/read-all").expect(401);
		});
		test("returns an empty inbox and accepts read-all with nothing to update", async () => {
			const user = await createTestUser({ type: "end_user", isActive: true });
			const auth = bearer(await generateAccessToken({ id: user.id, type: "end_user" }));
			await request(app)
				.get("/api/me/notifications")
				.set("Authorization", auth)
				.expect(200, { success: true, data: [] });
			await request(app)
				.patch("/api/me/notifications/read-all")
				.set("Authorization", auth)
				.expect(200, { success: true, data: true });
		});
		test("retrieves only own notifications, isolates read state per user, and enforces authorization", async () => {
			const orgType = await createTestOrganizationType();
			const senderOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const recipientOrg = await createTestOrganization({ organizationTypeId: orgType.id });
			const otherOrg = await createTestOrganization({ organizationTypeId: orgType.id });

			const { user: userA, role: sharedRole } = await setupRecipientUser(
				recipientOrg.id,
				orgType.id,
			);
			const userB = await createTestUser({ type: "end_user", isActive: true });
			const recipientME = await getManagedEntity({
				managedEntityType: "organization",
				refId: recipientOrg.id,
			});
			assert(recipientME != null);
			await createTestUserRole({
				userId: userB.id,
				roleId: sharedRole.id,
				managedEntityId: recipientME.id,
			});

			const { user: outsider } = await setupRecipientUser(otherOrg.id, orgType.id);

			const active1 = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 1001,
					eventId: 2001,
					eventName: "Shared Event 1",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app"],
			});

			const active2 = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 1002,
					eventId: 2002,
					eventName: "Shared Event 2",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app"],
			});

			const expired = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 1003,
					eventId: 2003,
					eventName: "Expired Event",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: recipientOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: recipientOrg.id,
				channels: ["in_app"],
				expiresAt: new Date(Date.now() - 60_000).toISOString(),
			});

			const outsiderNotif = await createNotification({
				type: "invitation.received",
				data: {
					invitationId: 1004,
					eventId: 2004,
					eventName: "Outsider Event",
					senderOrganizationId: senderOrg.id,
					senderOrganizationName: senderOrg.name,
					recipientOrganizationId: otherOrg.id,
					intendedRole: "co_host",
				},
				scopeType: "organization",
				scopeId: otherOrg.id,
				channels: ["in_app"],
			});

			assert(
				expired.notification != null &&
					active1.notification != null &&
					active2.notification != null &&
					outsiderNotif.notification != null,
			);

			const tokenA = await generateAccessToken({ id: userA.id, type: "end_user" });
			const tokenB = await generateAccessToken({ id: userB.id, type: "end_user" });
			const tokenOutsider = await generateAccessToken({ id: outsider.id, type: "end_user" });

			const notificationId = active1.notification.id;
			const expiredId = expired.notification.id;
			const sharedRow = () =>
				db.select().from(schema.notification).where(eq(schema.notification.id, notificationId));
			const before = await sharedRow();
			const readState = () =>
				db
					.select()
					.from(schema.notificationUserState)
					.where(
						and(
							eq(schema.notificationUserState.notificationId, notificationId),
							eq(schema.notificationUserState.userId, userA.id),
						),
					);
			await request(app)
				.patch(`/api/me/notifications/${expiredId}/read`)
				.set("Authorization", bearer(tokenA))
				.expect(404);
			// Unauthenticated request rejected
			const unauthRes = await request(app).get("/api/me/notifications");
			expect(unauthRes.status).toBe(401);

			// User A sees only their 2 active notifications (not outsider's, not expired)
			const listARes = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenA));
			expect(listARes.status).toBe(200);
			expect(listARes.body.success).toBe(true);
			expect(listARes.body.data.map((n: Frontend.Notification) => n.id)).toEqual([
				active2.notification.id,
				notificationId,
			]);
			expect(listARes.body.data[1]).toEqual({
				id: notificationId,
				type: active1.notification.type,
				data: active1.notification.data,
				createdAt: active1.notification.createdAt,
				readAt: null,
			});
			expect(listARes.body.data.every((n: Frontend.Notification) => n.readAt === null)).toBe(true);

			// User A cannot mark outsider's notification as read
			const forbiddenReadRes = await request(app)
				.patch(`/api/me/notifications/${outsiderNotif.notification.id}/read`)
				.set("Authorization", bearer(tokenA));
			expect(forbiddenReadRes.status).toBe(404);

			// Nonexistent notification ID returns 404
			const missingReadRes = await request(app)
				.patch("/api/me/notifications/999999/read")
				.set("Authorization", bearer(tokenA));
			expect(missingReadRes.status).toBe(404);

			// Invalid notification ID returns 422
			const invalidReadRes = await request(app)
				.patch("/api/me/notifications/not-a-number/read")
				.set("Authorization", bearer(tokenA));
			expect(invalidReadRes.status).toBe(422);

			// User A marks active1 as read -> User B's active1 remains unread
			const markOneRes = await request(app)
				.patch(`/api/me/notifications/${active1.notification.id}/read`)
				.set("Authorization", bearer(tokenA));
			expect(markOneRes.status).toBe(200);
			expect(markOneRes.body).toEqual({ success: true, data: true });
			const firstRead = await readState();
			await request(app)
				.patch(`/api/me/notifications/${notificationId}/read`)
				.set("Authorization", bearer(tokenA))
				.expect(200);
			expect(await readState()).toEqual(firstRead);

			const afterOneA = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenA));
			const afterOneB = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenB));

			const aItem1 = afterOneA.body.data.find(
				(n: Frontend.Notification) => n.id === active1.notification?.id,
			);
			const aItem2 = afterOneA.body.data.find(
				(n: Frontend.Notification) => n.id === active2.notification?.id,
			);
			const bItem1 = afterOneB.body.data.find(
				(n: Frontend.Notification) => n.id === active1.notification?.id,
			);
			expect(aItem1.readAt).not.toBeNull();
			expect(aItem2.readAt).toBeNull();
			expect(bItem1.readAt).toBeNull();

			// User A marks all as read -> User B's notifications remain unread, outsider's remains unread
			const markAllRes = await request(app)
				.patch("/api/me/notifications/read-all")
				.set("Authorization", bearer(tokenA));
			expect(markAllRes.status).toBe(200);

			const afterAllA = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenA));
			const afterAllB = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenB));
			const afterAllOutsider = await request(app)
				.get("/api/me/notifications")
				.set("Authorization", bearer(tokenOutsider));

			expect(afterAllA.body.data.every((n: Frontend.Notification) => n.readAt !== null)).toBe(true);
			expect(afterAllB.body.data.every((n: Frontend.Notification) => n.readAt === null)).toBe(true);
			expect(afterAllOutsider.body.data).toHaveLength(1);
			expect(afterAllOutsider.body.data[0].readAt).toBeNull();
			await request(app)
				.patch("/api/me/notifications/read-all")
				.set("Authorization", bearer(tokenA))
				.expect(200, { success: true, data: true });
			expect(await readState()).toEqual(firstRead);
			expect(await sharedRow()).toEqual(before);
			const expiredStates = await db
				.select()
				.from(schema.notificationUserState)
				.where(eq(schema.notificationUserState.notificationId, expiredId));
			expect(expiredStates).toHaveLength(2);
			expect(expiredStates.every((row) => row.readAt === null)).toBe(true);
		});
	});
});
