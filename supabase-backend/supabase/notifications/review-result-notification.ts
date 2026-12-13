// No notification provider or scheduler has been selected.
export async function reviewResultNotification() {
    return { status: "skipped", reason: "provider_not_configured" };

}
