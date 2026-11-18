import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface RateLimitBucket {
  timestamps: number[];
}

/**
 * Dual-bucket sliding-window rate limiter for public authentication endpoints
 * (`/auth/login`, `/auth/email/verify`, `/auth/password/forgot`) to mitigate
 * credential stuffing and brute-force attacks while preventing X-Forwarded-For
 * spoofing from bypassing per-account limits.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets: Map<string, RateLimitBucket> = new Map();
  private readonly windowMs = 60 * 1000; // 1 minute window
  private readonly maxEmailAttempts = 10; // Max 10 attempts per minute per route + email (IP-independent)
  private readonly maxIpAttempts = 20; // Max 20 attempts per minute per route + IP
  private readonly maxBuckets = 10_000;

  private pruneExpiredBuckets(cutoff: number): void {
    for (const [key, bucket] of this.buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        this.buckets.delete(key);
      }
    }

    if (this.buckets.size >= this.maxBuckets) {
      for (const key of this.buckets.keys()) {
        this.buckets.delete(key);
        if (this.buckets.size < this.maxBuckets) {
          break;
        }
      }
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      ip?: string;
      headers?: Record<string, string | string[] | undefined>;
      path?: string;
      url?: string;
      body?: { email?: string };
    }>();

    const forwarded = req.headers?.['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() ||
      req.ip ||
      'unknown-ip';
    const normalizedEmail =
      typeof req.body?.email === 'string' && req.body.email.trim().length > 0
        ? req.body.email.trim().toLowerCase()
        : null;
    const routeKey = req.path || req.url || 'auth';
    const ipKey = `ip:${routeKey}:${clientIp}`;
    const emailBucketKey = normalizedEmail
      ? `email:${routeKey}:${normalizedEmail}`
      : null;

    const now = Date.now();
    const cutoff = now - this.windowMs;

    const ipBucket = this.buckets.get(ipKey) || { timestamps: [] };
    ipBucket.timestamps = ipBucket.timestamps.filter((t) => t > cutoff);

    const emailBucket = emailBucketKey
      ? this.buckets.get(emailBucketKey) || { timestamps: [] }
      : null;
    if (emailBucket) {
      emailBucket.timestamps = emailBucket.timestamps.filter((t) => t > cutoff);
    }

    if (
      ipBucket.timestamps.length >= this.maxIpAttempts ||
      (emailBucket && emailBucket.timestamps.length >= this.maxEmailAttempts)
    ) {
      throw new HttpException(
        'Too many authentication attempts. Please wait 60 seconds before retrying.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (this.buckets.size >= this.maxBuckets) {
      this.pruneExpiredBuckets(cutoff);
    }

    ipBucket.timestamps.push(now);
    this.buckets.set(ipKey, ipBucket);

    if (emailBucketKey && emailBucket) {
      emailBucket.timestamps.push(now);
      this.buckets.set(emailBucketKey, emailBucket);
    }

    return true;
  }
}

