import { useState, useRef } from 'react';
import { Upload, FileText, Loader2, Check, AlertCircle, X, ArrowRight } from 'lucide-react';
import { SchemaPicker } from './SchemaPicker';
import { CustomSchemaEditor, type CustomColumn } from './CustomSchemaEditor';
import { ProcessingView } from './ProcessingView';

const RELAY = 'http://localhost:3002';
const ACCEPTED = new Set(['.pdf', '.docx', '.doc', '.txt', '.md', '.xlsx', '.xls', '.csv', '.zip']);

export function DropZone() {
  const [drag, setDrag] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'processing' | 'done'>('idle');
  const [files, setFiles] = useState<File[]>([]);
  const [schema, setSchema] = useState<string | null>(null);
  const [customCols, setCustomCols] = useState<CustomColumn[]>([{ label: '', prompt: '' }]);
  const [error, setError] = useState('');
  const [engine, setEngine] = useState<'claude' | 'isaacus'>('claude');
  const [apiKey, setApiKey] = useState('');
  const [mode, setMode] = useState<'contract_review' | 'procurement'>('contract_review');
  const [jobName, setJobName] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  const validCustom = customCols.filter(c => c.label && c.prompt).length;
  const ready = files.length > 0
    && (mode === 'procurement'
      ? jobName.trim().length > 0
      : schema != null && (schema !== 'custom' || validCustom > 0));

  const accept = (list: File[]) => {
    const ok = list.filter(f =>
      ACCEPTED.has('.' + (f.name.split('.').pop() || '').toLowerCase()));
    if (!ok.length) { setError('No supported files (PDF, DOCX, XLSX, CSV, ZIP, TXT)'); return; }
    setFiles(ok);
    setError('');
  };

  const start = async () => {
    if (!ready) return;
    if (mode === 'contract_review' && !schema) return;
    setPhase('uploading');
    const form = new FormData();
    for (const f of files) form.append('file', f);
    form.append('mode', mode);
    if (mode === 'procurement') {
      form.append('job_name', jobName.trim());
    } else {
      form.append('schema', schema!);
      if (schema === 'custom')
        form.append('custom_columns',
          JSON.stringify(customCols.filter(c => c.label && c.prompt)));
    }
    form.append('engine', engine);
    if (engine === 'isaacus' && apiKey) form.append('api_key', apiKey);
    try {
      const r = await fetch(`${RELAY}/upload`, { method: 'POST', body: form });
      if (!r.ok) throw new Error();
      setPhase('processing');
      setTimeout(() => setPhase('done'), 2000);
    } catch {
      setError('Could not reach server. Is Claude Code running?');
      setPhase('idle');
    }
  };

  const drop = (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false);
    accept(Array.from(e.dataTransfer.files));
  };
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    accept(Array.from(e.target.files || []));
    e.target.value = '';
  };

  if (phase === 'uploading') {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
          <p className="text-sm font-semibold text-slate-700">Uploading {files.length} file{files.length !== 1 ? 's' : ''}…</p>
        </div>
      </div>
    );
  }

  if (phase === 'processing' || phase === 'done') {
    return (
      <ProcessingView
        fileCount={files.length}
        mode={mode}
        jobName={mode === 'procurement' ? jobName : undefined}
      />
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto py-10 px-6">
        <input ref={ref} type="file" multiple accept=".pdf,.docx,.doc,.txt,.md,.xlsx,.xls,.csv,.zip"
          className="hidden" onChange={pick} />

        {/* Mode toggle */}
        <div className="flex justify-center mb-6">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs font-medium">
            {(['contract_review', 'procurement'] as const).map(m => (
              <button key={m} onClick={() => setMode(m)}
                className={`px-3 py-1.5 rounded-md transition-all
                  ${mode === m ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>
                {m === 'contract_review' ? 'Contract Review' : 'Procurement / Bid Comparison'}
              </button>
            ))}
          </div>
        </div>

        {/* Job name input (procurement mode only) */}
        {mode === 'procurement' && (
          <div className="mb-6">
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Job name
            </label>
            <input
              type="text"
              value={jobName}
              onChange={e => setJobName(e.target.value)}
              placeholder="e.g. Transformer Supply 2024"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg
                focus:outline-none focus:ring-2 focus:ring-indigo-500
                focus:border-transparent placeholder:text-slate-400"
            />
          </div>
        )}

        {/* File drop / file summary */}
        {files.length === 0 ? (
          <div className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer
            transition-colors ${drag
              ? 'border-indigo-400 bg-indigo-50'
              : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50'}`}
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)} onDrop={drop}
            onClick={() => ref.current?.click()}>
            <div className="flex flex-col items-center gap-3">
              <div className="p-3 bg-indigo-50 rounded-full">
                <Upload className="w-6 h-6 text-indigo-600" />
              </div>
              <p className="text-base font-semibold text-slate-700">
                Drop contracts here
              </p>
              <p className="text-sm text-slate-500">
                PDF, DOCX, XLSX, CSV, ZIP &mdash; or click to browse
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between px-4 py-3
            bg-emerald-50 border border-emerald-200 rounded-xl"
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)} onDrop={drop}>
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-emerald-100 rounded-lg">
                <FileText className="w-4 h-4 text-emerald-700" />
              </div>
              <span className="text-sm font-semibold text-emerald-800">
                {files.length} contract{files.length !== 1 ? 's' : ''} ready
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => ref.current?.click()}
                className="text-xs text-emerald-700 hover:text-emerald-900 font-medium">
                Change
              </button>
              <button onClick={() => setFiles([])}
                className="p-1 text-emerald-400 hover:text-red-500">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="mt-2 text-xs text-red-600 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> {error}
          </p>
        )}

        {/* Schema selection */}
        <SchemaPicker selected={schema} onSelect={setSchema} hidden={mode === 'procurement'} />

        {/* Custom column editor */}
        {mode === 'contract_review' && schema === 'custom' && (
          <CustomSchemaEditor columns={customCols} onChange={setCustomCols} />
        )}

        {/* Engine toggle */}
        <div className="mt-6 flex justify-center">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs font-medium">
            {(['claude', 'isaacus'] as const).map(e => (
              <button key={e} onClick={() => setEngine(e)}
                className={`px-3 py-1.5 rounded-md transition-all flex items-center gap-1.5
                  ${engine === e ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}>
                {e === 'claude' ? 'Claude' : <>Isaacus <span className="px-1 py-0.5 text-[9px]
                  font-bold bg-amber-100 text-amber-700 rounded">PREVIEW</span></>}
              </button>
            ))}
          </div>
          {engine === 'isaacus' && (
            <input type="password" value={apiKey} placeholder="Isaacus API key (or leave blank if set in .env)"
              onChange={e => setApiKey(e.target.value)}
              className="mt-2 w-80 mx-auto block px-3 py-1.5 text-xs border border-slate-200
                rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500
                focus:border-transparent placeholder:text-slate-400" />
          )}
        </div>

        {/* CTA */}
        <div className="mt-4 flex justify-center">
          <button onClick={start} disabled={!ready}
            className="flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white
              bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-all
              shadow-lg shadow-indigo-200
              disabled:opacity-30 disabled:cursor-not-allowed disabled:shadow-none">
            Start Extraction <ArrowRight className="w-4 h-4" />
          </button>
        </div>
        <p className="text-center text-xs text-slate-400 mt-3
          flex items-center justify-center gap-1">
          <FileText className="w-3 h-3" />
          Files are converted and reviewed automatically
        </p>
      </div>
    </div>
  );
}
