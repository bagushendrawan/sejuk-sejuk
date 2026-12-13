import {
    drizzle,
    type PostgresJsDatabase,
} from "npm:drizzle-orm@0.45.2/postgres-js";
import postgres from "npm:postgres@3.4.5";

export type Database = PostgresJsDatabase;

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function createDatabase(): Database {
    const client = postgres(Deno.env.get("SUPABASE_DB_URL")!, {
        prepare: false,
        max: 1,
        ssl: "require",
    });

    const { parsers, serializers } = client.options;

    const originalParsers = { ...parsers };

    const originalSerializers = { ...serializers };

    const db = drizzle({ client });

    // These SQL queries use Postgres.js row values, including Date objects and JSON.
    for (const key of Object.keys(parsers).map(Number)) {
        if (!(key in originalParsers)) delete parsers[key];

    }
    for (const key of Object.keys(serializers).map(Number)) {
        if (!(key in originalSerializers)) delete serializers[key];

    }
    Object.assign(parsers, originalParsers);

    Object.assign(serializers, originalSerializers);

    return db;

}
