import { z } from "zod";

export const categories = [
  "Facilities",
  "IT Support",
  "Housing",
  "Dining",
  "Other",
] as const;
export const priorities = ["Low", "Medium", "High"] as const;
export const statuses = ["Open", "In-Progress", "Resolved"] as const;

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export const staffRegisterSchema = registerSchema.extend({
  inviteCode: z.string().trim().min(32).max(256),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  role: z.enum(["student", "staff"]).optional(),
});

export const createTicketSchema = z.object({
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(5000),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1).max(3000),
});

export const statusSchema = z.object({
  status: z.enum(statuses),
});

export const suggestionSchema = z.object({
  category: z.enum(categories),
  priority: z.enum(priorities),
  summary: z.string().trim().min(1).max(300),
  draftReply: z.string().trim().min(1).max(2000),
});
