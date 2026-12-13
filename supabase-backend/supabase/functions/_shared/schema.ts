// Runtime table definitions from Drizzle Kit pull of the Supabase schema catalog.
// Use the database DDL for migrations, including the deferred orders version FK.
import {
    pgSchema,
    text,
    timestamp,
    integer,
    varchar,
    foreignKey,
    unique,
    check,
    uuid,
    jsonb,
    numeric,
    doublePrecision,
    smallint,
    bigint,
} from "npm:drizzle-orm@0.45.2/pg-core";
import { sql } from "npm:drizzle-orm@0.45.2";

const generatedId = sql`upper("left"((gen_random_uuid())::text, 8))`;

export const ai_service = pgSchema("ai_service");

export const company_service = pgSchema("company_service");

export const assignmentStatus = company_service.enum("assignment_status", [
    "assigned",
    "in_progress",
    "completed",
    "cancelled",
]);

export const orderStatus = company_service.enum("order_status", [
    "new",
    "assigned",
    "in_progress",
    "job_done",
    "reviewed",
    "closed",
    "cancelled",
    "postponed",
]);

export const paymentMethod = company_service.enum("payment_method", [
    "cash",
    "bank_transfer",
    "e_wallet",
    "other",
]);

export const userRole = company_service.enum("user_role", [
    "admin",
    "technician",
    "manager",
]);

export const userStatus = company_service.enum("user_status", [
    "active",
    "inactive",
    "suspended",
]);

export const requestBudget = ai_service.table("request_budget", {
    company_id: text().primaryKey().notNull(),
    window_start: timestamp({ withTimezone: true, mode: "date" }).notNull(),
    requests: integer().notNull(),
});

export const companies = company_service.table("companies", {
    id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
    name: varchar({ length: 150 }).notNull(),
    description: text(),
    created_at: timestamp({ withTimezone: true, mode: "date" })
        .defaultNow()
        .notNull(),
    updated_at: timestamp({ withTimezone: true, mode: "date" })
        .defaultNow()
        .notNull(),
});

export const documentExtractions = ai_service.table(
    "document_extractions",
    {
        company_id: varchar({ length: 8 }).notNull(),
        uploaded_by: varchar({ length: 8 }).notNull(),
        confirmed_by: varchar({ length: 8 }),
        payment_id: varchar({ length: 8 }).notNull(),
        id: uuid().defaultRandom().primaryKey().notNull(),
        object_path: text().notNull(),
        extracted_data: jsonb(),
        confirmed_data: jsonb(),
        status: text().notNull(),
        model: text().notNull(),
        error_message: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        confirmed_at: timestamp({ withTimezone: true, mode: "date" }),
    },
    (table) => [
        foreignKey({
            columns: [table.company_id],
            foreignColumns: [companies.id],
            name: "document_extractions_company_id_fkey",
        }),
        foreignKey({
            columns: [table.confirmed_by],
            foreignColumns: [users.id],
            name: "document_extractions_confirmed_by_fkey",
        }),
        foreignKey({
            columns: [table.payment_id],
            foreignColumns: [payments.id],
            name: "document_extractions_payment_id_fkey",
        }),
        foreignKey({
            columns: [table.uploaded_by],
            foreignColumns: [users.id],
            name: "document_extractions_uploaded_by_fkey",
        }),
        unique(
            "document_extractions_payment_id_object_path_uploaded_by_key",
        ).on(table.payment_id, table.object_path, table.uploaded_by),
        check(
            "document_extractions_status_check",
            sql`status = ANY (ARRAY['processing'::text, 'extracted'::text, 'confirmed'::text, 'rejected'::text, 'failed'::text])`,
        ),
    ],
);

export const users = company_service.table(
    "users",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        branch_id: varchar({ length: 8 }),
        company_id: varchar({ length: 8 }).notNull(),
        name: varchar({ length: 150 }).notNull(),
        email: varchar({ length: 255 }).notNull(),
        phone: varchar({ length: 32 }),
        role: userRole().notNull(),
        status: userStatus().default("active").notNull(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        updated_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        password_hash: text().notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.branch_id],
            foreignColumns: [branches.id],
            name: "users_branch_id_fkey",
        }),
        unique("users_email_key").on(table.email),
    ],
);

export const payments = company_service.table(
    "payments",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        report_id: varchar({ length: 8 }).notNull(),
        received_by: varchar({ length: 8 }).notNull(),
        amount: numeric({ precision: 12, scale: 2 }).notNull(),
        payment_method: paymentMethod().notNull(),
        receipt_url: text(),
        receipt_caption: text(),
        remarks: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.received_by],
            foreignColumns: [users.id],
            name: "payments_received_by_fkey",
        }),
        foreignKey({
            columns: [table.report_id],
            foreignColumns: [reports.id],
            name: "payments_report_id_fkey",
        }),
        check("payments_amount_check", sql`amount > (0)::numeric`),
    ],
);

