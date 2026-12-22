import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db/index.js";
import { dbAction } from "@/lib/helpers.js";

const unexpired = or(
	isNull(schema.notification.expiresAt),
	gt(schema.notification.expiresAt, sql`now()`),
);
const matchesNotification = eq(schema.notification.id, schema.notificationUserState.notificationId);

export const findNotificationsForUser = dbAction(async (userId: id.User) => {
	return await db
		.select({
			id: schema.notification.id,
			type: schema.notification.type,
			data: schema.notification.data,
			createdAt: schema.notification.createdAt,
			readAt: schema.notificationUserState.readAt,
		})
		.from(schema.notificationUserState)
		.innerJoin(schema.notification, matchesNotification)
		.where(and(eq(schema.notificationUserState.userId, userId), unexpired))
		.orderBy(desc(schema.notification.createdAt), desc(schema.notification.id));
});

export const markNotificationAsRead = dbAction(
	async (userId: id.User, notificationId: id.Notification) => {
		const [updated] = await db
			.update(schema.notificationUserState)
			.set({
				updatedAt: sql`case when ${schema.notificationUserState.readAt} is null then now() else ${schema.notificationUserState.updatedAt} end`,
				readAt: sql`coalesce(${schema.notificationUserState.readAt}, now())`,
			})
			.from(schema.notification)
			.where(
				and(
					matchesNotification,
					unexpired,
					eq(schema.notificationUserState.userId, userId),
					eq(schema.notificationUserState.notificationId, notificationId),
				),
			)
			.returning({ id: schema.notificationUserState.id });

		return updated ?? null;
	},
);

export const markAllNotificationsAsRead = dbAction(async (userId: id.User) => {
	await db
		.update(schema.notificationUserState)
		.set({
			readAt: sql`now()`,
		})
		.from(schema.notification)
		.where(
			and(
				matchesNotification,
				unexpired,
				eq(schema.notificationUserState.userId, userId),
				isNull(schema.notificationUserState.readAt),
			),
		);
});
