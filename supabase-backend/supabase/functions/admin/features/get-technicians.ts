import { getUsers } from "./get-users.ts";
import type { AdminRequest } from "../types.ts";

export async function getTechnicians(request: AdminRequest) {
    const { users, meta } = await getUsers({
        ...request,
        input: { ...request.input, role: "technician" },
    });

    return { technicians: users, meta };

}
