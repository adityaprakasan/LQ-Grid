import { X, Scale } from 'lucide-react';
import type { Manifest, ProcurementState, BidTabRow } from '@/types';

interface WeightingPanelProps {
  manifest: Manifest;
  state: ProcurementState;
  rows: BidTabRow[];
  weightedScores: Record<string, number | null>;
  onWeightChange: (colId: string, weight: number) => void;
  onClose: () => void;
}

/** Resolve effective weight for a column, defaulting to equal distribution */
function resolveWeights(
  numericColIds: string[],
  weights: Record<string, number>,
): Record<string, number> {
  const n = numericColIds.length;
  if (n === 0) return {};
  const equal = 1 / n;
  const out: Record<string, number> = {};
  for (const id of numericColIds) {
    out[id] = weights[id] ?? equal;
  }
  return out;
}

export function WeightingPanel({
  manifest, state, rows, weightedScores, onWeightChange, onClose,
}: WeightingPanelProps) {
  const numericCols = manifest.columns.filter((c) => c.numeric === true);
  const numericColIds = numericCols.map((c) => c.id);
  const effective = resolveWeights(numericColIds, state.weights);

  function handleSlider(changedColId: string, newRaw: number) {
    const otherIds = numericColIds.filter((id) => id !== changedColId);
    const n = otherIds.length;
    const FLOOR = 0.01;

    let newFrac = newRaw / 100;

    // Clamp so each other column can hold at least 1%
    const minRemaining = n * FLOOR;
    if (newFrac > 1 - minRemaining) newFrac = 1 - minRemaining;

    const remaining = 1.0 - newFrac;

    // Sum of other columns' current weights (before change)
    const otherSum = otherIds.reduce((s, id) => s + (effective[id] ?? 0), 0);

    const newWeights: Record<string, number> = { [changedColId]: newFrac };

    if (otherSum <= 0 || remaining <= minRemaining) {
      // Distribute equally at floor
      for (const id of otherIds) newWeights[id] = remaining / n;
    } else {
      for (const id of otherIds) {
        const proportion = (effective[id] ?? 0) / otherSum;
        newWeights[id] = Math.max(FLOOR, proportion * remaining);
      }
    }

    // Emit each changed weight
    for (const [colId, w] of Object.entries(newWeights)) {
      onWeightChange(colId, w);
    }
  }

  // Sorted vendor scores for the summary table
  const vendors = manifest.vendors ?? [];
  const sortedVendors = [...vendors].sort((a, b) => {
    const sa = weightedScores[a.id] ?? -1;
    const sb = weightedScores[b.id] ?? -1;
    return sb - sa;
  });
  const topVendorId = sortedVendors[0]?.id ?? null;

  return (
    <div className="h-full flex flex-col bg-white animate-in slide-in-from-right duration-300">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
            Scoring
          </p>
          <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-slate-400" />
            Scoring Weights
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Subtitle */}
        <p className="text-xs text-slate-500 leading-relaxed">
          Weights sum to 100%. Drag a slider to reallocate.
        </p>

        {numericCols.length === 0 ? (
          <p className="text-sm text-slate-400 italic text-center py-4">
            No numeric columns in this schema.
          </p>
        ) : (
          <div className="space-y-4">
            {numericCols.map((col) => {
              const w = effective[col.id] ?? 0;
              const pct = Math.round(w * 100);
              return (
                <div key={col.id} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 truncate max-w-[160px]">
                      {col.label}
                    </label>
                    <span className="text-xs font-mono font-semibold text-indigo-600 shrink-0 ml-2">
                      {pct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={pct}
                    onChange={(e) => handleSlider(col.id, Number(e.target.value))}
                    className="w-full h-2 accent-indigo-600 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Weighted scores summary */}
        {sortedVendors.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">
              Weighted Scores
            </p>
            <div className="space-y-1.5">
              {sortedVendors.map((vendor) => {
                const score = weightedScores[vendor.id];
                const displayName = state.vendorNames[vendor.id] || vendor.name;
                const isTop = vendor.id === topVendorId && score !== null;
                return (
                  <div
                    key={vendor.id}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-100"
                  >
                    <span className="text-xs text-slate-700 font-medium truncate max-w-[160px]">
                      {displayName}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {isTop && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                          Best
                        </span>
                      )}
                      <span className={`text-xs font-mono font-semibold ${isTop ? 'text-emerald-700' : 'text-slate-600'}`}>
                        {score !== null ? `${score.toFixed(1)} / 10` : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
