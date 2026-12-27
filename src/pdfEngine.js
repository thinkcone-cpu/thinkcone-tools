import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFArray, rgb, degrees, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';
import JSZip from 'jszip';

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * Convert hex color string to pdf-lib rgb object
 */
function hexToRgb(hex) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const num = parseInt(c, 16);
  return rgb((num >> 16) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

/**
 * Read a File object as ArrayBuffer
 */
export async function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}


/* ==========================================================================
   Shared helpers: friendly errors, encrypted-PDF detection, qpdf (WebAssembly)
   ========================================================================== */

/** Errors whose message is safe and useful to show to the customer as-is. */
export class UserFacingError extends Error {}

const PRODUCER = 'Thinkcone Tools';

/**
 * True when the PDF needs a password to be opened. Uses pdf.js, which reports a
 * PasswordException for files that are encrypted with a user password.
 */
export async function isPdfEncrypted(file) {
  const buffer = await readFileAsArrayBuffer(file);
  const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)), password: '' });
  try {
    const pdf = await task.promise;
    pdf.destroy();
    return false;
  } catch (e) {
    if (e && e.name === 'PasswordException') return true;
    return false; // unreadable for another reason: let the real tool report it
  } finally {
    task.destroy();
  }
}

/** Throw a clear message if any of the given PDFs is password protected. */
export async function assertPdfsOpenable(files) {
  for (const f of files) {
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (isPdf && (await isPdfEncrypted(f))) {
      throw new UserFacingError(`"${f.name}" is password protected. Use the Unlock PDF tool first, then try again.`);
    }
  }
}

/** Run qpdf (WebAssembly) on a PDF entirely in the browser. Loaded only when needed. */
async function runQpdf(bytes, args) {
  const [{ default: createQpdf }, { default: wasmUrl }] = await Promise.all([
    import('@neslinesli93/qpdf-wasm'),
    import('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'),
  ]);
  let log = '';
  const qpdf = await createQpdf({
    locateFile: () => wasmUrl,
    print: () => {},
    printErr: (t) => { log += t + '\n'; },
  });
  qpdf.FS.writeFile('/in.pdf', new Uint8Array(bytes));
  let code;
  try {
    code = qpdf.callMain([...args, '/in.pdf', '/out.pdf']);
  } catch (e) {
    code = typeof e?.status === 'number' ? e.status : 2;
  }
  let out = null;
  try { out = qpdf.FS.readFile('/out.pdf'); } catch (e) { /* no output produced */ }
  return { code, out, log };
}

function randomSecret(len = 24) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const buf = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

/**
 * Generate a high quality 3-page sample PDF for quick testing
 */
export async function createSamplePdf() {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Page 1: Cover & Intro
  const page1 = pdfDoc.addPage([595.28, 841.89]); // A4
  // Thinkcone Deep Pine Green header bar
  page1.drawRectangle({
    x: 0,
    y: 730,
    width: 595.28,
    height: 112,
    color: rgb(0, 80 / 255, 67 / 255), // #005043 Thinkcone Green
  });

  page1.drawText('Thinkcone Tools — Centre of thinking', {
    x: 50,
    y: 785,
    size: 22,
    font: fontBold,
    color: rgb(220 / 255, 189 / 255, 84 / 255), // #dcbd54 Thinkcone Gold
  });

  page1.drawText('High Performance Document Utilities & PDF Workspace', {
    x: 50,
    y: 755,
    size: 13,
    font: fontRegular,
    color: rgb(1, 1, 1),
  });

  page1.drawText('Welcome to Thinkcone Tools!', {
    x: 50,
    y: 680,
    size: 16,
    font: fontBold,
    color: rgb(0, 80 / 255, 67 / 255),
  });

  const bodyP1 = [
    'This test document was dynamically compiled directly inside your browser.',
    'Thinkcone Tools provides an all-in-one suite for all your document workflows:',
    '  • Merge PDF: Combine research papers, reports, notes & chapters',
    '  • Split PDF: Separate individual sheets, articles or custom page ranges',
    '  • Compress PDF: Reduce report file sizes for fast email & portal submissions',
    '  • Rotate & Organize: Rearrange pages and fix scanner orientation',
    '  • Watermark & Page Numbers: Apply custom stamps, numbering and seals',
    '  • PDF to Images & Text: Extract citations, tables, diagrams and text',
    '',
    'Privacy Guarantee: Documents remain 100% on your device with zero cloud uploads.'
  ];

  let y = 640;
  for (const line of bodyP1) {
    page1.drawText(line, {
      x: 50,
      y,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.3),
      lineHeight: 18,
    });
    y -= 22;
  }

  // Draw an illustrative Thinkcone box
  page1.drawRectangle({
    x: 50,
    y: 330,
    width: 495.28,
    height: 65,
    color: rgb(240 / 255, 247 / 255, 245 / 255),
    borderColor: rgb(0, 80 / 255, 67 / 255),
    borderWidth: 1.5,
  });

  page1.drawText('THINKCONE TOOLS • CENTRE OF THINKING', {
    x: 70,
    y: 365,
    size: 11,
    font: fontBold,
    color: rgb(0, 80 / 255, 67 / 255),
  });

  page1.drawText('Secure Client-Side Engine • Private & Instant Document Processing', {
    x: 70,
    y: 345,
    size: 10,
    font: fontRegular,
    color: rgb(220 / 255, 189 / 255, 84 / 255),
  });

  page1.drawText('Thinkcone Tools — Page 1 of 3', {
    x: 235,
    y: 35,
    size: 10,
    font: fontRegular,
    color: rgb(0.5, 0.5, 0.5),
  });

  // Page 2: Analytical Data & Table
  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawText('Page 2: Features & Performance Report', {
    x: 50,
    y: 790,
    size: 20,
    font: fontBold,
    color: rgb(0.12, 0.16, 0.22),
  });

  const p2Lines = [
    'Feature Matrix & Technical Capabilities:',
    '',
    'Tool                  Status           Engine Type',
    '-------------------------------------------------------',
    'Merge PDF             Active           pdf-lib stream assembly',
    'Split PDF             Active           Direct page slice + JSZip',
    'Compress PDF          Active           Object stream & canvas optimization',
    'Rotate PDF            Active           Page transform matrix',
    'Watermark PDF         Active           Vector overlay font renderer',
    'Page Numbers          Active           Automated footer coordinates',
    'PDF to Image          Active           PDF.js Canvas rasterizer',
    'Image to PDF          Active           Multi-format image embedder',
    'PDF to Text           Active           TextContent glyph extractor'
  ];

  y = 730;
  for (const line of p2Lines) {
    page2.drawText(line, {
      x: 50,
      y,
      size: 11,
      font: line.startsWith('Tool') ? fontBold : fontRegular,
      color: rgb(0.2, 0.25, 0.3),
    });
    y -= 22;
  }

  page2.drawText('Page 2 of 3', {
    x: 270,
    y: 40,
    size: 10,
    font: fontRegular,
    color: rgb(0.6, 0.6, 0.6),
  });

  // Page 3: Security & Verification
  const page3 = pdfDoc.addPage([595.28, 841.89]);
  page3.drawText('Page 3: Privacy & Security Verification', {
    x: 50,
    y: 790,
    size: 20,
    font: fontBold,
    color: rgb(0.12, 0.16, 0.22),
  });

  const p3Lines = [
    'Privacy Guarantee:',
    'Your documents never leave your browser session. In contrast with traditional cloud',
    'converters, processing is executed using WebAssembly and Web Worker pipelines directly',
    'in your web browser. This ensures complete confidentiality, GDPR compliance, and',
    'near-instant turnaround times without server queues or upload limits.',
    '',
    'Next Steps:',
    'Try splitting this page, adding a red watermark, or rotating this page 90 degrees!'
  ];

  y = 730;
  for (const line of p3Lines) {
    page3.drawText(line, {
      x: 50,
      y,
      size: 12,
      font: fontRegular,
      color: rgb(0.25, 0.3, 0.35),
      lineHeight: 18,
    });
    y -= 24;
  }

  page3.drawText('Page 3 of 3', {
    x: 270,
    y: 40,
    size: 10,
    font: fontRegular,
    color: rgb(0.6, 0.6, 0.6),
  });

  const pdfBytes = await pdfDoc.save();
  return new File([pdfBytes], 'sample-document.pdf', { type: 'application/pdf' });
}

