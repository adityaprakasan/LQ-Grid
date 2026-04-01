import { useEffect, useState } from 'react';
import { Check, Loader2, Clock, FileSearch, Cpu, BarChart3, Upload } from 'lucide-react';

interface Step {
  id: string;
  label: string;
  detail: string;
  icon: React.ReactNode;
  durationMs: number; // estimated time before auto-advancing
}

interface ProcessingViewProps {
  fileCount: number;
  mode: 'contract_review' | 'procurement';
  jobName?: string;
}

type StepState = 'pending' | 'active' | 'done';

const PROCUREMENT_STEPS: Step[] = [
  {
    id: 'upload',
    label: 'Files uploaded',
    detail: 'Saved to server and queued for processing',
    icon: <Upload className="w-4 h-4" />,
    durationMs: 1000,
  },
  {
    id: 'convert',
    label: 'Converting documents',
    detail: 'Extracting text from PDFs and spreadsheets',
    icon: <FileSearch className="w-4 h-4" />,
    durationMs: 20000,
  },
  {
    id: 'discover',
    label: 'Discovering schema',
    detail: 'Reading each quote to figure out what fields to compare',
    icon: <Cpu className="w-4 h-4" />,
    durationMs: 50000,
  },
  {
    id: 'extract',
    label: 'Extracting data',
    detail: 'Pulling values from every vendor in parallel',
    icon: <BarChart3 className="w-4 h-4" />,
    durationMs: 50000,
  },
  {
    id: 'build',
    label: 'Building bid tab',
    detail: 'Normalising and colour-coding the comparison',
    icon: <BarChart3 className="w-4 h-4" />,
    durationMs: 8000,
  },
];

const CONTRACT_STEPS: Step[] = [
  {
    id: 'upload',
    label: 'Files uploaded',
    detail: 'Saved to server and queued for processing',
    icon: <Upload className="w-4 h-4" />,
    durationMs: 1000,
  },
  {
    id: 'convert',
    label: 'Converting documents',
    detail: 'Extracting text from PDFs and DOCX files',
    icon: <FileSearch className="w-4 h-4" />,
    durationMs: 20000,
  },
  {
    id: 'extract',
    label: 'Extracting clauses',
    detail: 'Claude reviewing each contract against your schema',
    icon: <Cpu className="w-4 h-4" />,
    durationMs: 90000,
  },
  {
    id: 'build',
    label: 'Building grid',
    detail: 'Assembling results into the review grid',
    icon: <BarChart3 className="w-4 h-4" />,
    durationMs: 5000,
  },
];

function useElapsed() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setElapsed(s => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return elapsed;
}

function fmt(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function ProcessingView({ fileCount, mode, jobName }: ProcessingViewProps) {
  const steps = mode === 'procurement' ? PROCUREMENT_STEPS : CONTRACT_STEPS;
  const [activeIdx, setActiveIdx] = useState(0);
  const elapsed = useElapsed();

  // Advance steps based on elapsed time
  useEffect(() => {
    let cumulative = 0;
    for (let i = 0; i < steps.length; i++) {
      cumulative += steps[i].durationMs;
      if (elapsed * 1000 < cumulative) {
        setActiveIdx(i);
        return;
      }
    }
    // All steps "done" by time estimate — stay on last
    setActiveIdx(steps.length - 1);
  }, [elapsed, steps]);

  const getState = (i: number): StepState => {
    if (i < activeIdx) return 'done';
    if (i === activeIdx) return 'active';
    return 'pending';
  };

  return (
    <div className="flex-1 flex items-center justify-center p-8 bg-slate-50">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50
            border border-indigo-100 rounded-full text-xs font-medium text-indigo-700 mb-4">
            <Clock className="w-3 h-3" />
            {fmt(elapsed)} elapsed
          </div>
          <h2 className="text-lg font-bold text-slate-800">
            {mode === 'procurement'
              ? `Analysing ${fileCount} vendor bid${fileCount !== 1 ? 's' : ''}`
              : `Reviewing ${fileCount} contract${fileCount !== 1 ? 's' : ''}`}
          </h2>
          {jobName && (
            <p className="text-sm text-slate-500 mt-1">{jobName}</p>
          )}
        </div>

        {/* Steps */}
        <div className="relative">
          {/* Connecting line */}
          <div className="absolute left-5 top-5 bottom-5 w-px bg-slate-200" />

          <div className="space-y-1">
            {steps.map((step, i) => {
              const state = getState(i);
              return (
                <div key={step.id} className={`relative flex items-start gap-4 px-4 py-3
                  rounded-xl transition-all duration-500
                  ${state === 'active' ? 'bg-white shadow-sm border border-indigo-100' : ''}`}>

                  {/* Icon bubble */}
                  <div className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center
                    z-10 transition-all duration-300
                    ${state === 'done'
                      ? 'bg-emerald-500 text-white'
                      : state === 'active'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-400'}`}>
                    {state === 'done'
                      ? <Check className="w-3 h-3" />
                      : state === 'active'
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />}
                  </div>

                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className={`text-sm font-semibold leading-tight
                      ${state === 'done' ? 'text-slate-500 line-through'
                        : state === 'active' ? 'text-slate-800'
                          : 'text-slate-400'}`}>
                      {step.label}
                    </p>
                    {state === 'active' && (
                      <p className="text-xs text-slate-500 mt-0.5 animate-pulse">
                        {step.detail}
                      </p>
                    )}
                  </div>

                  {state === 'done' && (
                    <span className="text-xs text-emerald-600 font-medium shrink-0 pt-0.5">done</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer note */}
        <p className="text-center text-xs text-slate-400 mt-8">
          The grid will appear automatically when ready.
          {mode === 'procurement' && (
            <> Schema is discovered fresh from your documents — no presets.</>
          )}
        </p>
      </div>
    </div>
  );
}
