# Sejuk Sejuk Service — Operations System

An internal operations system for a fictional air-conditioner servicing company. It supports the workflow from creating and assigning an order through field service, manager review, and operational reporting.

## Demo

- [Open the live application](https://sejuk-sejuk-three.vercel.app/)
- [Watch the full demo](https://bagus-s3-bucket-01.s3.ap-southeast-2.amazonaws.com/sejuk-sejuk/Demo_Full.mp4)
- [Watch the mobile demo](https://bagus-s3-bucket-01.s3.ap-southeast-2.amazonaws.com/sejuk-sejuk/Demo_Mobile.mp4)

## What I built

1. **Admin portal:** Manage customers and service orders, assign technicians, and track order progress. Admins can also manage users and branches.
2. **Technician portal:** View assigned jobs, update progress, submit service reports, upload attachments, and record payments. Reports can be revised when returned for correction.
3. **WhatsApp notification:** Open a prefilled WhatsApp message for a completed job. An operator reviews and sends the message; delivery is not automatic.

Managers can review completed reports and findings. The **KPI dashboard** provides operational and technician performance metrics and visualizations.

### AI features

1. **Operations query assistant:** Ask questions about service data in natural language and receive a structured answer.
2. **Workflow supervisor:** Analyze completed jobs and flag possible issues for staff review.
3. **Document understanding:** Extract structured fields from uploaded payment receipts for a person to review.

## Tech stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | Web application and build tooling |
| UI and routing | Tailwind CSS, Base UI, TanStack Router | Styling, interface components, and navigation |
| Visualizations | ECharts, Leaflet | Charts and maps |
| Backend | Supabase Edge Functions, Deno, Hono | API and business logic |
| Database | Supabase PostgreSQL, Drizzle ORM | Operational data and database access |
| File storage | Supabase Storage | Private report attachments and payment receipts |
| AI | OpenRouter, Vercel AI SDK | Model access, structured extraction, and SQL tool calling |

See the [frontend setup](frontend/README.md#setup) and [backend setup](supabase-backend/README.md#1-setup) for configuration. AI requires additional server-side configuration described in the [backend AI documentation](supabase-backend/README.md#7-ai-features).

## Architecture decisions

### Entity relationship diagram

![Entity relationship diagram for the Sejuk Sejuk service database](ERD_Main.png)

**AI service schema**

![AI service schema tables and relationships](ERD_ai_service_saved_data.png)

**AI analytics schema**

![AI analytics views and their source relations](ERD_ai_analytics_LLM_Tools.png)

I separated customers from staff users so customer data can support future analytics and lead management. Admins, managers, and technicians are represented as users with roles.

Orders and technician reports use immutable revisions and versioning instead of overwriting the historical content. This preserves a record of changes and helps resolve disputes about assignments, order details, or service reports. Key actions are also recorded in an audit trail.

The frontend calls Supabase Edge Functions for business operations. The AI assistant uses a separate restricted database reader and company-scoped analytics views rather than granting the model unrestricted access to operational tables.

## Challenges and assumptions

The main challenge was learning Supabase while building the system. Edge Functions have a different execution model from a conventional long-running backend, and the current implementation has some duplicated code and overhead. I originally planned to use NestJS, but chose Supabase to follow the suggested stack and make a live demo practical.

I assumed the system would be used internally by fewer than 100 concurrent users. The implementation is aimed at modest data volumes and traffic, not large-scale workloads.

## How AI is integrated

The backend calls models through OpenRouter using a server-side API key. It uses the Vercel AI SDK for text generation, structured output, and a small tool-calling loop. Models are configurable; I considered small Qwen and DeepSeek models for text tasks, with a multimodal model for document extraction. The React app exposes these features through the workspace.

For operational questions, the model receives the available analytics schema and can call a SQL tool. The backend executes queries through a dedicated read-only database role in a company-scoped transaction, returns results to the model, and presents its answer to the user. The available views cover jobs, technicians, assignments, payments, reviews, and workflow alerts.

The [analytics views](supabase-backend/supabase/migrations/20261213000100_ai.sql) are defined in the AI migration, and the [list of views available to the chatbot](supabase-backend/supabase/functions/ai/chat-sql.ts) is maintained in the backend. The chatbot interface is implemented in [AIChatbot.tsx](frontend/src/features/ai/components/AIChatbot.tsx) and mounted in [Workspace.tsx](frontend/src/pages/Workspace.tsx).

Examples of supported questions include:

- Which jobs did a technician complete last week?
- How many jobs were completed today, and which technician completed the most this week?
- What is the active workload, payment status, customer feedback, or outstanding workflow finding?

Answers are limited to information exposed by the analytics views and depend on the quality and completeness of the underlying data. The assistant cannot answer reliably about data outside those views.

## Limitations

- The workflow supervisor uses an LLM's judgment and prompt, not a statistical anomaly-detection method such as a z-score. Its findings are suggestions for human review, not definitive decisions.
- Document extraction is a simple multimodal model workflow. Unreadable images and long documents can produce incomplete or incorrect results; the current receipt flow accepts files up to 4 MB and PDFs up to five pages. Extracted values need human review.
- The chatbot's instruction to stay on operational topics is enforced through its system prompt and can be vulnerable to prompt injection. Database access is separately constrained by the read-only role, company scope, and analytics views; those controls do not guarantee that model answers are correct.
- WhatsApp messages are opened as drafts rather than delivered automatically. Login sessions do not currently support refresh or server-side token revocation.
- Analytics and background processing are designed for the expected small internal workload. AI work runs within request limits rather than a durable job queue.

## Self-assessment

**Easiest module:** The WhatsApp trigger was the simplest because the underlying job workflow was already in place. It only needed a prefilled message link; an actual WhatsApp API integration would be another option, just a single function away.

**Hardest module:** The admin portal required the most work because the business rules, entity relationships, and decisions around orders and assignments needed to be settled before implementing the rest of the workflow.

**What I would improve for production:** 
I would move long-running AI extraction, chatbot queries, and supervisor checks to background workers with durable queues and retries to reduce the risk of lost work or request failures. 

I would add specialized analytics tables for faster reporting and improve logging and observability. 

I would also add a customer-facing page for service requests, order progress, and real-time technician updates. 
The current versioning already helps preserve order and report history for disputes, but production use would need further operational hardening and testing.

And also i would adjust the UX of the app to be more easy to operate.

**How I used AI while building:** I used Codex and ChatGPT extensively, with me decide on the architecture and flow first:

1. **Requirements and data model:** I broke down the requirements and proposed the ERD, including separate customer and staff entities and immutable order and report revisions. I made these decisions myself because generated schemas can drift from requirements or miss longer-term architectural concerns.
2. **Technical design:** I learned the technologies' capabilities and appropriate project structure, then decided on the architecture and business logic.
3. **Implementation and review:** I used AI to write the frontend and backend code based on those decisions, then reviewed the implementation.