/**
 * Render visual preview thumbnails for a PDF file
 */
export async function renderPdfThumbnails(file, maxPages = 100) {
  const buffer = await readFileAsArrayBuffer(file);
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const numPages = Math.min(pdf.numPages, maxPages);
  const thumbnails = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');

    await page.render({ canvasContext: ctx, viewport }).promise;
    thumbnails.push({
      pageNumber: i,
      dataUrl: canvas.toDataURL('image/jpeg', 0.8),
      width: viewport.width,
      height: viewport.height,
    });
  }

  return {
    totalPages: pdf.numPages,
    thumbnails,
  };
}

/**
 * Render visual preview thumbnails for ALL pages of a PDF file
 */
export async function renderAllPagesThumbnails(file, onProgress) {
  const buffer = await readFileAsArrayBuffer(file);
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;
  const pages = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');

    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push({
      pageNumber: i,
      pageIndex: i - 1,
      dataUrl: canvas.toDataURL('image/jpeg', 0.82),
      width: viewport.width,
      height: viewport.height,
    });
    if (onProgress) onProgress(i, numPages);
  }

  return {
    numPages,
    pages,
  };
}

/**
 * Generate a clean blank page thumbnail image data URL
 */
export function createBlankPageThumbnailDataUrl(width = 160, height = 226) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle page boundary
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  // Dotted inner guideline
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Faint blank page label
  ctx.setLineDash([]);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BLANK PAGE', width / 2, height / 2);

  return canvas.toDataURL('image/png');
}

/**
 * 1. MERGE PDFs (iLovePDF Style: multi-file, reorderable, per-file rotation)
 */
export async function mergePdfs(files, options = {}, onProgress) {
  if (typeof options === 'function') {
    onProgress = options;
    options = {};
  }
  const mergedPdf = await PDFDocument.create();
  const totalFiles = files.length;
  const rotations = options.rotations || {};

  for (let i = 0; i < totalFiles; i++) {
    if (onProgress) onProgress(Math.round(((i) / totalFiles) * 85), `Reading file ${i + 1} of ${totalFiles}: ${files[i].name}...`);
    const buffer = await readFileAsArrayBuffer(files[i]);
    const pdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());

    const fileRot = rotations[i] || 0;
    copiedPages.forEach((page) => {
      if (fileRot) {
        const baseRot = page.getRotation().angle || 0;
        page.setRotation(degrees(((baseRot + fileRot) % 360 + 360) % 360));
      }
      mergedPdf.addPage(page);
    });
  }

  if (onProgress) onProgress(90, 'Generating final merged PDF...');
  const mergedBytes = await mergedPdf.save();
  if (onProgress) onProgress(100, 'Done!');

  let defaultName = 'merged_document.pdf';
  if (files[0] && files[0].name) {
    defaultName = files[0].name.replace(/\.[^/.]+$/, '') + '_merged.pdf';
  }
  let finalName = options.filename && options.filename.trim() ? options.filename.trim() : defaultName;
  if (!finalName.toLowerCase().endsWith('.pdf')) finalName += '.pdf';

  return {
    filename: finalName,
    data: mergedBytes,
    type: 'pdf',
    size: mergedBytes.byteLength,
  };
}

/**
 * 2. SPLIT PDF (iLovePDF Style: extract all, visual click selected, custom ranges)
 */
