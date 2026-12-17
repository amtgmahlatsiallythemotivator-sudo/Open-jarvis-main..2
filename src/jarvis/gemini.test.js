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

describe('gemini retries', () => {
  const okStream = (t) => {
    const bytes = new TextEncoder().encode(`data: ${JSON.stringify(textChunk(t))}\n\n`);
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: bytes, done: false })) }) } };
  };
  const httpErr = (status) => ({ ok: false, status, json: async () => ({ error: { message: 'busy' } }) });
  const base = { apiKey: 'k', system: '', history: [{ role: 'user', content: 'hi' }], sleep: async () => {} };

  test('retries a 503 and then succeeds', async () => {
    const calls = [];
    const fetchFn = async (url) => {
      calls.push(url);
      return calls.length < 3 ? httpErr(503) : okStream('ok');
    };
    expect(await askGemini({ ...base, fetchFn })).toBe('ok');
    expect(calls).toHaveLength(3);
    expect(calls.every((u) => u.includes('/gemini-flash-latest:'))).toBe(true);
  });

  test('retries network failures', async () => {
    let n = 0;
    const fetchFn = async () => {
      n += 1;
      if (n === 1) throw new TypeError('Failed to fetch');
      return okStream('back');
    };
    expect(await askGemini({ ...base, fetchFn })).toBe('back');
  });

  test('falls back to the lite model when the main one stays busy', async () => {
    const calls = [];
    const fetchFn = async (url) => {
      calls.push(url);
      return url.includes('flash-lite') ? okStream('from lite') : httpErr(503);
    };
    expect(await askGemini({ ...base, fetchFn })).toBe('from lite');
    expect(calls.filter((u) => u.includes('/gemini-flash-latest:'))).toHaveLength(3);
  });

  test('moves to the lite model straight away on a free-quota 429', async () => {
    const calls = [];
    const fetchFn = async (url) => {
      calls.push(url);
      return url.includes('flash-lite') ? okStream('lite') : httpErr(429);
    };
    expect(await askGemini({ ...base, fetchFn })).toBe('lite');
    expect(calls).toHaveLength(2);
  });

  test('reports the overload, not a 404, if the backup model is missing', async () => {
    const fetchFn = async (url) => (url.includes('flash-lite') ? httpErr(404) : httpErr(503));
    const err = await askGemini({ ...base, fetchFn }).catch((e) => e);
    expect(err.status).toBe(503);
    expect(describeGeminiError(err)).toMatch(/overloaded/);
  });

  test('does not retry a bad key, and a custom model has no backup', async () => {
    let n = 0;
    const fetchFn = async () => {
      n += 1;
      return httpErr(403);
    };
    await askGemini({ ...base, model: 'my-model', fetchFn }).catch(() => {});
    expect(n).toBe(1);
  });
});
