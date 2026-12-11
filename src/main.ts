import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { httpCompressionMiddleware } from './common/middleware/compression.middleware';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  const isProd = nodeEnv === 'production';
  const slowRequestThresholdMs = Number(
    process.env.SLOW_REQUEST_THRESHOLD_MS || 1000,
  );

  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Disable Express fingerprint header
  app.getHttpAdapter().getInstance().disable('x-powered-by');

  // Lightweight response-timing & slow-request warning middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const startNs = process.hrtime.bigint();
    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: any[]) => {
      if (!res.headersSent) {
        const durMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        res.setHeader('Server-Timing', `total;dur=${durMs.toFixed(1)}`);
      }
      return (originalWriteHead as any)(...args);
    }) as Response['writeHead'];

    res.on('finish', () => {
      const durMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      if (durMs > slowRequestThresholdMs) {
        logger.warn(
          `Slow request ${req.method} ${req.originalUrl || req.url} took ${durMs.toFixed(1)}ms (status ${res.statusCode})`,
        );
      }
    });
    next();
  });

  // Optional HTTP response compression (opt-in when not already handled by edge/CDN proxy)
  if (process.env.ENABLE_HTTP_COMPRESSION === 'true') {
    app.use(httpCompressionMiddleware);
  }

  // Lightweight security headers middleware
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Global Prefix
  const globalPrefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(globalPrefix);

  // Strict CORS in production; permissive in non-production
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (isProd) {
    if (allowedOrigins.length > 0) {
      app.enableCors({
        origin: (
          origin: string | undefined,
          callback: (err: Error | null, allow?: boolean) => void,
        ) => {
          if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
          } else {
            callback(new Error('Origin not allowed by CORS'));
          }
        },
        credentials: true,
      });
    } else {
      logger.warn(
        'CORS_ALLOWED_ORIGINS is empty in production; disabling cross-origin requests (origin: false).',
      );
      app.enableCors({
        origin: false,
        credentials: true,
      });
    }
  } else {
    app.enableCors({
      origin: true,
      credentials: true,
    });
  }

  // Global Validation Pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global Exception Filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // Swagger (OpenAPI 3.0) Setup (gated in production unless ENABLE_SWAGGER_IN_PROD === 'true')
  const swaggerEnabled = !isProd || process.env.ENABLE_SWAGGER_IN_PROD === 'true';
  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('DDSafe PSC Multi-Site Platform API')
      .setDescription(
        'Backend REST API for Private Security Companies (PSCs) managing multi-estate security contracts, guards, shifts, deployments, incidents, audits, and billing.',
      )
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter your JWT token to authorize requests',
        },
        'bearer',
      )
      .addTag('Health', 'Service health check endpoints')
      .addTag('PSC Company & Activation', 'Company registration, CAC/NSCDC verification, multi-site eligibility and product activation (Steps 1-3)')
      .addTag('Guard Workforce', 'Guard profiles, self-onboarding, licence compliance, training, equipment, scorecards, and deployment eligibility (Step 4)')
      .addTag('Service Catalog', 'Service categories and pricing models that drive estate contract fees (Step 5, line 163)')
      .addTag('Contracts & Billing', 'Estate contracts, SLAs, headcount, renewal, and termination with instant grant revocation (Steps 5 & 17)')
      .addTag('Site Onboarding', 'Estate deployment configuration: security posts, headcount per shift, patrol checkpoints, and escalation protocols (Step 6)')
      .addTag('Master Roster', 'Shift scheduling, guard allocation, collision/double-booking detection, and roster publishing (Step 9)')
      .addTag('Incidents & SOS', 'Security incident logging, emergency SOS distress response, and backup dispatch coordination (Step 12)')
      .addTag('Standby Pool', 'Standby guard pool querying and rapid replacement dispatch for uncovered shifts (Step 13)')
      .addTag('Site Audits', 'Physical security inspection findings, evidence photos, and corrective action item tracking (Step 14)')
      .addTag('Client Portal / Service Report', 'Isolated estate client performance reports, SLA compliance formulas, and publication (Step 15)')
      .addTag('PSC Access Management', 'Estate Admin grants, scopes, expiry, and instant revocation (Steps 7 & 18)')
      .addTag('Client Portfolio', 'Authorized estates and operational status based strictly on active grants (Step 8)')
      .addTag('Cross-Estate Ops (Supreme Guard)', 'Cross-estate operations console across all authorized estates (Step 11)')
      .addTag('Patrol GPS & Live Tracking', 'Per-estate patrol GPS switch and live guard coordinates feed')
      .addTag('Role Accounts (Inspectors, HR & Finance)', 'Manage Inspector, HR Manager, and Finance Manager role accounts')
      .addTag('File Uploads & Media Assets (Cloudflare R2)', 'Multipart uploads, magic-byte validation, and presigned R2 URLs')
      .addTag('Field Inspector Feedback', 'Field inspection scorecards, observations, and follow-up tracking')
      .addTag('HR Recruitment Pipeline', 'Candidate pipeline stages, NIN/guarantor vetting, and hire-to-guard conversion')
      .addTag('Guard Leaves & Balances', 'Leave requests, roster conflict detection, approvals, and annual balances')
      .addTag('Guard Overtime Logs', 'Overtime claims, approval, and payroll run linkage')
      .addTag('Guard Welfare & Medicals', 'Medical/injury tracking, HMO claims, and guard welfare complaints')
      .addTag('Payroll, PAYE & PenCom Ledgers', 'Nigerian statutory payroll engine, payslips, NIBSS/Paystack bank CSV export, and PAYE/PenCom ledgers')
      .addTag('Firearms & Armory Register', 'Licensed firearms, custody sign-out/in, ammunition stock ledger, and inspections')
      .addTag('SLA Policies & Compliance', 'Standalone SLA targets synced with contracts and automated breach evaluation')
      .addTag('NDPA 2023 Data Protection Compliance', 'NDPA 2023 readiness checklist, estate retention decisions, 72-hour NDPC breach tracker, and access logs')
      .addTag('Client Directory, Comms & CSAT Ratings', 'Client organizations, branch onboarding, communications, and estate star ratings')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'list',
      },
      jsonDocumentUrl: 'api/docs-json',
    });
  }

  const port = process.env.PORT || 5000;
  await app.listen(port);

  logger.log(`========================================================================`);
  logger.log(`🚀 DDSafe PSC Backend is running on: http://localhost:${port}/${globalPrefix}`);
  if (swaggerEnabled) {
    logger.log(`📚 Interactive Swagger UI for FE team: http://localhost:${port}/api/docs`);
    logger.log(`📄 Raw OpenAPI JSON spec for FE client generation: http://localhost:${port}/api/docs-json`);
  }
  logger.log(`========================================================================`);
}

bootstrap();