export async function splitPdf(file, options = { mode: 'all', range: '1', selectedPages: [], merge: true }, onProgress) {
  const buffer = await readFileAsArrayBuffer(file);
  const originalPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = originalPdf.getPageCount();
  const baseName = file.name.replace(/\.[^/.]+$/, '');

  if (options.mode === 'all') {
    // Split each page into its own PDF and zip them
    const zip = new JSZip();

    for (let i = 0; i < totalPages; i++) {
      if (onProgress) onProgress(Math.round(((i) / totalPages) * 90), `Extracting page ${i + 1} of ${totalPages}...`);
      const newDoc = await PDFDocument.create();
      const [copiedPage] = await newDoc.copyPages(originalPdf, [i]);
      newDoc.addPage(copiedPage);
      const pageBytes = await newDoc.save();
      zip.file(`${baseName}_page_${i + 1}.pdf`, pageBytes);
    }

    if (onProgress) onProgress(95, 'Compressing archive...');
    const zipBlob = await zip.generateAsync({ type: 'uint8array' });
    if (onProgress) onProgress(100, 'Done!');

    return {
      filename: `${baseName}_split_pages.zip`,
      data: zipBlob,
      type: 'zip',
      size: zipBlob.byteLength,
    };
  } else if (options.mode === 'selected') {
    // Selected pages via interactive card click (e.g. [0, 2, 4])
    const indices = Array.isArray(options.selectedPages) && options.selectedPages.length > 0
      ? options.selectedPages.filter(p => p >= 0 && p < totalPages)
      : [0];

    if (indices.length === 0) {
      throw new Error('Please select at least one page to extract.');
    }

    if (options.merge !== false) {
      // Combine selected pages into one PDF
      if (onProgress) onProgress(50, 'Extracting selected pages...');
      const newDoc = await PDFDocument.create();
      const copiedPages = await newDoc.copyPages(originalPdf, indices);
      copiedPages.forEach(p => newDoc.addPage(p));

      if (onProgress) onProgress(90, 'Saving extracted PDF...');
      const pdfBytes = await newDoc.save();
      if (onProgress) onProgress(100, 'Done!');

      return {
        filename: `${baseName}_extracted.pdf`,
        data: pdfBytes,
        type: 'pdf',
        size: pdfBytes.byteLength,
      };
    } else {
      // Individual PDFs zipped
      const zip = new JSZip();
      for (let i = 0; i < indices.length; i++) {
        const pageIdx = indices[i];
        if (onProgress) onProgress(Math.round(((i) / indices.length) * 90), `Extracting page ${pageIdx + 1}...`);
        const newDoc = await PDFDocument.create();
        const [copiedPage] = await newDoc.copyPages(originalPdf, [pageIdx]);
        newDoc.addPage(copiedPage);
        const pageBytes = await newDoc.save();
        zip.file(`${baseName}_page_${pageIdx + 1}.pdf`, pageBytes);
      }
      const zipBlob = await zip.generateAsync({ type: 'uint8array' });
      if (onProgress) onProgress(100, 'Done!');

      return {
        filename: `${baseName}_selected_pages.zip`,
        data: zipBlob,
        type: 'zip',
        size: zipBlob.byteLength,
      };
    }
  } else {
    // Custom page range, e.g. "1-3, 5"
    const pageIndices = parsePageRanges(options.range || '1', totalPages);
    if (pageIndices.length === 0) {
      throw new Error('No valid pages found in the specified range.');
    }

    if (onProgress) onProgress(50, 'Extracting selected pages...');
    const newDoc = await PDFDocument.create();
    const copiedPages = await newDoc.copyPages(originalPdf, pageIndices);
    copiedPages.forEach(p => newDoc.addPage(p));

    if (onProgress) onProgress(90, 'Saving extracted PDF...');
    const pdfBytes = await newDoc.save();
    if (onProgress) onProgress(100, 'Done!');

    return {
      filename: `${baseName}_extracted.pdf`,
      data: pdfBytes,
      type: 'pdf',
      size: pdfBytes.byteLength,
    };
  }
}

/**
 * Helper to parse ranges like "1-3, 5, 8-10" into 0-indexed integer array
 */
function parsePageRanges(rangeStr, totalPages) {
  const parts = rangeStr.split(',').map(s => s.trim()).filter(Boolean);
  const pageSet = new Set();

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Math.max(1, parseInt(startStr, 10) || 1);
      const end = Math.min(totalPages, parseInt(endStr, 10) || totalPages);
      for (let p = start; p <= end; p++) {
        pageSet.add(p - 1);
      }
    } else {
      const page = parseInt(part, 10);
      if (page >= 1 && page <= totalPages) {
        pageSet.add(page - 1);
      }
    }
  }

  return Array.from(pageSet).sort((a, b) => a - b);
}

/**
 * 3. COMPRESS PDF
 *
 * Re-encodes the large JPEG images inside the PDF at a lower quality / resolution
 * and re-packs the file. Text, fonts, links and vector graphics are left untouched,
 * so the document stays searchable and selectable. Files that are already
 * optimised are returned unchanged and reported honestly (0% saved).
 */
export async function compressPdf(file, level = 'recommended', onProgress) {
  const originalSize = file.size;
  if (onProgress) onProgress(10, 'Reading document...');
  const buffer = await readFileAsArrayBuffer(file);

  const preset = {
    low: { quality: 0.85, maxDim: 2600 },
    recommended: { quality: 0.7, maxDim: 1800 },
    extreme: { quality: 0.5, maxDim: 1200 },
  }[level] || { quality: 0.7, maxDim: 1800 };

  let doc;
  try {
    doc = await PDFDocument.load(buffer, { updateMetadata: false });
  } catch (e) {
    throw new UserFacingError('This PDF could not be read. It may be damaged or password protected.');
  }

  const ctx = doc.context;
  const images = [];
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (d.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
    if (d.get(PDFName.of('ImageMask'))) continue;
    let filter = d.get(PDFName.of('Filter'));
    if (filter instanceof PDFArray && filter.size() === 1) filter = filter.get(0);
    if (filter !== PDFName.of('DCTDecode')) continue; // JPEG images only
    const cs = d.get(PDFName.of('ColorSpace'));
    if (cs === PDFName.of('DeviceCMYK') || d.get(PDFName.of('Decode'))) continue;
    if (obj.contents.length < 20 * 1024) continue; // not worth touching small images
    images.push({ ref, obj });
  }

  let done = 0;
  for (const { ref, obj } of images) {
    done++;
    if (onProgress) onProgress(15 + Math.round((done / images.length) * 70), `Optimizing image ${done} of ${images.length}...`);
    try {
      const bitmap = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }));
      const scale = Math.min(1, preset.maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c2d = canvas.getContext('2d');
      c2d.fillStyle = '#ffffff';
      c2d.fillRect(0, 0, w, h);
      c2d.drawImage(bitmap, 0, 0, w, h);
      bitmap.close?.();
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', preset.quality));
      if (!blob) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.length >= obj.contents.length * 0.92) continue; // no meaningful gain: keep original

      const dict = obj.dict.clone(ctx);
      dict.set(PDFName.of('Width'), PDFNumber.of(w));
      dict.set(PDFName.of('Height'), PDFNumber.of(h));
      dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
      dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
      dict.delete(PDFName.of('DecodeParms'));
      ctx.assign(ref, PDFRawStream.of(dict, bytes));
    } catch (e) {
      console.warn('Skipped an image that could not be re-encoded', e);
    }
  }

  if (onProgress) onProgress(90, 'Packing document...');
  const optimized = await doc.save({ useObjectStreams: true });
  const best = optimized.byteLength < originalSize ? optimized : new Uint8Array(buffer);
  const compressedSize = best.byteLength;
  const savedPercent = Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 100));
  const hasText = await pdfHasSelectableText(buffer);
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_compressed.pdf',
    data: best,
    type: 'pdf',
    originalSize,
    compressedSize,
    savedPercent,
    note: savedPercent === 0
      ? 'This PDF is already well optimized, so its size is unchanged. Text-only PDFs and PDFs without large JPEG images cannot be reduced much without lowering quality.'
      : hasText
        ? 'Text stays selectable and searchable. Only large images were optimized.'
        : 'Only the page images were re-compressed. This PDF has no selectable text (it looks like a scan).',
  };
}

