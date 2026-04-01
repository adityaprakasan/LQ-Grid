import { describe, it, expect } from 'vitest';
import {
  buildBidTab,
  computeAdjustedTotal,
  computeWeightedScore,
} from '../procurementNormalize';
import type { Manifest, ProcurementState, Column, Row, Vendor } from '@/types';

// ── Factory helpers ───────────────────────────────────────────────────────────

function makeCol(overrides: Partial<Column> & { id: string; label: string }): Column {
  return {
    prompt: '',
    type: 'number',
    sortable: false,
    filterable: false,
    group: null,
    numeric: true,
    lowerIsBetter: true,
    ...overrides,
  };
}

function makeRow(id: string, cells: Record<string, { value: string | null; display?: string }>): Row {
  const builtCells: Row['cells'] = {};
  for (const [colId, data] of Object.entries(cells)) {
    builtCells[colId] = {
      value: data.value,
      display: data.display ?? data.value ?? '',
      source_quote: null,
      source_location: null,
      confidence: 'high',
      status: 'complete',
      notes: null,
    };
  }
  return { _id: id, _document: `${id}.pdf`, _status: 'complete', cells: builtCells };
}

function makeVendor(id: string, name?: string): Vendor {
  return { id, name: name ?? id, document: `${id}.pdf` };
}

function makeManifest(
  columns: Column[],
  rows: Row[],
  vendors: Vendor[],
): Manifest {
  return {
    schema_version: '1',
    job: { name: 'test', task: 'procurement', created_at: '', document_count: vendors.length, column_count: columns.length },
    summary: { total_cells: 0, complete: 0, failed: 0, pending: 0, verified: 0, flagged: 0 },
    columns,
    rows,
    mode: 'procurement',
    vendors,
  };
}

