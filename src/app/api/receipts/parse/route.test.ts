import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('@/lib/ai/providers');
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('POST /api/receipts/parse', () => {
  it('returns a mock structured result without saving it', async () => {
    vi.stubEnv('MOCK_AI_MODE', 'true');
    const { POST } = await import('./route');
    const request = new NextRequest('http://localhost/api/receipts/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: Buffer.from('mock image').toString('base64'),
        mimeType: 'image/jpeg',
      }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(200);
    expect(body.provider_used).toBe('mock');
    expect(body.model_used).toBe('deterministic-fixture');
    expect(body.fallback_used).toBe(false);
    expect(body.degraded_mode).toBe(false);
    expect(body.receipt.shop_name).toContain('Portfolio Cafe');
    expect(body.receipt.id).toBeUndefined();
    expect(body.attempts).toBeUndefined();
  });

  it('forces a real provider call and skips the fixture/cache for a live sample request', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('MOCK_AI_MODE', 'true');
    vi.stubEnv('ENABLE_AI_PARSE_CACHE', 'true');
    vi.stubEnv('AI_MAX_RETRIES', '0');
    vi.stubEnv('EXTERNAL_AI_API_KEY', 'test-only-key');
    vi.stubEnv('EXTERNAL_AI_BASE_URL', 'https://provider.invalid');
    vi.stubEnv('EXTERNAL_AI_MODEL', 'test-model');
    vi.stubEnv('GROQ_API_KEY', '');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          shop_name: 'Synthetic Sample Cafe',
          date: '2025-06-13',
          items: [{ name: 'Coffee', quantity: 1, unit_price: 85, total_price: 85 }],
          subtotal: 85,
          total_amount: 85,
          tax_id: null,
          category: 'food',
          currency: 'THB',
          confidence: 0.9,
          notes: '',
        }) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ));
    const { POST } = await import('./route');
    const request = new NextRequest('http://localhost/api/receipts/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: Buffer.from('synthetic png').toString('base64'),
        mimeType: 'image/png',
        force_live: true,
      }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status, JSON.stringify(body)).toBe(200);
    expect(body.provider_used).toBe('external');
    expect(body.model_used).toBe('test-model');
    expect(body.cached).toBe(false);
    expect(body.receipt.shop_name).toBe('Synthetic Sample Cafe');
    expect(fetchMock).toHaveBeenCalledOnce();
    const providerRequest = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(providerRequest.messages[0].content[1].image_url.url).toMatch(/^data:image\/png;base64,/);
  });

  it('does not substitute mock or safe-fallback output when forced live inference fails', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('MOCK_AI_MODE', 'true');
    vi.stubEnv('ENABLE_AI_PARSE_CACHE', 'true');
    vi.stubEnv('AI_MAX_RETRIES', '0');
    vi.stubEnv('EXTERNAL_AI_API_KEY', 'test-only-key');
    vi.stubEnv('EXTERNAL_AI_BASE_URL', 'https://provider.invalid');
    vi.stubEnv('EXTERNAL_AI_MODEL', 'test-model');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 502 }));
    const { POST } = await import('./route');
    const request = new NextRequest('http://localhost/api/receipts/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image: Buffer.from('synthetic png').toString('base64'),
        mimeType: 'image/png',
        force_live: true,
      }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.error).toMatch(/no configured inference route returned a valid receipt/i);
    expect(body.receipt).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/Portfolio Cafe|deterministic-fixture|safe-fallback/i);
  });

  it('fails closed in production without an image provider and never emits a receipt', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('MOCK_AI_MODE', 'true');
    vi.stubEnv('ENABLE_SAFE_FALLBACK', 'true');
    vi.stubEnv('EXTERNAL_AI_API_KEY', '');
    vi.stubEnv('EXTERNAL_AI_BASE_URL', '');
    vi.stubEnv('EXTERNAL_AI_MODEL', '');
    const { POST } = await import('./route');
    const request = new NextRequest('http://localhost/api/receipts/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: Buffer.from('not sensitive').toString('base64'), mimeType: 'image/jpeg' }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/configure an image-capable provider/i);
    expect(body.receipt).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/Portfolio Cafe|safe-fallback|deterministic-fixture/i);
  });

  it('returns 503 without synthetic or fallback output when live inference fails', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('MOCK_AI_MODE', 'true');
    vi.stubEnv('ENABLE_SAFE_FALLBACK', 'true');
    vi.stubEnv('ENABLE_AI_PARSE_CACHE', 'false');
    vi.stubEnv('AI_MAX_RETRIES', '0');
    vi.stubEnv('EXTERNAL_AI_API_KEY', 'test-only-key');
    vi.stubEnv('EXTERNAL_AI_BASE_URL', 'https://provider.invalid');
    vi.stubEnv('EXTERNAL_AI_MODEL', 'test-model');
    vi.stubEnv('RETURN_PROVIDER_METADATA', 'false');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 502 }));
    const { POST } = await import('./route');
    const request = new NextRequest('http://localhost/api/receipts/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: Buffer.from('test').toString('base64'), mimeType: 'image/jpeg' }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/temporarily unavailable/i);
    expect(body.receipt).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/Portfolio Cafe|safe-fallback|deterministic-fixture/i);
  });

  describe('failure logging and responses', () => {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const SECRET = 'Synthetic Private Shop 1234.50';

    const jsonRequest = (body: string) =>
      new NextRequest('http://localhost/api/receipts/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    const imageRequest = () =>
      jsonRequest(JSON.stringify({ image: Buffer.from(SECRET).toString('base64'), mimeType: 'image/png' }));

    function spyOnConsole() {
      const spies = (['error', 'warn', 'log', 'info'] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(() => undefined),
      );
      return {
        error: spies[0]!,
        all: () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls)),
      };
    }

    function stubProvider(nodeEnv: string) {
      vi.stubEnv('NODE_ENV', nodeEnv);
      vi.stubEnv('MOCK_AI_MODE', 'false');
      vi.stubEnv('ENABLE_AI_PARSE_CACHE', 'false');
      vi.stubEnv('AI_MAX_RETRIES', '0');
      vi.stubEnv('EXTERNAL_AI_API_KEY', 'test-only-key');
      vi.stubEnv('EXTERNAL_AI_BASE_URL', 'https://provider.invalid');
      vi.stubEnv('EXTERNAL_AI_MODEL', 'test-model');
      vi.stubEnv('EXTERNAL_AI_FALLBACK_MODEL', 'test-fallback');
      vi.stubEnv('EXTERNAL_AI_JSON_REPAIR_MODEL', 'test-repair');
      vi.stubEnv('GROQ_API_KEY', '');
    }

    it('logs a request id and safe attempt codes when every provider fails', async () => {
      stubProvider('production');
      const logs = spyOnConsole();
      vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response(SECRET, { status: 429 }))
        .mockResolvedValueOnce(new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ shop_name: SECRET }) } }],
        }), { status: 200 }))
        .mockRejectedValueOnce(Object.assign(new Error(SECRET), { name: 'TimeoutError' }));
      const { POST } = await import('./route');

      const response = await POST(imageRequest());
      const body = await response.json();

      expect(response.status).toBe(503);
      expect(body.request_id).toMatch(UUID);
      expect(logs.error).toHaveBeenCalledOnce();
      const [label, payload] = logs.error.mock.calls[0]!;
      expect(label).toBe('[receipt-ai] all providers failed');
      expect(JSON.parse(String(payload))).toEqual({
        request_id: body.request_id,
        attempts: [
          { provider: 'external', model: 'test-model', task: 'image', outcome: 'failed', reason: 'http_429' },
          { provider: 'external', model: 'test-fallback', task: 'image', outcome: 'invalid', reason: 'invalid_schema' },
          { provider: 'external', model: 'test-repair', task: 'json_repair', outcome: 'failed', reason: 'timeout' },
        ],
      });
      expect(logs.all()).not.toContain('Synthetic Private Shop');
      expect(logs.all()).not.toContain(Buffer.from(SECRET).toString('base64'));
      expect(logs.all()).not.toContain('test-only-key');
    });

    it('also logs when local development falls back to an empty review form', async () => {
      stubProvider('test');
      const logs = spyOnConsole();
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(SECRET, { status: 502 }));
      const { POST } = await import('./route');

      const response = await POST(imageRequest());

      expect(response.status).toBe(200);
      expect((await response.json()).provider_used).toBe('safe-fallback');
      expect(logs.error).toHaveBeenCalledOnce();
      expect(logs.all()).toContain('http_502');
      expect(logs.all()).not.toContain('Synthetic Private Shop');
    });

    it('returns a generic 500 for an unexpected error and logs no message', async () => {
      const logs = spyOnConsole();
      vi.stubEnv('MOCK_AI_MODE', 'false');
      vi.doMock('@/lib/ai/providers', () => ({
        getConfiguredProviders: () => {
          throw new RangeError(SECRET);
        },
      }));
      const { POST } = await import('./route');

      const response = await POST(imageRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body).toEqual({
        error: 'Something went wrong while processing the receipt. Please try again.',
        request_id: expect.stringMatching(UUID),
      });
      expect(logs.error).toHaveBeenCalledExactlyOnceWith(
        '[receipt-ai] unexpected error',
        JSON.stringify({ request_id: body.request_id, error: 'RangeError' }),
      );
      expect(logs.all()).not.toContain('Synthetic Private Shop');
    });

    it.each([
      ['malformed JSON', `{"image": "${SECRET}`, 'Request body must be valid JSON.'],
      ['a null body', 'null', 'Image and mimeType are required.'],
      ['a missing image', '{"mimeType":"image/png"}', 'Image and mimeType are required.'],
      ['a non-text image', '{"image":5,"mimeType":"image/png"}', 'Image and mimeType are required.'],
    ])('keeps 400 with a fixed message for %s', async (_name, requestBody, message) => {
      const logs = spyOnConsole();
      const { POST } = await import('./route');

      const response = await POST(jsonRequest(requestBody));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: message });
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('keeps 400 with a fixed message for unusable form data', async () => {
      const { POST } = await import('./route');
      const noFile = new NextRequest('http://localhost/api/receipts/parse', {
        method: 'POST',
        body: new FormData(),
      });
      const malformed = new NextRequest('http://localhost/api/receipts/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/form-data; boundary=x' },
        body: SECRET,
      });

      const missing = await POST(noFile);
      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: 'Receipt image file is required.' });
      const unreadable = await POST(malformed);
      expect(unreadable.status).toBe(400);
      expect(await unreadable.json()).toEqual({ error: 'Request body must be valid form data.' });
    });
  });
});