/** True when the first few pages contain real text, not just images. */
async function pdfHasSelectableText(buffer) {
  let task;
  try {
    task = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)), password: '' });
    const pdf = await task.promise;
    const n = Math.min(pdf.numPages, 3);
    for (let i = 1; i <= n; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      if (tc.items.some((it) => it.str && it.str.trim())) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    try { await task?.destroy(); } catch { /* ignore */ }
  }
}

/**
 * 4. ROTATE PDF (iLovePDF Style: visual per-page or global)
 */
export async function rotatePdf(file, angle = 90, selectedPages = 'all', onProgress) {
  if (onProgress) onProgress(20, 'Loading PDF document...');
  const buffer = await readFileAsArrayBuffer(file);
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = pdfDoc.getPageCount();

  const pages = pdfDoc.getPages();

  if (onProgress) onProgress(60, `Rotating pages...`);

  pages.forEach((page, index) => {
    let addAngle = angle;
    if (typeof selectedPages === 'object' && selectedPages !== null && selectedPages[index] !== undefined) {
      addAngle = selectedPages[index];
    } else if (selectedPages === 'first' && index !== 0) {
      addAngle = 0;
    }

    if (addAngle) {
      const currentRotation = page.getRotation().angle || 0;
      page.setRotation(degrees(((currentRotation + addAngle) % 360 + 360) % 360));
    }
  });

  if (onProgress) onProgress(90, 'Saving rotated document...');
  const pdfBytes = await pdfDoc.save();
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_rotated.pdf',
    data: pdfBytes,
    type: 'pdf',
    size: pdfBytes.byteLength,
  };
}

/**
 * 5. ORGANIZE / REORDER / ROTATE / BLANK PAGES (iLovePDF Style)
 */
export async function organizePdf(pagesOrFile, filesOrPageOrder, optionsOrProgress, maybeProgress) {
  // Support legacy signature: organizePdf(file, pageOrder, onProgress)
  if (pagesOrFile instanceof File && Array.isArray(filesOrPageOrder) && typeof filesOrPageOrder[0] === 'number') {
    const file = pagesOrFile;
    const pageOrder = filesOrPageOrder;
    const onProgress = typeof optionsOrProgress === 'function' ? optionsOrProgress : maybeProgress;

    if (onProgress) onProgress(20, 'Loading document...');
    const buffer = await readFileAsArrayBuffer(file);
    const originalPdf = await PDFDocument.load(buffer, { ignoreEncryption: true });

    const newDoc = await PDFDocument.create();
    if (onProgress) onProgress(50, 'Reorganizing pages...');
    const copiedPages = await newDoc.copyPages(originalPdf, pageOrder);
    copiedPages.forEach(p => newDoc.addPage(p));

    if (onProgress) onProgress(90, 'Saving reorganized PDF...');
    const pdfBytes = await newDoc.save();
    if (onProgress) onProgress(100, 'Done!');

    return {
      filename: file.name.replace(/\.[^/.]+$/, '') + '_organized.pdf',
      data: pdfBytes,
      type: 'pdf',
      size: pdfBytes.byteLength,
    };
  }

  // Full iLovePDF-style organize:
  // organizePdf(pagesList, filesList, { filename }, onProgress)
  const pagesList = Array.isArray(pagesOrFile) ? pagesOrFile : [];
  const filesList = Array.isArray(filesOrPageOrder) ? filesOrPageOrder : [filesOrPageOrder];
  const options = (typeof optionsOrProgress === 'object' && optionsOrProgress !== null) ? optionsOrProgress : {};
  const onProgress = typeof optionsOrProgress === 'function' ? optionsOrProgress : maybeProgress;

  if (onProgress) onProgress(10, 'Initializing PDF organizer...');
  const newDoc = await PDFDocument.create();

  // Cache loaded source documents to avoid re-parsing same PDF multiple times
  const loadedDocs = new Map();
  const totalPages = pagesList.length;

  for (let i = 0; i < totalPages; i++) {
    const item = pagesList[i];
    const pct = Math.round(15 + ((i + 1) / totalPages) * 75);
    if (onProgress) onProgress(pct, `Arranging page ${i + 1} of ${totalPages}...`);

    if (item.isBlank) {
      // Standard A4: 595.28 x 841.89 points
      newDoc.addPage([595.28, 841.89]);
    } else {
      const file = filesList[item.fileIndex];
      if (!file) continue;

      if (!loadedDocs.has(item.fileIndex)) {
        const buffer = await readFileAsArrayBuffer(file);
        const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
        loadedDocs.set(item.fileIndex, doc);
      }

      const srcDoc = loadedDocs.get(item.fileIndex);
      const [copiedPage] = await newDoc.copyPages(srcDoc, [item.pageIndex]);

      if (item.rotation) {
        const baseAngle = copiedPage.getRotation().angle || 0;
        const finalAngle = ((baseAngle + item.rotation) % 360 + 360) % 360;
        copiedPage.setRotation(degrees(finalAngle));
      }

      newDoc.addPage(copiedPage);
    }
  }

  if (onProgress) onProgress(92, 'Finalizing output PDF document...');
  const pdfBytes = await newDoc.save();
  if (onProgress) onProgress(100, 'Organized PDF ready!');

  let defaultName = 'organized_document.pdf';
  if (filesList[0] && filesList[0].name) {
    defaultName = filesList[0].name.replace(/\.[^/.]+$/, '') + '_organized.pdf';
  }
  let finalName = options.filename && options.filename.trim() ? options.filename.trim() : defaultName;
  if (!finalName.toLowerCase().endsWith('.pdf')) {
    finalName += '.pdf';
  }

  return {
    filename: finalName,
    data: pdfBytes,
    type: 'pdf',
    size: pdfBytes.byteLength,
  };
}

