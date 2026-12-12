export type EmploymentType = 'salaried' | 'fresh_grad' | 'self_employed';

/** Exact extraction contract returned by /api/analyze. */
export interface ExtractedFinancialData {
  applicant: {
    employmentType: EmploymentType;
    tenureMonths: number;
    isConfirmedStaff: boolean;
  };
  income: {
    basicSalaryMonthly: number;
    fixedAllowancesMonthly: number;
    variableIncome3MonthAvg: number; // Overtime, commissions, bonuses
    statutoryDeductionsMonthly: number; // EPF, SOCSO, EIS, PCB
    payslipLoanDeductionsMonthly: number; // Angkasa, PTPTN, koperasi
  };
  bankStatement: {
    averageEndMonthBalance: number;
    salaryCreditedMatchesPayslip: boolean;
    unlistedRecurringDebitsMonthly: number; // Commitments not on payslip
    redFlags: {
      hasReturnedCheques: boolean;
      hasGamblingOrUnlicensedLenderTx: boolean;
      frequentOverdraftOrNearZeroBalance: boolean;
    };
  };
  creditReport: {
    hasCcrisHistory: boolean; // false = thin file / fresh grad
    ctosScore: number | null; // 300 - 850
    existingMonthlyCommitments: number; // Housing, car, personal loans, 5% of credit card outstanding
    maxArrearsInLast12Months: number; // 0, 1, 2, 3+
    hasSpecialAttentionAccount: boolean; // SAA / AKPK / Legal / Trade Referee
  };
}

/**
 * Self-employed income inputs. Kept outside the exact interface above so the
 * contract stays as specified; the API returns it alongside as `selfEmployed`.
 */
export interface SelfEmployedIncome {
  averageMonthlyInflows: number; // Avg monthly credits across the bank statements
  declaredNetIncomeMonthly: number | null; // From tax docs (Form B / BE) if provided
}

export interface AnalyzeResponse {
  data: ExtractedFinancialData;
  selfEmployed: SelfEmployedIncome;
  notes: string[];
}

export type Tenure = 5 | 7 | 9;

export interface LoanSetup {
  vehiclePrice: number;
  vehicleName?: string; // picked from the model list (undefined = manual price)
  downPayment: number;
  tenureYears: Tenure;
  interestRate: number; // flat % p.a.
  applicantType: EmploymentType;
  pdpaConsent: boolean;
}

export interface Scenario {
  downPayment: number;
  tenureYears: Tenure;
  useEzBeli: boolean;
}
