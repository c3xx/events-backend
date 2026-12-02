import z from "zod";
import {
	FacilityProviderIdSchema,
	OrganizationIdSchema,
	VenueIdSchema,
} from "@/lib/common-schema.js";
import type { FACILITY_PROVIDER_ENTITY_TYPES } from "@/lib/constants.js";

export const addFacilityProvidersSchema = z.discriminatedUnion("providerType", [
	z.object({
		providerType: z.literal("organization"),
		providerId: OrganizationIdSchema(),
	}),
	z.object({
		providerType: z.literal("venue"),
		providerId: VenueIdSchema(),
	}),
] satisfies ZodExhaustiveBranches<typeof FACILITY_PROVIDER_ENTITY_TYPES, "providerType">);

export const removeFacilityProviderSchema = z.object({
	providerId: FacilityProviderIdSchema(), // actual provider id
});

export type AddFacilityProvidersSchema = z.output<typeof addFacilityProvidersSchema>;
export type RemoveFacilityProviderSchema = z.output<typeof removeFacilityProviderSchema>;