/**
 * 6. PDF TO IMAGES (JPG / PNG)
 */
export async function pdfToImages(file, format = 'jpg', scale = 1.5, onProgress) {
  const buffer = await readFileAsArrayBuffer(file);
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;

  const images = [];
  const zip = new JSZip();
  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';

  for (let i = 1; i <= numPages; i++) {
    if (onProgress) onProgress(Math.round(((i) / numPages) * 85), `Rendering page ${i} of ${numPages}...`);
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');

    // Fill white background for JPG
    if (format === 'jpg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL(mimeType, 0.92);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, mimeType, 0.92));
    const arrayBuffer = await blob.arrayBuffer();

    images.push({
      page: i,
      dataUrl,
      width: viewport.width,
      height: viewport.height,
    });

    zip.file(`${baseName}_page_${i}.${ext}`, arrayBuffer);
  }

  if (numPages === 1) {
    if (onProgress) onProgress(100, 'Done!');
    return {
      filename: `${baseName}_page_1.${ext}`,
      data: await fetch(images[0].dataUrl).then(r => r.arrayBuffer()),
      type: ext,
      images,
      singleImage: images[0].dataUrl,
    };
  }

  if (onProgress) onProgress(92, 'Packaging ZIP archive...');
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: `${baseName}_images.zip`,
    data: zipBytes,
    type: 'zip',
    images,
  };
}

/**
 * 7. IMAGES TO PDF
 */
export async function imagesToPdf(files, options = { orientation: 'portrait', margin: 20 }, onProgress) {
  const pdfDoc = await PDFDocument.create();
  const total = files.length;

  for (let i = 0; i < total; i++) {
    if (onProgress) onProgress(Math.round(((i) / total) * 85), `Processing image ${i + 1} of ${total}...`);
    const file = files[i];
    const buffer = await readFileAsArrayBuffer(file);

    let embeddedImage;
    if (file.type === 'image/jpeg' || file.name.match(/\.(jpg|jpeg)$/i)) {
      embeddedImage = await pdfDoc.embedJpg(buffer);
    } else if (file.type === 'image/png' || file.name.match(/\.png$/i)) {
      embeddedImage = await pdfDoc.embedPng(buffer);
    } else {
      // Fallback for other formats via canvas
      const img = new Image();
      const url = URL.createObjectURL(file);
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise(r => canvas.toBlob(r, 'image/png'));
      const pngBuf = await pngBlob.arrayBuffer();
      embeddedImage = await pdfDoc.embedPng(pngBuf);
    }

    const { width: imgW, height: imgH } = embeddedImage;
    const margin = options.margin !== undefined ? parseInt(options.margin, 10) : 20;

    // Standard A4 dimensions: 595.28 x 841.89
    let isLandscape = false;
    if (options.orientation === 'landscape') {
      isLandscape = true;
    } else if (options.orientation === 'auto') {
      isLandscape = imgW > imgH;
    }

    let pageW = isLandscape ? 841.89 : 595.28;
    let pageH = isLandscape ? 595.28 : 841.89;

    const availableW = Math.max(10, pageW - margin * 2);
    const availableH = Math.max(10, pageH - margin * 2);

    const scale = Math.min(availableW / imgW, availableH / imgH, 1);
    const drawW = imgW * scale;
    const drawH = imgH * scale;

    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(embeddedImage, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  if (onProgress) onProgress(90, 'Assembling PDF...');
  const pdfBytes = await pdfDoc.save();
  if (onProgress) onProgress(100, 'Done!');

  let outName = options.filename && options.filename.trim() ? options.filename.trim() : 'converted_images.pdf';
  if (!outName.toLowerCase().endsWith('.pdf')) outName += '.pdf';

  return {
    filename: outName,
    data: pdfBytes,
    type: 'pdf',
    size: pdfBytes.byteLength,
  };
}

/**
 * 8. PDF TO TEXT
 */
export async function pdfToText(file, onProgress) {
  const buffer = await readFileAsArrayBuffer(file);
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;
  let fullText = '';
  const pageTexts = [];

  for (let i = 1; i <= numPages; i++) {
    if (onProgress) onProgress(Math.round(((i) / numPages) * 90), `Extracting text from page ${i} of ${numPages}...`);
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map(item => item.str);
    const pageStr = strings.join(' ');
    pageTexts.push({ page: i, text: pageStr });
    fullText += `\n--- PAGE ${i} ---\n\n${pageStr}\n`;
  }

  if (onProgress) onProgress(100, 'Done!');

  const encoder = new TextEncoder();
  const textBytes = encoder.encode(fullText.trim());

  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_extracted_text.txt',
    data: textBytes,
    text: fullText.trim(),
    pageTexts,
    type: 'txt',
    stats: {
      pages: numPages,
      words: fullText.trim().split(/\s+/).filter(Boolean).length,
      characters: fullText.length,
    }
  };
}

/**
 * 9. WATERMARK PDF (iLovePDF Style: centered diagonal & precision placement)
 */
export async function watermarkPdf(file, options = {}, onProgress) {
  const {
    text = 'CONFIDENTIAL',
    fontSize = 44,
    colorHex = '#e11d48',
    opacity = 0.35,
    rotation = 45,
    position = 'center', // 'center' | 'top' | 'bottom' | 'diagonal'
  } = options;

  if (onProgress) onProgress(20, 'Loading document...');
  const buffer = await readFileAsArrayBuffer(file);
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const color = hexToRgb(colorHex);

  const pages = pdfDoc.getPages();
  const total = pages.length;

  for (let i = 0; i < total; i++) {
    if (onProgress) onProgress(20 + Math.round((i / total) * 70), `Watermarking page ${i + 1} of ${total}...`);
    const page = pages[i];
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const textHeight = font.heightAtSize(fontSize);

    const rotAngle = parseFloat(rotation);
    const rad = (rotAngle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Center diagonal alignment math
    let x = width / 2 - (textWidth / 2) * cos + (textHeight / 2) * sin;
    let y = height / 2 - (textWidth / 2) * sin - (textHeight / 2) * cos;

    if (position === 'top') {
      x = (width - textWidth) / 2;
      y = height - 80;
    } else if (position === 'bottom') {
      x = (width - textWidth) / 2;
      y = 60;
    } else if (position === 'center' && rotAngle === 0) {
      x = (width - textWidth) / 2;
      y = (height - textHeight) / 2;
    }

    page.drawText(text, {
      x,
      y,
      size: fontSize,
      font,
      color,
      opacity: Math.min(1, Math.max(0.05, parseFloat(opacity))),
      rotate: degrees(rotAngle),
    });
  }

  if (onProgress) onProgress(95, 'Saving watermarked document...');
  const pdfBytes = await pdfDoc.save();
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_watermarked.pdf',
    data: pdfBytes,
    type: 'pdf',
    size: pdfBytes.byteLength,
  };
}

/**
 * 10. ADD PAGE NUMBERS (iLovePDF Style: 6 positions, cover page skip, format styles)
 */
export async function addPageNumbers(file, options = {}, onProgress) {
  const {
    format = 'page_of_total', // 'number' | 'page_x' | 'page_of_total'
    position = 'bottom-center', // 'bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'
    fontSize = 11,
    startNum = 1,
    skipFirstPage = false,
    colorHex = '#555555',
  } = options;

  if (onProgress) onProgress(20, 'Loading document...');
  const buffer = await readFileAsArrayBuffer(file);
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const color = hexToRgb(colorHex);

  const pages = pdfDoc.getPages();
  const total = pages.length;

  for (let i = 0; i < total; i++) {
    if (skipFirstPage && i === 0) continue;
    if (onProgress) onProgress(20 + Math.round((i / total) * 70), `Numbering page ${i + 1} of ${total}...`);
    const page = pages[i];
    const { width, height } = page.getSize();
    const currentNum = i + parseInt(startNum, 10);

    let label = '';
    if (format === 'number') label = `${currentNum}`;
    else if (format === 'page_x') label = `Page ${currentNum}`;
    else label = `Page ${currentNum} of ${total}`;

    const textWidth = font.widthOfTextAtSize(label, fontSize);

    let x = (width - textWidth) / 2;
    let y = 30;

    if (position === 'bottom-right') {
      x = width - textWidth - 40;
      y = 30;
    } else if (position === 'bottom-left') {
      x = 40;
      y = 30;
    } else if (position === 'bottom-center') {
      x = (width - textWidth) / 2;
      y = 30;
    } else if (position === 'top-center') {
      x = (width - textWidth) / 2;
      y = height - 40;
    } else if (position === 'top-right') {
      x = width - textWidth - 40;
      y = height - 40;
    } else if (position === 'top-left') {
      x = 40;
      y = height - 40;
    }

    page.drawText(label, {
      x,
      y,
      size: fontSize,
      font,
      color,
    });
  }

  if (onProgress) onProgress(95, 'Saving numbered PDF...');
  const pdfBytes = await pdfDoc.save();
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_numbered.pdf',
    data: pdfBytes,
    type: 'pdf',
    size: pdfBytes.byteLength,
  };
}

