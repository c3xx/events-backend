import z from "zod";
import { FacilityIdSchema, FacilityTypeIdSchema } from "@/lib/common-schema.js";
import {
	FACILITY_ASSOCIATION_METHODS,
	FACILITY_OVERLAP_POLICIES,
	FACILITY_WORKFLOW_PARTICIPATION_POLICIES,
} from "@/lib/constants.js";

export const createFacilitySchema = z.object({
	name: z
		.string({ error: "Invalid facility name" })
		.trim()
		.nonempty({ error: "Facility name cannot be empty" })
		.max(256, {
			error: "Facility name length cannot exceed 256 characters",
		}),
	typeId: FacilityTypeIdSchema(),
	association: z.enum(FACILITY_ASSOCIATION_METHODS),
	overlapPolicy: z.enum(FACILITY_OVERLAP_POLICIES),
	workflowParticipationPolicy: z.enum(FACILITY_WORKFLOW_PARTICIPATION_POLICIES),
});

export const changeAvailabilitySchema = z.object({
	availability: z.boolean(),
});

export const facilityScopedSchema = z
	.object({
		facilityId: FacilityIdSchema(),
	})
	.strict();

export type CreateFacilitySchema = z.output<typeof createFacilitySchema>;

export type ChangeAvailabilitySchema = z.output<typeof changeAvailabilitySchema>;
