import { authorize } from "../_shared/auth-middleware.ts";
import { createDatabase } from "../_shared/database.ts";
import { createApp, readInput } from "../_shared/http-middleware.ts";
import { changePassword } from "./features/change-password.ts";
import { getCurrentUser } from "./features/get-current-user.ts";
import { login } from "./features/login.ts";
import { logout } from "./features/logout.ts";
import { refreshToken } from "./features/refresh-token.ts";

const db = createDatabase();

const app = createApp();

const signedIn = authorize(db, ["admin", "manager", "technician"]);

app.post("/auth/login", readInput, async (c) => {
    const data = await login(db, c.var.input);

    return Response.json(
        { data, request_id: c.var.requestId },
        { headers: c.var.headers },
    );

});

app.post("/auth/logout", readInput, signedIn, async (c) => {
    const data = await logout(db, c.var.actor);

    return Response.json(
        { data, request_id: c.var.requestId },
        { headers: c.var.headers },
    );

});

app.get("/auth/me", readInput, signedIn, async (c) => {
    const data = await getCurrentUser(db, c.var.actor);

    return Response.json(
        { data, request_id: c.var.requestId },
        { headers: c.var.headers },
    );

});

app.post("/auth/change-password", readInput, signedIn, async (c) => {
    const data = await changePassword(db, c.var.actor, c.var.input);

    return Response.json(
        { data, request_id: c.var.requestId },
        { headers: c.var.headers },
    );

});

app.post("/auth/refresh", readInput, signedIn, refreshToken);

Deno.serve(app.fetch);
