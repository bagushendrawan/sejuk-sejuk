import { companies as companiesTable } from "../../_shared/schema.ts";
import { eq } from "npm:drizzle-orm@0.45.2";
import { HttpError } from "../../_shared/http-error.ts";
import type { AdminRequest } from "../types.ts";

export async function getCompany({ db, actor }: AdminRequest) {
    return db.transaction(async (tx) => {
        const [company] = await tx
            .select()
            .from(companiesTable)
            .where(eq(companiesTable.id, actor.company_id));

        if (!company) {
            throw new HttpError(404, "Resource not found");

        }

        return company;

    });

}
