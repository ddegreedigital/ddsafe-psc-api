export interface GuardPayrollInput {
  basicSalary: number;
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowances?: number;
  overtimePay?: number;
  bonusAmount?: number;
  unpaidLeaveDays?: number;
  workingDaysInMonth?: number;
  otherDeductions?: number;
  applyNhf?: boolean;
}

export interface GuardPayrollCalculation {
  daysWorked: number;
  unpaidLeaveDays: number;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  overtimePay: number;
  bonusAmount: number;
  unpaidLeaveDeduction: number;
  grossPay: number;
  employeePension: number;
  employerPension: number;
  nhfDeduction: number;
  taxableIncome: number;
  payeTax: number;
  otherDeductions: number;
  netPay: number;
}

const NIGERIA_MIN_WAGE_MONTHLY = 70000;

const PITA_BANDS: ReadonlyArray<{ limit: number; rate: number }> = [
  { limit: 300000, rate: 0.07 },
  { limit: 300000, rate: 0.11 },
  { limit: 500000, rate: 0.15 },
  { limit: 500000, rate: 0.19 },
  { limit: 1600000, rate: 0.21 },
  { limit: Number.POSITIVE_INFINITY, rate: 0.24 },
];

export function roundNgn(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/**
 * Computes monthly Nigerian statutory payroll deductions under:
 * - PenCom Pension Reform Act 2014 (8% employee / 10% employer on Basic + Housing + Transport)
 * - Personal Income Tax Act (PITA) Finance Act Consolidated Relief Allowance (CRA) + graduated bands
 * - National Minimum Wage Act PAYE exemption (gross <= 70,000 NGN/month)
 * - Optional NHF contribution (2.5% of Basic)
 */
export function calculateNigerianGuardPayroll(
  input: GuardPayrollInput,
): GuardPayrollCalculation {
  const workingDays = input.workingDaysInMonth ?? 22;
  const unpaidLeaveDays = Math.max(0, Math.min(workingDays, input.unpaidLeaveDays ?? 0));
  const daysWorked = Math.max(0, workingDays - unpaidLeaveDays);
  const prorationRatio = workingDays > 0 ? daysWorked / workingDays : 1;

  const baseBasic = Math.max(0, input.basicSalary);
  const baseHousing = Math.max(0, input.housingAllowance ?? 0);
  const baseTransport = Math.max(0, input.transportAllowance ?? 0);
  const baseOther = Math.max(0, input.otherAllowances ?? 0);

  const basicSalary = roundNgn(baseBasic * prorationRatio);
  const housingAllowance = roundNgn(baseHousing * prorationRatio);
  const transportAllowance = roundNgn(baseTransport * prorationRatio);
  const otherAllowances = roundNgn(baseOther * prorationRatio);

  const scheduledMonthlyGross = baseBasic + baseHousing + baseTransport + baseOther;
  const proratedMonthlyBase = basicSalary + housingAllowance + transportAllowance + otherAllowances;
  const unpaidLeaveDeduction = roundNgn(
    Math.max(0, scheduledMonthlyGross - proratedMonthlyBase),
  );

  const overtimePay = roundNgn(Math.max(0, input.overtimePay ?? 0));
  const bonusAmount = roundNgn(Math.max(0, input.bonusAmount ?? 0));
  const otherDeductions = roundNgn(Math.max(0, input.otherDeductions ?? 0));

  const grossPay = roundNgn(
    proratedMonthlyBase + overtimePay + bonusAmount,
  );

  const bht = basicSalary + housingAllowance + transportAllowance;
  const employeePension = roundNgn(bht * 0.08);
  const employerPension = roundNgn(bht * 0.10);
  const nhfDeduction = input.applyNhf ? roundNgn(basicSalary * 0.025) : 0;

  let monthlyTaxable = 0;
  let payeTax = 0;

  if (grossPay > NIGERIA_MIN_WAGE_MONTHLY) {
    const annualGross = grossPay * 12;
    const annualStatutoryExempt = (employeePension + nhfDeduction) * 12;
    const annualAssessable = Math.max(0, annualGross - annualStatutoryExempt);
    const cra = Math.max(200000, annualGross * 0.01) + annualAssessable * 0.20;
    const annualTaxable = Math.max(0, annualAssessable - cra);

    let remaining = annualTaxable;
    let annualTax = 0;
    for (const band of PITA_BANDS) {
      if (remaining <= 0) break;
      const chunk = Math.min(remaining, band.limit);
      annualTax += chunk * band.rate;
      remaining -= chunk;
    }

    // PITA 1% minimum tax floor for earners strictly above minimum wage
    const minimumAnnualTax = annualGross * 0.01;
    const effectiveAnnualTax =
      annualTaxable > 0 ? Math.max(annualTax, minimumAnnualTax) : 0;

    monthlyTaxable = roundNgn(annualTaxable / 12);
    payeTax = roundNgn(effectiveAnnualTax / 12);
  }

  const netPay = roundNgn(
    Math.max(
      0,
      grossPay - employeePension - nhfDeduction - payeTax - otherDeductions,
    ),
  );

  return {
    daysWorked,
    unpaidLeaveDays,
    basicSalary,
    housingAllowance,
    transportAllowance,
    otherAllowances,
    overtimePay,
    bonusAmount,
    unpaidLeaveDeduction,
    grossPay,
    employeePension,
    employerPension,
    nhfDeduction,
    taxableIncome: monthlyTaxable,
    payeTax,
    otherDeductions,
    netPay,
  };
}
