import { HttpError } from '@/lib/auth';

const encoder = new TextEncoder();

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodePath(value: string): string {
  return value.split('/').map(awsEncode).join('/');
}

async function hmac(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  // Copy typed-array input into a definite ArrayBuffer. Newer TypeScript DOM
  // typings distinguish ArrayBuffer from ArrayBufferLike (which includes
  // SharedArrayBuffer), while Web Crypto requires a BufferSource backed by
  // ArrayBuffer.
  let rawKey: ArrayBuffer;
  if (key instanceof Uint8Array) {
    rawKey = new ArrayBuffer(key.byteLength);
    new Uint8Array(rawKey).set(key);
  } else {
    rawKey = key;
  }

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(value));
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function neonStorageConfig() {
  const endpoint = process.env.NEON_STORAGE_ENDPOINT?.replace(/\/$/, '');
  const bucket = process.env.NEON_STORAGE_BUCKET;
  const accessKey = process.env.NEON_STORAGE_ACCESS_KEY_ID;
  const secretKey = process.env.NEON_STORAGE_SECRET_ACCESS_KEY;
  const region = process.env.NEON_STORAGE_REGION;

  if (!endpoint || !bucket || !accessKey || !secretKey || !region) {
    throw new HttpError(
      503,
      'Neon Object Storage is not configured yet. Add the storage endpoint, bucket, region and credentials to the server environment.',
      'storage_not_configured',
    );
  }

  return { endpoint, bucket, accessKey, secretKey, region };
}

/** Creates a short-lived browser PUT URL. The bucket should be public_read for storefront media. */
export async function createNeonUploadUrl(key: string) {
  const { endpoint, bucket, accessKey, secretKey, region } = neonStorageConfig();
  const url = new URL(`${endpoint}/${awsEncode(bucket)}/${encodePath(key)}`);
  const host = url.host;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${region}/s3/aws4_request`;
  const params: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKey}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', '600'],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const canonicalQuery = params
    .map(([name, value]) => [awsEncode(name), awsEncode(value)] as const)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');
  const canonicalRequest = [
    'PUT',
    url.pathname,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    hex(await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest))),
  ].join('\n');

  const kDate = await hmac(encoder.encode(`AWS4${secretKey}`), date);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, 's3');
  const kSigning = await hmac(kService, 'aws4_request');
  const signature = hex(await hmac(kSigning, stringToSign));
  const uploadUrl = `${url.origin}${url.pathname}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  const publicUrl = `${url.origin}${url.pathname}`;
  return { uploadUrl, publicUrl };
}
