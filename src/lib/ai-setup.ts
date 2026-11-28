// ═══════════════════════════════════════════════════════════
// The AI set-up, as the owner may check it (C4, owner decision 28 Nov 2026)
// ═══════════════════════════════════════════════════════════
//
// Server only. Which model the site sends its AI requests to, and which key it uses, said the way Google AI Studio
// shows a key: its last four characters (and its length). The key itself never leaves the server, and nothing here
// sends a request. Shown only to a publisher (the owner), to compare with AI Studio's API keys page.

import { DEFAULT_GEMINI_MODEL } from "@/intelligence/gemini-extraction-provider";

export interface AiSetup {
  /** GEMINI_MODEL as configured; null when it is not set. */
  model: string | null;
  /** The model requests actually go to (the configured one, or the code's fallback). */
  modelUsed: string;
  /** GEMINI_SEARCH_MODEL (update checks with search), when set. */
  searchModel: string | null;
  keySet: boolean;
  /** The key's last four characters, as AI Studio shows them; null when unset or too short to show safely. */
  keyEnds: string | null;
  keyLength: number;
}

export function aiSetup(env: Record<string, string | undefined> = process.env): AiSetup {
  const key = env.GEMINI_API_KEY ?? "";
  return {
    model: env.GEMINI_MODEL || null,
    modelUsed: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    searchModel: env.GEMINI_SEARCH_MODEL || null,
    keySet: key.length > 0,
    keyEnds: key.length >= 20 ? key.slice(-4) : null,
    keyLength: key.length,
  };
}
