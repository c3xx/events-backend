import { getAuthenticatedUser, ok } from "@/lib/helpers.js";
import * as schemas from "./schema.js";
import * as service from "./service.js";

export const getNotifications: ApiRequestHandler<Frontend.Notification[]> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	const result = await service.getNotifications(user);
	return ok(res, result);
};

export const markAsRead: ApiRequestHandler<true, schemas.NotificationParamsSchema> = async (
	req,
	res,
) => {
	const user = getAuthenticatedUser(req);
	const params = schemas.notificationParamsSchema.parse(req.params);
	await service.markAsRead(user, params.notificationId);
	return ok(res, true);
};

export const markAllAsRead: ApiRequestHandler<true> = async (req, res) => {
	const user = getAuthenticatedUser(req);
	await service.markAllAsRead(user);
	return ok(res, true);
};
