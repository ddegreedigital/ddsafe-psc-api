import { BillingUnit } from '../../../common/enums/status.enum';

export interface ServiceCategory {
  id: string;
  pscId: string;
  name: string;
  code: string;
  description?: string;
  billingUnit: BillingUnit;
  unitPrice: number;
  currency: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
