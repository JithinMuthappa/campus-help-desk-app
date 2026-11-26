# Campus Help Desk

A campus support portal with a React + TypeScript frontend, Express API, and PostgreSQL database.

## Requirements

- Node.js 20+
- PostgreSQL 14+

## Local setup

1. Create a PostgreSQL database named `campus_help_desk`.
2. Copy `.env.example` to `.env`, set `DATABASE_URL`, and set `JWT_SECRET` to a random secret of at least 32 characters.
3. Install packages and prepare the database:

   ```sh
   npm install
   npm run migrate
   npm run seed
   ```

4. Start the API and frontend:

   ```sh
   npm run dev
   ```

   Open `http://localhost:5173`. The API listens on `http://localhost:3001`.

   ### Using Neon

   1. In the Neon console, create a **new project** for this app instead of reusing a project that contains other data.
   2. Open **Connect**, choose **Node.js**, and copy the **pooled** connection string. Neon creates a database for the project; the connection string already names it.
   3. In the repository root, copy `.env.example` to `.env`. Put the Neon connection string in `DATABASE_URL` as provided, including its `sslmode=require` option. Set `JWT_SECRET` to a private random value of at least 32 characters. Keep `.env` local and do not commit or share the connection string.
   4. In a terminal at the repository root, run `npm run migrate`, then `npm run seed`, then start or restart the app with `npm run dev`.

The seed command creates these local demo accounts:

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@campus.test` | `student123` |
| Staff | `staff@campus.test` | `staff12345` |

Choose the Student or Staff portal at sign-in. Student registration creates student accounts only. Staff can create an account from the Staff sign-in page using the private `STAFF_INVITE_CODE` configured in `.env`. Generate a random code with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and share it only with intended staff. Without this setting, staff self-registration is disabled. Restart the API after changing `.env`. The API checks that the account role matches the selected portal, and each role gets its own ticket dashboard. Change or remove demo credentials before using a non-local environment.

## Features

- Students can register, create tickets, and view only their own tickets and staff comments.
- Staff can search and filter the ticket inbox by status, category, and priority; assign category and priority, change status, and add comments.
- Students and staff use separate sign-in portals and role-specific dashboards. Both can sign out from the top bar.
- Role checks are enforced by the API, not just the frontend. Requests use bearer tokens; passwords are hashed with bcrypt.
- API inputs are validated with Zod, and SQL values are parameterized.
- Ordered SQL migrations are tracked in `schema_migrations`. The idempotent seed command creates sample accounts and a sample ticket.
- AI ticket suggestions use `AI_API_KEY`; configure `AI_BASE_URL` and `AI_MODEL` for a compatible chat-completions provider. Ticket titles and descriptions are sent to that provider when AI is enabled, so configure it only in accordance with campus privacy requirements. Suggestions are saved for staff review and can be edited, rejected, or generated again for existing tickets. Draft replies are never sent, and AI does not set ticket status. Provider, timeout, or response-validation errors are logged and returned as a non-fatal notice after the ticket itself has been saved. Without an API key, ticket creation works normally and tells the user that suggestions are unavailable; staff can retry after configuring AI. Set `AI_API_KEY` in `.env` and restart the API to enable generation.

## Demo

[Watch the short AI fallback demo](docs/demo/ai-fallback-demo.webm). It shows a student ticket saved successfully while AI is unconfigured, with the ticket remaining Open. AI-generated suggestions and staff editing are not shown because no provider key is configured.

## Project report

[Read the complete project report](docs/Campus_Help_Desk_Project_Report.pdf). It covers the goals, architecture, technology choices, implementation, setup, tests, limitations, and application screenshots.

## Commands

- `npm run dev` — start API and frontend in development mode.
- `npm run build` — type-check and build both workspaces.
- `npm run migrate` — apply unapplied database migrations.
- `npm run seed` — insert or update local demo data.
- `npm test -w api` — run API unit tests.
