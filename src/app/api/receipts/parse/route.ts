import { NextRequest, NextResponse } from 'next/server';
import {
  parseReceiptImage,
  ReceiptParseError,
  type ProviderAttempt,
} from '@/lib/ai/router';
import { getConfiguredProviders } from '@/lib/ai/providers';
import { summarizeProviderFailures } from '@/lib/ai/provider-diagnostics';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/** A problem with the request itself. Its message is fixed text, safe to return. */
class InvalidRequestError extends Error {}

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();
  try {
    if (process.env.NODE_ENV === 'production') {
      const ready = getConfiguredProviders().some(
        (provider) => provider.supportsImageInput && provider.imageModels.length > 0,
      );
      if (!ready) {
        return NextResponse.json(
          { error: 'Live receipt extraction is unavailable. The service administrator must configure an image-capable provider before uploads can be processed.' },
          { status: 503 },
        );
      }
    }
    const { image, forceLive } = await readReceiptImage(request);
    if (!ALLOWED_IMAGE_TYPES.has(image.mimeType)) {
      return NextResponse.json(
        { error: 'Use a JPG, PNG, or WebP receipt image.' },
        { status: 415 },
      );
    }

    const maxBytes =
      Math.max(1, Number(process.env.MAX_RECEIPT_IMAGE_MB ?? 5)) * 1024 * 1024;
    if (image.byteLength > maxBytes) {
      return NextResponse.json(
        {
          error: `Receipt image exceeds the ${process.env.MAX_RECEIPT_IMAGE_MB ?? 5} MB limit.`,
        },
        { status: 413 },
      );
    }

    const result = await parseReceiptImage(
      {
        base64Image: image.base64Image,
        mimeType: image.mimeType,
      },
      { forceLive },
    );

    if (result.provider_used === 'safe-fallback') {
      logAllProvidersFailed(requestId, result.attempts);
    } else if (process.env.NODE_ENV === 'production' && result.fallback_used) {
      // Runtime-only diagnostics: never log image bytes, receipt fields, or
      // upstream error text, which can contain sensitive customer data.
      console.warn(
        '[receipt-ai] provider fallback',
        JSON.stringify(summarizeProviderFailures(result.attempts)),
      );
    }

    const responseBody: Record<string, unknown> = {
      receipt: result.receipt,
      cached: result.cached,
    };
    if (process.env.NODE_ENV === 'production' || process.env.RETURN_PROVIDER_METADATA !== 'false') {
      Object.assign(responseBody, {
        provider_used: result.provider_used,
        model_used: result.model_used,
        fallback_used: result.fallback_used,
        degraded_mode: result.degraded_mode,
      });
    }

    return NextResponse.json(responseBody);
  } catch (error) {
    if (error instanceof InvalidRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof ReceiptParseError) {
      logAllProvidersFailed(requestId, error.attempts);
      return NextResponse.json(
        {
          error: process.env.NODE_ENV === 'production'
            ? 'Live receipt extraction is temporarily unavailable. Please try again later or contact the service administrator.'
            : error.message,
          parse_status: 'review_required',
          request_id: requestId,
        },
        { status: process.env.NODE_ENV === 'production' ? 503 : 422 },
      );
    }

    // The message and stack can quote receipt data, so log only the error type.
    console.error(
      '[receipt-ai] unexpected error',
      JSON.stringify({
        request_id: requestId,
        error: error instanceof Error ? error.name : 'unknown',
      }),
    );
    return NextResponse.json(
      {
        error: 'Something went wrong while processing the receipt. Please try again.',
        request_id: requestId,
      },
      { status: 500 },
    );
  }
}

function logAllProvidersFailed(requestId: string, attempts: ProviderAttempt[]) {
  console.error(
    '[receipt-ai] all providers failed',
    JSON.stringify({
      request_id: requestId,
      attempts: summarizeProviderFailures(attempts),
    }),
  );
}

async function readReceiptImage(request: NextRequest) {
  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData().catch((error: unknown) => {
      if (error instanceof TypeError) {
        throw new InvalidRequestError('Request body must be valid form data.');
      }
      throw error;
    });
    const forceLive = formData.get('force_live') === 'true';
    const file = formData.get('file');
    if (
      !file ||
      typeof file === 'string' ||
      typeof file.arrayBuffer !== 'function'
    ) {
      throw new InvalidRequestError('Receipt image file is required.');
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    return {
      image: {
        base64Image: bytes.toString('base64'),
        mimeType: file.type,
        byteLength: bytes.byteLength,
      },
      forceLive,
    };
  }

  const body = (await request.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) {
      throw new InvalidRequestError('Request body must be valid JSON.');
    }
    throw error;
  })) as { image?: unknown; mimeType?: unknown; force_live?: unknown } | null;
  if (
    !body ||
    typeof body.image !== 'string' ||
    typeof body.mimeType !== 'string' ||
    !body.image ||
    !body.mimeType
  ) {
    throw new InvalidRequestError('Image and mimeType are required.');
  }

  const bytes = Buffer.from(body.image, 'base64');
  return {
    image: {
      base64Image: body.image,
      mimeType: body.mimeType,
      byteLength: bytes.byteLength,
    },
    forceLive: body.force_live === true,
  };
}
