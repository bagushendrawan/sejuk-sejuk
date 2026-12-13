import { sql } from "npm:drizzle-orm@0.45.2";
import postgres from "npm:postgres@3.4.5";
import { equal } from "./helpers/ai_assert.ts";
import { scopedRead } from "../supabase/functions/ai/reader.ts";

const ownerUrl = Deno.env.get("TEST_AI_OWNER_URL");

const readerUrl = Deno.env.get("TEST_AI_READER_URL");

Deno.test({
    name: "DB-01–03, DB-05, DB-07–08 and security: disposable fixture, view grain, tenant privileges and pool reuse",
    ignore: !ownerUrl || !readerUrl,
    async fn() {
        const owner = postgres(ownerUrl!, { max: 1 });

        const reader = postgres(readerUrl!, { max: 1 });

        const signal = new AbortController().signal;

        try {
            const [base] =
                await owner`select count(*)::int as count from company_service.orders`;

            equal(base.count, 35);

            const [outside] =
                await reader`select count(*)::int as count from ai_analytics.v_jobs`;

            equal(outside.count, 0);

            const [grants] = await owner`
                select has_schema_privilege('sejuk_ai_reader', 'company_service', 'usage') as business,
                       has_schema_privilege('sejuk_ai_reader', 'ai_service', 'usage') as writes,
                       has_schema_privilege('sejuk_ai_reader', 'ai_analytics', 'create') as create_view,
                       pg_has_role('sejuk_ai_reader', 'pg_read_all_data', 'member') as broad,
                       has_table_privilege('sejuk_ai_reader', 'ai_analytics.v_jobs', 'insert') as view_insert
            `;

            equal(
                { ...grants },
                {
                    business: false,
                    writes: false,
                    create_view: false,
                    broad: false,
                    view_insert: false,
                },
            );

            let denial = "";

            try {
                await reader`select id from company_service.users limit 1`;

            } catch (error) {
                denial = (error as { code: string }).code;

            }
            equal(denial, "42501");

            await scopedRead(reader, "SEA", signal, async (tx) => {
                const [settings] =
                    await tx.execute(sql`select current_setting('transaction_read_only') as readonly,
                    current_setting('statement_timeout') as timeout, current_setting('search_path') as path`);

                equal(
                    { ...settings },
                    { readonly: "on", timeout: "4500ms", path: "pg_catalog" },
                );

                const [job] =
                    await tx.execute(sql`select count(*)::int as records, max(total_paid)::text as paid,
                    max(photo_count)::int as photos, max(attachment_count)::int as attachments
                    from ai_analytics.v_jobs where order_id = 'prev1'`);

                equal(
                    { ...job },
                    { records: 1, paid: "250.00", photos: 1, attachments: 3 },
                );

                const assigned =
                    await tx.execute(sql`select technician_id, assignment_status from ai_analytics.v_assignments
                    where order_id = 'prev1' order by assigned_at`);

                equal(
                    [...assigned],
                    [
                        {
                            technician_id: "bala",
                            assignment_status: "cancelled",
                        },
                        {
                            technician_id: "ali",
                            assignment_status: "completed",
                        },
                    ],
                );

                const [availability] = await tx.execute(sql`select
                    (select photo_count from ai_analytics.v_jobs where order_id = 'unknown') as unknown,
                    (select photo_count::int from ai_analytics.v_jobs where order_id = 'prev2') as zero,
                    (select quoted_price from ai_analytics.v_jobs where order_id = 'unknown') as quote`);

                equal(
                    { ...availability },
                    { unknown: null, zero: 0, quote: null },
                );

                const [paid] =
                    await tx.execute(sql`select sum(payment_amount)::text as total,
                    count(distinct technician_id)::int as staff, min(technician_id) as technician
                    from ai_analytics.v_payments where payment_date >= '2026-12-07T00:00:00+08:00'`);

                equal(
                    { ...paid },
                    { total: "250.00", staff: 1, technician: "ali" },
                );

                const [ratings] =
                    await tx.execute(sql`select round(avg(customer_rating), 2)::text as average,
                    count(*)::int as count from ai_analytics.v_reviews`);

                equal({ ...ratings }, { average: "3.67", count: 3 });

                const [cross] =
                    await tx.execute(sql`select count(*)::int as leaked from ai_analytics.v_jobs j
                    left join ai_analytics.v_payments p using (order_id) where j.company_id <> 'SEA' or p.company_id <> 'SEA'`);

                equal(cross.leaked, 0);

            });

            await scopedRead(reader, "SEB", signal, async (tx) => {
                const rows = await tx.execute(
                    sql`select order_no from ai_analytics.v_jobs`,
                );

                equal([...rows], [{ order_no: "OTHER-TENANT" }]);

            });

            const [after] =
                await reader`select count(*)::int as count from ai_analytics.v_jobs`;

            equal(after.count, 0);

        } finally {
            await Promise.all([owner.end(), reader.end()]);

        }
    },
});
