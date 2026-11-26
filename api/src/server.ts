import "./config.js";
import bcrypt from "bcryptjs";
import cors from "cors";
import { timingSafeEqual } from "node:crypto";
import express, { type Response } from "express";
import { z } from "zod";
import { suggestTicket } from "./ai.js";
import { createToken, requireAuth, requireRole } from "./auth.js";
import { pool } from "./db.js";
import type { AuthenticatedRequest } from "./types.js";
import {
  categories,
  commentSchema,
  createTicketSchema,
  loginSchema,
  priorities,
  registerSchema,
  staffRegisterSchema,
  statusSchema,
  suggestionSchema,
} from "./validation.js";

const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "64kb" }));

function validateTicketId(
  request: AuthenticatedRequest,
  response: Response,
  next: express.NextFunction,
): void {
  if (!z.uuid().safeParse(request.params.id).success) {
    response.status(400).json({ error: "Ticket ID must be a valid UUID." });
    return;
  }
  next();
}

function sendValidationError(response: Response, error: z.ZodError): void {
  response.status(400).json({
    error: "Please check the submitted information.",
    details: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}

function ticketForUser<T extends { aiSuggestion?: unknown; aiSuggestionRejected?: boolean }>(
  ticket: T,
  role: "student" | "staff",
): T {
  return role === "staff"
    ? ticket
    : { ...ticket, aiSuggestion: null, aiSuggestionRejected: false };
}

app.get("/api/health", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    response.json({ status: "ok", database: "connected" });
  } catch (error) {
    const message =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ECONNREFUSED"
        ? "PostgreSQL is not running. Start PostgreSQL, create the campus_help_desk database, then run npm run migrate and npm run seed."
        : "The database is unavailable. Check DATABASE_URL and PostgreSQL, then run npm run migrate and npm run seed.";
    response.status(503).json({ status: "unavailable", database: "disconnected", error: message });
  }
});

app.post("/api/auth/register", async (request, response, next) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  try {
    const { name, email, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query<{
      id: string;
      email: string;
      name: string;
      role: "student";
    }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, lower($2), $3, 'student')
       RETURNING id, email, name, role`,
      [name, email, passwordHash],
    );
    const user = result.rows[0];
    response.status(201).json({ token: createToken(user), user });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      response.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/staff/register", async (request, response, next) => {
  const parsed = staffRegisterSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }

  const configuredInvite = process.env.STAFF_INVITE_CODE ?? "";
  if (configuredInvite.length < 32) {
    response.status(503).json({
      error: "Staff sign-up is unavailable until a private STAFF_INVITE_CODE of at least 32 characters is configured.",
    });
    return;
  }
  const providedInvite = Buffer.from(parsed.data.inviteCode);
  const expectedInvite = Buffer.from(configuredInvite);
  if (
    providedInvite.length !== expectedInvite.length ||
    !timingSafeEqual(providedInvite, expectedInvite)
  ) {
    response.status(403).json({ error: "The staff invitation code is invalid." });
    return;
  }

  try {
    const { name, email, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query<{
      id: string;
      email: string;
      name: string;
      role: "staff";
    }>(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, lower($2), $3, 'staff')
       RETURNING id, email, name, role`,
      [name, email, passwordHash],
    );
    const user = result.rows[0];
    response.status(201).json({ token: createToken(user), user });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      response.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    sendValidationError(response, parsed.error);
    return;
  }
  try {
    const result = await pool.query<{
      id: string;
      email: string;
      name: string;
      role: "student" | "staff";
      password_hash: string;
    }>(
      "SELECT id, email, name, role, password_hash FROM users WHERE email = lower($1)",
      [parsed.data.email],
    );
    const record = result.rows[0];
    if (!record || !(await bcrypt.compare(parsed.data.password, record.password_hash))) {
      response.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (parsed.data.role && record.role !== parsed.data.role) {
      response.status(403).json({
        error: "This account belongs to a different sign-in portal.",
      });
      return;
    }
    const user = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
    };
    response.json({ token: createToken(user), user });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", requireAuth, (request: AuthenticatedRequest, response) => {
  response.json({ user: request.user });
});

