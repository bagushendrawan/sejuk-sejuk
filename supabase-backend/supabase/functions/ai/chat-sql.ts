import { type Expr, parse } from "npm:pgsql-ast-parser@12.0.2";
import { HttpError } from "../_shared/http-error.ts";

export const analyticsViews = [
    "v_jobs", "v_technicians", "v_assignments", "v_payments", "v_reviews", "v_workflow_alerts",
] as const;
export type ViewSchema = Map<string, Map<string, string>>;

const comparisons = new Set(["=", "!=", "<>", ">", ">=", "<", "<=", "LIKE", "NOT LIKE", "ILIKE", "NOT ILIKE", "IN", "NOT IN"]);
const binary = new Set(["AND", "OR", "+", "-", "*", "/", ...comparisons]);
const aggregates = new Set(["count", "sum", "avg", "min", "max"]);
const functions = new Set([...aggregates, "round", "lower", "upper", "abs", "coalesce", "nullif"]);
const types = new Set(["numeric", "integer", "text", "date", "timestamptz", "timestamp with time zone"]);

function unsupported(): never {
    throw new HttpError(422, "This question needs a query outside the supported analytics scope.");
}

function identifier(name: string) {
    if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) unsupported();
    return '"' + name + '"';
}

export function compileSelect(input: string, views: ViewSchema) {
    if (input.length > 3600) unsupported();
    let statements;
    try {
        statements = parse(input);
    } catch {
        unsupported();
    }
    const [select] = statements;
    if (statements.length !== 1 || select.type !== "select" || select.for || select.skip ||
        select.limit?.offset || Array.isArray(select.distinct) || !select.from?.length || select.from.length > 2 ||
        !select.columns?.length || select.columns.length > 16) unsupported();

    const active = new Map<string, Map<string, string>>();
    const aliases = new Set(select.columns.flatMap(({ alias }) => alias ? [alias.name] : []));
    const params: (string | number | boolean)[] = [];
    let nodes = 0;

    function emit(expr: Expr, orderBy = false): string {
        if (++nodes > 120) unsupported();
        switch (expr.type) {
            case "ref": {
                if (expr.table?.schema || expr.name === "*") unsupported();
                if (expr.table) {
                    if (!active.get(expr.table.name)?.has(expr.name)) unsupported();
                    return identifier(expr.table.name) + "." + identifier(expr.name);
                }
                if (!(orderBy && aliases.has(expr.name)) && ![...active.values()].some(columns => columns.has(expr.name))) unsupported();
                return identifier(expr.name);
            }
            case "integer":
            case "numeric":
            case "boolean":
            case "string":
                if (typeof expr.value === "number" && !Number.isFinite(expr.value) ||
                    typeof expr.value === "string" && (expr.value.length > 180 || expr.value.includes("\0"))) unsupported();
                params.push(expr.value);
                return "$" + params.length;
            case "null":
                return "NULL";
            case "binary":
                if (expr.opSchema || !binary.has(expr.op) || expr.right.type === "list" && !["IN", "NOT IN"].includes(expr.op)) unsupported();
                return "(" + emit(expr.left) + " " + expr.op + " " + emit(expr.right) + ")";
            case "list":
                if (!expr.expressions.length || expr.expressions.length > 20 ||
                    expr.expressions.some(value => !["string", "integer", "numeric", "boolean", "null"].includes(value.type))) unsupported();
                return "(" + expr.expressions.map(value => emit(value)).join(", ") + ")";
            case "unary":
                if (expr.opSchema || !["NOT", "-", "+", "IS NULL", "IS NOT NULL"].includes(expr.op)) unsupported();
                return expr.op.startsWith("IS ") ? "(" + emit(expr.operand) + " " + expr.op + ")" : "(" + expr.op + " " + emit(expr.operand) + ")";
            case "cast":
                if (!("name" in expr.to) || !types.has(expr.to.name) || expr.to.schema) unsupported();
                return "CAST(" + emit(expr.operand) + " AS " + expr.to.name + ")";
            case "call": {
                const { name, schema } = expr.function;
                if (schema || !functions.has(name) || !expr.args.length || expr.args.length > 4 ||
                    expr.withinGroup || expr.orderBy?.length || expr.filter && !aggregates.has(name) ||
                    expr.over && (!aggregates.has(name) || expr.over.orderBy?.length || expr.over.partitionBy?.length) ||
                    expr.distinct && !aggregates.has(name)) unsupported();
                const prefix = name === "coalesce" || name === "nullif" ? name.toUpperCase() : "pg_catalog." + identifier(name);
                const args = expr.args.map(arg =>
                    name === "count" && !expr.distinct && expr.args.length === 1 && arg.type === "ref" && !arg.table && arg.name === "*" ? "*" : emit(arg));
                const filter = expr.filter ? " FILTER (WHERE " + emit(expr.filter) + ")" : "";
                return prefix + "(" + (expr.distinct === "distinct" ? "DISTINCT " : "") + args.join(", ") + ")" + filter + (expr.over ? " OVER ()" : "");
            }
            default:
                return unsupported();
        }
    }

    // Joins always include a key shared by the two views, with optional safe filters.
    function linked(expr: Expr, alias: string): boolean {
        if (expr.type !== "binary") return false;
        if (expr.op === "AND") return linked(expr.left, alias) || linked(expr.right, alias);
        const { left, right } = expr;
        return expr.op === "=" && left.type === "ref" && right.type === "ref" &&
            Boolean(left.table && right.table && left.table.name !== right.table.name &&
                (left.table.name === alias || right.table.name === alias)) &&
            left.name === right.name && ["order_id", "technician_id", "report_id", "branch_id"].includes(left.name);
    }

    const from = select.from.map((item, index) => {
        if (item.type !== "table" || item.lateral || item.name.columnNames?.length ||
            item.name.schema !== "ai_analytics" || !analyticsViews.some(view => view === item.name.name)) unsupported();
        const columns = views.get(item.name.name);
        const alias = item.name.alias ?? item.name.name;
        if (!columns || active.has(alias)) unsupported();
        active.set(alias, columns);
        const source = '"ai_analytics".' + identifier(item.name.name) + " AS " + identifier(alias);
        if (!index && !item.join) return source;
        if (!item.join?.on || item.join.using?.length || !["LEFT JOIN", "INNER JOIN"].includes(item.join.type) ||
            !linked(item.join.on, alias)) unsupported();
        return item.join.type + " " + source + " ON " + emit(item.join.on);
    }).join(" ");
    const projection = select.columns.map(({ expr, alias }) =>
        emit(expr) + (alias ? " AS " + identifier(alias.name) : "")).join(", ");
    const limit = select.limit?.limit;
    if (limit && (limit.type !== "integer" || limit.value < 1 || limit.value > 100)) unsupported();
    const sql = (select.distinct === "distinct" ? "SELECT DISTINCT " : "SELECT ") + projection + " FROM " + from +
        (select.where ? " WHERE " + emit(select.where) : "") +
        (select.groupBy?.length ? " GROUP BY " + select.groupBy.map(expr => emit(expr)).join(", ") : "") +
        (select.having ? " HAVING " + emit(select.having) : "") +
        (select.orderBy?.length ? " ORDER BY " + select.orderBy.map(({ by, order, nulls }) =>
            emit(by, true) + (order === "DESC" ? " DESC" : " ASC") +
            (nulls === "FIRST" ? " NULLS FIRST" : nulls === "LAST" ? " NULLS LAST" : "")).join(", ") : "") +
        (limit ? " LIMIT " + limit.value : "");
    return { sql, params };
}
