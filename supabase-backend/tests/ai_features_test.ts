import { PDFDocument, rgb } from "npm:pdf-lib@1.17.1";
import { decode, encode } from "npm:fast-png@8.0.0";
import { decodeBase64 } from "jsr:@std/encoding@1.0.10/base64";
import { SignJWT } from "npm:jose@5.9.6";
import postgres from "npm:postgres@3.4.5";
import { z } from "npm:zod@4.6.7";
import { createAIApp } from "../supabase/functions/ai/app.ts";
import {
    downloadReceipt,
    extractedReceipt,
    receiptMedia,
} from "../supabase/functions/ai/document.ts";
import { receiptFields } from "../supabase/functions/ai/schemas.ts";
import {
    modelName,
    openRouter,
    type Infer,
    type Model,
} from "../supabase/functions/ai/provider.ts";
import { renderReceiptPages } from "../supabase/functions/ai/receipt-pdf.ts";
import { scopedRead } from "../supabase/functions/ai/reader.ts";
import { createDatabase } from "../supabase/functions/_shared/database.ts";
import { HttpError } from "../supabase/functions/_shared/http-error.ts";
import { updatePayment } from "../supabase/functions/report/features/update-payment.ts";
import { equal } from "./helpers/ai_assert.ts";

const png = Uint8Array.from(
    encode({
        width: 1,
        height: 1,
        channels: 4,
        data: Uint8Array.of(0, 0, 0, 255),
    }),
);

const fields = {
    payment_method: "bank_transfer" as const,
    amount: 250,
    currency: "MYR",
    payment_date: "2026-12-13",
    transaction_reference: "SYNTHETIC-123",
    customer_name: "Fixture Customer",
    service_type: null,
    service_details: null,
};

const plan = {
    select: "SELECT order_no, service_type FROM ai_analytics.v_jobs WHERE technician_name = 'Ali' AND completed_at < '2026-12-06T16:00:00Z' ORDER BY order_no",
};

const fixtureSecret =
    "this signing key belongs only to the disposable test fixture";

async function token(
    user: string,
    expiry: string | number = "15m",
    issuer = "sejuk-sejuk",
) {
    return await new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(user)
        .setIssuer(issuer)
        .setAudience("sejuk-sejuk-frontend")
        .setExpirationTime(expiry)
        .sign(new TextEncoder().encode(fixtureSecret));

}

Deno.test(
    "DOC-01–05/08: validated fields, unpaid invoices, image/PDF message parts and storage paths",
    async () => {
        equal(receiptFields.parse(fields), fields);

        for (const payment_method of ["ewallet", "cash", "other", null]) {
            equal(
                receiptFields.parse({ ...fields, payment_method })
                    .payment_method,
                payment_method,
            );

        }
        equal(
            receiptFields.safeParse({ ...fields, payment_date: "2026-02-29" })
                .success,
            false,
        );

        equal(
            receiptFields.safeParse({ ...fields, amount: 250.123 }).success,
            false,
        );

        equal(
            extractedReceipt({ document_type: "invoice", fields }).fields
                .amount,
            null,
        );

        const photo = await receiptMedia(png, "image/png");

        equal(
            photo.map((part) => part.type),
            ["image_url"],
        );

        const pdf = await PDFDocument.create();

        for (const color of [rgb(1, 0, 0), rgb(0, 0, 1)]) {
            const page = pdf.addPage([300, 400]);

            page.drawRectangle({ x: 0, y: 0, width: 300, height: 400, color });

        }
        const pdfBytes = await pdf.save();

        const parts = await receiptMedia(pdfBytes, "application/pdf");

        equal(
            parts.map((part) => part.type),
            ["image_url", "image_url"],
        );

        const rasters = parts.map(({ image_url: { url } }) =>
            decode(decodeBase64(url.split(",")[1])),
        );

        equal(
            rasters.map((page) => [
                page.width,
                page.height,
                ...page.data.slice(0, 4),
            ]),
            [
                [900, 1200, 255, 0, 0, 255],
                [900, 1200, 0, 0, 255, 255],
            ],
        );

        const oversized = await Promise.allSettled([
            renderReceiptPages(pdfBytes, 1),
        ]);

        equal(
            oversized[0].status === "rejected" && oversized[0].reason.status,
            413,
        );

        for (let i = 0; i < 4; i++) pdf.addPage();

        const invalidMedia = await Promise.allSettled([
            receiptMedia(await pdf.save(), "application/pdf"),
            receiptMedia(png, "image/jpeg"),
            downloadReceipt(
                "SEA/../pay1/12345678-1234-1234-8234-123456789abc",
                AbortSignal.timeout(1000),
                () => {
                    throw new Error("Unexpected outbound call");

                },
            ),
        ]);

        equal(
            invalidMedia.map(
                (result) =>
                    result.status === "rejected" && result.reason.status,
            ),
            [415, 415, 400],
        );

        const corruptPdf = await Promise.allSettled([
            receiptMedia(
                new TextEncoder().encode("%PDF-1.7\ntruncated"),
                "application/pdf",
            ),
        ]);

        equal(
            corruptPdf[0].status === "rejected" && corruptPdf[0].reason.status,
            415,
        );

    },
);

