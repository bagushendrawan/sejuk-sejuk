import { formatChatRows } from "../supabase/functions/ai/chat-format.ts";
import { equal } from "./helpers/ai_assert.ts";

Deno.test("chat results render as compact, escaped Markdown", () => {
    equal(formatChatRows([]), "No matching records were found.");
    equal(formatChatRows([{ completed_jobs: 0, average_rating: null }]),
        "- **completed jobs:** 0\n- **average rating:** Unavailable");
    equal(formatChatRows([{ name: "Ali | Team", jobs: 2 }, { name: "*Bala*\n", jobs: 1 }]),
        "| name | jobs |\n| --- | --- |\n| Ali \\| Team | 2 |\n| \\*Bala\\*  | 1 |");
    equal(formatChatRows([{ value: "<script>[link](https://example.com)" }]),
        "- **value:** \\<script\\>\\[link\\](https://example.com)");
});