export const reports = company_service.table(
    "reports",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        order_id: varchar({ length: 8 }).notNull(),
        order_version_id: varchar({ length: 8 }).notNull(),
        assignment_id: varchar({ length: 8 }).notNull(),
        technician_id: varchar({ length: 8 }).notNull(),
        technician_name: varchar({ length: 150 }).notNull(),
        version: integer().default(1).notNull(),
        work_done: text().notNull(),
        quoted_price: numeric({ precision: 12, scale: 2 }).notNull(),
        extra_charges: numeric({ precision: 12, scale: 2 })
            .default("0")
            .notNull(),
        extra_charges_description: text(),
        final_amount: numeric({ precision: 12, scale: 2 }).generatedAlwaysAs(
            sql`(quoted_price + extra_charges)`,
        ),
        remarks: text(),
        submitted_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        revision_reason: text(),
    },
    (table) => [
        foreignKey({
            columns: [table.assignment_id, table.order_id, table.technician_id],
            foreignColumns: [
                assignments.id,
                assignments.order_id,
                assignments.technician_id,
            ],
            name: "reports_assignment_id_order_id_technician_id_fkey",
        }),
        foreignKey({
            columns: [table.order_id],
            foreignColumns: [orders.id],
            name: "reports_order_id_fkey",
        }),
        foreignKey({
            columns: [table.order_version_id, table.order_id],
            foreignColumns: [orderVersions.id, orderVersions.order_id],
            name: "reports_order_version_id_order_id_fkey",
        }),
        foreignKey({
            columns: [table.technician_id],
            foreignColumns: [users.id],
            name: "reports_technician_id_fkey",
        }),
        unique("reports_order_id_version_key").on(
            table.order_id,
            table.version,
        ),
        check(
            "reports_extra_charges_check",
            sql`extra_charges >= (0)::numeric`,
        ),
        check("reports_quoted_price_check", sql`quoted_price >= (0)::numeric`),
        check("reports_version_check", sql`version > 0`),
    ],
);

export const workflowAnalyses = ai_service.table(
    "workflow_analyses",
    {
        report_id: varchar({ length: 8 }).notNull(),
        id: uuid().defaultRandom().primaryKey().notNull(),
        fingerprint: text().notNull(),
        status: text().notNull(),
        risk_level: text(),
        model: text().notNull(),
        evidence: jsonb().notNull(),
        error_message: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        completed_at: timestamp({ withTimezone: true, mode: "date" }),
    },
    (table) => [
        foreignKey({
            columns: [table.report_id],
            foreignColumns: [reports.id],
            name: "workflow_analyses_report_id_fkey",
        }),
        unique("workflow_analyses_report_id_fingerprint_key").on(
            table.report_id,
            table.fingerprint,
        ),
        check(
            "workflow_analyses_risk_level_check",
            sql`risk_level = ANY (ARRAY['none'::text, 'low'::text, 'medium'::text, 'high'::text])`,
        ),
        check(
            "workflow_analyses_status_check",
            sql`status = ANY (ARRAY['processing'::text, 'completed'::text, 'failed'::text])`,
        ),
    ],
);

export const workflowFindings = ai_service.table(
    "workflow_findings",
    {
        reviewed_by: varchar({ length: 8 }),
        id: uuid().defaultRandom().primaryKey().notNull(),
        analysis_id: uuid().notNull(),
        type: text().notNull(),
        severity: text().notNull(),
        description: text().notNull(),
        recommendation: text().notNull(),
        status: text().default("pending").notNull(),
        remarks: text(),
        reviewed_at: timestamp({ withTimezone: true, mode: "date" }),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.analysis_id],
            foreignColumns: [workflowAnalyses.id],
            name: "workflow_findings_analysis_id_fkey",
        }),
        foreignKey({
            columns: [table.reviewed_by],
            foreignColumns: [users.id],
            name: "workflow_findings_reviewed_by_fkey",
        }),
        unique("workflow_findings_analysis_id_type_key").on(
            table.analysis_id,
            table.type,
        ),
        check(
            "workflow_findings_severity_check",
            sql`severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text])`,
        ),
        check(
            "workflow_findings_status_check",
            sql`status = ANY (ARRAY['pending'::text, 'resolved'::text, 'dismissed'::text])`,
        ),
        check(
            "workflow_findings_type_check",
            sql`type = ANY (ARRAY['excessive_final_amount'::text, 'missing_service_photos'::text, 'unjustified_extra_charges'::text, 'inconsistent_service_details'::text, 'abnormal_job_duration'::text, 'payment_discrepancy'::text, 'incomplete_report'::text, 'invalid_amount'::text, 'inconsistent_timestamps'::text, 'other'::text])`,
        ),
    ],
);

