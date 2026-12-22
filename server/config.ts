import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ quiet: true });

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  isTest: boolean;
  port: number;
  appUrl: string;
  corsOrigins: string[];
  databaseUrl: string;
  databaseSsl: boolean;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresDays: number;
  cookieSecure: boolean;
  aiProvider: 'none' | 'vultr' | 'openai';
  aiApiUrl: string;
  aiApiKey: string;
  aiModel: string;
  aiTimeoutMs: number;
  matchCacheTtlMinutes: number;
  s3Endpoint: string;
  s3Region: string;
  s3Bucket: string;
  s3AccessKeyId: string;
  s3SecretAccessKey: string;
  s3PublicBaseUrl: string;
  maxUploadBytes: number;
  uploadDir: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  autoSeed: boolean;
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === '') return fallback;
  return val.toLowerCase() === 'true' || val === '1';
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test' || Boolean(process.env.VITEST);

  const rawAiProvider = (process.env.AI_PROVIDER || 'none').toLowerCase();
  const aiProvider: 'none' | 'vultr' | 'openai' =
    rawAiProvider === 'vultr' || rawAiProvider === 'openai' ? rawAiProvider : 'none';

  // PLACEHOLDER: Set strong JWT_ACCESS_SECRET and JWT_REFRESH_SECRET in .env before production deployment
  const DEFAULT_ACCESS_SECRET = 'dev-insecure-access-secret-change-in-production';
  const DEFAULT_REFRESH_SECRET = 'dev-insecure-refresh-secret-change-in-production';
  const jwtAccessSecret = process.env.JWT_ACCESS_SECRET || DEFAULT_ACCESS_SECRET;
  const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || DEFAULT_REFRESH_SECRET;

  if (
    isProduction &&
    !isTest &&
    (jwtAccessSecret === DEFAULT_ACCESS_SECRET ||
      jwtRefreshSecret === DEFAULT_REFRESH_SECRET ||
      jwtAccessSecret.startsWith('dev-insecure-') ||
      jwtRefreshSecret.startsWith('dev-insecure-') ||
      jwtAccessSecret.length < 16 ||
      jwtRefreshSecret.length < 16)
  ) {
    throw new Error(
      'FATAL: Production environment requires strong, non-default JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (at least 16 chars).',
    );
  }

  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '5');
  const corsRaw = process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3001';

  return {
    nodeEnv,
    isProduction,
    isTest,
    port: Number(process.env.PORT || '3001'),
    appUrl: process.env.APP_URL || 'http://localhost:5173',
    corsOrigins: corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    databaseUrl: process.env.DATABASE_URL || (isTest ? 'pglite://memory' : 'pglite://./data/pgdata'),
    databaseSsl: parseBool(process.env.DATABASE_SSL, false),
    jwtAccessSecret,
    jwtRefreshSecret,
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || '7'),
    cookieSecure: parseBool(process.env.COOKIE_SECURE, isProduction),
    aiProvider,
    // PLACEHOLDER: Configure AI_API_URL & AI_API_KEY for Vultr Serverless Inference or OpenAI
    aiApiUrl: process.env.AI_API_URL || 'https://api.vultrinference.com/v1',
    aiApiKey: process.env.AI_API_KEY || '',
    aiModel: process.env.AI_MODEL || 'llama-3.3-70b-instruct-fp8',
    aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || '8000'),
    matchCacheTtlMinutes: Number(process.env.MATCH_CACHE_TTL_MINUTES || '60'),
    // PLACEHOLDER: Configure Vultr Object Storage (S3) credentials to disable local ./uploads disk fallback
    s3Endpoint: process.env.S3_ENDPOINT || '',
    s3Region: process.env.S3_REGION || 'ewr1',
    s3Bucket: process.env.S3_BUCKET || 'skillhive-uploads',
    s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    s3PublicBaseUrl: process.env.S3_PUBLIC_BASE_URL || '',
    maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
    uploadDir: path.resolve(process.cwd(), 'uploads'),
    // PLACEHOLDER: Configure SMTP_* environment variables for real password-reset and notification emails
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || '587'),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || 'SkillHive <no-reply@skillhive.local>',
    autoSeed: parseBool(process.env.AUTO_SEED, true),
  };
}

export const config = loadConfig();
