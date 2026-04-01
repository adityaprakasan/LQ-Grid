import type { Manifest, BidTabRow, BidTabCell, ProcurementState, Adjustment } from '@/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function colourFromDelta(delta: number): BidTabCell['colour'] {
  if (delta === 0) return 'green';
  if (delta <= 0.15) return 'neutral';
  if (delta <= 0.30) return 'amber';
  return 'red';
}

function delta(value: number, best: number, lowerIsBetter: boolean): number {
  if (best === 0) return value === 0 ? 0 : Infinity;
  return lowerIsBetter ? (value - best) / best : (best - value) / best;
}

function clamp(v: number, lo: number, hi: number) { return Math.min(Math.max(v, lo), hi); }

function parseNum(raw: string | null): number | null {
  if (raw === null) return null;
  const n = parseFloat(raw);
  return isNaN(n) ? null : n;
}

// ── buildBidTab ───────────────────────────────────────────────────────────────

export function buildBidTab(manifest: Manifest, state: ProcurementState): BidTabRow[] {
  const vendors = manifest.vendors ?? [];
  if (vendors.length === 0 || manifest.columns.length === 0) return [];

  return manifest.columns.map((col) => {
    const isNumeric = col.numeric === true;
    const lowerIsBetter = col.lowerIsBetter !== false;

    // Resolve raw numeric values per vendor
    const nums = vendors.map((v) => parseNum(manifest.rows.find((r) => r._id === v.id)?.cells[col.id]?.value ?? null));

    // Find best value and bestVendorId
    let bestValue: number | null = null;
    let bestVendorId: string | null = null;
    if (isNumeric) {
      const valid = vendors.flatMap((v, i) => nums[i] !== null ? [{ id: v.id, val: nums[i] as number }] : []);
      if (valid.length > 0) {
        const best = lowerIsBetter
          ? valid.reduce((a, b) => b.val < a.val ? b : a)
          : valid.reduce((a, b) => b.val > a.val ? b : a);
        bestValue = best.val;
        bestVendorId = valid.every((p) => p.val === bestValue) ? null : best.id;
      }
    }

    const cells: BidTabCell[] = vendors.map((vendor, i) => {
      const cell = manifest.rows.find((r) => r._id === vendor.id)?.cells[col.id];
      const rawValue = cell?.value ?? null;
      const display = cell?.display ?? rawValue ?? '';
      const sourceQuote = cell?.source_quote ?? null;
      const adjustment = state.adjustments[`${vendor.id}:${col.id}`] ?? null;

      if (!isNumeric) {
        return { vendorId: vendor.id, rawValue, display, deltaVsBest: null, colour: 'neutral' as const, adjustment, adjustedValue: null, sourceQuote };
      }

      const numVal = nums[i];
      if (numVal === null) {
        return { vendorId: vendor.id, rawValue, display, deltaVsBest: null, colour: 'gap' as const, adjustment, adjustedValue: null, sourceQuote };
      }

      const adjustedValue = adjustment !== null ? numVal + adjustment.amount : null;
      if (bestVendorId === null) {
        return { vendorId: vendor.id, rawValue, display, deltaVsBest: 0, colour: 'neutral' as const, adjustment, adjustedValue, sourceQuote };
      }

      const d = bestValue !== null ? delta(numVal, bestValue, lowerIsBetter) : 0;
      return { vendorId: vendor.id, rawValue, display, deltaVsBest: d, colour: colourFromDelta(Math.max(0, d)), adjustment, adjustedValue, sourceQuote };
    });

    return { colId: col.id, label: col.label, isNumeric, lowerIsBetter, cells, bestVendorId, hasGap: cells.some((c) => c.colour === 'gap') };
  });
}

// ── computeAdjustedTotal ──────────────────────────────────────────────────────

export function computeAdjustedTotal(
  manifest: Manifest,
  vendorId: string,
  adjustments: Record<string, Adjustment>,
): number | null {
  const numericCols = manifest.columns.filter((c) => c.numeric === true);
  if (numericCols.length === 0) return null;

  const row = manifest.rows.find((r) => r._id === vendorId);
  let total: number | null = null;

  for (const col of numericCols) {
    const n = parseNum(row?.cells[col.id]?.value ?? null);
    if (n !== null) total = (total ?? 0) + n;
    const adj = adjustments[`${vendorId}:${col.id}`];
    if (adj) total = (total ?? 0) + adj.amount;
  }

  return total;
}

// ── computeWeightedScore ──────────────────────────────────────────────────────

export function computeWeightedScore(
  rows: BidTabRow[],
  vendorId: string,
  weights: Record<string, number>,
): number | null {
  const numRows = rows.filter((r) => r.isNumeric);
  if (numRows.length === 0) return null;

  const totalW = numRows.reduce((s, r) => s + (weights[r.colId] ?? 0), 0);
  const useEqual = totalW === 0;

  let wSum = 0;
  let wScore = 0;

  for (const row of numRows) {
    const cell = row.cells.find((c) => c.vendorId === vendorId);
    if (!cell || cell.deltaVsBest === null || cell.colour === 'gap') continue;
    const w = useEqual ? 1 : (weights[row.colId] ?? 0);
    if (w === 0 && !useEqual) continue;
    wScore += w * (1 - clamp(cell.deltaVsBest, 0, 1));
    wSum += w;
  }

  return wSum === 0 ? null : (wScore / wSum) * 10;
}
