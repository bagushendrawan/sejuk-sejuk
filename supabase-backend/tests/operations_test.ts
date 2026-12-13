import { drizzle } from "npm:drizzle-orm@0.45.2/postgres-js";
import { SignJWT } from "npm:jose@5.9.6";
import { authorize, type Actor } from "../supabase/functions/_shared/auth-middleware.ts";
import type { Database, Transaction } from "../supabase/functions/_shared/database.ts";
import { createApp, readInput } from "../supabase/functions/_shared/http-middleware.ts";
import { HttpError } from "../supabase/functions/_shared/http-error.ts";
import { uploadFile } from "../supabase/functions/_shared/upload-file.ts";
import { createBranch } from "../supabase/functions/admin/tasks/create-branch.ts";
import { getUsers } from "../supabase/functions/admin/tasks/get-users.ts";
import { getOrderStatistics } from "../supabase/functions/dashboard/tasks/get-order-statistics.ts";
import { getTechnicianWorkload } from "../supabase/functions/dashboard/tasks/get-technician-workload.ts";
import { assignTechnician } from "../supabase/functions/order/tasks/assign-technician.ts";
import { getRecommendedTechnicians } from "../supabase/functions/order/tasks/get-recommended-technicians.ts";
import { calculateFinalAmount } from "../supabase/functions/report/tasks/calculate-final-amount.ts";
import { getPaymentSummary } from "../supabase/functions/report/tasks/get-payment-summary.ts";

const admin: Actor = { id: "admin", role: "admin", company_id: "company", name: "Admin" };

function equal(actual: unknown, expected: unknown) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}

async function rejects(action: () => Promise<unknown>, status: number, message: string) {
    try {
        await action();
    } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        equal(error.status, status);
        equal(error.message, message);
        return;
    }
    throw new Error(`Expected ${message}`);
}

type Query = [expected: RegExp, rows: Record<string, unknown>[]];

function transaction(queries: Query[]) {
    const db = drizzle.mock();
    const session = (db as unknown as {
        session: { prepareQuery: (query: { sql: string }) => unknown };
    }).session;
    session.prepareQuery = query => ({
        setToken() { return this; },
        execute() {
            const statement = query.sql.trim().replace(/\s+/g, " ").replaceAll('"', "");
            const next = queries.shift();
            if (!next || !next[0].test(statement)) throw new Error(`Unexpected query: ${statement}`);
            return Promise.resolve(next[1]);
        },
    });
    return db as unknown as Transaction;
}

function database(queries: Query[]) {
    return {
        async transaction(action: (tx: Transaction) => Promise<unknown>) {
            const result = await action(transaction(queries));
            equal(queries.length, 0);
            return result;
        },
    } as unknown as Database;
}

Deno.test("Shared request parsing validates calendar dates and preserves filter aliases", async () => {
    const app = createApp();
    app.all("/input", readInput, c => c.json(c.var.input));

    const valid = await app.request("/input?from=2024-02-29&to=2024-03-01&branch=one&technician=two");
    equal(await valid.json(), { from: "2024-02-29", to: "2024-03-01", branch: "one", technician: "two", branch_id: "one", technician_id: "two" });
    for (const [query, message] of [
        ["from=2023-02-29", "Invalid from date"],
        ["to=2024-13-01", "Invalid to date"],
        ["from=2024-03-01&to=2024-03-01", "Invalid date range"],
    ]) {
        const response = await app.request("/input?" + query);
        equal(response.status, 400);
        equal((await response.json()).error.message, message);
    }
    const response = await app.request("/input", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: null }),
    });
    equal(response.status, 400);
    equal((await response.json()).error.message, "Invalid from date");
    const malformed = await app.request("/input", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
    });
    equal(malformed.status, 400);
});

Deno.test("Technician recommendations rank exact, one-degree, and missing locations", async () => {
    const db = database([
        [/orders .*for update/, [{ id: "job", current_version_id: "version" }]],
        [/from company_service\.order_versions/, [{ latitude: 0, longitude: 0 }]],
        [/join company_service\.branches/, [
            { id: "same", latitude: 0, longitude: 0 },
            { id: "near", latitude: 1, longitude: 0 },
            { id: "unknown", latitude: null, longitude: 0 },
        ]],
        [/from company_service\.assignments/, []],
        [/from company_service\.assignments/, []],
        [/from company_service\.assignments/, []],
    ]);
    const result = await getRecommendedTechnicians({ db, actor: admin, id: "job", input: {} });
    equal(result.technicians.map(row => row.id), ["same", "near", "unknown"]);
    const distances = result.technicians.map(row => row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10);
    equal(distances, [0, 111.2, null]);
});

Deno.test("Branch coordinates reject out-of-range values and allow a zero pair", async () => {
    const input = { name: "Branch", address: "Street", latitude: 0, longitude: 0 };
    await rejects(() => createBranch({ db: database([]), actor: admin, id: "", input: { ...input, latitude: 91 } }),
        400, "Invalid coordinate pair");
    const db = database([
        [/insert into company_service\.branches/, [{ id: "branch", latitude: 0, longitude: 0 }]],
        [/insert into company_service\.audit_logs/, [{ id: "audit" }]],
    ]);
    equal(await createBranch({ db, actor: admin, id: "", input }), { id: "branch", latitude: 0, longitude: 0 });
});

Deno.test("Uploads reject invalid file metadata and signatures before storage access", async () => {
    await rejects(() => uploadFile(null, "bucket", "folder"), 400, "File required");
    await rejects(() => uploadFile(new File([], "empty.png", { type: "image/png" }), "bucket", "folder"),
        400, "Unsupported file or size");
    await rejects(() => uploadFile(new File(["video"], "video.mp4", { type: "video/mp4" }), "bucket", "folder", { allowVideo: false }),
        400, "Invalid receipt type");
    await rejects(() => uploadFile(new File(["invalid"], "file.png", { type: "image/png" }), "bucket", "folder"),
        400, "Invalid file signature");
});