export const orderVersions = company_service.table(
    "order_versions",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        order_id: varchar({ length: 8 }).notNull(),
        version: integer().default(1).notNull(),
        customer_id: varchar({ length: 8 }).notNull(),
        customer_name: varchar({ length: 150 }).notNull(),
        customer_phone: varchar({ length: 32 }).notNull(),
        service_address: text().notNull(),
        latitude: doublePrecision(),
        longitude: doublePrecision(),
        problem_description: text().notNull(),
        service_type: varchar({ length: 64 }).notNull(),
        quoted_price: numeric({ precision: 12, scale: 2 }).notNull(),
        admin_notes: text(),
        scheduled_at: timestamp({ withTimezone: true, mode: "date" }),
        due_at: timestamp({ withTimezone: true, mode: "date" }),
        created_by: varchar({ length: 8 }).notNull(),
        change_reason: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.created_by],
            foreignColumns: [users.id],
            name: "order_versions_created_by_fkey",
        }),
        foreignKey({
            columns: [table.customer_id],
            foreignColumns: [customers.id],
            name: "order_versions_customer_id_fkey",
        }),
        foreignKey({
            columns: [table.order_id],
            foreignColumns: [orders.id],
            name: "order_versions_order_id_fkey",
        }),
        unique("order_versions_id_order_id_key").on(table.id, table.order_id),
        unique("order_versions_order_id_version_key").on(
            table.order_id,
            table.version,
        ),
        check(
            "order_versions_latitude_check",
            sql`(latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision)`,
        ),
        check(
            "order_versions_longitude_check",
            sql`(longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision)`,
        ),
        check(
            "order_versions_quoted_price_check",
            sql`quoted_price >= (0)::numeric`,
        ),
        check("order_versions_version_check", sql`version > 0`),
    ],
);

export const assignments = company_service.table(
    "assignments",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        order_id: varchar({ length: 8 }).notNull(),
        assigned_version_id: varchar({ length: 8 }).notNull(),
        accepted_version_id: varchar({ length: 8 }),
        technician_id: varchar({ length: 8 }).notNull(),
        assigned_by: varchar({ length: 8 }).notNull(),
        status: assignmentStatus().default("assigned").notNull(),
        assigned_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        acknowledged_at: timestamp({ withTimezone: true, mode: "date" }),
        departed_at: timestamp({ withTimezone: true, mode: "date" }),
        started_at: timestamp({ withTimezone: true, mode: "date" }),
        completed_at: timestamp({ withTimezone: true, mode: "date" }),
        ended_at: timestamp({ withTimezone: true, mode: "date" }),
        end_reason: text(),
    },
    (table) => [
        foreignKey({
            columns: [table.accepted_version_id, table.order_id],
            foreignColumns: [orderVersions.id, orderVersions.order_id],
            name: "assignments_accepted_version_id_order_id_fkey",
        }),
        foreignKey({
            columns: [table.assigned_by],
            foreignColumns: [users.id],
            name: "assignments_assigned_by_fkey",
        }),
        foreignKey({
            columns: [table.assigned_version_id, table.order_id],
            foreignColumns: [orderVersions.id, orderVersions.order_id],
            name: "assignments_assigned_version_id_order_id_fkey",
        }),
        foreignKey({
            columns: [table.order_id],
            foreignColumns: [orders.id],
            name: "assignments_order_id_fkey",
        }),
        foreignKey({
            columns: [table.technician_id],
            foreignColumns: [users.id],
            name: "assignments_technician_id_fkey",
        }),
        unique("assignments_id_order_id_technician_id_key").on(
            table.id,
            table.order_id,
            table.technician_id,
        ),
        check(
            "assignments_check",
            sql`(accepted_version_id IS NULL) = (acknowledged_at IS NULL)`,
        ),
        check(
            "assignments_check1",
            sql`(status = ANY (ARRAY['completed'::company_service.assignment_status, 'cancelled'::company_service.assignment_status])) = (ended_at IS NOT NULL)`,
        ),
    ],
);

export const orders = company_service.table(
    "orders",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        order_no: varchar({ length: 32 })
            .notNull()
            .generatedAlwaysAs(sql`('ORD-'::text || (id)::text)`),
        branch_id: varchar({ length: 8 }).notNull(),
        created_by: varchar({ length: 8 }).notNull(),
        current_version_id: varchar({ length: 8 }).notNull(),
        status: orderStatus().default("new").notNull(),
        completed_at: timestamp({ withTimezone: true, mode: "date" }),
        reviewed_by: varchar({ length: 8 }),
        reviewed_at: timestamp({ withTimezone: true, mode: "date" }),
        closed_at: timestamp({ withTimezone: true, mode: "date" }),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        updated_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.branch_id],
            foreignColumns: [branches.id],
            name: "orders_branch_id_fkey",
        }),
        foreignKey({
            columns: [table.created_by],
            foreignColumns: [users.id],
            name: "orders_created_by_fkey",
        }),
        foreignKey({
            columns: [table.reviewed_by],
            foreignColumns: [users.id],
            name: "orders_reviewed_by_fkey",
        }),
        unique("orders_order_no_key").on(table.order_no),
    ],
);

