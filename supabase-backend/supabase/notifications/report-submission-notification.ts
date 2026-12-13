// No notification provider or scheduler has been selected.
export async function reportSubmissionNotification() {
    return { status: "skipped", reason: "provider_not_configured" };

}
