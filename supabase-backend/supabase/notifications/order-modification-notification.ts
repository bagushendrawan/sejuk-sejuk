// No notification provider or scheduler has been selected.
export async function orderModificationNotification() {
    return { status: "skipped", reason: "provider_not_configured" };

}
