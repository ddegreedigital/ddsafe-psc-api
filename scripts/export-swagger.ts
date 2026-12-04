import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from '../src/app.module';

async function exportSwagger() {
  const app = await NestFactory.create(AppModule, { logger: false });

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
      },
      'bearer',
    )
    .addTag('Patrol GPS & Live Tracking', 'Per-estate patrol GPS switch and live guard coordinates feed')
    .addTag('Patrol GPS & Live Tracking', 'Per-estate patrol GPS tracking toggle and live guard coordinates feed')
    .addTag('Role Accounts (Inspectors, HR & Finance)')
    .addTag('File Uploads & Media Assets (Cloudflare R2)')
    .addTag('Field Inspector Feedback')
    .addTag('HR Recruitment Pipeline')
    .addTag('Guard Leaves & Balances')
    .addTag('Guard Overtime Logs')
    .addTag('Guard Welfare & Medicals')
    .addTag('Payroll, PAYE & PenCom Ledgers')
    .addTag('Firearms & Armory Register')
    .addTag('SLA Policies & Compliance')
    .addTag('NDPA 2023 Data Protection Compliance')
    .addTag('Client Directory, Comms & CSAT Ratings')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  const outputPath = path.resolve(__dirname, '../openapi.json');
  fs.writeFileSync(outputPath, JSON.stringify(document, null, 2), { encoding: 'utf8' });

  console.log(`✅ OpenAPI specification exported to: ${outputPath}`);
  await app.close();
  process.exit(0);
}

exportSwagger();
