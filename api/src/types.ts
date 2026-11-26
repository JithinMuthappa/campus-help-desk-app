import type { Request } from "express";

export type Role = "student" | "staff";
export type TicketStatus = "Open" | "In-Progress" | "Resolved";
export type TicketPriority = "Low" | "Medium" | "High";
export type TicketCategory =
  | "Facilities"
  | "IT Support"
  | "Housing"
  | "Dining"
  | "Other";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export interface AiSuggestion {
  category: TicketCategory;
  priority: TicketPriority;
  summary: string;
  draftReply: string;
}