app.get(
  "/api/tickets",
  requireAuth,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const filterSchema = z.object({
        status: z.enum(["Open", "In-Progress", "Resolved"]).optional(),
        category: z.enum(categories).optional(),
        priority: z.enum(priorities).optional(),
        search: z.string().trim().max(120).optional(),
      });
      const parsed = filterSchema.safeParse(request.query);
      if (!parsed.success) {
        sendValidationError(response, parsed.error);
        return;
      }

      const conditions: string[] = [];
      const values: string[] = [];
      const addCondition = (sql: string, value: string) => {
        values.push(value);
        conditions.push(sql.replace("?", `$${values.length}`));
      };
      if (request.user?.role === "student") {
        addCondition("t.student_id = ?", request.user.id);
      }
      if (parsed.data.status) addCondition("t.status = ?", parsed.data.status);
      if (parsed.data.category) addCondition("t.category = ?", parsed.data.category);
      if (parsed.data.priority) addCondition("t.priority = ?", parsed.data.priority);
      if (parsed.data.search) {
        values.push(`%${parsed.data.search}%`);
        conditions.push(`(t.title ILIKE $${values.length} OR t.description ILIKE $${values.length})`);
      }
      const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
      const result = await pool.query(
        `SELECT t.id, t.student_id AS "studentId", u.name AS "studentName",
                t.title, t.description, t.category, t.priority, t.status,
                t.ai_suggestion AS "aiSuggestion",
                t.ai_suggestion_rejected AS "aiSuggestionRejected",
                t.created_at AS "createdAt", t.updated_at AS "updatedAt"
         FROM tickets t JOIN users u ON u.id = t.student_id
         ${where}
         ORDER BY t.created_at DESC
         LIMIT 200`,
        values,
      );
      response.json({
        tickets: result.rows.map((ticket) => ticketForUser(ticket, request.user!.role)),
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/tickets",
  requireAuth,
  requireRole("student"),
  async (request: AuthenticatedRequest, response, next) => {
    const parsed = createTicketSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
    try {
      const result = await pool.query(
        `INSERT INTO tickets (student_id, title, description)
         VALUES ($1, $2, $3)
         RETURNING id, student_id AS "studentId", title, description, category,
                   priority, status, ai_suggestion AS "aiSuggestion",
                   ai_suggestion_rejected AS "aiSuggestionRejected",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [request.user!.id, parsed.data.title, parsed.data.description],
      );
      const ticket = result.rows[0];
      let aiSuggestionError: string | undefined;
      try {
        const aiSuggestion = await suggestTicket(parsed.data.title, parsed.data.description);
        if (aiSuggestion) {
          const updated = await pool.query(
            `UPDATE tickets SET ai_suggestion = $2, updated_at = now()
             WHERE id = $1
             RETURNING ai_suggestion AS "aiSuggestion"`,
            [ticket.id, JSON.stringify(aiSuggestion)],
          );
          ticket.aiSuggestion = updated.rows[0].aiSuggestion;
        } else {
          aiSuggestionError =
            "AI suggestions are not configured. Your ticket was created; staff can add suggestions after AI is configured.";
        }
      } catch (error) {
        console.warn("AI suggestion unavailable for ticket", ticket.id, error);
        aiSuggestionError = "AI suggestions are temporarily unavailable. Your ticket was created.";
      }
      response.status(201).json({
        ticket: ticketForUser(ticket, request.user!.role),
        aiSuggestionError,
      });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/tickets/:id",
  requireAuth,
  validateTicketId,
  async (request: AuthenticatedRequest, response, next) => {
    try {
      const result = await pool.query(
        `SELECT t.id, t.student_id AS "studentId", u.name AS "studentName",
                t.title, t.description, t.category, t.priority, t.status,
                t.ai_suggestion AS "aiSuggestion",
                t.ai_suggestion_rejected AS "aiSuggestionRejected",
                t.created_at AS "createdAt", t.updated_at AS "updatedAt"
         FROM tickets t JOIN users u ON u.id = t.student_id
         WHERE t.id = $1`,
        [request.params.id],
      );
      const ticket = result.rows[0];
      if (!ticket) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      if (request.user?.role === "student" && ticket.studentId !== request.user.id) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      const comments = await pool.query(
        `SELECT c.id, c.body, c.created_at AS "createdAt",
                u.id AS "authorId", u.name AS "authorName", u.role AS "authorRole"
         FROM comments c JOIN users u ON u.id = c.author_id
         WHERE c.ticket_id = $1 ORDER BY c.created_at ASC`,
        [ticket.id],
      );
      response.json({
        ticket: ticketForUser(ticket, request.user!.role),
        comments: comments.rows,
      });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/tickets/:id/status",
  requireAuth,
  validateTicketId,
  requireRole("staff"),
  async (request, response, next) => {
    const parsed = statusSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
    try {
      const result = await pool.query(
        `UPDATE tickets SET status = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, status, updated_at AS "updatedAt"`,
        [request.params.id, parsed.data.status],
      );
      if (!result.rowCount) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      response.json({ ticket: result.rows[0] });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/tickets/:id/assignment",
  requireAuth,
  validateTicketId,
  requireRole("staff"),
  async (request, response, next) => {
    const parsed = z
      .object({
        category: z.enum(categories).nullable().optional(),
        priority: z.enum(priorities).nullable().optional(),
      })
      .refine((value) => value.category !== undefined || value.priority !== undefined)
      .safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
    try {
      const result = await pool.query(
        `UPDATE tickets
         SET category = COALESCE($2, category), priority = COALESCE($3, priority),
             updated_at = now()
         WHERE id = $1
         RETURNING id, category, priority, updated_at AS "updatedAt"`,
        [
          request.params.id,
          parsed.data.category ?? null,
          parsed.data.priority ?? null,
        ],
      );
      if (!result.rowCount) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      response.json({ ticket: result.rows[0] });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/tickets/:id/comments",
  requireAuth,
  validateTicketId,
  requireRole("staff"),
  async (request: AuthenticatedRequest, response, next) => {
    const parsed = commentSchema.safeParse(request.body);
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
    try {
      const result = await pool.query(
        `INSERT INTO comments (ticket_id, author_id, body)
         SELECT t.id, $2, $3 FROM tickets t WHERE t.id = $1
         RETURNING id, ticket_id AS "ticketId", body, created_at AS "createdAt"`,
        [request.params.id, request.user!.id, parsed.data.body],
      );
      if (!result.rowCount) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      response.status(201).json({ comment: result.rows[0] });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/tickets/:id/ai-suggestion",
  requireAuth,
  validateTicketId,
  requireRole("staff"),
  async (request, response, next) => {
    const rejected = z.object({ rejected: z.literal(true) }).safeParse(request.body);
    const edited = suggestionSchema.safeParse(request.body);
    if (!rejected.success && !edited.success) {
      sendValidationError(response, edited.error);
      return;
    }
    try {
      const result = rejected.success
        ? await pool.query(
            `UPDATE tickets SET ai_suggestion = NULL, ai_suggestion_rejected = true,
             updated_at = now() WHERE id = $1 RETURNING id`,
            [request.params.id],
          )
        : await pool.query(
            `UPDATE tickets SET ai_suggestion = $2, ai_suggestion_rejected = false,
             updated_at = now() WHERE id = $1 RETURNING id, ai_suggestion AS "aiSuggestion"`,
            [request.params.id, JSON.stringify(edited.data)],
          );
      if (!result.rowCount) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }
      response.json({
        ticket: rejected.success
          ? { id: result.rows[0].id, aiSuggestion: null, aiSuggestionRejected: true }
          : { ...result.rows[0], aiSuggestionRejected: false },
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/tickets/:id/ai-suggestion/generate",
  requireAuth,
  requireRole("staff"),
  validateTicketId,
  async (request, response, next) => {
    try {
      const ticketResult = await pool.query<{
        id: string;
        title: string;
        description: string;
      }>("SELECT id, title, description FROM tickets WHERE id = $1", [
        request.params.id,
      ]);
      const ticket = ticketResult.rows[0];
      if (!ticket) {
        response.status(404).json({ error: "Ticket not found." });
        return;
      }

      try {
        const aiSuggestion = await suggestTicket(ticket.title, ticket.description);
        if (!aiSuggestion) {
          response.status(503).json({
            error: "AI suggestions are not configured. Set AI_API_KEY in .env and restart the API.",
          });
          return;
        }
        const result = await pool.query(
          `UPDATE tickets
           SET ai_suggestion = $2, ai_suggestion_rejected = false, updated_at = now()
           WHERE id = $1
           RETURNING id, ai_suggestion AS "aiSuggestion",
                     ai_suggestion_rejected AS "aiSuggestionRejected"`,
          [ticket.id, JSON.stringify(aiSuggestion)],
        );
        response.json({ ticket: result.rows[0] });
      } catch (error) {
        console.warn("AI suggestion retry failed for ticket", ticket.id, error);
        response.status(502).json({
          error: "AI suggestions are temporarily unavailable. The ticket was not changed.",
        });
      }
    } catch (error) {
      next(error);
    }
  },
);

app.use((error: unknown, _request: express.Request, response: Response, _next: express.NextFunction) => {
  console.error("Unhandled API error.", error);
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT") {
    response.status(503).json({
      error: "PostgreSQL is not reachable. Start PostgreSQL and check DATABASE_URL.",
    });
    return;
  }
  if (code === "3D000") {
    response.status(503).json({
      error: "The campus_help_desk database does not exist. Create it, then run npm run migrate and npm run seed.",
    });
    return;
  }
  if (code === "28P01") {
    response.status(503).json({
      error: "PostgreSQL rejected the configured credentials. Check DATABASE_URL.",
    });
    return;
  }
  response.status(500).json({ error: "An unexpected server error occurred." });
});

const port = Number(process.env.API_PORT ?? 3001);
app.listen(port, () => {
  console.log(`Campus Help Desk API listening on http://localhost:${port}`);
});
