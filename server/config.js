import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().optional().transform(v => v || undefined),
  DB_SCHEMA: z.string().regex(/^[a-z_][a-z0-9_]*$/).default('dhanya'), // DHANYA lives in its own schema so it never mixes with other apps in a shared database
  PGLITE_DIR: z.string().default('./data/pgdata'), // 'memory' for tests
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  ADMIN_EMAIL: z.string().email().optional().or(z.literal('').transform(() => undefined)),
  ADMIN_PASSWORD: z.string().min(8).optional().or(z.literal('').transform(() => undefined)),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  GOOGLE_MAPS_API_KEY: z.string().optional().transform(v => v || undefined), // browser Embed API key (restrict by referrer)
  GOOGLE_CLIENT_ID: z.string().optional().transform(v => v || undefined), // OAuth 2.0 Web client ID for "Sign in with Google"; the button is hidden until set
  // Order confirmation emails (with the invoice attached). Off until SMTP_USER and SMTP_PASS are set. For Gmail: the address and a 16-letter App password.
  SMTP_HOST: z.string().optional().transform(v => v || 'smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().optional().transform(v => v || 465),
  SMTP_USER: z.string().optional().transform(v => v?.trim() || undefined),
  SMTP_PASS: z.string().optional().transform(v => v?.trim() || undefined),
  MAIL_FROM: z.string().optional().transform(v => v?.trim() || undefined), // sender address if it differs from SMTP_USER
  ORDER_MAIL_COPY: z.string().optional().transform(v => v?.trim() || undefined), // where the shop's copy goes (default: SMTP_USER)
  RESERVATION_MINUTES: z.coerce.number().default(30),
});

export function loadConfig(env = process.env) {
  const cfg = schema.parse(env);
  if (cfg.NODE_ENV === 'production') {
    if (cfg.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
    if (!cfg.DATABASE_URL) throw new Error('DATABASE_URL is required in production');
  }
  return cfg;
}
