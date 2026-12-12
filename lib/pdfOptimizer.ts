/**
 * Client-side document optimiser (browser only).
 * Shrinks uploads before they reach /api/analyze to avoid payload timeouts and token cost.
 * Nothing is stored: files are read into memory, trimmed, and base64-encoded.
 */
import { PDFDocument } from 'pdf-lib';

export type DocKind = 'payslip' | 'bank_statement' | 'ctos' | 'combined';

export interface OptimizedDoc {
  kind: DocKind;
  mediaType: 'application/pdf' | 'image/jpeg';
  data: string; // base64, no data: prefix
  label: string;
  pages?: number;
}

export const MAX_BANK_PAGES = 12;
export const MAX_PAYSLIP_PAGES = 6;
export const MAX_CTOS_PAGES = 10;
export const MAX_COMBINED_PAGES = 30;
export const IMAGE_MAX_WIDTH = 1400;
export const IMAGE_QUALITY = 0.75;

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
const isImage = (f: File) => /^image\/(jpeg|png|webp)$/.test(f.type);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Resize a JPG/PNG photo on a canvas to ≤1400px wide at 0.75 JPEG quality. */
export async function optimizeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX_WIDTH / bitmap.width);
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = '#ffffff'; // PNG transparency → white
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/** Page indices to keep for one bank statement: first 2 + last. */
export function bankStatementPageIndices(pageCount: number): number[] {
  const idx = new Set<number>([0, 1, pageCount - 1]);
  return [...idx].filter((i) => i >= 0 && i < pageCount).sort((a, b) => a - b);
}

/**
 * Combine PDFs into one, keeping only the chosen pages of each, capped at maxPages total.
 */
async function mergePdfs(
  files: File[],
  pick: (pageCount: number) => number[],
  maxPages: number,
): Promise<{ data: string; pages: number } | null> {
  const out = await PDFDocument.create();
  let total = 0;
  for (const file of files) {
    if (total >= maxPages) break;
    const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const indices = pick(src.getPageCount()).slice(0, maxPages - total);
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
    total += copied.length;
  }
  if (total === 0) return null;
  const bytes = await out.save({ useObjectStreams: true });
  return { data: bytesToBase64(bytes), pages: total };
}

const firstN = (n: number) => (count: number) =>
  Array.from({ length: Math.min(n, count) }, (_, i) => i);

export interface OptimizeInput {
  /** One combined PDF (payslips + bank statements + CTOS together). */
  combined?: File[];
  payslips: File[];
  bankStatements: File[];
  ctos: File | null;
}

export async function optimizeDocuments(
  input: OptimizeInput,
  onProgress?: (msg: string) => void,
): Promise<OptimizedDoc[]> {
  const docs: OptimizedDoc[] = [];

  // Single combined file: keep every page up to the cap; if longer, keep the first and last halves
  // (payslips usually come first, the CTOS report last).
  if (input.combined?.length) {
    const pdfs = input.combined.filter(isPdf);
    if (pdfs.length) {
      onProgress?.('Optimizing combined PDF...');
      const half = MAX_COMBINED_PAGES / 2;
      const pick = (n: number) =>
        n <= MAX_COMBINED_PAGES
          ? Array.from({ length: n }, (_, i) => i)
          : [...Array.from({ length: half }, (_, i) => i), ...Array.from({ length: half }, (_, i) => n - half + i)];
      const merged = await mergePdfs(pdfs, pick, MAX_COMBINED_PAGES);
      if (merged) docs.push({ kind: 'combined', mediaType: 'application/pdf', label: 'All-in-one PDF', ...merged });
    }
    for (const [i, img] of input.combined.filter(isImage).slice(0, 10).entries()) {
      onProgress?.(`Resizing page photo ${i + 1}...`);
      docs.push({ kind: 'combined', mediaType: 'image/jpeg', label: `Document photo ${i + 1}`, data: await optimizeImage(img) });
    }
    onProgress?.('Ready for AI Analysis');
    return docs;
  }

  // Payslips: PDFs merged (capped), photos resized individually.
  const payslipPdfs = input.payslips.filter(isPdf);
  const payslipImgs = input.payslips.filter(isImage);
  if (payslipPdfs.length) {
    onProgress?.('Optimizing payslip PDFs…');
    const merged = await mergePdfs(payslipPdfs, firstN(2), MAX_PAYSLIP_PAGES);
    if (merged) docs.push({ kind: 'payslip', mediaType: 'application/pdf', label: 'Payslips (PDF)', ...merged });
  }
  for (const [i, img] of payslipImgs.entries()) {
    onProgress?.(`Resizing payslip photo ${i + 1}/${payslipImgs.length}…`);
    docs.push({ kind: 'payslip', mediaType: 'image/jpeg', label: `Payslip photo ${i + 1}`, data: await optimizeImage(img) });
  }

  // Bank statements: first 2 + last page of each, ≤12 pages combined.
  const bankPdfs = input.bankStatements.filter(isPdf);
  const bankImgs = input.bankStatements.filter(isImage);
  if (bankPdfs.length) {
    onProgress?.('Extracting key bank statement pages…');
    const merged = await mergePdfs(bankPdfs, bankStatementPageIndices, MAX_BANK_PAGES);
    if (merged) docs.push({ kind: 'bank_statement', mediaType: 'application/pdf', label: 'Bank statements (key pages)', ...merged });
  }
  for (const [i, img] of bankImgs.entries()) {
    onProgress?.(`Resizing bank statement photo ${i + 1}/${bankImgs.length}…`);
    docs.push({ kind: 'bank_statement', mediaType: 'image/jpeg', label: `Bank statement photo ${i + 1}`, data: await optimizeImage(img) });
  }

  // CTOS report
  if (input.ctos) {
    onProgress?.('Optimizing CTOS report…');
    if (isPdf(input.ctos)) {
      const merged = await mergePdfs([input.ctos], firstN(MAX_CTOS_PAGES), MAX_CTOS_PAGES);
      if (merged) docs.push({ kind: 'ctos', mediaType: 'application/pdf', label: 'CTOS report', ...merged });
    } else if (isImage(input.ctos)) {
      docs.push({ kind: 'ctos', mediaType: 'image/jpeg', label: 'CTOS report photo', data: await optimizeImage(input.ctos) });
    }
  }

  onProgress?.('Ready for AI Analysis');
  return docs;
}

export const payloadSizeKb = (docs: OptimizedDoc[]) =>
  Math.round(docs.reduce((s, d) => s + d.data.length * 0.75, 0) / 1024);
