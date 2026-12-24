/**
 * Printing labels (M4): one for each piece, with its name, price and its own code as a barcode.
 * On an A4 sheet of stickers (3 across, 24 on a sheet of 70 × 37 mm) or a label printer
 * (50 × 25 mm, one label a page).
 */
import type { Product } from '@/domain/products';
import { canBarcode, code128Path } from '@/lib/code128';
import { formatLyd } from '@/lib/money';
import { escapeHtml } from '@/receipts/templates/html';

export type LabelPaper = 'a4' | 'roll';
export type LabelCount = { id: number; count: number };

export const LABELS_PER_SHEET = 24;
/** Points, as the printer measures (72 an inch). */
export const LABEL_PAPERS = {
  a4: { width: 595, height: 842, label: { width: 198.33, height: 105.2 } },
  roll: { width: 142, height: 71, label: { width: 142, height: 70.8 } },
} as const;

/** "12-6.13-2": the pieces and how many labels of each, in the page's address. */
export const labelsParam = (counts: LabelCount[]) =>
  counts.map((c) => `${c.id}-${c.count}`).join('.');

export function parseLabels(param: string | undefined): LabelCount[] {
  return (param ?? '').split('.').flatMap((part) => {
    const m = /^(\d+)-(\d+)$/.exec(part);
    return m ? [{ id: Number(m[1]), count: Number(m[2]) }] : [];
  });
}

export const labelTotal = (counts: LabelCount[]) => counts.reduce((n, c) => n + c.count, 0);

export const sheetsOf = (labels: number) => Math.ceil(labels / LABELS_PER_SHEET);

type Piece = Pick<Product, 'id' | 'sku' | 'price'> & { name: string };

function labelHtml(p: Piece, price: boolean): string {
  const bars = canBarcode(p.sku) ? code128Path(p.sku) : null;
  return `<div class="l"><div class="t"><span class="n">${escapeHtml(p.name)}</span>${
    price ? `<span class="p">${escapeHtml(formatLyd(p.price))}</span>` : ''
  }</div>${
    bars
      ? `<svg viewBox="0 0 ${bars.width} 1" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${bars.path}" fill="#000"/></svg>`
      : '<div class="x"></div>'
  }<div class="b" dir="ltr"><span class="s">SALFORD</span><span>${escapeHtml(p.sku)}</span></div></div>`;
}

/**
 * The labels as pages of HTML. `previewWidth`: the first page alone, that many points wide, for
 * the screen.
 */
export function labelsHtml(
  pieces: Map<number, Piece>,
  counts: LabelCount[],
  opts: { paper: LabelPaper; price: boolean; fontCss?: string; previewWidth?: number },
): string {
  const size = LABEL_PAPERS[opts.paper];
  const perPage = opts.paper === 'a4' ? LABELS_PER_SHEET : 1;
  const most = opts.previewWidth ? perPage : Infinity;
  const labels: string[] = [];
  for (const c of counts) {
    const p = pieces.get(c.id);
    if (!p) continue;
    const one = labelHtml(p, opts.price);
    for (let i = 0; i < c.count && labels.length < most; i++) labels.push(one);
  }
  const pages: string[] = [];
  for (let i = 0; i < labels.length; i += perPage)
    pages.push(`<div class="page">${labels.slice(i, i + perPage).join('')}</div>`);
  const a4 = opts.paper === 'a4';
  const zoom = opts.previewWidth ? opts.previewWidth / size.width : 1;
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${opts.fontCss ?? ''}
  @page { size: ${size.width}pt ${size.height}pt; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #fff; color: #000; font-family: 'IBMPlexSansArabic_500Medium', sans-serif; zoom: ${+zoom.toFixed(4)}; -webkit-text-size-adjust: none; }
  .page { width: ${size.width}px; height: ${size.height - 0.4}px; overflow: hidden; display: flex; flex-wrap: wrap; align-content: flex-start; page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .l { width: ${size.label.width}px; height: ${size.label.height}px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; padding: ${a4 ? '14px 16px' : '4px 3px'}; font-size: ${a4 ? 10 : 7.5}px; line-height: 1.35; }
  .t, .b { display: flex; justify-content: space-between; gap: 6px; ${a4 ? '' : 'padding: 0 4px;'} }
  .n { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
  .p { white-space: nowrap; font-family: 'IBMPlexSansArabic_600SemiBold', sans-serif; font-weight: 600; }
  svg { display: block; width: 100%; height: ${a4 ? 40 : 34}px; direction: ltr; }
  .x { height: ${a4 ? 40 : 34}px; }
  .b { font-size: ${a4 ? 9 : 7}px; }
  .s { font-family: 'PlayfairDisplay_600SemiBold', 'PlayfairDisplay_500Medium', serif; letter-spacing: 0.5px; }
</style></head><body>${pages.join('')}</body></html>`;
}
