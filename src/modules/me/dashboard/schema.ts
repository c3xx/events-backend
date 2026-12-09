import z from "zod";
import {
	EventCategoryIdSchema,
	EventTypeIdSchema,
	OrganizationIdSchema,
} from "@/lib/common-schema.js";

export const UPCOMING_EVENT_SCOPES = ["own", "authority", "approval", "all"] as const; //can this be added to commmon-schema?
export type UpcomingEventScope = (typeof UPCOMING_EVENT_SCOPES)[number];

export type UpcomingEventMatchedScope = Exclude<UpcomingEventScope, "all">;

export const DEFAULT_UPCOMING_EVENT_SCOPES: UpcomingEventScope[] = ["own", "authority", "approval"];
export const DEFAULT_UPCOMING_EVENTS_LIMIT = 10;
export const MAX_UPCOMING_EVENTS_LIMIT = 50;

export const getUpcomingEventsQuerySchema = z
	.object({
		scope: z
			.string({ error: "Invalid scope value" })
			.transform((val) =>
				val
					.split(",")
					.map((s) => s.trim())
					.filter((s) => s.length > 0),
			)
			.pipe(
				z
					.array(
						z.enum(UPCOMING_EVENT_SCOPES, {
							error: `Scope must be one or more of: ${UPCOMING_EVENT_SCOPES.join(", ")}`,
						}),
					)
					.nonempty({ error: "Expected at least one scope" }),
			),
		typeId: EventTypeIdSchema(),
		categoryId: EventCategoryIdSchema(),
		organizationId: OrganizationIdSchema(),
		limit: z.coerce
			.number({ error: "Invalid limit" })
			.int({ error: "Invalid limit" })
			.positive({ error: "Limit must be positive" })
			.max(MAX_UPCOMING_EVENTS_LIMIT, {
				error: `Limit cannot exceed ${MAX_UPCOMING_EVENTS_LIMIT}`,
			}),
	})
	.strict();

export type GetUpcomingEventsQuerySchema = z.output<typeof getUpcomingEventsQuerySchema>;
