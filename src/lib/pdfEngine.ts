import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { SliceMarker } from '../types/models';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type { PDFDocumentProxy };

export interface LoadedPdfHandle {
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

/**
 * Loads a PDFDocumentProxy from an ArrayBuffer without detaching the caller's buffer.
 */
export async function loadPdfDocument(buffer: ArrayBuffer): Promise<LoadedPdfHandle> {
  const dataCopy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;
  return {
    doc,
    destroy: () => loadingTask.destroy(),
  };
}

export function normalizeSliceRange(
  a: SliceMarker,
  b: SliceMarker
): { start: SliceMarker; end: SliceMarker } {
  const aPos = a.page + a.yRatio;
  const bPos = b.page + b.yRatio;
  if (aPos <= bPos) {
    return { start: a, end: b };
  }
  return { start: b, end: a };
}

export interface StitchedTopicResult {
  blob: Blob;
  width: number;
  height: number;
  start: SliceMarker;
  end: SliceMarker;
}

const MAX_STITCH_HEIGHT = 12000;
const MAX_STITCH_WIDTH = 2000;
const DEFAULT_CAPTURE_SCALE = 2.0;

/**
 * Crops and stitches the exact region between startMarker and endMarker
 * (single page or across multiple page breaks) into one unified high-contrast image Blob.
 */
export async function stitchPdfRegion(
  pdfDoc: PDFDocumentProxy,
  rawStart: SliceMarker,
  rawEnd: SliceMarker
): Promise<StitchedTopicResult> {
  const { start, end } = normalizeSliceRange(rawStart, rawEnd);

  // Guard tiny zero-height accidental taps on the same page
  const safeEnd: SliceMarker =
    start.page === end.page && Math.abs(end.yRatio - start.yRatio) < 0.015
      ? { page: end.page, yRatio: Math.min(1, start.yRatio + 0.06) }
      : end;

  interface PageSliceSpec {
    pageNum: number;
    baseWidth: number;
    baseHeight: number;
    yStartRatio: number;
    yEndRatio: number;
  }

  const specs: PageSliceSpec[] = [];
  for (let p = start.page; p <= safeEnd.page; p++) {
    const page = await pdfDoc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const yStartRatio = p === start.page ? Math.max(0, Math.min(1, start.yRatio)) : 0;
    const yEndRatio = p === safeEnd.page ? Math.max(0, Math.min(1, safeEnd.yRatio)) : 1;
    specs.push({
      pageNum: p,
      baseWidth: vp.width,
      baseHeight: vp.height,
      yStartRatio,
      yEndRatio,
    });
  }

  // Compute safe capture scale that respects tablet canvas memory limits
  const maxBaseWidth = Math.max(...specs.map((s) => s.baseWidth));
  const totalBaseHeight = specs.reduce(
    (acc, s) => acc + s.baseHeight * Math.max(0.01, s.yEndRatio - s.yStartRatio),
    0
  );

  let scale = DEFAULT_CAPTURE_SCALE;
  if (maxBaseWidth * scale > MAX_STITCH_WIDTH) {
    scale = MAX_STITCH_WIDTH / maxBaseWidth;
  }
  if (totalBaseHeight * scale > MAX_STITCH_HEIGHT) {
    scale = Math.min(scale, MAX_STITCH_HEIGHT / totalBaseHeight);
  }
  scale = Math.max(0.65, scale);

  const finalWidth = Math.max(1, Math.round(maxBaseWidth * scale));
  const sliceHeights = specs.map((s) =>
    Math.max(1, Math.round(s.baseHeight * (s.yEndRatio - s.yStartRatio) * scale))
  );
  const finalHeight = Math.max(1, sliceHeights.reduce((a, b) => a + b, 0));

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = finalWidth;
  outputCanvas.height = finalHeight;
  const outCtx = outputCanvas.getContext('2d', { alpha: false });
  if (!outCtx) {
    throw new Error('Unable to initialize 2D canvas context for stitching.');
  }

  // Crisp high-contrast white paper canvas
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, finalWidth, finalHeight);

  let currentY = 0;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const page = await pdfDoc.getPage(spec.pageNum);
    const vp = page.getViewport({ scale });

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = Math.max(1, Math.round(vp.width));
    tempCanvas.height = Math.max(1, Math.round(vp.height));
    const tempCtx = tempCanvas.getContext('2d', { alpha: false });
    if (!tempCtx) {
      throw new Error('Unable to allocate temporary page canvas.');
    }

    tempCtx.fillStyle = '#ffffff';
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

    await page.render({
      canvasContext: tempCtx,
      canvas: tempCanvas,
      viewport: vp,
    }).promise;

    const srcY = Math.round(spec.yStartRatio * tempCanvas.height);
    const srcH = Math.max(1, Math.round((spec.yEndRatio - spec.yStartRatio) * tempCanvas.height));
    const destX = Math.round((finalWidth - tempCanvas.width) / 2);
    const destH = sliceHeights[i];

    outCtx.drawImage(
      tempCanvas,
      0,
      srcY,
      tempCanvas.width,
      srcH,
      destX,
      currentY,
      tempCanvas.width,
      destH
    );

    // Subtle page-seam divider when stitching across multiple pages
    if (i > 0) {
      outCtx.save();
      outCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      outCtx.lineWidth = 1;
      outCtx.setLineDash([6, 6]);
      outCtx.beginPath();
      outCtx.moveTo(0, currentY + 0.5);
      outCtx.lineTo(finalWidth, currentY + 0.5);
      outCtx.stroke();
      outCtx.restore();
    }

    currentY += destH;

    // Immediately release temporary page canvas memory
    tempCanvas.width = 0;
    tempCanvas.height = 0;
    page.cleanup();
  }

  const blob = await canvasToBlob(outputCanvas);

  // Release output canvas GPU memory
  outputCanvas.width = 0;
  outputCanvas.height = 0;

  return {
    blob,
    width: finalWidth,
    height: finalHeight,
    start,
    end: safeEnd,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob) {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob(
          (pngBlob) => {
            if (pngBlob) resolve(pngBlob);
            else reject(new Error('Failed to encode stitched topic image.'));
          },
          'image/png'
        );
      },
      'image/webp',
      0.92
    );
  });
}