/**
 * 11. PROTECT PDF — real AES-256 encryption (qpdf, running locally in WebAssembly).
 * The password is required to open the file in any PDF reader.
 */
export async function protectPdf(file, password, onProgress) {
  if (!password) throw new UserFacingError('Enter a password to protect this PDF.');
  if (onProgress) onProgress(20, 'Reading document...');
  const buffer = await readFileAsArrayBuffer(file);
  if (onProgress) onProgress(45, 'Encrypting with AES-256...');
  const { code, out, log } = await runQpdf(buffer, ['--encrypt', password, randomSecret(), '256', '--']);
  if (!out || code === 2) {
    throw new UserFacingError('This PDF could not be encrypted. It may be damaged.');
  }
  if (onProgress) onProgress(100, 'Done!');
  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_protected.pdf',
    data: out,
    type: 'pdf',
    size: out.byteLength,
    note: 'Encrypted with AES-256. Keep your password safe: it cannot be recovered.',
  };
}

/**
 * 12. UNLOCK PDF — decrypts with the supplied password (qpdf, local WebAssembly).
 * Also removes owner restrictions (printing / copying locks) from PDFs that open without a password.
 */
export async function unlockPdf(file, password, onProgress) {
  if (onProgress) onProgress(20, 'Reading document...');
  const buffer = await readFileAsArrayBuffer(file);
  const head = new TextDecoder('latin1').decode(new Uint8Array(buffer));
  if (!head.includes('/Encrypt')) {
    throw new UserFacingError('This PDF is not password protected or restricted, so there is nothing to unlock.');
  }
  if (onProgress) onProgress(50, 'Decrypting document...');
  const { code, out, log } = await runQpdf(buffer, [`--password=${password || ''}`, '--decrypt']);
  if (!out || code === 2) {
    // qpdf does not expose its message here, so ask pdf.js what is wrong with the password.
    const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)), password: password || '' });
    try {
      await task.promise;
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        throw new UserFacingError(
          e.code === 2 || password
            ? 'Incorrect password. Please check it and try again.'
            : 'This PDF needs a password to open. Enter it and try again.'
        );
      }
    } finally {
      task.destroy();
    }
    throw new UserFacingError('This PDF could not be unlocked. It may be damaged or use an unsupported security method.');
  }
  if (onProgress) onProgress(100, 'Done!');
  return {
    filename: file.name.replace(/\.[^/.]+$/, '') + '_unlocked.pdf',
    data: out,
    type: 'pdf',
    size: out.byteLength,
    note: 'Password and restrictions removed.',
  };
}

/**
 * Trigger file download directly in browser
 */