Deno.test("model defaults preserve task-specific overrides", () => {
    const names = [
        "OPENROUTER_MODEL_NAME",
        "AI_QUERY_MODEL",
        "AI_RESPONSE_MODEL",
        "AI_SUPERVISOR_MODEL",
        "AI_DOCUMENT_MODEL",
    ] as const;

    const previous = names.map((name) => Deno.env.get(name));

    try {
        for (const name of names) Deno.env.delete(name);

        for (const name of names.slice(1))
            equal(modelName(name as Model), "z-ai/glm-5.3-flash");

        Deno.env.set("OPENROUTER_MODEL_NAME", "fixture/shared-model");

        equal(modelName("AI_QUERY_MODEL"), "fixture/shared-model");

        Deno.env.set("AI_QUERY_MODEL", "fixture/query-model");

        equal(modelName("AI_QUERY_MODEL"), "fixture/query-model");

    } finally {
        names.forEach((name, index) =>
            previous[index] === undefined
                ? Deno.env.delete(name)
                : Deno.env.set(name, previous[index]!),
        );

    }
});

Deno.test(
    "OpenRouter adapter: strict schema, data policy, refusal, truncation, rate limit and cancellation",
    async () => {
        Deno.env.set("OPENROUTER_API_KEY", "synthetic-fixture");

        Deno.env.set("OPENROUTER_MODEL_NAME", "fixture/shared-model");

        Deno.env.delete("AI_DOCUMENT_MODEL");

        const schema = z.strictObject({ value: z.number() });

        const options = {
            model: "AI_QUERY_MODEL" as const,
            system: "Fixture system",
            input: { question: "Fixture" },
            schema,
            signal: AbortSignal.timeout(1000),
        };

        const response = (
            content: string,
            finish_reason = "stop",
            refusal?: string,
        ) =>
            Response.json({
                id: "fixture",
                object: "chat.completion",
                created: 1,
                model: "fixture/shared-model",
                choices: [
                    {
                        index: 0,
                        finish_reason,
                        message: { role: "assistant", content, refusal },
                    },
                ],
            });

        const success = await openRouter(async (url, init) => {
            equal(url, "https://openrouter.ai/api/v1/chat/completions");

            const request = JSON.parse(String(init?.body));

            equal(request.model, "fixture/shared-model");

            equal(request.provider, {
                require_parameters: true,
                data_collection: "deny",
                zdr: true,
                allow_fallbacks: false,
            });

            equal(request.response_format.json_schema.strict, true);

            return response('{"value":1}');

        })(options);

        equal(success, { value: 1 });

        const attempted: string[] = [];

        const fallback = await openRouter(async (_url, init) => {
            attempted.push(JSON.parse(String(init?.body)).model);

            return attempted.length === 1
                ? new Response(null, { status: 429 })
                : response('{"value":2}');

        })(options);

        equal(attempted, ["fixture/shared-model", "qwen/qwen4-35b-a3b"]);

        equal(fallback, { value: 2 });

        const images = ["first", "second"].map((page) => ({
            type: "image_url" as const,
            image_url: { url: `data:image/png;base64,${btoa(page)}` },
        }));

        await openRouter(async (_url, init) => {
            const request = JSON.parse(String(init?.body));

            equal(request.model, "fixture/shared-model");

            equal(request.messages[1].content.slice(1), images);

            equal(request.plugins, undefined);

            return response('{"value":1}');

        })({ ...options, model: "AI_DOCUMENT_MODEL", images });

        for (const [make, status] of [
            [() => response("not JSON"), 502],
            [() => response('{"value":1}', "length"), 502],
            [() => response('{"value":1}', "stop", "refused"), 502],
            [() => new Response("private upstream body", { status: 429 }), 429],
            [() => new Response("private upstream body", { status: 503 }), 502],
        ] as const) {
            const result = await Promise.allSettled([
                openRouter(async () => make())(options),
            ]);

            equal(
                result[0].status === "rejected" && result[0].reason.status,
                status,
            );

        }
        const canceled = AbortSignal.abort();

        const result = await Promise.allSettled([
            openRouter(() => {
                throw new Error("Unexpected provider call");

            })({ ...options, signal: canceled }),
        ]);

        equal(result[0].status === "rejected" && result[0].reason.status, 499);

        for (const name of [
            "OPENROUTER_API_KEY",
            "OPENROUTER_MODEL_NAME",
            "AI_DOCUMENT_MODEL",
        ])
            Deno.env.delete(name);

    },
);

