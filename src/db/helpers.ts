import { is, type SelectedFields, type SQL, sql } from "drizzle-orm";
import { alias, type PgColumn, type PgTable, PgTimestampString } from "drizzle-orm/pg-core";
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";

// todo: use the helpers in older code

// https://github.com/drizzle-team/drizzle-orm/issues/2050#issuecomment-2184920843
// biome-ignore lint/suspicious/noExplicitAny: I dont know how & I dont have time
export function jsonBuildObject<T extends SelectedFields<any, any>>(shape: T) {
	const chunks: SQL[] = [];

	Object.entries(shape).forEach(([key, value]) => {
		if (chunks.length > 0) {
			chunks.push(sql.raw(`,`));
		}

		chunks.push(sql.raw(`'${key}',`));

		if (is(value, PgTimestampString)) {
			chunks.push(sql`timezone('UTC', ${value})`);
		} else {
			chunks.push(sql`${value}`);
		}
	});

	return sql<SelectResultFields<T>>`jsonb_build_object(${sql.join(chunks)})`;
}

type JsonAggFilter = SQL | PgColumn;
export function jsonAgg<T>(shape: SQL<T>): SQL<T[]>;
export function jsonAgg<T>(shape: SQL<T>, filterOn: undefined): SQL<T[]>;
export function jsonAgg<T>(shape: SQL<T>, filterOn: JsonAggFilter): SQL<NonNullable<T>[]>;
export function jsonAgg<T>(
	shape: SQL<T>,
	filterOn: JsonAggFilter | undefined,
): SQL<T[] | NonNullable<T>[]>;
export function jsonAgg<T>(shape: SQL<T>, filterOn?: JsonAggFilter) {
	return filterOn
		? sql<
				NonNullable<T>[]
			>`coalesce(jsonb_agg(${shape}) filter (where ${filterOn} is not null),'[]'::jsonb)`
		: sql<T[]>`coalesce(jsonb_agg(${shape}),'[]'::jsonb)`;
}

export function jsonAggDistinct<T>(shape: SQL<T>): SQL<T[]>;
export function jsonAggDistinct<T>(shape: SQL<T>, filterOn: undefined): SQL<T[]>;
export function jsonAggDistinct<T>(shape: SQL<T>, filterOn: JsonAggFilter): SQL<NonNullable<T>[]>;
export function jsonAggDistinct<T>(
	shape: SQL<T>,
	filterOn: JsonAggFilter | undefined,
): SQL<T[] | NonNullable<T>[]>;
export function jsonAggDistinct<T>(shape: SQL<T>, filterOn?: JsonAggFilter) {
	return filterOn
		? sql<
				NonNullable<T>[]
			>`coalesce(jsonb_agg(distinct ${shape}) filter (where ${filterOn} is not null),'[]'::jsonb)`
		: sql<T[]>`coalesce(jsonb_agg(distinct ${shape}),'[]'::jsonb)`;
}

// biome-ignore lint/suspicious/noExplicitAny: I dont know how & I dont have time
export function jsonBuildObjectNullable<T extends SelectedFields<any, any>>(
	shape: T,
	nullableOn: SQL | PgColumn,
) {
	const chunks: SQL[] = [];

	Object.entries(shape).forEach(([key, value]) => {
		if (chunks.length > 0) {
			chunks.push(sql.raw(`,`));
		}

		chunks.push(sql.raw(`'${key}',`));

		if (is(value, PgTimestampString)) {
			chunks.push(sql`timezone('UTC', ${value})`);
		} else {
			chunks.push(sql`${value}`);
		}
	});

	return sql<SelectResultFields<T> | null>`case when ${nullableOn} is null then null else jsonb_build_object(${sql.join(chunks)}) end`;
}

export function arrayAgg<T>(shape: SQL<T>, filterOn?: SQL | PgColumn) {
	return filterOn
		? sql<T[]>`coalesce(array_agg(${shape}) filter (where ${filterOn} is not null), '{}')`
		: sql<T[]>`coalesce(array_agg(${shape}), '{}')`;
}

type Aliases<T extends Record<string, PgTable>> = {
	[K in keyof T]: ReturnType<typeof alias<T[K], K & string>>;
};

// todo: make use of this everywhere:
export function makeAliases<T extends Record<string, PgTable>>(record: T): Aliases<T> {
	return Object.fromEntries(
		Object.entries(record).map(([key, table]) => [key, alias(table, key)]),
	) as Aliases<T>;
}
