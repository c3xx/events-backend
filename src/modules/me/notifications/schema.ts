import z from "zod";
import { NotificationIdSchema } from "@/lib/common-schema.js";

export const notificationParamsSchema = z
	.object({
		notificationId: NotificationIdSchema(),
	})
	.strict();

export type NotificationParamsSchema = z.output<typeof notificationParamsSchema>;
