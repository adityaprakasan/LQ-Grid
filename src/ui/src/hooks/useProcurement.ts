import { useState, useCallback, useEffect } from 'react';
import type { ProcurementState, Adjustment, ScopeStatus } from '@/types';

const STORAGE_PREFIX = 'lq-procurement';

function makeDefault(jobName: string): ProcurementState {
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

function loadState(key: string, jobName: string): ProcurementState {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return makeDefault(jobName);
    const parsed = JSON.parse(raw) as ProcurementState;
    return parsed;
  } catch {
    return makeDefault(jobName);
  }
}

export function useProcurement(jobName: string) {
  const key = `${STORAGE_PREFIX}:${jobName}`;

  const [state, setState] = useState<ProcurementState>(() => loadState(key, jobName));

  // Re-load when jobName changes
  useEffect(() => {
    setState(loadState(key, jobName));
  }, [key, jobName]);

  const persist = useCallback(
    (next: ProcurementState) => {
      setState(next);
      localStorage.setItem(key, JSON.stringify(next));
    },
    [key],
  );

  const setVendorName = useCallback(
    (vendorId: string, name: string) => {
      persist({ ...state, vendorNames: { ...state.vendorNames, [vendorId]: name } });
    },
    [state, persist],
  );

  const setAdjustment = useCallback(
    (vendorId: string, colId: string, adj: Adjustment) => {
      const adjKey = `${vendorId}:${colId}`;
      persist({ ...state, adjustments: { ...state.adjustments, [adjKey]: adj } });
    },
    [state, persist],
  );

  const removeAdjustment = useCallback(
    (vendorId: string, colId: string) => {
      const adjKey = `${vendorId}:${colId}`;
      const next = { ...state.adjustments };
      delete next[adjKey];
      persist({ ...state, adjustments: next });
    },
    [state, persist],
  );

  const setWeight = useCallback(
    (colId: string, weight: number) => {
      persist({ ...state, weights: { ...state.weights, [colId]: weight } });
    },
    [state, persist],
  );

  const setScopeOverride = useCallback(
    (colId: string, vendorId: string, status: ScopeStatus) => {
      const overrideKey = `${colId}:${vendorId}`;
      persist({
        ...state,
        scopeGapOverrides: { ...state.scopeGapOverrides, [overrideKey]: status },
      });
    },
    [state, persist],
  );

  const setClarificationNote = useCallback(
    (vendorId: string, note: string) => {
      persist({
        ...state,
        clarificationNotes: { ...state.clarificationNotes, [vendorId]: note },
      });
    },
    [state, persist],
  );

  const setRecommendation = useCallback(
    (text: string) => {
      persist({
        ...state,
        recommendation: text,
        recommendationGeneratedAt: new Date().toISOString(),
      });
    },
    [state, persist],
  );

  const resetState = useCallback(() => {
    const fresh = makeDefault(jobName);
    setState(fresh);
    localStorage.removeItem(key);
  }, [jobName, key]);

  return {
    state,
    setVendorName,
    setAdjustment,
    removeAdjustment,
    setWeight,
    setScopeOverride,
    setClarificationNote,
    setRecommendation,
    resetState,
  };
}