function makeState(jobName = 'test'): ProcurementState {
  return {
    jobName,
    vendorNames: {},
    adjustments: {},
    weights: {},
    scopeGapOverrides: {},
    clarificationNotes: {},
    recommendation: null,
    recommendationGeneratedAt: null,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('buildBidTab', () => {
  it('transposes correctly — 2 vendors × 2 cols → 2 rows × 2 cells', () => {
    const cols = [
      makeCol({ id: 'price', label: 'Price' }),
      makeCol({ id: 'lead', label: 'Lead Time' }),
    ];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' }, lead: { value: '10' } }),
      makeRow('v2', { price: { value: '120' }, lead: { value: '8' } }),
    ];
    const manifest = makeManifest(cols, rows, vendors);
    const result = buildBidTab(manifest, makeState());

    expect(result).toHaveLength(2);
    expect(result[0].colId).toBe('price');
    expect(result[0].cells).toHaveLength(2);
    expect(result[1].colId).toBe('lead');
    expect(result[1].cells).toHaveLength(2);
  });

  it('lower-is-better: cheapest vendor gets green', () => {
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('cheap'), makeVendor('expensive')];
    const rows = [
      makeRow('cheap', { price: { value: '100' } }),
      makeRow('expensive', { price: { value: '200' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const priceRow = result[0];

    expect(priceRow.bestVendorId).toBe('cheap');
    const cheapCell = priceRow.cells.find((c) => c.vendorId === 'cheap')!;
    expect(cheapCell.colour).toBe('green');
    expect(cheapCell.deltaVsBest).toBe(0);
  });

  it('higher-is-better (warranty): highest months gets green', () => {
    const cols = [makeCol({ id: 'warranty', label: 'Warranty', lowerIsBetter: false })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { warranty: { value: '24' } }),
      makeRow('v2', { warranty: { value: '12' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const row = result[0];

    expect(row.bestVendorId).toBe('v1');
    const best = row.cells.find((c) => c.vendorId === 'v1')!;
    expect(best.colour).toBe('green');
  });

  it('within 15% of best → neutral', () => {
    // best=100, v2=110 → delta = 0.10 → neutral
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' } }),
      makeRow('v2', { price: { value: '110' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const cell = result[0].cells.find((c) => c.vendorId === 'v2')!;
    expect(cell.colour).toBe('neutral');
  });

  it('15–30% worse → amber', () => {
    // best=100, v2=120 → delta = 0.20 → amber
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' } }),
      makeRow('v2', { price: { value: '120' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const cell = result[0].cells.find((c) => c.vendorId === 'v2')!;
    expect(cell.colour).toBe('amber');
  });

  it('>30% worse → red', () => {
    // best=100, v2=150 → delta = 0.50 → red
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' } }),
      makeRow('v2', { price: { value: '150' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const cell = result[0].cells.find((c) => c.vendorId === 'v2')!;
    expect(cell.colour).toBe('red');
  });

  it('null cell → gap colour', () => {
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' } }),
      makeRow('v2', { price: { value: null } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const cell = result[0].cells.find((c) => c.vendorId === 'v2')!;
    expect(cell.colour).toBe('gap');
    expect(result[0].hasGap).toBe(true);
  });

  it('boolean/string column → all neutral, no delta', () => {
    const cols = [makeCol({ id: 'includes_install', label: 'Includes Install', type: 'boolean', numeric: false })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { includes_install: { value: 'Yes' } }),
      makeRow('v2', { includes_install: { value: 'No' } }),
    ];
    const result = buildBidTab(makeManifest(cols, rows, vendors), makeState());
    const row = result[0];

    expect(row.isNumeric).toBe(false);
    expect(row.bestVendorId).toBeNull();
    row.cells.forEach((c) => {
      expect(c.colour).toBe('neutral');
      expect(c.deltaVsBest).toBeNull();
    });
  });
});

describe('computeAdjustedTotal', () => {
  it('positive adjustment increases total', () => {
    const cols = [makeCol({ id: 'price', label: 'Price' })];
    const rows = [makeRow('v1', { price: { value: '1000' } })];
    const manifest = makeManifest(cols, rows, [makeVendor('v1')]);
    const base = computeAdjustedTotal(manifest, 'v1', {});
    const withAdj = computeAdjustedTotal(manifest, 'v1', { 'v1:price': { amount: 200, note: 'shipping' } });
    expect(base).toBe(1000);
    expect(withAdj).toBe(1200);
  });

  it('negative adjustment (credit) decreases total', () => {
    const cols = [makeCol({ id: 'price', label: 'Price' })];
    const rows = [makeRow('v1', { price: { value: '1000' } })];
    const manifest = makeManifest(cols, rows, [makeVendor('v1')]);
    const withCredit = computeAdjustedTotal(manifest, 'v1', { 'v1:price': { amount: -150, note: 'discount' } });
    expect(withCredit).toBe(850);
  });
});

describe('computeWeightedScore', () => {
  it('returns value in 0–10 range', () => {
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('v1'), makeVendor('v2')];
    const rows = [
      makeRow('v1', { price: { value: '100' } }),
      makeRow('v2', { price: { value: '150' } }),
    ];
    const bidRows = buildBidTab(makeManifest(cols, rows, vendors), makeState());

    const scoreV1 = computeWeightedScore(bidRows, 'v1', { price: 1 });
    const scoreV2 = computeWeightedScore(bidRows, 'v2', { price: 1 });

    expect(scoreV1).not.toBeNull();
    expect(scoreV2).not.toBeNull();
    expect(scoreV1!).toBeGreaterThanOrEqual(0);
    expect(scoreV1!).toBeLessThanOrEqual(10);
    expect(scoreV2!).toBeGreaterThanOrEqual(0);
    expect(scoreV2!).toBeLessThanOrEqual(10);
  });

  it('best vendor has higher score', () => {
    const cols = [makeCol({ id: 'price', label: 'Price', lowerIsBetter: true })];
    const vendors = [makeVendor('best'), makeVendor('worst')];
    const rows = [
      makeRow('best', { price: { value: '100' } }),
      makeRow('worst', { price: { value: '200' } }),
    ];
    const bidRows = buildBidTab(makeManifest(cols, rows, vendors), makeState());

    const scoreBest = computeWeightedScore(bidRows, 'best', { price: 1 });
    const scoreWorst = computeWeightedScore(bidRows, 'worst', { price: 1 });

    expect(scoreBest).not.toBeNull();
    expect(scoreWorst).not.toBeNull();
    expect(scoreBest!).toBeGreaterThan(scoreWorst!);
  });
});
