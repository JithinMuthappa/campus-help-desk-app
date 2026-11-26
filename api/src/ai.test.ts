import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestTicket } from "./ai.js";

afterEach(() => {
  delete process.env.AI_API_KEY;
  vi.unstubAllGlobals();
});

describe("suggestTicket", () => {
  it("does not call an AI provider when no key is configured", async () => {
    delete process.env.AI_API_KEY;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      suggestTicket("Broken campus Wi-Fi", "Wi-Fi is unavailable in the library."),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports provider errors so the ticket route can handle them non-fatally", async () => {
    process.env.AI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    await expect(
      suggestTicket("Broken campus Wi-Fi", "Wi-Fi is unavailable in the library."),
    ).rejects.toThrow("AI provider returned HTTP 503.");
  });
});