Deno.test("Dashboard uses Malaysia midnight and the exclusive end of the week", async () => {
    const db = database([[/from company_service\.orders .*created_at >= .*created_at < .*group by/, [
        { status: "assigned", total: 1 },
    ]]]);
    const result = await getOrderStatistics({ db, actor: admin, input: { from: "2026-12-07", to: "2026-12-08" } });
    equal(result.data.total, 1);
    equal(result.data.slices.find(slice => slice.key === "assigned")?.value, 1);

    const workload = await getTechnicianWorkload({ actor: admin, input: { week_date: "2026-12-12" }, db: database([
        [/from company_service\.users .*join company_service\.assignments/, [
            { technician_id: "tech", assigned: 1, in_progress: 0, weekly_jobs: 1 },
        ]],
    ]) });
    equal(workload.data.week_start, "2026-12-07");
    equal(workload.data.week_end_exclusive, "2026-12-14");
    equal(workload.data.rows[0].weekly_jobs, 1);
    await rejects(() => getTechnicianWorkload({ actor: admin, input: { week_date: "2026-02-30" }, db: database([]) }), 400, "Invalid week");
});

Deno.test("Report amount validation and payment totals preserve cents", async () => {
    const calculate = (extra_charges: unknown) => calculateFinalAmount({
        tx: transaction([
            [/from company_service\.order_versions/, [{ order_id: "job", quoted_price: "0.10" }]],
            [/orders .*for update/, [{ id: "job" }]],
        ]),
        actor: admin,
        input: { order_version_id: "version", extra_charges },
    });
    equal(await calculate(12.34), { quoted_price: 0.1, extra_charges: 12.34, final_amount: 12.44 });
    for (const invalid of [-1, 1.001, "1.00"]) {
        await rejects(() => calculate(invalid), 400, "Invalid amount");
    }

    const db = database([
        [/orders .*for update/, [{ id: "job" }]],
        [/from company_service\.reports/, [{ final_amount: "0.30" }]],
        [/sum\(.*amount.*\).*join company_service\.reports/, [{ paid: "0.30" }]],
    ]);
    equal(await getPaymentSummary({ db, actor: admin, id: "job", attachmentId: "", requestId: "test-request", input: {} }), {
        final_amount: 0.3, total_paid: 0.3, outstanding: 0, overpaid: 0, currency: "MYR",
    });
});

Deno.test("Admin user pagination enforces the limit and omits password hashes", async () => {
    const queries: Query[] = [
        [/^select (?!.*password_hash).*from company_service\.users .*order by company_service\.users\.id limit .* offset/, [
            { id: "3", name: "Test" },
        ]],
        [/select count\(\*\).*from company_service\.users/, [{ value: 3 }]],
    ];
    const result = await getUsers({ db: database(queries), actor: admin, id: "", input: { page: 2, limit: 2 } });
    equal(result, { users: [{ id: "3", name: "Test" }], meta: { page: 2, limit: 2, total: 3 } });
    await rejects(() => getUsers({ db: database([]), actor: admin, id: "", input: { limit: 101 } }),
        400, "Invalid pagination");
});

Deno.test("Assignment rejects a changed version or ineligible order status", async () => {
    const input = { expected_version_id: "version", technician_id: "tech" };
    await rejects(() => assignTechnician({
        db: database([[/orders .*for update/, [{ status: "closed" }]]]),
        actor: admin, id: "job", input,
    }), 409, "Invalid order status");
    await rejects(() => assignTechnician({
        db: database([[/orders .*for update/, [{ status: "new", current_version_id: "newer" }]]]),
        actor: admin, id: "job", input,
    }), 409, "Order version changed");
});

Deno.test("Hono checks the JWT and active account role before running a protected route", async () => {
    const secret = "synthetic-test-secret-for-handler-assertions";
    const previous = Deno.env.get("APP_JWT_SECRET");
    Deno.env.set("APP_JWT_SECRET", secret);
    try {
        let active: Actor | undefined = { ...admin, role: "technician" };
        let lookups = 0;
        const db = drizzle.mock();
        const session = (db as unknown as {
            session: { prepareQuery: () => unknown };
        }).session;
        session.prepareQuery = () => ({
            setToken() { return this; },
            execute() {
                lookups++;
                return Promise.resolve(active ? [active] : []);
            },
        });
        const app = createApp();
        app.get("/protected", authorize(db as unknown as Database, ["admin"]), c => c.json({ actor_id: c.var.actor.id }));

        const sign = (subject: string | undefined, expiration = "15m") => new SignJWT({ sub: subject })
            .setProtectedHeader({ alg: "HS256" }).setIssuer("sejuk-sejuk").setAudience("sejuk-sejuk-frontend")
            .setExpirationTime(expiration).sign(new TextEncoder().encode(secret));
        const request = (token: string) => app.request("/protected", {
            headers: { Authorization: "Bearer " + token },
        });
        equal((await app.request("/protected")).status, 401);
        equal((await request(await sign(undefined))).status, 401);
        equal((await request(await sign(admin.id, "-1m"))).status, 401);
        equal(lookups, 0);

        const token = await sign(admin.id);
        equal((await request(token)).status, 403);
        active = undefined;
        equal((await request(token)).status, 401);
        active = admin;
        const response = await request(token);
        equal(response.status, 200);
        equal(await response.json(), { actor_id: admin.id });
        equal(lookups, 3);
    } finally {
        if (previous === undefined) Deno.env.delete("APP_JWT_SECRET");
        else Deno.env.set("APP_JWT_SECRET", previous);
    }
});
