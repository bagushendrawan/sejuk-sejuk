import { PDFiumLibrary } from "npm:@hyzyla/pdfium@3.0.1/inline";
import { encode } from "npm:fast-png@8.0.0";
import { HttpError } from "../_shared/http-error.ts";

let pdfium: Promise<PDFiumLibrary> | undefined;

let rendering = false;

export async function renderReceiptPages(
    bytes: Uint8Array,
    maxImageBytes: number,
    signal?: AbortSignal,
) {
    signal?.throwIfAborted();

    if (rendering)
        throw new HttpError(
            429,
            "PDF receipt processing is busy; try again shortly",
        );

    rendering = true;

    try {
        const library = await (pdfium ??= PDFiumLibrary.init({
            disableBase64Warning: true,
        })).catch(() => {
            pdfium = undefined;

            throw new HttpError(503, "PDF receipt processing is unavailable");

        });

        signal?.throwIfAborted();

        const doc = await library.loadDocument(bytes).catch(() => {
            throw new HttpError(415, "Invalid or encrypted PDF receipt");

        });

        try {
            const count = doc.getPageCount();

            if (count < 1 || count > 5)
                throw new HttpError(
                    415,
                    "PDF receipts must have one to five pages",
                );

            const images: Uint8Array[] = [];

            let totalBytes = 0;

            for (const page of doc.pages()) {
                try {
                    signal?.throwIfAborted();

                    const { originalWidth, originalHeight } =
                        page.getOriginalSize();

                    const scale = Math.min(
                        3,
                        1536 / Math.max(originalWidth, originalHeight),
                    );

                    if (
                        !Number.isFinite(scale) ||
                        Math.min(
                            Math.floor(originalWidth),
                            Math.floor(originalHeight),
                        ) *
                            scale <
                            1
                    ) {
                        throw new HttpError(415, "Invalid PDF page dimensions");

                    }
                    const { data: png } = await page.render({
                        scale,
                        renderFormFields: false,
                        render: async ({ data, width, height }) =>
                            encode({ data, width, height, channels: 4 }),
                    });

                    totalBytes += png.byteLength;

                    if (totalBytes > maxImageBytes)
                        throw new HttpError(
                            413,
                            "Rendered PDF pages exceed the 4 MB receipt image limit",
                        );

                    images.push(png);

                } finally {
                    page.close();

                }
            }
            return images;

        } catch (error) {
            if (signal?.aborted || error instanceof HttpError) throw error;

            throw new HttpError(415, "Unable to render the PDF receipt");

        } finally {
            doc.destroy();

        }
    } finally {
        rendering = false;

    }
}
