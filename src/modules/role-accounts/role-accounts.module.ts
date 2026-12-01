import { Module } from '@nestjs/common';
import { RoleAccountsController } from './role-accounts.controller';
import { RoleAccountsService } from './role-accounts.service';

@Module({
  controllers: [RoleAccountsController],
  providers: [RoleAccountsService],
  exports: [RoleAccountsService],
})
export class RoleAccountsModule {}
