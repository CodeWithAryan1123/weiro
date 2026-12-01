import { createHmac } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';

export class SharedRequestLimits {
  constructor(scope) { this.scope = scope; }
  init(options) { this.windowMs = options.windowMs; }
  bucket(key) { return this.scope + ':' + createHmac('sha256', env.accessSecret).update(key).digest('hex'); }
  async increment(key) {
    const [row] = await prisma.$queryRaw`
      INSERT INTO "RequestLimit" (bucket, hits, "expiresAt")
      VALUES (${this.bucket(key)}, 1, now() + ${this.windowMs} * interval '1 millisecond')
      ON CONFLICT (bucket) DO UPDATE SET
        hits = CASE WHEN "RequestLimit"."expiresAt" <= now() THEN 1 ELSE "RequestLimit".hits + 1 END,
        "expiresAt" = CASE WHEN "RequestLimit"."expiresAt" <= now() THEN excluded."expiresAt" ELSE "RequestLimit"."expiresAt" END
      RETURNING hits AS "totalHits", "expiresAt" AS "resetTime"`;
    return row;
  }
  async decrement(key) {
    await prisma.$executeRaw`UPDATE "RequestLimit" SET hits = greatest(0, hits - 1) WHERE bucket = ${this.bucket(key)}`;
  }
  async resetKey(key) {
    await prisma.$executeRaw`DELETE FROM "RequestLimit" WHERE bucket = ${this.bucket(key)}`;
  }
}

export function limitRequests(scope, options) {
  return rateLimit({ ...options, ...(env.nodeEnv === 'production' && { store: new SharedRequestLimits(scope) }) });
}
