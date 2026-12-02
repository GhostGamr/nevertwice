import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { gemini } from '../server/llm';

test('Gemini sends role model and JSON schema and records actual usage before parsing', async () => {
  const originalFetch = globalThis.fetch;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.GEMINI_SPECIALIST_MODEL;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_SPECIALIST_MODEL = 'test-model';
  let observed: unknown;
  try {
    globalThis.fetch = async (input, init) => {
      assert.match(String(input), /models\/test-model:generateContent/);
      const request = JSON.parse(String(init?.body));
      assert.equal(request.generationConfig.responseMimeType, 'application/json');
      assert.equal(request.generationConfig.responseJsonSchema.properties.ok.type, 'boolean');
      assert.match(JSON.stringify(request.systemInstruction), /untrusted evidence/);
      return Response.json({
        modelVersion: 'test-model-version',
        candidates: [
          { content: { parts: [{ text: '{"ok":true}' }], role: 'model' }, finishReason: 'STOP' },
        ],
        usageMetadata: {
          promptTokenCount: 9,
          candidatesTokenCount: 4,
          thoughtsTokenCount: 2,
          totalTokenCount: 15,
        },
      });
    };
    const value = await gemini.ask(
      'SPECIALIST',
      z.object({ ok: z.boolean() }),
      'Classify',
      { subject: 'ticket' },
      async (usage) => {
        observed = usage;
      },
    );
    assert.deepEqual(value, { ok: true });
    assert.deepEqual(observed, { model: 'test-model-version', input: 9, output: 4, total: 15 });

    globalThis.fetch = async () =>
      Response.json({
        candidates: [
          {
            content: { parts: [{ text: '{"ok":"invalid"}' }], role: 'model' },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 1, totalTokenCount: 3 },
      });
    await assert.rejects(
      gemini.ask('SPECIALIST', z.object({ ok: z.boolean() }), 'Classify', {}, async (usage) => {
        observed = usage;
      }),
      /incomplete or invalid/,
    );
    assert.deepEqual(observed, { model: 'test-model', input: 2, output: 1, total: 3 });
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.GEMINI_SPECIALIST_MODEL;
    else process.env.GEMINI_SPECIALIST_MODEL = oldModel;
  }
});
