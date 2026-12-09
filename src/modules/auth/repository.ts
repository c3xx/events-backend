import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db/index.js";
import { PASSWORD_TOKEN_EXPIRY } from "@/lib/constants.js";
import { dbAction } from "@/lib/helpers.js";

export const findPasswordToken = dbAction(async (tokenHash: string) => {
	const [token] = await db
		.select({
			id: schema.userPasswordToken.id,
			type: schema.userPasswordToken.type,
			user: {
				id: schema.user.id,
				email: schema.user.email,
				isActive: schema.user.isActive,
			},
			usedAt: schema.userPasswordToken.usedAt,
			expiresAt: schema.userPasswordToken.expiresAt,
		})
		.from(schema.userPasswordToken)
		.innerJoin(schema.user, eq(schema.userPasswordToken.userId, schema.user.id))
		.where(and(eq(schema.userPasswordToken.tokenHash, tokenHash), isNull(schema.user.deletedAt)))
		.limit(1);

	return token;
});

export const applyPasswordChange = dbAction(
	async (params: { userId: id.User; tokenId: id.UserPasswordToken; newPasswordHash: string }) => {
		await db.transaction(async (tx) => {
			await tx
				.update(schema.user)
				.set({
					passwordHash: params.newPasswordHash,
					isActive: true,
				})
				.where(eq(schema.user.id, params.userId));

			await tx
				.update(schema.userPasswordToken)
				.set({
					usedAt: sql`now()`,
				})
				.where(eq(schema.userPasswordToken.id, params.tokenId));
		});
	},
);

export const invalidateActiveTokensForUser = dbAction(async (userId: id.User) => {
	await db
		.update(schema.userPasswordToken)
		.set({ usedAt: sql`now()` })
		.where(
			and(eq(schema.userPasswordToken.userId, userId), isNull(schema.userPasswordToken.usedAt)),
		);
});

export const insertPasswordToken = dbAction(
	async (params: {
		userId: id.User;
		tokenHash: string;
		type: "set_password" | "reset_password";
	}) => {
		const expiresAt = new Date(Date.now() + PASSWORD_TOKEN_EXPIRY).toISOString();
		await db.insert(schema.userPasswordToken).values({
			userId: params.userId,
			tokenHash: params.tokenHash,
			type: params.type,
			expiresAt,
		});
	},
);
