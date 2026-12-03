import {describe, expect, it} from 'vitest';
import {invoiceAttachmentFormat} from '../lib/office/hosted-attachment-format';

describe('invoice attachment intake routing', () => {
  it('recognizes PDF and images despite generic or mislabeled filenames', () => {
    expect(invoiceAttachmentFormat(Buffer.from('%PDF-1.4'), 'scan.bin')).toBe('pdf');
    expect(invoiceAttachmentFormat(Uint8Array.of(255, 216, 255, 224), 'invoice.pdf')).toBe('jpeg');
    expect(invoiceAttachmentFormat(Buffer.from('RIFFabcdWEBP'), 'received.dat')).toBe('webp');
  });
  it('does not route a fake extension or executable as a document', () => {
    expect(invoiceAttachmentFormat(Buffer.from('<script>alert(1)</script>'), 'invoice.pdf')).toBe('unrecognized');
    expect(invoiceAttachmentFormat(Buffer.from('MZ\0trailer'), 'invoice.csv')).toBe('unrecognized');
    expect(invoiceAttachmentFormat(Buffer.from('still not a ZIP'), 'invoice.xlsx')).toBe('unrecognized');
  });
  it('routes only recognizable candidates for later workbook and CSV validation', () => {
    const zip = Uint8Array.of(80, 75, 3, 4);
    expect(invoiceAttachmentFormat(zip, 'invoice.xlsx')).toBe('xlsx');
    expect(invoiceAttachmentFormat(zip, 'invoice.zip')).toBe('unrecognized');
    expect(invoiceAttachmentFormat(Buffer.from('type,total\r\nInvoice,120.00\r\n'), 'invoice.csv')).toBe('csv');
  });
});
