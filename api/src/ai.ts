import "./config.js";
import { z } from "zod";
import type { AiSuggestion } from "./types.js";
import { categories, priorities } from "./validation.js";

const aiSuggestionSchema = z.object({
  category: z.enum(categories),
  priority: z.enum(priorities),
  summary: z.string().trim().min(1).max(300),
  draftReply: z.string().trim().min(1).max(2000),
});

export async function suggestTicket(
  title: string,
  description: string,
): Promise<AiSuggestion | null> {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      model: process.env.AI_MODEL ?? "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Suggest a support category and priority, a concise summary, and a polite draft reply for campus staff to review. Return only JSON with category (Facilities, IT Support, Housing, Dining, Other), priority (Low, Medium, High), summary, and draftReply. Do not claim an action has been completed. These are suggestions only.",
        },
        { role: "user", content: JSON.stringify({ title, description }) },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`AI provider returned HTTP ${response.status}.`);
  }
  const payload: unknown = await response.json();
  const content = z
    .object({
      choices: z.array(
        z.object({ message: z.object({ content: z.string().nullable() }) }),
      ).min(1),
    })
    .parse(payload).choices[0].message.content;
  if (!content) throw new Error("AI provider returned an empty suggestion.");
  return aiSuggestionSchema.parse(JSON.parse(content));
}
