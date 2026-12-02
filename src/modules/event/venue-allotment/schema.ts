import z from "zod";
import { VenueAllotmentIdSchema, VenueIdSchema } from "@/lib/common-schema.js";
import { eventScopedSchema } from "@/modules/event/schema.js";

export const createVenueAllotmentSchema = z
	.object({
		venueId: VenueIdSchema(),
		startsAt: z.iso.datetime({ offset: true }),
		endsAt: z.iso.datetime({ offset: true }),
	})
	.refine((d) => new Date(d.startsAt) < new Date(d.endsAt), {
		error: "Event cannot end before it starts",
	})
	.strict();

export const allotmentScopedSchema = eventScopedSchema
	.extend({
		allotmentId: VenueAllotmentIdSchema(),
	})
	.strict();

export type CreateVenueAllotmentSchema = z.output<typeof createVenueAllotmentSchema>;
export type AllotmentScopedSchema = z.output<typeof allotmentScopedSchema>;
