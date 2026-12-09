import z from "zod";
import { RoleIdSchema } from "@/lib/common-schema.js";

export const roleScopedSchema = z.object({ id: RoleIdSchema() }).strict();

export type RoleScopedSchema = z.output<typeof roleScopedSchema>;
