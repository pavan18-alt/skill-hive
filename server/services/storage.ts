import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from '../config.js';

export interface StoredFileResult {
  storageKey: string;
  publicUrl: string;
  driver: 's3' | 'local-fallback';
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function isAllowedUploadMime(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.has(mimeType);
}

function isS3Configured(): boolean {
  return Boolean(
    config.s3Endpoint &&
      config.s3Bucket &&
      config.s3AccessKeyId &&
      config.s3SecretAccessKey,
  );
}

let s3Client: S3Client | null = null;
function getS3Client(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: config.s3Region || 'ewr1',
      endpoint: config.s3Endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.s3AccessKeyId,
        secretAccessKey: config.s3SecretAccessKey,
      },
    });
  }
  return s3Client;
}

export async function storeUploadedFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<StoredFileResult> {
  const safeBase = path
    .basename(params.originalName)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  const objectKey = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeBase}`;

  if (isS3Configured()) {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: config.s3Bucket,
        Key: objectKey,
        Body: params.buffer,
        ContentType: params.mimeType,
        ACL: 'public-read',
      }),
    );

    const base =
      config.s3PublicBaseUrl ||
      `${config.s3Endpoint.replace(/\/+$/, '')}/${config.s3Bucket}`;
    return {
      storageKey: objectKey,
      publicUrl: `${base.replace(/\/+$/, '')}/${objectKey}`,
      driver: 's3',
    };
  }

  // PLACEHOLDER: Local disk fallback in ./uploads when Vultr Object Storage (S3_*) env vars are unset
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const targetPath = path.join(config.uploadDir, objectKey);
  fs.writeFileSync(targetPath, params.buffer);

  return {
    storageKey: objectKey,
    publicUrl: `/uploads/${objectKey}`,
    driver: 'local-fallback',
  };
}
