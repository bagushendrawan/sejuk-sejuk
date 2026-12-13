import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { HttpError } from "./http-error.ts";

export async function signedUrl(url: string) {
    const baseUrl = Deno.env.get("SUPABASE_URL")!;

    const prefix = `${baseUrl}/storage/v1/object/authenticated/`;

    if (!url.startsWith(prefix)) {
        throw new HttpError(500, "Invalid stored file URL");

    }
    const [bucket, ...path] = url.slice(prefix.length).split("/");

    if (bucket !== "report-attachments" && bucket !== "payment-receipts") {
        throw new HttpError(500, "Invalid bucket");

    }
    const storage = createClient(
        baseUrl,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    ).storage;

    const { data, error } = await storage
        .from(bucket)
        .createSignedUrl(path.join("/"), 300);

    if (error || !data) {
        throw new HttpError(502, "File unavailable");

    }
    return data.signedUrl;

}
