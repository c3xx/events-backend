import { ok } from "@/lib/helpers.js";
import type { VenueScope } from "../scopes.js";
import * as schemas from "./schema.js";
import * as service from "./service.js";

export const getVenueMembers: ScopedApiRequestHandler<
	VenueScope,
	{
		id: number;
		fullName: string;
		email: string;
		roles: {
			id: number;
			isActive: boolean;
			roleId: number;
		}[];
	}[]
> = async (req, res) => {
	const query = schemas.getVenueMembersQuerySchema.parse(req.query);
	const result = await service.getVenueMembers(res.locals.venue, query);
	return ok(res, result);
};

export const addMemberToVenue: ScopedApiRequestHandler<
	VenueScope,
	{
		id: number;
		roleId: number;
	}[]
> = async (req, res) => {
	const body = schemas.addVenueMemberSchema.parse(req.body);
	const result = await service.addVenueMember(res.locals.venue, body);
	return ok(res, result);
};

export const updateVenueMemberRoles: ScopedApiRequestHandler<
	VenueScope,
	{
		id: number;
		roleId: number;
	}[]
> = async (req, res) => {
	const params = schemas.venueMemberScopedSchema.parse(req.params);
	const body = schemas.assignVenueMemberRolesSchema.parse(req.body);
	const result = await service.assignVenueMemberRoles(res.locals.venue, params.userId, body);
	return ok(res, result);
};

export const deleteVenueMember: ScopedApiRequestHandler<
	VenueScope,
	{
		id: number;
	}[]
> = async (req, res) => {
	const params = schemas.venueMemberScopedSchema.parse(req.params);
	const result = await service.deleteVenueMember(res.locals.venue, params.userId);
	return ok(res, result);
};
