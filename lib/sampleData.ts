import type { AnalyzeResponse, LoanSetup } from '@/types/financial';

/** Demo applicant: confirmed executive in Shah Alam buying a Corolla Cross. */
export const SAMPLE_SETUP: LoanSetup = {
  vehicleName: 'Corolla Cross 1.8V AT',
  vehiclePrice: 133800,
  downPayment: 13380,
  tenureYears: 9,
  interestRate: 2.5,
  applicantType: 'salaried',
  pdpaConsent: true,
};

export const SAMPLE_ANALYSIS: AnalyzeResponse = {
  data: {
    applicant: { employmentType: 'salaried', tenureMonths: 38, isConfirmedStaff: true },
    income: {
      basicSalaryMonthly: 5200,
      fixedAllowancesMonthly: 600,
      variableIncome3MonthAvg: 800,
      statutoryDeductionsMonthly: 1000,
      payslipLoanDeductionsMonthly: 350,
    },
    bankStatement: {
      averageEndMonthBalance: 3150,
      salaryCreditedMatchesPayslip: true,
      unlistedRecurringDebitsMonthly: 920,
      redFlags: {
        hasReturnedCheques: false,
        hasGamblingOrUnlicensedLenderTx: false,
        frequentOverdraftOrNearZeroBalance: false,
      },
    },
    creditReport: {
      hasCcrisHistory: true,
      ctosScore: 712,
      existingMonthlyCommitments: 1450,
      maxArrearsInLast12Months: 0,
      hasSpecialAttentionAccount: false,
    },
  },
  selfEmployed: { averageMonthlyInflows: 0, declaredNetIncomeMonthly: null },
  notes: [
    'Sample data: Maybank statement Jul–Sep, payslips from a Shah Alam manufacturer.',
    'CCRIS shows a PTPTN facility and a credit card (5% of RM6,000 outstanding).',
  ],
};
