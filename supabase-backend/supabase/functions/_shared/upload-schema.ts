import { z } from "npm:zod@4.6.7";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const supportedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "video/mp4",
    "application/pdf",
];

export const uploadFileSchema = z
    .instanceof(File, { message: "File required" })
    .refine(
        (file) =>
            supportedTypes.includes(file.type) &&
            file.size > 0 &&
            file.size <= MAX_UPLOAD_BYTES,
        "Unsupported file or size",
    );

export const receiptFileSchema = uploadFileSchema.refine(
    (file) => file.type !== "video/mp4",
    "Invalid receipt type",
);
