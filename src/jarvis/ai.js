// Loaded on first use so the offline skills start fast.
let sdk;
const loadSdk = async () => {
  sdk ??= (await import('@anthropic-ai/sdk')).default;
  return sdk;
};

export const MODEL = 'claude-opus-5-5';

export const SYSTEM_PROMPT =
  'You are Jarvis, a friendly, witty personal assistant inspired by classic sci-fi AI butlers. ' +
  'Your replies are usually read aloud, so keep them short and conversational: one to three ' +
  'sentences unless the user asks for detail. Avoid markdown, tables and code blocks unless the ' +
  'user explicitly asks for code. Use plain words for symbols when speaking numbers or units.';

/**
 * Ask Claude for a reply. `history` is a list of { role: 'user' | 'assistant', content: string }.
 * `onText` receives the reply as it streams in.
 *
 * The key is supplied by the user and kept in their own browser (localStorage); requests go
 * straight from the browser to the Anthropic API.
 */
export async function askClaude({ apiKey, history, onText, signal }) {
  const Anthropic = await loadSdk();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: 4096,
      output_config: { effort: 'low' },
      // If a safety check declines the request, the API retries it on a suitable fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: history,
    },
    { signal },
  );

  let text = '';
  stream.on('text', (delta) => {
    text += delta;
    onText?.(text);
  });

  const message = await stream.finalMessage();
  if (message.stop_reason === 'refusal') {
    return "Sorry, I can't help with that one.";
  }
  return text.trim() || "I'm not sure what to say to that.";
}

export function describeError(error) {
  const Anthropic = sdk;
  if (!Anthropic) return 'Something went wrong loading the AI module.';
  if (error instanceof Anthropic.AuthenticationError) {
    return 'Your Claude API key was rejected. Check it in settings.';
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "I'm being rate limited. Give me a moment and try again.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "I can't reach the AI service. Check your internet connection.";
  }
  if (error instanceof Anthropic.APIError && error.status) {
    return `The AI service returned an error (${error.status}).`;
  }
  return 'Something went wrong talking to the AI service.';
}
