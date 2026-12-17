// Google Gemini (free tier available: get a key at https://aistudio.google.com/apikey).
// Requests go straight from the browser to Google's Gemini API with the user's own key.

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

export class GeminiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
  }
}

/** Convert our chat history to Gemini's format (assistant -> model). */
export function toGeminiContents(history) {
  return history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
}

/** Pull the text out of one Gemini response chunk. */
export function chunkText(chunk) {
  const parts = chunk?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('');
}

/**
 * Ask Gemini for a reply, streaming text into `onText`.
 * `history` is a list of { role: 'user' | 'assistant', content: string }.
 */
export async function askGemini({ apiKey, model = DEFAULT_GEMINI_MODEL, system, history, onText, signal, fetchFn = fetch }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model || DEFAULT_GEMINI_MODEL,
  )}:streamGenerateContent?alt=sse`;

  let res;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: toGeminiContents(history),
        generationConfig: { maxOutputTokens: 2048 },
      }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new GeminiError('network', 0);
  }

  if (!res.ok) {
    let message = '';
    try {
      message = (await res.json())?.error?.message ?? '';
    } catch {
      // ignore
    }
    throw new GeminiError(message || `HTTP ${res.status}`, res.status);
  }

  let text = '';
  let blocked = false;
  const handleData = (data) => {
    if (!data || data === '[DONE]') return;
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.promptFeedback?.blockReason) blocked = true;
    const t = chunkText(chunk);
    if (t) {
      text += t;
      onText?.(text);
    }
  };

  // Read the server-sent events stream line by line.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith('data:')) handleData(line.slice(5).trim());
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith('data:')) handleData(rest.slice(5).trim());

  if (!text && blocked) return "Sorry, I can't help with that one.";
  return text.trim() || "I'm not sure what to say to that.";
}

export function describeGeminiError(error) {
  const s = error?.status;
  if (s === 0) return "I can't reach Gemini. Check your internet connection.";
  if (s === 400 && /api key/i.test(error.message)) return 'Your Gemini API key was rejected. Check it in settings.';
  if (s === 401 || s === 403) return 'Your Gemini API key was rejected. Check it in settings.';
  if (s === 404) return 'That Gemini model was not found. Check the model name in settings.';
  if (s === 429) return "I've hit Gemini's free usage limit for now. Try again in a little while.";
  if (s) return `Gemini returned an error (${s}).`;
  return 'Something went wrong talking to Gemini.';
}
