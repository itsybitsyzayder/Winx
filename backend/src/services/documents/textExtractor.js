// Modular document text extraction service for Phase 6.
// Supported formats: .txt, .md, .markdown, .docx (mammoth), .pdf (unpdf).
// Note: Scanned image-only PDFs are not OCR-processed in Phase 6.
import mammoth from 'mammoth';
import { extractText as extractPdfText, getDocumentProxy } from 'unpdf';
import { DocumentError } from './fileValidation.js';

function normalizeUtf8Text(buffer) {
  let text = buffer.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return text.replace(/\r\n/g, '\n');
}

export async function extractTextFromBuffer({ buffer, extension }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new DocumentError('Cannot extract text from an empty file.', {
      status: 400,
      code: 'EMPTY_FILE',
    });
  }

  const ext = String(extension ?? '').toLowerCase();

  if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
    const text = normalizeUtf8Text(buffer);
    if (!text.trim()) {
      throw new DocumentError('The uploaded text document contains no readable text.', {
        status: 422,
        code: 'EMPTY_EXTRACTED_TEXT',
      });
    }
    return {
      text,
      warnings: [],
    };
  }

  if (ext === '.docx') {
    try {
      const result = await mammoth.extractRawText({ buffer });
      const text = (result.value ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        throw new DocumentError('No extractable text was found inside the DOCX file.', {
          status: 422,
          code: 'EMPTY_EXTRACTED_TEXT',
        });
      }
      return {
        text,
        warnings: (result.messages ?? []).map((m) => m.message).filter(Boolean),
      };
    } catch (err) {
      if (err instanceof DocumentError) throw err;
      throw new DocumentError('Unable to parse DOCX document. The file may be corrupted.', {
        status: 422,
        code: 'DOCX_EXTRACTION_FAILED',
      });
    }
  }

  if (ext === '.pdf') {
    let pdf = null;
    try {
      pdf = await getDocumentProxy(new Uint8Array(buffer));
      const { text: rawText } = await extractPdfText(pdf, { mergePages: true });
      const text = (rawText ?? '').replace(/\r\n/g, '\n').trim();
      if (!text) {
        throw new DocumentError(
          'No selectable text was found in this PDF. Scanned image-only PDFs require OCR, which is not enabled in Phase 6.',
          { status: 422, code: 'EMPTY_PDF_TEXT' },
        );
      }
      return {
        text,
        warnings: [],
      };
    } catch (err) {
      if (err instanceof DocumentError) throw err;
      const msg = String(err?.message ?? '').toLowerCase();
      if (msg.includes('password')) {
        throw new DocumentError(
          'Password-protected PDFs cannot be extracted. Remove password protection and re-upload.',
          { status: 422, code: 'PDF_PASSWORD_PROTECTED' },
        );
      }
      throw new DocumentError('Unable to parse PDF document. The file may be corrupted.', {
        status: 422,
        code: 'PDF_EXTRACTION_FAILED',
      });
    } finally {
      if (pdf?.loadingTask?.destroy) {
        await pdf.loadingTask.destroy().catch(() => {});
      }
    }
  }

  throw new DocumentError(`Text extraction is not supported for "${ext}".`, {
    status: 400,
    code: 'UNSUPPORTED_FILE_TYPE',
  });
}
