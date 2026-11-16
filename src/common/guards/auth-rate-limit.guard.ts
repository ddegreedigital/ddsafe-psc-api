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
 * Sliding-window rate limiter for public authentication endpoints
 * (`/auth/login`, `/auth/email/verify`, `/auth/password/forgot`) to mitigate
 * credential stuffing and brute-force attacks.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets: Map<string, RateLimitBucket> = new Map();
  private readonly windowMs = 60 * 1000; // 1 minute window
  private readonly maxAttempts = 10; // Max 10 attempts per minute per IP + email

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
    const emailKey =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : 'any';
    const routeKey = req.path || req.url || 'auth';
    const key = `${routeKey}:${clientIp}:${emailKey}`;

    const now = Date.now();
    const cutoff = now - this.windowMs;
    const bucket = this.buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= this.maxAttempts) {
      throw new HttpException(
        'Too many authentication attempts. Please wait 60 seconds before retrying.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
    return true;
  }
}

