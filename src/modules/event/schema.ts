import z from "zod";
import {
	EventCategoryIdSchema,
	EventIdSchema,
	EventTypeIdSchema,
	OrganizationIdSchema,
} from "@/lib/common-schema.js";
import { EVENT_STATUS } from "@/lib/constants.js";

export const createEventSchema = z
	.object({
		organizationId: OrganizationIdSchema(),
		title: z
			.string({ error: "Invalid title value" })
			.trim()
			.nonempty({ error: "Title cannot be empty" })
			.max(256, { error: "Title cannot exceed 256 characters" }),
		typeId: EventTypeIdSchema(),
		categoryId: EventCategoryIdSchema(),
		expectedParticipants: z.coerce
			.number({ error: "Invalid expected participants count" })
			.int({ error: "Invalid expected participants count" })
			.positive({ error: "Expected participants must be positive" }),
		requestDetails: z
			.string({ error: "Invalid request details" })
			.trim()
			.nonempty({ error: "Request details cannot be empty" }),
		parentEventId: EventIdSchema("Invalid parent event ID").nullish(),
		startsAt: z.iso.datetime({ offset: true, error: "Invalid start time format" }),
		endsAt: z.iso.datetime({ offset: true, error: "Invalid end time format" }),
	})
	.refine((d) => new Date(d.startsAt) < new Date(d.endsAt), {
		error: "Event cannot end before it starts",
	})
	.strict();

export const eventScopedSchema = z
	.object({
		eventId: EventIdSchema(),
	})
	.strict();

export const getEventsQuerySchema = z
	.object({
		status: z
			.string()
			.transform((val) => val.split(",").map((s) => s.trim()))
			.pipe(z.array(z.enum(EVENT_STATUS))),
		typeId: EventTypeIdSchema(),
	})
	.partial();

export const updateEventSchema = z
	.object({
		title: z
			.string({ error: "Invalid title value" })
			.trim()
			.nonempty({ error: "Title cannot be empty" })
			.max(256, { error: "Title cannot exceed 256 characters" }),
		typeId: EventTypeIdSchema(),
		categoryId: EventCategoryIdSchema(),
		expectedParticipants: z.coerce
			.number({ error: "Invalid expected participants count" })
			.int({ error: "Invalid expected participants count" })
			.positive({ error: "Expected participants must be positive" }),
		requestDetails: z
			.string({ error: "Invalid request details" })
			.trim()
			.nonempty({ error: "Request details cannot be empty" }),
		parentEventId: EventIdSchema("Invalid parent event ID").nullish(),
		startsAt: z.iso.datetime({ offset: true, error: "Invalid start time format" }),
		endsAt: z.iso.datetime({ offset: true, error: "Invalid end time format" }),
	})
	.partial()
	.refine(
		(d) => {
			if (d.startsAt && d.endsAt) {
				return new Date(d.startsAt) < new Date(d.endsAt);
			}
			return true;
		},
		{
			error: "Event cannot end before it starts",
		},
	);

export const getParentableEventsSchema = z
	.object({
		typeId: EventTypeIdSchema(),
		organizationId: OrganizationIdSchema(),
	})
	.strict();

export type CreateEventSchema = z.output<typeof createEventSchema>;
export type GetEventsQuerySchema = z.output<typeof getEventsQuerySchema>;
export type UpdateEventSchema = z.output<typeof updateEventSchema>;
export type EventScopedSchema = z.output<typeof eventScopedSchema>;
export type GetParentableEventsSchema = z.output<typeof getParentableEventsSchema>;
