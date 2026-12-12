import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
// Documents live only in this request's memory. Nothing is stored or logged.

export interface Env {
  ANTHROPIC_API_KEY: string;
  APP_ACCESS_CODE: string;
  ANTHROPIC_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}
const MAX_DOCS = 20;
const MAX_TOTAL_BASE64 = 24 * 1024 * 1024; // ~18 MB decoded, under the 32 MB request cap

/* ---------- Request validation ---------- */

const DocSchema = z.object({
  kind: z.enum(['payslip', 'bank_statement', 'ctos', 'combined']),
  mediaType: z.enum(['application/pdf', 'image/jpeg']),
  data: z.string().min(1).regex(/^[A-Za-z0-9+/=]+$/, 'data must be base64'),
  label: z.string().max(120).optional(),
});

const RequestSchema = z.object({
  applicantType: z.enum(['salaried', 'fresh_grad', 'self_employed']),
  pdpaConsent: z.literal(true),
  manualCommitments: z.number().min(0).max(1_000_000).nullable(),
  documents: z.array(DocSchema).min(1).max(MAX_DOCS),
});

/* ---------- Output schema (mirrors ExtractedFinancialData + selfEmployed) ---------- */

const ExtractionSchema = z.object({
  applicant: z.object({
    employmentType: z.enum(['salaried', 'fresh_grad', 'self_employed']),
    tenureMonths: z.number(),
    isConfirmedStaff: z.boolean(),
  }),
  income: z.object({
    basicSalaryMonthly: z.number(),
    fixedAllowancesMonthly: z.number(),
    variableIncome3MonthAvg: z.number(),
    statutoryDeductionsMonthly: z.number(),
    payslipLoanDeductionsMonthly: z.number(),
  }),
  bankStatement: z.object({
    averageEndMonthBalance: z.number(),
    salaryCreditedMatchesPayslip: z.boolean(),
    unlistedRecurringDebitsMonthly: z.number(),
    redFlags: z.object({
      hasReturnedCheques: z.boolean(),
      hasGamblingOrUnlicensedLenderTx: z.boolean(),
      frequentOverdraftOrNearZeroBalance: z.boolean(),
    }),
  }),
  creditReport: z.object({
    hasCcrisHistory: z.boolean(),
    ctosScore: z.number().nullable(),
    existingMonthlyCommitments: z.number(),
    maxArrearsInLast12Months: z.number(),
    hasSpecialAttentionAccount: z.boolean(),
  }),
  selfEmployed: z.object({
    averageMonthlyInflows: z.number(),
    declaredNetIncomeMonthly: z.number().nullable(),
  }),
  notes: z.array(z.string()),
});

const SYSTEM_PROMPT = `You extract figures from Malaysian loan-application documents for a car loan pre-qualification tool. You only extract; a separate deterministic engine does all scoring, so do not judge eligibility.

Rules:
- All amounts are monthly Ringgit (RM) numbers without symbols. Use 0 when a figure is genuinely absent; never invent values.
- Payslips (BM or English): basic salary = "Gaji Pokok"/"Basic". Fixed allowances = recurring allowances (elaun tetap, e.g. housing, transport, fixed car allowance). Variable income = overtime (OT/lebih masa), commission, incentive, bonus — average across the payslips provided. Statutory deductions = KWSP/EPF + PERKESO/SOCSO + EIS/SIP + PCB/MTD. Payslip loan deductions = Angkasa, koperasi, PTPTN, bank salary-deduction loans.
- tenureMonths = months with current employer (from join date if shown, else estimate from documents; 0 if unknown). isConfirmedStaff = true unless the payslip/letter indicates probation or contract.
- Bank statements: averageEndMonthBalance = average closing balance per month. salaryCreditedMatchesPayslip = whether the salary credit is within ~5% of payslip net pay. unlistedRecurringDebitsMonthly = recurring debits that look like loan or financing repayments (car, personal loan, BNPL, insurance financing, standing instructions) and are NOT already deducted on the payslip.
- Red flags: returned/dishonoured cheques ("CHQ RETURN", "IBG REJECT" due to insufficient funds); gambling sites, lottery, or transfers to apparent unlicensed money lenders; frequent overdraft or balances near zero before payday.
- CTOS/CCRIS: existingMonthlyCommitments = sum of monthly instalments of all facilities (housing, hire purchase, personal loans, PTPTN if listed) plus 5% of total credit card outstanding. maxArrearsInLast12Months = highest number of months in arrears in the last 12 months (0,1,2,3; use 3 for 3 or more). hasSpecialAttentionAccount = true for SAA, AKPK, legal action, bankruptcy, or Trade Referee (TR) adverse entries. hasCcrisHistory = false only if the report shows no credit facilities at all. ctosScore = the CTOS score (300–850), null if no CTOS report.
- A document of type "combined" is ONE file holding several sections (typically payslips, then bank statements, then a CTOS/CCRIS credit report, in any order). Identify each section yourself and apply the matching rules above; sections may be missing.
- If no credit report is provided, set existingMonthlyCommitments to 0, ctosScore null, hasCcrisHistory true, arrears 0, SAA false; the app uses a manual figure instead.
- selfEmployed.averageMonthlyInflows = average monthly total credits on the bank statements (exclude transfers between the applicant's own accounts). declaredNetIncomeMonthly = annual net income from tax documents (Form B/BE, EA) divided by 12, else null.
- notes: up to 5 short notes on anything ambiguous or assumptions you made. Do not include names, IC numbers, or account numbers.`;

