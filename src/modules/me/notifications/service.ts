import { InternalError, NotFoundError } from "@/lib/errors.js";
import { notificationPayloadSchemas } from "@/modules/notification/schema.js";
import * as repository from "./repository.js";

export async function getNotifications(user: AuthenticatedUser): Promise<Frontend.Notification[]> {
	const rows = await repository.findNotificationsForUser(user.id);
	return rows.map((row) => {
		// Drizzle infers type and JSONB data independently. Validate the pair before narrowing.
		const payload = notificationPayloadSchemas[row.type].safeParse(row.data);
		if (!payload.success) throw new InternalError("Invalid stored notification payload");
		return { ...row, data: payload.data } as Frontend.Notification;
	});
}

export async function markAsRead(user: AuthenticatedUser, notificationId: id.Notification) {
	const updated = await repository.markNotificationAsRead(user.id, notificationId);
	if (updated == null) {
		throw new NotFoundError("Notification not found");
	}
}

export async function markAllAsRead(user: AuthenticatedUser) {
	await repository.markAllNotificationsAsRead(user.id);
}