const ownerUrl = Deno.env.get("TEST_AI_OWNER_URL");

const readerUrl = Deno.env.get("TEST_AI_READER_URL");

Deno.test({
    name: "SEC-01, SUP-05–08, DOC-06–08, CHAT-01–07 and INS-01–03: authenticated routes on two-company PostgreSQL",
    ignore: !ownerUrl || !readerUrl,
    async fn() {
        const owner = postgres(ownerUrl!, { max: 1 });

        const [schema] =
            await owner`select obj_description('company_service'::regnamespace, 'pg_namespace') as marker`.catch(
                async (error) => {
                    await owner.end();

                    throw error;

                },
            );

        if (schema.marker !== "Sejuk AI disposable verification fixture") {
            await owner.end();

            throw new Error(
                "AI integration tests require the disposable fixture schema.",
            );

        }
        Deno.env.set("SUPABASE_DB_URL", ownerUrl!);

        Deno.env.set("APP_JWT_SECRET", fixtureSecret);

        Deno.env.set("SUPABASE_URL", "http://127.0.0.1:18796");

        Deno.env.set(
            "SUPABASE_SERVICE_ROLE_KEY",
            "synthetic-storage-credential",
        );

        Deno.env.set("AI_DOCUMENT_ENABLED", "true");

        Deno.env.set("ALLOWED_ORIGINS", "http://localhost:3000");

        for (const name of [
            "AI_QUERY_MODEL",
            "AI_RESPONSE_MODEL",
            "AI_SUPERVISOR_MODEL",
            "AI_DOCUMENT_MODEL",
        ]) {
            Deno.env.set(name, "fixture/structured-model");

        }
        const db = createDatabase();

        const reader = postgres(readerUrl!, { max: 1 });

        const storage = Deno.serve(
            { hostname: "127.0.0.1", port: 18796, onListen() {} },
            (request) => {
                equal(
                    new URL(request.url).pathname,
                    "/storage/v1/object/authenticated/payment-receipts/SEA/prev1/pay1/12345678-1234-1234-8234-123456789abc",
                );

                return new Response(png, {
                    headers: { "Content-Type": "image/png" },
                });

            },
        );

        const calls: Model[] = [];

        let outcome: Record<string, unknown> = plan;

        let supervisor: unknown = { findings: [] };

        let restartSupervisor = false;

        let databaseFailure = false;

        let receipt = { document_type: "invoice", fields };

        let draft = false;

        const infer: Infer = async ({ model, schema, images, query }) => {
            calls.push(model);

            if (model === "AI_DOCUMENT_MODEL")
                equal(
                    images?.map((part) => part.type),
                    ["image_url"],
                );

            if (model === "AI_SUPERVISOR_MODEL" && restartSupervisor) {
                await owner`update ai_service.workflow_analyses set created_at = created_at + interval '1 second' where report_id = 'prev2' and status = 'processing'`;

            }
            if (model === "AI_QUERY_MODEL" && query) {
                const rows = await query(String(outcome.select));

                return schema.parse(JSON.stringify(rows));

            }
            const output = {
                AI_QUERY_MODEL: outcome,
                AI_RESPONSE_MODEL: {
                    layout: "details",
                    recommendation: "review_queue",
                },
                AI_SUPERVISOR_MODEL: supervisor,
                AI_DOCUMENT_MODEL: draft
                    ? {
                          ...receipt,
                          extra_charges: 10,
                          extra_charges_description: "Part",
                      }
                    : receipt,
            }[model];

            if (output instanceof Error) throw output;

            return schema.parse(output);

        };

        const app = createAIApp(
            db,
            infer,
            (company, signal, run) => {
                if (databaseFailure)
                    throw new HttpError(504, "AI analytics timed out");

                return scopedRead(reader, company, signal, run);

            },
            () => new Date("2026-12-13T03:00:00Z"),
        );

        async function call(
            path: string,
            user: string | null,
            body?: unknown,
            method = body === undefined ? "GET" : "POST",
            auth?: string,
        ) {
            const headers = new Headers();

            if (user || auth)
                headers.set(
                    "Authorization",
                    "Bearer " + (auth ?? (await token(user!))),
                );

            if (body !== undefined)
                headers.set("Content-Type", "application/json");

            const response = await app.request(
                "http://localhost/functions/v1/ai/" + path,
                { method, headers, body: JSON.stringify(body) },
            );

            return { status: response.status, body: await response.json() };

        }
        const chat = (question: string, route = "insight/analyze") =>
            call(route, "admin-a", { question, session_company: "SEA" });

        const clearBudget = () => owner`delete from ai_service.request_budget`;

        try {
            await owner`truncate ai_service.workflow_findings, ai_service.workflow_analyses, ai_service.document_extractions, ai_service.request_budget`;

            await owner`delete from company_service.audit_logs`;

            await owner`update company_service.users set status = 'inactive' where id = 'zero'`;

            await owner`update company_service.payments set amount = 100, payment_method = 'cash' where id = 'pay1'`;

            equal(
                (await call("insight/analyze", null, { question: "jobs" }))
                    .status,
                401,
            );

            equal(
                (await call("insight/analyze", "ali", { question: "jobs" }))
                    .status,
                403,
            );

            equal((await call("supervisor/alerts", "admin-a")).status, 403);

            equal(
                (await call("insight/analyze", "zero", { question: "jobs" }))
                    .status,
                401,
            );

            equal(
                (
                    await call(
                        "insight/analyze",
                        null,
                        { question: "jobs" },
                        "POST",
                        await token("admin-a", 1),
                    )
                ).status,
                401,
            );

            equal(
                (
                    await call(
                        "insight/analyze",
                        null,
                        { question: "jobs" },
                        "POST",
                        await token("admin-a", "15m", "wrong"),
                    )
                ).status,
                401,
            );

            equal(
                (
                    await call(
                        "insight/analyze",
                        null,
                        { question: "jobs" },
                        "POST",
                        "bad-token",
                    )
                ).status,
                401,
            );

            equal(
                (
                    await call("insight/analyze", "admin-b", {
                        question: "jobs",
                        session_company: "SEA",
                    })
                ).status,
                409,
            );

            equal(
                (
                    await call("insight/analyze", "admin-a", {
                        question: "jobs",
                        history: ["earlier question"],
                    })
                ).status,
                400,
            );

            equal(
                (
                    await call("insight/analyze", "admin-a", {
                        question: "jobs",
                        company_id: "SEB",
                    })
                ).status,
                400,
            );

            const allowed = await app.request(
                "http://localhost/ai/insight/analyze",
                {
                    method: "OPTIONS",
                    headers: { Origin: "http://localhost:3000" },
                },
            );

            equal(
                [
                    allowed.status,
                    allowed.headers.get("Access-Control-Allow-Origin"),
                ],
                [204, "http://localhost:3000"],
            );

            const denied = await app.request(
                "http://localhost/ai/insight/analyze",
                {
                    method: "OPTIONS",
                    headers: { Origin: "https://untrusted.example" },
                },
            );

            equal(
                [
                    denied.status,
                    denied.headers.get("Access-Control-Allow-Origin"),
                ],
                [403, null],
            );

            equal(calls.length, 0);

            const jobs = await chat("Which jobs did Ali complete last week?");

            equal(jobs.status, 200);

            equal(jobs.body.data.answer.includes("ORDER1234"), true);

            databaseFailure = true;

            equal((await chat("Timed out")).status, 504);

            databaseFailure = false;

            await clearBudget();

            restartSupervisor = true;

            equal(
                (await call("supervisor/analyze/prev2", "manager", {})).status,
                409,
            );

            const [restarted] =
                await owner`select status from ai_service.workflow_analyses where report_id = 'prev2'`;

            equal(restarted.status, "processing");

            await owner`update ai_service.workflow_analyses set status = 'failed' where report_id = 'prev2'`;

            restartSupervisor = false;

            supervisor = {
                findings: [
                    {
                        type: "invalid",
                        severity: "high",
                        description: "Invalid",
                        recommendation: "Review",
                        evidence: "work_done",
                    },
                ],
            };

            equal(
                (await call("supervisor/analyze/prev2", "manager", {})).status,
                502,
            );

            const failed = await call("supervisor/alerts/prev2", "manager");

            equal(
                [failed.body.data.latest.status, failed.body.data.completed],
                ["failed", null],
            );

            supervisor = {
                findings: [
                    {
                        type: "excessive_final_amount",
                        severity: "high",
                        description: "Review final amount",
                        recommendation: "Verify charges",
                    },
                ],
            };

            const success = await call(
                "supervisor/analyze/prev2",
                "manager",
                {},
            );

            const completed = success.body.data?.completed;

            equal(success.status, 200);

            equal(
                [
                    completed.risk_level,
                    completed.requires_review,
                    completed.findings.length,
                ],
                ["high", true, 1],
            );

            const repeat = await call(
                "supervisor/analyze/prev2",
                "manager",
                {},
            );

            equal(repeat.body.data.completed.id, completed.id);

            await owner`update ai_service.workflow_analyses set evidence = to_jsonb(evidence::text) where id = ${completed.id}`;

            equal(
                (await call("supervisor/alerts/prev2", "manager")).body.data
                    .completed.evidence.quoted_price,
                "150.00",
            );

            const review = {
                status: "resolved",
                remarks: "Verified with the technician.",
            };

            const finding = completed.findings[0];

            equal(
                (
                    await call(
                        "supervisor/alerts/" + finding.id,
                        "mgr-b",
                        review,
                        "PATCH",
                    )
                ).status,
                404,
            );

            equal(
                (
                    await call(
                        "supervisor/alerts/" + finding.id,
                        "manager",
                        review,
                        "PATCH",
                    )
                ).status,
                200,
            );

            const [audit] =
                await owner`select count(*)::int as count, min(metadata->>'status') as status
                from company_service.audit_logs where action = 'ai.workflow_reviewed'`;

            equal({ ...audit }, { count: 1, status: "resolved" });

            await owner`insert into company_service.report_attachments values ('normal','now1','image/png') on conflict do nothing`;

            supervisor = { findings: [] };

            const clean = await call("supervisor/analyze/now1", "manager", {});

            equal(
                [
                    clean.body.data.completed.risk_level,
                    clean.body.data.completed.requires_review,
                ],
                ["none", false],
            );

            supervisor = new HttpError(502, "AI provider unavailable");

            equal(
                (await call("supervisor/analyze/prev1", "manager", {})).status,
                502,
            );

            const [order] =
                await owner`select status from company_service.orders where id = 'prev1'`;

            equal(order.status, "job_done");

            await owner`update company_service.orders set status = 'in_progress' where id = 'now1'`;

            await owner`update company_service.assignments set ended_at = null where id = 'now1'`;

            draft = true;

            receipt = { ...receipt, document_type: "payment_receipt" };

            try {
                const form = new FormData();

                form.set("order_id", "now1");

                form.set(
                    "file",
                    new File([png], "receipt.png", { type: "image/png" }),
                );

                const response = await app.request(
                    "http://localhost/ai/document/draft",
                    {
                        method: "POST",
                        headers: {
                            Authorization: "Bearer " + (await token("bala")),
                        },
                        body: form,
                    },
                );

                equal(response.status, 200);

                equal((await response.json()).data.extra_charges, 10);

            } finally {
                draft = false;

                receipt = { ...receipt, document_type: "invoice" };

                await owner`update company_service.orders set status = 'job_done' where id = 'now1'`;

                await owner`update company_service.assignments set ended_at = completed_at where id = 'now1'`;

            }

            equal(
                (
                    await call("document/extract", "admin-b", {
                        payment_id: "pay1",
                    })
                ).status,
                404,
            );

            equal(
                (await call("document/extract", "bala", { payment_id: "pay1" }))
                    .status,
                404,
            );

            equal(
                (
                    await call("document/extract", "manager", {
                        payment_id: "pay1",
                    })
                ).status,
                403,
            );

            equal(
                (
                    await call("document/extract", "admin-a", {
                        payment_id: "pay1",
                        url: "https://example.test/file",
                    })
                ).status,
                400,
            );

            equal(
                (
                    await call("document/extract", "admin-a", {
                        payment_id: "pay1",
                    })
                ).status,
                422,
            );

            receipt = { ...receipt, document_type: "payment_receipt" };

            const extracted = await call("document/extract", "admin-a", {
                payment_id: "pay1",
            });

            equal(extracted.status, 200);

            equal(extracted.body.data.extracted_data.fields.amount, 250);

            await owner`update ai_service.document_extractions set extracted_data = to_jsonb(extracted_data::text) where id = ${extracted.body.data.id}`;

            const cached = await call("document/extract", "admin-a", {
                payment_id: "pay1",
            });

            equal(cached.body.data.extracted_data.fields.amount, 250);

            const reviewPath = "document/" + extracted.body.data.id + "/review";

            const correction = {
                status: "confirmed",
                fields: { ...fields, amount: 225 },
                correction_reason: "Verified synthetic receipt",
            };

            equal((await call(reviewPath, "admin-b", correction)).status, 404);

            const [originalReceipt] =
                await owner`select receipt_url from company_service.payments where id = 'pay1'`;

            await owner`update company_service.payments set receipt_url = ${originalReceipt.receipt_url.replace(/[^/]+$/, "87654321-4321-4321-8321-abcdefabcdef")} where id = 'pay1'`;

            try {
                equal(
                    (await call(reviewPath, "admin-a", correction)).status,
                    409,
                );

            } finally {
                await owner`update company_service.payments set receipt_url = ${originalReceipt.receipt_url} where id = 'pay1'`;

            }
            equal((await call(reviewPath, "admin-a", correction)).status, 200);

            equal((await call(reviewPath, "admin-a", correction)).status, 200);

            const [stored] =
                await owner`select p.amount::text, d.confirmed_data->>'amount' as confirmed,
                ((d.extracted_data #>> '{}')::jsonb)->'fields'->>'amount' as original
                from company_service.payments p join ai_service.document_extractions d on d.payment_id = p.id where d.id = ${extracted.body.data.id}`;

            equal(
                { ...stored },
                { amount: "225.00", confirmed: "225", original: "250" },
            );

            const techExtraction = await call("document/extract", "ali", {
                payment_id: "pay1",
            });

            const techPath =
                "document/" + techExtraction.body.data.id + "/review";

            equal((await call(techPath, "ali", correction)).status, 403);

            equal(
                (await call(techPath, "ali", { status: "rejected" })).status,
                200,
            );

            receipt = { ...receipt, fields: { ...fields, amount: 240 } };

            equal(
                (await call("document/extract", "ali", { payment_id: "pay1" }))
                    .status,
                200,
            );

            await updatePayment({
                db,
                actor: {
                    id: "admin-a",
                    company_id: "SEA",
                    role: "admin",
                    name: "Admin",
                },
                id: "pay1",
                attachmentId: "",
                requestId: "fixture",
                input: { amount: 200, reason: "Manual correction" },
            });

            const [payments] =
                await owner`select count(*)::int as total, max(amount)::text as amount from company_service.payments where id = 'pay1'`;

            equal({ ...payments }, { total: 1, amount: "200.00" });

        } finally {
            await owner`update company_service.users set status = 'inactive' where id = 'zero'`;

            await owner`delete from company_service.report_attachments where id = 'normal'`;

            await owner`update company_service.payments set amount = 100, payment_method = 'cash' where id = 'pay1'`;

            await Promise.all([
                storage.shutdown(),
                owner.end(),
                reader.end(),
                (db as typeof db & { $client: postgres.Sql }).$client.end(),
            ]);

        }
    },
});
