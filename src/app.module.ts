import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './common/prisma/prisma.module';
import { PscIntegrationModule } from './modules/psc-integration/psc-integration.module';
import { AuthModule } from './modules/auth/auth.module';
import { GrantsModule } from './modules/grants/grants.module';
import { PscSosModule } from './modules/psc-sos/psc-sos.module';
import { PscCompanyModule } from './modules/psc-company/psc-company.module';
import { PortfolioModule } from './modules/portfolio/portfolio.module';
import { OperationsModule } from './modules/operations/operations.module';
import { HealthModule } from './modules/health/health.module';
import { WorkforceModule } from './modules/workforce/workforce.module';
import { ServiceCatalogModule } from './modules/service-catalog/service-catalog.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { SitesModule } from './modules/sites/sites.module';
import { RosterModule } from './modules/roster/roster.module';
import { IncidentsModule } from './modules/incidents/incidents.module';
import { StandbyPoolModule } from './modules/standby-pool/standby-pool.module';
import { AuditsModule } from './modules/audits/audits.module';
import { ReportsModule } from './modules/reports/reports.module';
import { BillingModule } from './modules/billing/billing.module';
import { AccessAuditModule } from './modules/access-audit/access-audit.module';
import { AdminModule } from './modules/admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    PscIntegrationModule,
    AuthModule,
    HealthModule,
    AccessAuditModule,
    GrantsModule,
    PscSosModule,
    PscCompanyModule,
    WorkforceModule,
    ServiceCatalogModule,
    ContractsModule,
    SitesModule,
    RosterModule,
    IncidentsModule,
    StandbyPoolModule,
    AuditsModule,
    ReportsModule,
    BillingModule,
    AdminModule,
    PortfolioModule,
    OperationsModule,
  ],
})
export class AppModule {}
