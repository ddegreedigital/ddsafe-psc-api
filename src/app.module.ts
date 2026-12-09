import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './common/prisma/prisma.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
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
import { RoleAccountsModule } from './modules/role-accounts/role-accounts.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { InspectorFeedbackModule } from './modules/inspector-feedback/inspector-feedback.module';
import { RecruitmentModule } from './modules/recruitment/recruitment.module';
import { LeavesOvertimeModule } from './modules/leaves-overtime/leaves-overtime.module';
import { WelfareModule } from './modules/welfare/welfare.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { FirearmsModule } from './modules/firearms/firearms.module';
import { SlaModule } from './modules/sla/sla.module';
import { NdpaModule } from './modules/ndpa/ndpa.module';
import { ClientCrmModule } from './modules/client-crm/client-crm.module';
import { ClientPortalModule } from './modules/client-portal/client-portal.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    PrismaModule,
    NotificationsModule,
    PscIntegrationModule,
    AuthModule,
    HealthModule,
    AccessAuditModule,
    GrantsModule,
    // Register all /psc/* sub-resource modules BEFORE any module importing PscCompanyModule (e.g. PscSosModule) so static routes match before /psc/:id
    RoleAccountsModule,
    UploadsModule,
    InspectorFeedbackModule,
    RecruitmentModule,
    LeavesOvertimeModule,
    WelfareModule,
    PayrollModule,
    FirearmsModule,
    SlaModule,
    NdpaModule,
    ClientCrmModule,
    ClientPortalModule,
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
