import z from "zod";
import {
	EventFacilityIdSchema,
	FacilityIdSchema,
	VenueAllotmentIdSchema,
} from "@/lib/common-schema.js";

export const assignEventFacilitySchema = z
	.object({
		facilityId: FacilityIdSchema(),
		venueAllotmentId: VenueAllotmentIdSchema().nullish(),
	})
	.strict();

export const eventFacilityScopedSchema = z
	.object({
		eventFacilityId: EventFacilityIdSchema("Invalid facility assignment ID"),
	})
	.strict();

export type AssignEventFacilitySchema = z.output<typeof assignEventFacilitySchema>;
export type EventFacilityScopedSchema = z.output<typeof eventFacilityScopedSchema>;
