/**
 * Procurement bid-tab XLSX export using ExcelJS (dynamically imported).
 * Kept separate from exportData.ts to stay under the 200-line file limit.
 */

import type { Manifest, ProcurementState, BidTabRow } from '@/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
}

// Colour maps
const FILL_COLOURS: Record<string, string> = {
  green:   'FF00B050',
  amber:   'FFFFC000',
  red:     'FFFF0000',
  gap:     'FFBFBFBF',
  neutral: '',
};

const FONT_WHITE_COLOURS = new Set(['green', 'amber', 'red']);

// ── procurementExport ─────────────────────────────────────────────────────────

export async function procurementExport(
  manifest: Manifest,
  state: ProcurementState,
  rows: BidTabRow[],
  weightedScores: Record<string, number | null>,
): Promise<void> {
  try {
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();

    const vendors = manifest.vendors ?? [];
    if (vendors.length === 0) throw new Error('No vendors in manifest.');

    const vendorNames = vendors.map(
      (v) => state.vendorNames[v.id] || v.name,
    );

    // ── Sheet 1: Bid Comparison ──────────────────────────────────────────────
    const sheet1 = wb.addWorksheet('Bid Comparison');

    // Column widths
    sheet1.getColumn(1).width = 30;
    for (let i = 2; i <= vendors.length + 1; i++) {
      sheet1.getColumn(i).width = 20;
    }

    const HEADER_BG = 'FFD9E1F2';
    const FIELD_BG  = 'FFF2F2F2';

    // Row 1: header
    const headerValues = ['Field', ...vendorNames];
    const headerRow = sheet1.addRow(headerValues);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });

    // Data rows (one per BidTabRow)
    for (const row of rows) {
      const rowValues: string[] = [row.label];
      for (const vendor of vendors) {
        const cell = row.cells.find((c) => c.vendorId === vendor.id);
        rowValues.push(cell?.display ?? '');
      }

      const exRow = sheet1.addRow(rowValues);

      // Field label cell
      exRow.getCell(1).font = { bold: true };
      exRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FIELD_BG } };

      // Vendor cells
      for (let vi = 0; vi < vendors.length; vi++) {
        const vendor = vendors[vi];
        const bidCell = row.cells.find((c) => c.vendorId === vendor.id);
        const colour = bidCell?.colour ?? 'neutral';
        const exCell = exRow.getCell(vi + 2);

        const fillArgb = FILL_COLOURS[colour];
        if (fillArgb) {
          exCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
        }
        if (FONT_WHITE_COLOURS.has(colour)) {
          exCell.font = { color: { argb: 'FFFFFFFF' } };
        }
        if (colour === 'gap') {
          exCell.font = { italic: true, color: { argb: 'FF555555' } };
        }
        exCell.alignment = { wrapText: true, vertical: 'top' };
      }
    }

    // Blank separator
    sheet1.addRow([]);

    // Adjusted Total row
    const totalRow = sheet1.addRow(['Adjusted Total',
      ...vendors.map((v) => {
        const numericCols = manifest.columns.filter((c) => c.numeric === true);
        let total: number | null = null;
        for (const col of numericCols) {
          const r = manifest.rows.find((mr) => mr._id === v.id);
          const raw = r?.cells[col.id]?.value ?? null;
          const n = raw !== null ? parseFloat(raw) : null;
          if (n !== null && !isNaN(n)) total = (total ?? 0) + n;
          const adj = state.adjustments[`${v.id}:${col.id}`];
          if (adj) total = (total ?? 0) + adj.amount;
        }
        return total !== null
          ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(total)
          : '—';
      }),
    ]);
    totalRow.eachCell((cell) => { cell.font = { bold: true }; });

    // Weighted Score row
    const scoreRow = sheet1.addRow(['Weighted Score',
      ...vendors.map((v) => {
        const s = weightedScores[v.id];
        return s !== null && s !== undefined ? `${s.toFixed(1)} / 10` : '—';
      }),
    ]);
    scoreRow.eachCell((cell) => { cell.font = { bold: true }; });

    // ── Sheet 2: Summary ─────────────────────────────────────────────────────
    const sheet2 = wb.addWorksheet('Summary');
    sheet2.getColumn(1).width = 22;
    sheet2.getColumn(2).width = 50;

    sheet2.addRow(['Job Name',     manifest.job.name]);
    sheet2.addRow(['Created',      manifest.job.created_at]);
    sheet2.addRow(['Vendors',      String(vendors.length)]);
    sheet2.addRow(['Fields',       String(manifest.columns.length)]);
    sheet2.addRow([]);

    if (state.recommendation) {
      const recRow = sheet2.addRow(['Award Recommendation', state.recommendation]);
      recRow.getCell(1).font = { bold: true };
      recRow.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      // Merge across vendor columns if more than one vendor column exists
      if (vendors.length > 1) {
        sheet2.mergeCells(recRow.number, 2, recRow.number, vendors.length + 1);
      }
    }

    // ── Download ─────────────────────────────────────────────────────────────
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    downloadBlob(blob, `${safeName(manifest.job.name)}_bid_comparison.xlsx`);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`procurementExport failed: ${msg}`);
  }
}