export async function handleAnalyze(req: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid request', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
      { status: 400 },
    );
  }
  const { applicantType, manualCommitments, documents } = parsed.data;

  const totalSize = documents.reduce((s, d) => s + d.data.length, 0);
  if (totalSize > MAX_TOTAL_BASE64) {
    return Response.json({ error: 'Documents too large after optimisation. Upload fewer pages.' }, { status: 413 });
  }

  const content: Anthropic.ContentBlockParam[] = [];
  for (const doc of documents) {
    content.push({ type: 'text', text: `Document type: ${doc.kind}` });
    if (doc.mediaType === 'application/pdf') {
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: doc.data } });
    } else {
      content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: doc.data } });
    }
  }
  content.push({
    type: 'text',
    text: `Applicant type selected by the user: ${applicantType}. ${
      manualCommitments !== null
        ? `No CTOS report: the applicant declared RM${manualCommitments} existing monthly commitments (the app applies this itself).`
        : 'A CTOS/CCRIS report is included.'
    } Extract the figures.`,
  });

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.parse({
      model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
      output_config: { effort: 'medium', format: zodOutputFormat(ExtractionSchema) },
    });

    if (response.stop_reason === 'refusal') {
      return Response.json(
        { error: 'The AI declined to process these documents. Enter the figures manually in the review step.' },
        { status: 422 },
      );
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      return Response.json({ error: 'Could not read the documents reliably. Try clearer scans.' }, { status: 502 });
    }

    const out = response.parsed_output;
    // The user's selection wins over the model's guess for employment type.
    out.applicant.employmentType = applicantType;
    if (manualCommitments !== null) {
      out.creditReport.existingMonthlyCommitments = manualCommitments;
    }
    out.creditReport.maxArrearsInLast12Months = Math.min(3, Math.max(0, Math.round(out.creditReport.maxArrearsInLast12Months)));

    const result = {
      data: {
        applicant: out.applicant,
        income: out.income,
        bankStatement: out.bankStatement,
        creditReport: out.creditReport,
      },
      selfEmployed: out.selfEmployed,
      notes: out.notes.slice(0, 5),
    };
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return Response.json(
        { error: 'Analyzer is missing a valid ANTHROPIC_API_KEY secret.' },
        { status: 500 },
      );
    }
    if (err instanceof Anthropic.RateLimitError) {
      return Response.json({ error: 'AI service is busy. Please retry in a minute.' }, { status: 429 });
    }
    if (err instanceof Anthropic.APIError) {
      return Response.json({ error: `AI service error (${err.status ?? 'network'}).` }, { status: 502 });
    }
    // Avoid logging request content (PDPA): log only the error type.
    console.error('analyze failed:', err instanceof Error ? err.name : 'unknown');
    return Response.json({ error: 'Unexpected error while analysing documents.' }, { status: 500 });
  }
}
