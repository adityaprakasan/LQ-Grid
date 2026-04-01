import { Pencil } from 'lucide-react';
import type { Manifest, ProcurementState, BidTabRow, BidTabCell } from '@/types';
import { computeAdjustedTotal } from '@/lib/procurementNormalize';

interface BidTabViewProps {
  manifest: Manifest;
  state: ProcurementState;
  rows: BidTabRow[];
  weightedScores: Record<string, number | null>;
  onCellClick: (vendorId: string, colId: string) => void;
  onAdjustmentClick: (vendorId: string, colId: string) => void;
}

const COLOUR_CLASSES: Record<BidTabCell['colour'], string> = {
  green:   'bg-emerald-50 text-emerald-800',
  amber:   'bg-amber-50 text-amber-800',
  red:     'bg-red-50 text-red-800',
  gap:     'bg-slate-100 text-slate-400 italic',
  neutral: 'bg-white text-slate-700',
};

const DELTA_CLASSES: Record<'amber' | 'red', string> = {
  amber: 'text-amber-600',
  red:   'text-red-600',
};

function fmtDollars(n: number | null): string {
  if (n === null) return '—';
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

function fmtScore(n: number | null): string {
  if (n === null) return '—';
  return `${n.toFixed(1)} / 10`;
}

export function BidTabView({
  manifest, state, rows, weightedScores, onCellClick, onAdjustmentClick,
}: BidTabViewProps) {
  const vendors = manifest.vendors ?? [];

  return (
    <div className="overflow-auto w-full h-full">
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            {/* Field column header */}
            <th className="sticky left-0 z-10 bg-slate-50 text-slate-600 text-sm font-medium
                           px-3 py-2 text-left border-b border-r border-slate-200 min-w-[180px]">
              Field
            </th>
            {vendors.map(vendor => (
              <th key={vendor.id}
                  className="bg-slate-50 text-slate-800 font-semibold text-sm
                             px-3 py-2 text-left border-b border-r border-slate-200 min-w-[160px]">
                {state.vendorNames[vendor.id] || vendor.name}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((row, rowIdx) => {
            const isEven = rowIdx % 2 === 1;
            const rowBase = isEven ? 'bg-slate-50/50' : 'bg-white';

            return (
              <tr key={row.colId} className={rowBase}>
                {/* Field label */}
                <td className="sticky left-0 z-10 bg-inherit px-3 py-2 border-b border-r
                               border-slate-200 text-slate-600 text-sm font-medium whitespace-nowrap">
                  {row.hasGap && (
                    <span className="text-amber-500 mr-1">⚠</span>
                  )}
                  {row.label}
                </td>

                {vendors.map(vendor => {
                  const cell = row.cells.find(c => c.vendorId === vendor.id);
                  if (!cell) {
                    return (
                      <td key={vendor.id}
                          className="px-3 py-2 border-b border-r border-slate-200
                                     bg-slate-100 text-slate-400 italic text-sm">
                        ⚠ Not provided
                      </td>
                    );
                  }

                  const colourClass = COLOUR_CLASSES[cell.colour];
                  const showDelta =
                    row.isNumeric &&
                    cell.colour !== 'green' &&
                    cell.colour !== 'gap' &&
                    cell.deltaVsBest !== null;
                  const deltaClass =
                    cell.colour === 'amber' || cell.colour === 'red'
                      ? DELTA_CLASSES[cell.colour as 'amber' | 'red']
                      : '';

                  return (
                    <td key={vendor.id}
                        className={`px-3 py-2 border-b border-r border-slate-200 cursor-pointer
                                    hover:brightness-95 transition-all ${colourClass}`}
                        onClick={() => onCellClick(vendor.id, row.colId)}>
                      <div className="flex items-center gap-1.5">
                        {cell.colour === 'gap' ? (
                          <span>⚠ Not provided</span>
                        ) : (
                          <>
                            <span>{cell.display}</span>
                            {showDelta && cell.deltaVsBest !== null && (
                              <span className={`text-xs ${deltaClass}`}>
                                +{Math.round(cell.deltaVsBest)}%
                              </span>
                            )}
                          </>
                        )}

                        {/* Adjustment pencil icon */}
                        <button
                          onClick={e => { e.stopPropagation(); onAdjustmentClick(vendor.id, row.colId); }}
                          className="ml-auto shrink-0 p-0.5 rounded hover:bg-black/10 transition-colors"
                          title="Add cost adjustment">
                          <Pencil className="w-3 h-3 text-slate-400" />
                        </button>
                      </div>

                      {/* Adjusted value */}
                      {cell.adjustedValue !== null && (
                        <div className="text-xs text-slate-500 mt-0.5">
                          ({fmtDollars(cell.adjustedValue)} adj.)
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}

          {/* Adjusted Total row */}
          <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
            <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2 border-b border-r
                           border-slate-200 text-slate-700 text-sm font-semibold">
              Adjusted Total
            </td>
            {vendors.map(vendor => {
              const total = computeAdjustedTotal(manifest, state, vendor.id);
              return (
                <td key={vendor.id}
                    className="px-3 py-2 border-b border-r border-slate-200
                               text-slate-800 text-sm font-semibold bg-slate-50">
                  {fmtDollars(total)}
                </td>
              );
            })}
          </tr>

          {/* Weighted Score row */}
          <tr className="bg-white">
            <td className="sticky left-0 z-10 bg-white px-3 py-2 border-b border-r
                           border-slate-200 text-slate-700 text-sm font-semibold">
              Weighted Score
            </td>
            {vendors.map(vendor => {
              const score = weightedScores[vendor.id] ?? null;
              return (
                <td key={vendor.id}
                    className="px-3 py-2 border-b border-r border-slate-200
                               text-slate-700 text-sm bg-white">
                  {fmtScore(score)}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
