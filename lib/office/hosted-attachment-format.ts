/**
 * Private intake routing: infer only a safe processing path, never whether an
 * attachment is payable. The caller still validates invoice content.
 */
export type InvoiceAttachmentFormat =
  | 'pdf' | 'png' | 'jpeg' | 'webp' | 'tiff' | 'csv' | 'xlsx' | 'unrecognized';

const run = (bytes: Uint8Array, prefix: readonly number[], offset = 0) =>
  bytes.length >= prefix.length + offset && prefix.every((v, i) => bytes[offset + i] === v);
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

function plausibleTable(bytes: Uint8Array): boolean {
  if (bytes.length > 1_000_000 || bytes.includes(0)) return false;
  try {
    const input = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/.test(input)) return false;
    return input.includes('\n') && /[,;\t]/.test(input);
  } catch {
    return false;
  }
}

export function invoiceAttachmentFormat(bytes: Uint8Array, filename: string): InvoiceAttachmentFormat {
  if (run(bytes, ascii('%PDF-'))) return 'pdf';
  if (run(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) return 'png';
  if (run(bytes, [255, 216, 255])) return 'jpeg';
  if (run(bytes, ascii('RIFF')) && run(bytes, ascii('WEBP'), 8)) return 'webp';
  if (run(bytes, [0x49, 0x49, 42, 0]) || run(bytes, [0x4d, 0x4d, 0, 42])) return 'tiff';
  // 'xlsx' only selects archive inspection. A normal zip with a renamed file
  // still needs the workbook/XML allowlist, expansion limits and content checks.
  if (/\.xlsx$/i.test(filename) && run(bytes, [0x50, 0x4b, 3, 4])) return 'xlsx';
  if (/\.(?:csv|tsv)$/i.test(filename) && plausibleTable(bytes)) return 'csv';
  return 'unrecognized';
}
