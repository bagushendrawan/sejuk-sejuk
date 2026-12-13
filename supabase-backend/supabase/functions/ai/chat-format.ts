function show(value: unknown) {
    if (value === null) return "Unavailable";
    const text = value instanceof Date ? value.toISOString() : String(value);
    return text.replace(/[\x00-\x1f]+/g, " ").slice(0, 250)
        .replace(/&/g, "&amp;")
        .replace(/[\\`*\[\]<>|]/g, "\\$&")
        .replace(/(^|\s)_/g, "$1\\_");
}

export function formatChatRows(rows: Record<string, unknown>[]) {
    if (!rows.length) return "No matching records were found.";
    const columns = Object.keys(rows[0]);
    const heading = (column: string) => show(column.replaceAll("_", " "));
    if (rows.length === 1) {
        return columns.map(column => `- **${heading(column)}:** ${show(rows[0][column])}`).join("\n");
    }
    return [
        `| ${columns.map(heading).join(" | ")} |`,
        `| ${columns.map(() => "---").join(" | ")} |`,
        ...rows.map(row => `| ${columns.map(column => show(row[column])).join(" | ")} |`),
    ].join("\n");
}
