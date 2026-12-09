import { ok } from "@/lib/helpers.js";
import * as schemas from "./schema.js";
import * as service from "./service.js";

export const getPermissions: ApiRequestHandler<
	{
		id: number;
		type: PermissionType;
		code: string;
		description: string;
	}[]
> = async (req, res) => {
	const query = schemas.getPermissionsSchema.parse(req.query);
	const result = await service.getPermissions(query);
	return ok(res, result);
};