export const auditLogs = company_service.table(
    "audit_logs",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        company_id: varchar({ length: 8 }).notNull(),
        actor_id: varchar({ length: 8 }),
        actor_type: varchar({ length: 32 }).notNull(),
        action: varchar({ length: 64 }).notNull(),
        entity_type: varchar({ length: 64 }).notNull(),
        entity_id: varchar({ length: 8 }),
        order_id: varchar({ length: 8 }),
        old_data: jsonb(),
        new_data: jsonb(),
        metadata: jsonb(),
        description: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.actor_id],
            foreignColumns: [users.id],
            name: "audit_logs_actor_id_fkey",
        }),
        foreignKey({
            columns: [table.company_id],
            foreignColumns: [companies.id],
            name: "audit_logs_company_id_fkey",
        }),
        foreignKey({
            columns: [table.order_id],
            foreignColumns: [orders.id],
            name: "audit_logs_order_id_fkey",
        }),
    ],
);

export const branches = company_service.table(
    "branches",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        company_id: varchar({ length: 8 }).notNull(),
        name: varchar({ length: 150 }).notNull(),
        address: text().notNull(),
        latitude: doublePrecision(),
        longitude: doublePrecision(),
        state: varchar({ length: 64 }),
        district: varchar({ length: 64 }),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        updated_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.company_id],
            foreignColumns: [companies.id],
            name: "branches_company_id_fkey",
        }),
        check(
            "branches_latitude_check",
            sql`(latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision)`,
        ),
        check(
            "branches_longitude_check",
            sql`(longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision)`,
        ),
    ],
);

export const customers = company_service.table(
    "customers",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        company_id: varchar({ length: 8 }).notNull(),
        name: varchar({ length: 150 }).notNull(),
        phone: varchar({ length: 32 }).notNull(),
        address: text(),
        created_by: varchar({ length: 8 }).notNull(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
        updated_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.company_id],
            foreignColumns: [companies.id],
            name: "customers_company_id_fkey",
        }),
        foreignKey({
            columns: [table.created_by],
            foreignColumns: [users.id],
            name: "customers_created_by_fkey",
        }),
    ],
);

export const customerFeedback = company_service.table(
    "customer_feedback",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        order_id: varchar({ length: 8 }).notNull(),
        customer_id: varchar({ length: 8 }).notNull(),
        score: smallint().notNull(),
        remarks: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.customer_id],
            foreignColumns: [customers.id],
            name: "customer_feedback_customer_id_fkey",
        }),
        foreignKey({
            columns: [table.order_id],
            foreignColumns: [orders.id],
            name: "customer_feedback_order_id_fkey",
        }),
        unique("customer_feedback_order_id_key").on(table.order_id),
        check(
            "customer_feedback_score_check",
            sql`(score >= 1) AND (score <= 5)`,
        ),
    ],
);

export const managerReviews = company_service.table(
    "manager_reviews",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        report_id: varchar({ length: 8 }).notNull(),
        manager_id: varchar({ length: 8 }).notNull(),
        status: varchar({ length: 32 }).notNull(),
        remarks: text(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.manager_id],
            foreignColumns: [users.id],
            name: "manager_reviews_manager_id_fkey",
        }),
        foreignKey({
            columns: [table.report_id],
            foreignColumns: [reports.id],
            name: "manager_reviews_report_id_fkey",
        }),
        check(
            "manager_reviews_status_check",
            sql`(status)::text = ANY (ARRAY[('approved'::character varying)::text, ('rejected'::character varying)::text])`,
        ),
    ],
);

export const reportAttachments = company_service.table(
    "report_attachments",
    {
        id: varchar({ length: 8 }).default(generatedId).primaryKey().notNull(),
        report_id: varchar({ length: 8 }).notNull(),
        document_url: text().notNull(),
        file_name: text().notNull(),
        caption: text(),
        mime_type: varchar({ length: 128 }).notNull(),
        file_size: bigint({ mode: "number" }).notNull(),
        created_at: timestamp({ withTimezone: true, mode: "date" })
            .defaultNow()
            .notNull(),
    },
    (table) => [
        foreignKey({
            columns: [table.report_id],
            foreignColumns: [reports.id],
            name: "report_attachments_report_id_fkey",
        }),
        check("report_attachments_file_size_check", sql`file_size > 0`),
    ],
);
