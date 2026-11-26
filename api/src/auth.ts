import "./config.js";
import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { AuthenticatedRequest, AuthUser, Role } from "./types.js";

const jwtSecret = process.env.JWT_SECRET ?? "";
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be set to at least 32 characters.");
}

export function createToken(user: AuthUser): string {
  return jwt.sign(user, jwtSecret, { expiresIn: "12h" });
}

export function requireAuth(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): void {
  const authorization = request.header("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const payload = jwt.verify(authorization.slice(7), jwtSecret);
    const user = z
      .object({
        id: z.string(),
        email: z.string().email(),
        name: z.string(),
        role: z.enum(["student", "staff"]),
      })
      .safeParse(payload);
    if (!user.success) {
      response.status(401).json({ error: "Invalid or expired session." });
      return;
    }
    request.user = user.data satisfies AuthUser;
    next();
  } catch {
    response.status(401).json({ error: "Invalid or expired session." });
  }
}

export function requireRole(...roles: Role[]) {
  return (
    request: AuthenticatedRequest,
    response: Response,
    next: NextFunction,
  ): void => {
    if (!request.user || !roles.includes(request.user.role)) {
      response.status(403).json({ error: "You do not have permission to do that." });
      return;
    }
    next();
  };
}
