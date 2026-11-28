// ═══════════════════════════════════════════════════════════
// "Check for updates": the one request sent to the AI model
// ═══════════════════════════════════════════════════════════
//
// Server-only. One request per check, counted against the site's daily cap.
// Never throws, never retries (retrying a rate limit only deepens it), and
// never surfaces provider error text: it can carry the request URL, which
// holds the API key.

import { DEFAULT_GEMINI_MODEL } from "@/intelligence/gemini-extraction-provider";
import { capReachedMessage, recordAiFailure, reserveAiRequest } from "@/lib/ai-usage";
import { hostOf, jsonFromAnswer } from "@/lib/cms/update-check";

const TIMEOUT_MS = 45_000;
const MAX_OUTPUT_TOKENS = 4096;

export type UpdateAnswer =
  | { ok: true; data: unknown; groundedHosts: string[] }
  | { ok: false; reason: string };

function failure(status: number, search: boolean, attached = false): string {
  if (status === 400 && attached) return "The AI could not read this file. Try a clearer photo, or crop it to the item about this recruitment.";
  if (status === 429 && search) return "The AI refused the web search (rate limit). On a free plan, web search may not be included for the site’s model. Paste the notice text or upload the PDF instead.";
  if (status === 429) return "AI rate limit reached. Wait a minute and try again.";
  if (status === 404) return "The configured AI model is not available.";
  if (status === 401 || status === 403) return "The AI key was rejected.";
  if (status === 400 && search) return "Web search is not available with the site’s AI model or plan. Paste the notice text or upload the PDF instead.";
  if (status >= 200 && status < 300) return "The AI answer could not be read. Try again, or paste the official page address.";
  return "The AI service is unavailable right now.";
}

interface GeminiBody {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> };
  }>;
}

export async function askForUpdates(opts: {
  prompt: string;
  apiKey: string | undefined;
  /** True: let the model search the web. False: it answers from the page text in the prompt. */
  search: boolean;
  /** A photo or scan for the model to read itself (a newspaper cutting, a scanned notice). Base64. */
  attachment?: { mimeType: string; data: string };
  fetchFn?: typeof fetch;
}): Promise<UpdateAnswer> {
  if (!opts.apiKey) return { ok: false, reason: "AI is not configured on this site." };

  const reserved = await reserveAiRequest("update-check");
  if (!reserved.allowed) return { ok: false, reason: reserved.why ?? capReachedMessage(reserved.cap) };

  // Web search can be allowed on a different model than the one used for reading,
  // so it may be pointed at its own (GEMINI_SEARCH_MODEL).
  const model = (opts.search && process.env.GEMINI_SEARCH_MODEL) || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${opts.apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status = 0;

  try {
    const response = await (opts.fetchFn ?? globalThis.fetch)(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: opts.prompt },
            ...(opts.attachment ? [{ inline_data: { mime_type: opts.attachment.mimeType, data: opts.attachment.data } }] : []),
          ],
        }],
        // A JSON-only response type cannot be combined with the search tool,
        // so with search the JSON is asked for in the prompt and dug out below.
        ...(opts.search
          ? { tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS } }
          : { generationConfig: { responseMimeType: "application/json", maxOutputTokens: MAX_OUTPUT_TOKENS } }),
      }),
      signal: controller.signal,
    });
    status = response.status;
    if (!response.ok) {
      await recordAiFailure("update-check");
      return { ok: false, reason: failure(status, opts.search, Boolean(opts.attachment)) };
    }

    const body = (await response.json()) as GeminiBody;
    const candidate = body.candidates?.[0];
    const answer = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const data = jsonFromAnswer(answer);
    if (data === null) {
      await recordAiFailure("update-check");
      return { ok: false, reason: failure(status, opts.search, Boolean(opts.attachment)) };
    }
    // The search tool reports each page it opened; its title is the site's domain.
    const groundedHosts = [...new Set(
      (candidate?.groundingMetadata?.groundingChunks ?? [])
        .map((chunk) => hostOf(chunk.web?.title) ?? hostOf(chunk.web?.uri))
        .filter((h): h is string => Boolean(h) && !/vertexaisearch|googleusercontent/.test(h!)),
    )];
    return { ok: true, data, groundedHosts };
  } catch {
    await recordAiFailure("update-check");
    return { ok: false, reason: failure(status, opts.search, Boolean(opts.attachment)) };
  } finally {
    clearTimeout(timer);
  }
}