export function downloadFile(data, filename, mimeType = 'application/pdf') {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * 13. CONVERT PNG TO JPG (Single or Batch - like png2jpg.com)
 */
export async function convertPngToJpg(files, options = { quality: 0.92, bgColor: '#ffffff' }, onProgress) {
  const total = files.length;
  const convertedList = [];
  const zip = new JSZip();

  for (let i = 0; i < total; i++) {
    if (onProgress) onProgress(Math.round(((i) / total) * 90), `Converting PNG ${i + 1} of ${total}...`);
    const file = files[i];
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = objUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');

    // Fill background (default white) to resolve PNG transparency
    ctx.fillStyle = options.bgColor || '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(objUrl);

    const quality = options.quality !== undefined ? parseFloat(options.quality) : 0.92;
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
    const arrayBuffer = await blob.arrayBuffer();
    const newName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';

    convertedList.push({
      originalName: file.name,
      filename: newName,
      dataUrl: canvas.toDataURL('image/jpeg', quality),
      blob,
      size: blob.size,
    });

    zip.file(newName, arrayBuffer);
  }

  if (total === 1) {
    if (onProgress) onProgress(100, 'Done!');
    const item = convertedList[0];
    const arrayBuffer = await item.blob.arrayBuffer();
    return {
      filename: item.filename,
      data: arrayBuffer,
      type: 'jpg',
      size: item.size,
      items: convertedList,
      singleImage: item.dataUrl,
    };
  }

  if (onProgress) onProgress(95, 'Packaging ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'uint8array' });
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: 'converted_jpg_images.zip',
    data: zipBlob,
    type: 'zip',
    size: zipBlob.byteLength,
    items: convertedList,
  };
}

/**
 * 14. CONVERT JPG TO PNG (Single or Batch)
 */
export async function convertJpgToPng(files, options = {}, onProgress) {
  const total = files.length;
  const convertedList = [];
  const zip = new JSZip();

  for (let i = 0; i < total; i++) {
    if (onProgress) onProgress(Math.round(((i) / total) * 90), `Converting JPG ${i + 1} of ${total}...`);
    const file = files[i];
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = objUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(objUrl);

    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    const arrayBuffer = await blob.arrayBuffer();
    const newName = file.name.replace(/\.[^/.]+$/, '') + '.png';

    convertedList.push({
      originalName: file.name,
      filename: newName,
      dataUrl: canvas.toDataURL('image/png'),
      blob,
      size: blob.size,
    });

    zip.file(newName, arrayBuffer);
  }

  if (total === 1) {
    if (onProgress) onProgress(100, 'Done!');
    const item = convertedList[0];
    const arrayBuffer = await item.blob.arrayBuffer();
    return {
      filename: item.filename,
      data: arrayBuffer,
      type: 'png',
      size: item.size,
      items: convertedList,
      singleImage: item.dataUrl,
    };
  }

  if (onProgress) onProgress(95, 'Packaging ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'uint8array' });
  if (onProgress) onProgress(100, 'Done!');

  return {
    filename: 'converted_png_images.zip',
    data: zipBlob,
    type: 'zip',
    size: zipBlob.byteLength,
    items: convertedList,
  };
}

/**
 * Generate a sample PNG or JPG image in memory for instant testing
 */
export async function createSampleImage(format = 'png') {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');

  if (format === 'jpg') {
    ctx.fillStyle = '#005043';
    ctx.fillRect(0, 0, 600, 400);
  } else {
    // Transparent PNG with stylish rounded card
    ctx.clearRect(0, 0, 600, 400);
    ctx.fillStyle = '#005043';
    ctx.beginPath();
    ctx.roundRect(30, 30, 540, 340, 24);
    ctx.fill();
  }

  // Draw gold circle badge
  ctx.fillStyle = '#dcbd54';
  ctx.beginPath();
  ctx.arc(300, 150, 55, 0, Math.PI * 2);
  ctx.fill();

  // Draw text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Thinkcone Tools', 300, 260);

  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#dcbd54';
  ctx.fillText(`Sample ${format.toUpperCase()} Image • Centre of thinking`, 300, 295);

  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise(r => canvas.toBlob(r, mime, 0.95));
  return new File([blob], `sample-graphic.${format}`, { type: mime });
}

/**
 * Convert Data URL to Uint8Array
 */
function dataUrlToUint8Array(dataUrl) {
  const parts = dataUrl.split(',');
  const base64 = parts[1] || parts[0];
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * APPLY PDF EDITS (Sejda-style PDF Editor Engine)
 * Takes original PDF file and user annotations across pages,
 * embeds fonts, whiteout rectangles, signatures, freehand drawings,
 * text, shapes, highlights, and checkmarks into native PDF vectors.
 */
export async function applyPdfEdits(file, pagesEdits, onProgress) {
  if (onProgress) onProgress(15, 'Loading original document...');
  const buffer = await readFileAsArrayBuffer(file);
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });

  if (onProgress) onProgress(30, 'Embedding standard fonts...');
  const fonts = {
    helvetica: await pdfDoc.embedFont(StandardFonts.Helvetica),
    helveticaBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    helveticaOblique: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    helveticaBoldOblique: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    times: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    timesBold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    timesItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    timesBoldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    courier: await pdfDoc.embedFont(StandardFonts.Courier),
    courierBold: await pdfDoc.embedFont(StandardFonts.CourierBold),
    courierOblique: await pdfDoc.embedFont(StandardFonts.CourierOblique),
    courierBoldOblique: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
  };

  const totalPages = pdfDoc.getPageCount();

  for (let i = 0; i < totalPages; i++) {
    const pageIndex = i;
    const pageData = pagesEdits[pageIndex];
    if (!pageData || !pageData.edits || pageData.edits.length === 0) continue;

    const page = pdfDoc.getPage(pageIndex);
    const { width: pdfWidth, height: pdfHeight } = page.getSize();
    const viewportWidth = pageData.viewportWidth || pdfWidth;
    const viewportHeight = pageData.viewportHeight || pdfHeight;
    const scaleX = pdfWidth / viewportWidth;
    const scaleY = pdfHeight / viewportHeight;

    if (onProgress) {
      const pct = Math.round(30 + ((i + 1) / totalPages) * 55);
      onProgress(pct, `Applying edits to page ${i + 1} of ${totalPages}...`);
    }

    for (const edit of pageData.edits) {
      try {
        switch (edit.type) {
          case 'whiteout': {
            const x = edit.x * scaleX;
            const w = edit.width * scaleX;
            const h = edit.height * scaleY;
            const y = pdfHeight - (edit.y * scaleY) - h;
            page.drawRectangle({
              x,
              y,
              width: Math.max(1, w),
              height: Math.max(1, h),
              color: hexToRgb(edit.color || '#ffffff'),
            });
            break;
          }

          case 'highlight': {
            const x = edit.x * scaleX;
            const w = edit.width * scaleX;
            const h = edit.height * scaleY;
            const y = pdfHeight - (edit.y * scaleY) - h;
            page.drawRectangle({
              x,
              y,
              width: Math.max(1, w),
              height: Math.max(1, h),
              color: hexToRgb(edit.color || '#fef08a'),
              opacity: edit.opacity || 0.45,
            });
            break;
          }

          case 'shape': {
            const x = edit.x * scaleX;
            const w = edit.width * scaleX;
            const h = edit.height * scaleY;
            const y = pdfHeight - (edit.y * scaleY) - h;
            const strokeW = (edit.strokeWidth || 2) * scaleX;
            const strokeColor = edit.strokeColor && edit.strokeColor !== 'transparent' ? hexToRgb(edit.strokeColor) : undefined;
            const fillColor = edit.fillColor && edit.fillColor !== 'transparent' ? hexToRgb(edit.fillColor) : undefined;

            if (edit.shapeType === 'circle') {
              const xCenter = x + w / 2;
              const yCenter = y + h / 2;
              page.drawEllipse({
                x: xCenter,
                y: yCenter,
                xScale: Math.max(1, w / 2),
                yScale: Math.max(1, h / 2),
                borderWidth: strokeColor ? strokeW : 0,
                borderColor: strokeColor,
                color: fillColor,
              });
            } else if (edit.shapeType === 'line') {
              page.drawLine({
                start: { x: edit.x * scaleX, y: pdfHeight - (edit.y * scaleY) },
                end: { x: (edit.x + edit.width) * scaleX, y: pdfHeight - ((edit.y + edit.height) * scaleY) },
                thickness: strokeW,
                color: strokeColor || hexToRgb('#000000'),
              });
            } else {
              // rectangle
              page.drawRectangle({
                x,
                y,
                width: Math.max(1, w),
                height: Math.max(1, h),
                borderWidth: strokeColor ? strokeW : 0,
                borderColor: strokeColor,
                color: fillColor,
              });
            }
            break;
          }

          case 'text': {
            // Never print an untouched placeholder or an empty box into the document
            if (!edit.isReplacement && (!String(edit.text || '').trim() || edit.text === 'Type text here')) break;
            let fontToUse = fonts.helvetica;
            const family = (edit.fontFamily || 'helvetica').toLowerCase();
            const bold = Boolean(edit.isBold);
            const italic = Boolean(edit.isItalic);

            if (family.includes('times')) {
              fontToUse = bold && italic ? fonts.timesBoldItalic : bold ? fonts.timesBold : italic ? fonts.timesItalic : fonts.times;
            } else if (family.includes('courier')) {
              fontToUse = bold && italic ? fonts.courierBoldOblique : bold ? fonts.courierBold : italic ? fonts.courierOblique : fonts.courier;
            } else {
              fontToUse = bold && italic ? fonts.helveticaBoldOblique : bold ? fonts.helveticaBold : italic ? fonts.helveticaOblique : fonts.helvetica;
            }

            const fontSizePdf = (edit.fontSize || 16) * scaleY;
            const textColor = hexToRgb(edit.fontColor || '#000000');
            const textX = edit.x * scaleX;
            const lines = (edit.text || '').split('\n');
            const lineHeight = fontSizePdf * 1.25;

            lines.forEach((lineText, lineIdx) => {
              if (lineText.length === 0) return;
              const textBaselineY = pdfHeight - (edit.y * scaleY) - (fontSizePdf * 0.85) - (lineIdx * lineHeight);
              page.drawText(lineText, {
                x: textX,
                y: textBaselineY,
                size: fontSizePdf,
                font: fontToUse,
                color: textColor,
              });
            });
            break;
          }

          case 'draw': {
            const points = edit.points || [];
            if (points.length < 2) break;
            const strokeW = (edit.strokeWidth || 2) * scaleX;
            const strokeColor = hexToRgb(edit.strokeColor || '#000000');

            for (let p = 0; p < points.length - 1; p++) {
              const p1 = points[p];
              const p2 = points[p + 1];
              page.drawLine({
                start: { x: p1.x * scaleX, y: pdfHeight - (p1.y * scaleY) },
                end: { x: p2.x * scaleX, y: pdfHeight - (p2.y * scaleY) },
                thickness: strokeW,
                color: strokeColor,
              });
            }
            break;
          }

          case 'image':
          case 'signature': {
            if (!edit.dataUrl) break;
            const isPng = edit.dataUrl.startsWith('data:image/png');
            const imageBytes = dataUrlToUint8Array(edit.dataUrl);
            const embeddedImage = isPng
              ? await pdfDoc.embedPng(imageBytes)
              : await pdfDoc.embedJpg(imageBytes);

            const x = edit.x * scaleX;
            const w = edit.width * scaleX;
            const h = edit.height * scaleY;
            const y = pdfHeight - (edit.y * scaleY) - h;

            page.drawImage(embeddedImage, {
              x,
              y,
              width: Math.max(1, w),
              height: Math.max(1, h),
            });
            break;
          }

          case 'checkmark': {
            const size = (edit.size || 24);
            const w = size * scaleX;
            const h = size * scaleY;
            const x = edit.x * scaleX;
            const y = pdfHeight - (edit.y * scaleY) - h;
            const checkColor = hexToRgb(edit.color || '#005043');

            if (edit.kind === 'check') {
              page.drawLine({
                start: { x: x + w * 0.15, y: y + h * 0.45 },
                end: { x: x + w * 0.42, y: y + h * 0.15 },
                thickness: 2.5 * scaleX,
                color: checkColor,
              });
              page.drawLine({
                start: { x: x + w * 0.42, y: y + h * 0.15 },
                end: { x: x + w * 0.88, y: y + h * 0.88 },
                thickness: 2.5 * scaleX,
                color: checkColor,
              });
            } else if (edit.kind === 'cross') {
              page.drawLine({
                start: { x: x + w * 0.2, y: y + h * 0.2 },
                end: { x: x + w * 0.8, y: y + h * 0.8 },
                thickness: 2.5 * scaleX,
                color: checkColor,
              });
              page.drawLine({
                start: { x: x + w * 0.2, y: y + h * 0.8 },
                end: { x: x + w * 0.8, y: y + h * 0.2 },
                thickness: 2.5 * scaleX,
                color: checkColor,
              });
            } else {
              // box
              page.drawRectangle({
                x: x + w * 0.15,
                y: y + h * 0.15,
                width: w * 0.7,
                height: h * 0.7,
                borderWidth: 2 * scaleX,
                borderColor: checkColor,
              });
            }
            break;
          }
        }
      } catch (err) {
        console.warn('Error applying edit item to PDF page:', err);
      }
    }
  }

  if (onProgress) onProgress(90, 'Finalizing and compiling PDF...');
  const editedPdfBytes = await pdfDoc.save();
  if (onProgress) onProgress(100, 'Done!');

  const origName = file.name ? file.name.replace(/\.pdf$/i, '') : 'document';
  return {
    filename: `${origName}_edited.pdf`,
    data: editedPdfBytes,
    type: 'pdf',
    size: editedPdfBytes.byteLength,
  };
}

