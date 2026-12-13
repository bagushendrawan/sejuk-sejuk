import { eq } from "npm:drizzle-orm@0.45.2";
import type { Database, Transaction } from "./database.ts";
import { branches } from "./schema.ts";

export function companyBranchIds(
    db: Database | Transaction,
    companyId: string,
) {
    return db
        .select({ id: branches.id })
        .from(branches)
        .where(eq(branches.company_id, companyId));

}
