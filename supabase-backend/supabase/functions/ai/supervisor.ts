import { and, eq, sql } from "npm:drizzle-orm@0.45.2";
import { HttpError } from "../_shared/http-error.ts";
import {
    users,
    workflowAnalyses,
    workflowFindings,
} from "../_shared/schema.ts";
import {
    type AIRequest,
    auditAI,
    reserveBudget,
    storedJson,
    validated,
} from "./context.ts";
import {
    contextualFindings,
    emptyInput,
    receiptId,
    recordId,
    reviewFindingInput,
} from "./schemas.ts";
import { supervisorPrompt } from "./prompts.ts";
import { modelName } from "./provider.ts";

type Evidence = {
    quoted_price: string | null;

    final_amount: string | null;

    extra_charges: string | null;

    total_paid: string;

    photo_count: number | null;

    started_at: Date | null;

    completed_at: Date | null;

    work_done: string | null;

};

export async function analyzeJob({
    db,
    actor,
    id,
    input,
    infer,
    signal,
}: AIRequest) {
    validated(emptyInput, input);

    validated(recordId, id);

    const [facts] = await db.execute<
        Evidence & {
            report_id: string;

            order_status: string;

            assignment_status: string;

            order_no: string;

            service_type: string | null;

            extra_charges_description: string | null;

        }
    >(sql`
        select r.id::text as report_id, o.status::text as order_status, a.status::text as assignment_status, o.order_no,
               r.quoted_price::text, r.final_amount::text, r.extra_charges::text, r.work_done, r.extra_charges_description,
               a.started_at, a.completed_at, v.service_type,
               (select count(*)::int from company_service.report_attachments
                where report_id = r.id and mime_type like 'image/%') as photo_count,
               (select coalesce(sum(p.amount), 0)::text from company_service.payments p
                join company_service.reports pr on pr.id = p.report_id where pr.order_id = o.id) as total_paid
        from company_service.orders o join company_service.branches b on b.id = o.branch_id
        join lateral (select * from company_service.reports where order_id = o.id order by version desc, id desc limit 1) r on true
        join company_service.assignments a on a.id = r.assignment_id and a.order_id = o.id
        left join company_service.order_versions v on v.id = r.order_version_id
        where o.id::text = ${id} and b.company_id::text = ${actor.company_id}
    `);

    if (!facts) throw new HttpError(404, "Completed report not found");

    if (
        !["job_done", "reviewed", "closed"].includes(facts.order_status) ||
        facts.assignment_status !== "completed"
    ) {
        throw new HttpError(409, "Only completed jobs can be analyzed");

    }
    const model = modelName("AI_SUPERVISOR_MODEL");

    const fingerprint = Array.from(
        new Uint8Array(
            await crypto.subtle.digest(
                "SHA-256",
                new TextEncoder().encode(JSON.stringify(["v2", model, facts])),
            ),
        ),
        (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");

    const evidence = {
        quoted_price: facts.quoted_price,
        final_amount: facts.final_amount,
        photo_count: facts.photo_count,
    };

    const [run] = await db.execute<{ id: string; lease: string }>(sql`
        insert into ai_service.workflow_analyses as a (report_id, fingerprint, status, model, evidence)
        select id, ${fingerprint}, 'processing', ${model}, ${JSON.stringify(evidence)}::text::jsonb
        from company_service.reports where id::text = ${facts.report_id}
        on conflict (report_id, fingerprint) do update set status = 'processing', error_message = null,
            completed_at = null, created_at = clock_timestamp()
        where a.status = 'failed' or (a.status = 'processing' and a.created_at < now() - interval '2 minutes')
        returning id, created_at::text as lease
    `);

    if (!run) return await jobAnalysis(db, actor, id);

    const entity = { type: "order", id, order: id } as const;

    try {
        await reserveBudget(db, actor);

        const output = contextualFindings.parse(
            await infer({
                model: "AI_SUPERVISOR_MODEL",
                system: supervisorPrompt,
                input: facts,
                schema: contextualFindings,
                signal,
            }),
        );

        const risk =
            (["high", "medium", "low"] as const).find((level) =>
                output.findings.some((f) => f.severity === level),
            ) ?? "none";

        await db.transaction(async (tx) => {
            const [finished] = await tx
                .update(workflowAnalyses)
                .set({
                    status: "completed",
                    risk_level: risk,
                    completed_at: sql`clock_timestamp()`,
                })
                .where(
                    and(
                        eq(workflowAnalyses.id, run.id),
                        eq(workflowAnalyses.status, "processing"),
                        eq(
                            workflowAnalyses.created_at,
                            sql`${run.lease}::text::timestamptz`,
                        ),
                    ),
                )
                .returning({ id: workflowAnalyses.id });

            if (!finished) throw new HttpError(409, "Analysis was restarted");

            if (output.findings.length) {
                await tx.insert(workflowFindings).values(
                    output.findings.map((finding) => ({
                        ...finding,
                        analysis_id: run.id,
                    })),
                );

            }
            await auditAI(tx, actor, "workflow_completed", entity, {
                analysis_id: run.id,
                model,
                risk,
                findings: output.findings.length,
            });

        });

    } catch (error) {
        await db.transaction(async (tx) => {
            const [failed] = await tx
                .update(workflowAnalyses)
                .set({
                    status: "failed",
                    error_message: "Analysis did not complete",
                    completed_at: sql`clock_timestamp()`,
                })
                .where(
                    and(
                        eq(workflowAnalyses.id, run.id),
                        eq(workflowAnalyses.status, "processing"),
                        eq(
                            workflowAnalyses.created_at,
                            sql`${run.lease}::text::timestamptz`,
                        ),
                    ),
                )
                .returning({ id: workflowAnalyses.id });

            if (failed)
                await auditAI(tx, actor, "workflow_failed", entity, {
                    analysis_id: run.id,
                    model,
                });

        });

        throw error;

    }
    return await jobAnalysis(db, actor, id);

}

const currentReports = sql`
    from company_service.orders o join company_service.branches b on b.id = o.branch_id
    join lateral (select id from company_service.reports where order_id = o.id order by version desc, id desc limit 1) r on true
`;

async function jobAnalysis(
    db: AIRequest["db"],
    actor: AIRequest["actor"],
    id: string,
) {
    const [result] = await db.execute<{
        order_no: string;

        latest: { evidence: unknown } | null;

        completed: { evidence: unknown } | null;

    }>(sql`
        select o.order_no, (
            select jsonb_build_object('id', a.id, 'status', a.status, 'error', a.error_message, 'evidence', a.evidence)
            from ai_service.workflow_analyses a where a.report_id = r.id order by a.created_at desc, a.id desc limit 1
        ) as latest, (
            select jsonb_build_object('id', a.id, 'risk_level', a.risk_level, 'evidence', a.evidence,
                'requires_review', exists (select 1 from ai_service.workflow_findings f where f.analysis_id = a.id and f.status = 'pending'),
                'findings', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at, f.id)
                          from ai_service.workflow_findings f where f.analysis_id = a.id), '[]'::jsonb))
            from ai_service.workflow_analyses a where a.report_id = r.id and status = 'completed'
            order by a.completed_at desc, a.id desc limit 1
        ) as completed
        ${currentReports}
        where b.company_id::text = ${actor.company_id} and o.id::text = ${id}
    `);

    if (!result) throw new HttpError(404, "Report not found");

    return {
        ...result,
        latest: result.latest && {
            ...result.latest,
            evidence: storedJson(result.latest.evidence),
        },
        completed: result.completed && {
            ...result.completed,
            evidence: storedJson(result.completed.evidence),
        },
    };

}

export function getJobAnalysis({ db, actor, id }: AIRequest) {
    return jobAnalysis(db, actor, validated(recordId, id));

}

export async function listAlerts({ db, actor }: AIRequest) {
    return await db.transaction(async (tx) => {
        const [summary] = await tx.execute(sql`
            select count(*)::int as jobs_analyzed,
                   count(*) filter (where a.risk_level <> 'none')::int as jobs_flagged,
                   count(*) filter (where a.risk_level = 'high')::int as high_risk_jobs,
                   coalesce(sum((select count(*) from ai_service.workflow_findings f where f.analysis_id = a.id and f.status = 'pending')), 0)::int as pending_alerts
            ${currentReports}
            join lateral (
                select id, risk_level from ai_service.workflow_analyses where report_id = r.id and status = 'completed'
                order by completed_at desc, id desc limit 1
            ) a on true where b.company_id::text = ${actor.company_id}
        `);

        const rows = await tx.execute(sql`
            select o.id::text as order_id, o.order_no, f.id, f.type, f.severity, f.description, f.recommendation, f.status
            ${currentReports}
            join lateral (
                select id from ai_service.workflow_analyses where report_id = r.id and status = 'completed'
                order by completed_at desc, id desc limit 1
            ) a on true
            join ai_service.workflow_findings f on f.analysis_id = a.id
            where b.company_id::text = ${actor.company_id} and f.status = 'pending'
            order by case f.severity when 'high' then 1 when 'medium' then 2 else 3 end, f.created_at desc, f.id limit 20
        `);

        return { summary, rows };

    });

}

export async function reviewFinding({ db, actor, id, input }: AIRequest) {
    const key = validated(receiptId, id);

    const { status, remarks } = validated(reviewFindingInput, input);

    return await db.transaction(async (tx) => {
        const [finding] = await tx.execute<{
            id: string;

            status: string;

            remarks: string | null;

            order_id: string;

        }>(sql`
            select f.id, f.status, f.remarks, o.id::text as order_id
            from ai_service.workflow_findings f join ai_service.workflow_analyses a on a.id = f.analysis_id
            join company_service.reports r on r.id = a.report_id join company_service.orders o on o.id = r.order_id
            join company_service.branches b on b.id = o.branch_id
            where f.id = ${key} and b.company_id::text = ${actor.company_id} for update of f
        `);

        if (!finding) throw new HttpError(404, "Finding not found");

        if (finding.status === status && finding.remarks === remarks)
            return { id: key, status };

        if (finding.status !== "pending")
            throw new HttpError(409, "Finding already reviewed");

        await tx
            .update(workflowFindings)
            .set({
                status,
                remarks,
                reviewed_by: sql`(${tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id))})`,
                reviewed_at: sql`clock_timestamp()`,
            })
            .where(eq(workflowFindings.id, key));

        await auditAI(
            tx,
            actor,
            "workflow_reviewed",
            { type: "order", id: finding.order_id, order: finding.order_id },
            { finding_id: key, status },
        );

        return { id: key, status };

    });

}
