import { fileTypeFromBlob } from "npm:file-type@21.0.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { HttpError } from "./http-error.ts";
import { parseRequest } from "./request-schema.ts";
import { receiptFileSchema, uploadFileSchema } from "./upload-schema.ts";

export async function uploadFile(
    input: unknown,
    bucket: string,
    directory: string,
    { allowVideo = true } = {},
) {
    const file = parseRequest(
        allowVideo ? uploadFileSchema : receiptFileSchema,
        input,
    );

    const detected = await fileTypeFromBlob(file).catch(() => undefined);

    if (detected?.mime !== file.type)
        throw new HttpError(400, "Invalid file signature");

    const path = directory + "/" + crypto.randomUUID();

    const storage = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    ).storage;

    const { error } = await storage
        .from(bucket)
        .upload(path, file, { contentType: file.type });

    if (error) {
        throw new HttpError(502, "Upload failed");

    }
    return {
        path,
        file_name: file.name,
        mime_type: file.type,
        file_size: file.size,
    };

}
