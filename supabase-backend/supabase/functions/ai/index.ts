import { createDatabase } from "../_shared/database.ts";
import { createAIApp } from "./app.ts";
import { openRouter } from "./provider.ts";
import { createReader } from "./reader.ts";

Deno.serve(createAIApp(createDatabase(), openRouter(), createReader()).fetch);
