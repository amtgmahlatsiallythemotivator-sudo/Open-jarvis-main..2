import { describe, expect, test } from 'vitest';
import { askGemini, chunkText, describeGeminiError, GeminiError, toGeminiContents } from './gemini';

const sse = (chunks) => {
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');
  const bytes = new TextEncoder().encode(body);
  // Split into two reads to exercise the line buffering.
  const parts = [bytes.slice(0, 20), bytes.slice(20)];
  return {
    ok: true,
    status: 200,
    body: { getReader: () => ({ read: async () => (parts.length ? { value: parts.shift(), done: false } : { done: true }) }) },
  };
};
const textChunk = (t) => ({ candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] });

describe('gemini', () => {
  test('maps roles', () => {
    expect(toGeminiContents([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }])).toEqual([
      { role: 'user', parts: [{ text: 'hi' }] },
      { role: 'model', parts: [{ text: 'yo' }] },
    ]);
  });

  test('ignores thought parts', () => {
    expect(chunkText({ candidates: [{ content: { parts: [{ text: 'x', thought: true }, { text: 'answer' }] } }] })).toBe('answer');
  });

  test('streams text and sends the key in a header', async () => {
    let seen;
    const fetchFn = async (url, init) => {
      seen = { url, init };
      return sse([textChunk('Hello '), textChunk('there.')]);
    };
    const updates = [];
    const out = await askGemini({
      apiKey: 'AIza-test',
      system: 'sys',
      history: [{ role: 'user', content: 'hi' }],
      onText: (t) => updates.push(t),
      fetchFn,
    });
    expect(out).toBe('Hello there.');
    expect(updates).toEqual(['Hello ', 'Hello there.']);
    expect(seen.url).toContain('models/gemini-flash-latest:streamGenerateContent?alt=sse');
    expect(seen.init.headers['x-goog-api-key']).toBe('AIza-test');
    expect(seen.url).not.toContain('AIza-test');
    const body = JSON.parse(seen.init.body);
    expect(body.systemInstruction.parts[0].text).toBe('sys');
  });

  test('throws GeminiError with status on HTTP errors', async () => {
    const fetchFn = async () =>
      new Response(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }), { status: 400 });
    const err = await askGemini({ apiKey: 'bad', system: '', history: [{ role: 'user', content: 'hi' }], fetchFn }).catch((e) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect(describeGeminiError(err)).toMatch(/key was rejected/);
    expect(describeGeminiError(new GeminiError('quota', 429))).toMatch(/free usage limit/);
  });
});
