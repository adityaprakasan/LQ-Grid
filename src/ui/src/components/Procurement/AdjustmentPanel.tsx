import { X, PencilLine } from 'lucide-react';
import { useState, useEffect } from 'react';
import type { Manifest, ProcurementState, Adjustment } from '@/types';

interface AdjustmentPanelProps {
  manifest: Manifest;
  state: ProcurementState;
  focusedVendorId: string | null;
  focusedColId: string | null;
  onAdjustmentChange: (vendorId: string, colId: string, adj: Adjustment | null) => void;
  onClose: () => void;
}

function fmtAmount(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-US');
  return amount >= 0 ? `+$${abs}` : `-$${abs}`;
}

export function AdjustmentPanel({
  manifest, state, focusedVendorId, focusedColId,
  onAdjustmentChange, onClose,
}: AdjustmentPanelProps) {
  const [amount, setAmount] = useState('');
  const [note, setNote]     = useState('');

  const vendors = manifest.vendors ?? [];
  const columns = manifest.columns;

  const focusedKey =
    focusedVendorId && focusedColId ? `${focusedVendorId}:${focusedColId}` : null;

  const existing = focusedKey ? (state.adjustments[focusedKey] ?? null) : null;

  // Sync form when focused cell changes
  useEffect(() => {
    if (existing) {
      setAmount(String(existing.amount));
      setNote(existing.note);
    } else {
      setAmount('');
      setNote('');
    }
  }, [focusedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function vendorName(id: string): string {
    return state.vendorNames[id] || vendors.find(v => v.id === id)?.name || id;
  }

  function colLabel(id: string): string {
    return columns.find(c => c.id === id)?.label || id;
  }

  function handleSave() {
    if (!focusedVendorId || !focusedColId) return;
    const parsed = parseFloat(amount);
    if (isNaN(parsed)) return;
    onAdjustmentChange(focusedVendorId, focusedColId, { amount: parsed, note });
  }

  function handleClear() {
    if (!focusedVendorId || !focusedColId) return;
    onAdjustmentChange(focusedVendorId, focusedColId, null);
    setAmount('');
    setNote('');
  }

  // Collect all existing adjustments
  const allAdjustments = Object.entries(state.adjustments).map(([key, adj]) => {
    const [vId, cId] = key.split(':');
    return { key, vendorId: vId, colId: cId, adj };
  });

  return (
    <div className="h-full flex flex-col bg-white animate-in slide-in-from-right duration-300">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
            Adjustments
          </p>
          <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <PencilLine className="w-4 h-4 text-slate-400" />
            Cost of Exception
          </p>
        </div>
        <button onClick={onClose}
          className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Focused cell form */}
        {focusedVendorId && focusedColId ? (
          <div className="space-y-3">
            <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2 leading-relaxed">
              <span className="font-semibold text-slate-700">{vendorName(focusedVendorId)}</span>
              {' — '}
              <span className="font-semibold text-slate-700">{colLabel(focusedColId)}</span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                Amount (USD)
              </label>
              <input
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="e.g. 5000 or -2000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm
                           text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Positive = add cost; negative = credit
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                Reason
              </label>
              <textarea
                value={note}
                onChange={e => setNote(e.target.value)}
                rows={3}
                placeholder="Why is this exception cost being applied?"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm
                           text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300
                           resize-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={amount === '' || isNaN(parseFloat(amount))}
                className="flex-1 rounded-lg bg-indigo-600 text-white text-sm font-semibold
                           py-2 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed
                           transition-colors">
                Save
              </button>
              <button
                onClick={handleClear}
                disabled={!existing}
                className="flex-1 rounded-lg border border-slate-200 text-slate-600 text-sm
                           font-semibold py-2 hover:bg-slate-50 disabled:opacity-40
                           disabled:cursor-not-allowed transition-colors">
                Clear
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400 italic text-center py-4">
            Click a cell's adjustment icon to add an exception cost
          </p>
        )}

        {/* All adjustments list */}
        {allAdjustments.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-2">
              All Adjustments
            </p>
            <div className="space-y-2">
              {allAdjustments.map(({ key, vendorId, colId, adj }) => (
                <div key={key}
                     className="flex items-start gap-2 p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-700 truncate">
                      {vendorName(vendorId)}
                      <span className="text-slate-400 font-normal"> · {colLabel(colId)}</span>
                    </div>
                    <div className={`text-sm font-semibold mt-0.5 ${adj.amount >= 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {fmtAmount(adj.amount)}
                    </div>
                    {adj.note && (
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug">{adj.note}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onAdjustmentChange(vendorId, colId, null)}
                    className="p-1 rounded hover:bg-slate-200 text-slate-400 transition-colors shrink-0"
                    title="Remove adjustment">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
