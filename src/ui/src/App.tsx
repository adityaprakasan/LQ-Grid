import { useMemo, useCallback, useState } from 'react';
import { MessageSquare, Scale, Download, Star, PlusCircle } from 'lucide-react';
import type { OutputType } from '@/types';
import { useManifest } from '@/hooks/useManifest';
import { useVerification } from '@/hooks/useVerification';
import { useSidebar } from '@/hooks/useSidebar';
import { usePendingColumns } from '@/hooks/usePendingColumns';
import { useGrouping } from '@/hooks/useGrouping';
import { useCounterparties } from '@/hooks/useCounterparties';
import { useProcurement } from '@/hooks/useProcurement';
import { DEFAULT_MODEL } from '@/lib/models';
import { getUniqueCounterparties } from '@/lib/counterpartyUtils';
import { requestGroupExtraction } from '@/lib/groupExtraction';
import { buildBidTab, computeWeightedScore } from '@/lib/procurementNormalize';
import { procurementExport } from '@/lib/procurementExport';
import { DataGrid } from '@/components/Grid/DataGrid';
import { GridToolbar } from '@/components/Grid/GridToolbar';
import { CellDetail } from '@/components/Sidebar/CellDetail';
import { ColumnEditor } from '@/components/Sidebar/ColumnEditor';
import { ActionsPanel } from '@/components/Sidebar/ActionsPanel';
import { DocumentView } from '@/components/Sidebar/DocumentView';
import { AnalystChat } from '@/components/Chat/AnalystChat';
import { GroupPanel } from '@/components/Sidebar/GroupPanel';
import { CounterpartyProfile } from '@/components/Sidebar/CounterpartyProfile';
import { CounterpartyList } from '@/components/Sidebar/CounterpartyList';
import { DropZone } from '@/components/Upload/DropZone';
import { ResizeHandle } from '@/components/ResizeHandle';
import { BidTabView } from '@/components/Procurement/BidTabView';
import { AdjustmentPanel } from '@/components/Procurement/AdjustmentPanel';
import { WeightingPanel } from '@/components/Procurement/WeightingPanel';

export default function App() {
  const { manifest, loading, error, clear: clearManifest } = useManifest();
  const jobName = manifest?.job.name || 'Untitled';
  const ver = useVerification(jobName);
  const sb = useSidebar();
  const cols = usePendingColumns(manifest);
  const grp = useGrouping(jobName);
  const cp = useCounterparties(jobName);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL);
  const [wrapText, setWrapText] = useState(false);
  const [focusedAdjVendorId, setFocusedAdjVendorId] = useState<string | null>(null);
  const [focusedAdjColId, setFocusedAdjColId] = useState<string | null>(null);
  const [showRecommendation, setShowRecommendation] = useState(false);

  // Procurement mode
  const isProcurement = manifest?.mode === 'procurement';
  const procurement = useProcurement(manifest?.job.name ?? '');

  const bidTabRows = useMemo(
    () => isProcurement && manifest ? buildBidTab(manifest, procurement.state) : [],
    [manifest, isProcurement, procurement.state],
  );

  const weightedScores = useMemo(() => {
    if (!isProcurement || !manifest?.vendors) return {};
    return Object.fromEntries(
      manifest.vendors.map(v => [
        v.id,
        computeWeightedScore(bidTabRows, v.id, procurement.state.weights),
      ]),
    );
  }, [bidTabRows, manifest, isProcurement, procurement.state.weights]);

  const ext = useMemo(() => {
    if (!manifest) return null;
    const rows = manifest.rows.map((row) => {
      const cells = { ...row.cells };
      for (const col of cols.pendingColumns) {
        if (!cells[col.id]) {
          cells[col.id] = { value: null, display: '', source_quote: null,
            source_location: null, confidence: 'low', status: 'pending', notes: null };
        }
      }
      return { ...row, cells };
    });
    return { ...manifest, columns: cols.allColumns, rows };
  }, [manifest, cols.allColumns, cols.pendingColumns]);

  const uniqueParties = useMemo(() => getUniqueCounterparties(ext), [ext]);

  const RELAY = 'http://localhost:3002';

  const handleDeleteRow = useCallback(async (rowId: string) => {
    try {
      const resp = await fetch(`${RELAY}/rows/delete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [rowId] }),
      });
      if (!resp.ok) console.error('Delete failed:', await resp.text());
    } catch (e) { console.error('Delete error:', e); }
  }, []);

  const handleClearGrid = useCallback(async () => {
    if (!confirm('Clear all rows from the grid? This cannot be undone.')) return;
    try {
      const resp = await fetch(`${RELAY}/manifest/clear`, { method: 'POST' });
      if (resp.ok) clearManifest();
    } catch { /* server not running */ }
  }, [clearManifest]);

  const handleGroupExtraction = useCallback((groupId: string, name: string, docIds: string[]) => {
    if (!ext) return;
    const docNames = docIds
      .map((id) => ext.rows.find((r) => r._id === id)?._document)
      .filter(Boolean) as string[];
    if (docNames.length === 0) return;
    grp.setExtracting(groupId);
    requestGroupExtraction(name, docNames, ext.columns)
      .then((cells) => grp.setCells(groupId, cells))
      .catch(() => grp.setError(groupId));
  }, [grp, ext]);

  const handleProcurementCellClick = useCallback((vendorId: string, colId: string) => {
    if (!ext) return;
    const row = ext.rows.find((r) => r._id === vendorId);
    if (!row) return;
    const cell = row.cells[colId];
    const quote = cell?.source_quote ?? undefined;
    const start = cell?.source_start ?? undefined;
    const end = cell?.source_end ?? undefined;
    const quotes = cell?.source_quotes ?? undefined;
    sb.openDocPreview(vendorId, quote, start, end, quotes);
  }, [ext, sb]);

  const handleAdjustmentClick = useCallback((vendorId: string, colId: string) => {
    setFocusedAdjVendorId(vendorId);
    setFocusedAdjColId(colId);
    sb.openAdjustment();
  }, [sb]);

  const handleGenerateRecommendation = useCallback(async () => {
    if (!manifest) return;
    const summary = bidTabRows.map(r => ({
      field: r.label,
      cells: r.cells.map(c => ({
        vendor: manifest.vendors?.find(v => v.id === c.vendorId)?.name,
        value: c.display,
        colour: c.colour,
      })),
    }));
    await fetch('http://localhost:3002/channel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'award_recommendation',
        payload: {
          jobName: manifest.job.name,
          bidTabSummary: summary,
          weights: procurement.state.weights,
          adjustments: procurement.state.adjustments,
        },
      }),
    });
  }, [manifest, bidTabRows, procurement.state.weights, procurement.state.adjustments]);

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white">
        <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!ext || error) {
    return (
      <div className="h-screen flex flex-col bg-white">
        <Header onChat={sb.toggleChat} chatActive={sb.mode === 'chat'} />
        <DropZone />
      </div>
    );
  }

  const selRow = sb.selectedCell ? ext.rows.find((r) => r._id === sb.selectedCell!.rowId) : null;
  const selCol = sb.selectedCell ? ext.columns.find((c) => c.id === sb.selectedCell!.colId) : null;
  const selCell = selRow && sb.selectedCell ? selRow.cells[sb.selectedCell.colId] : null;
  const previewRow = sb.previewDocId ? ext.rows.find((r) => r._id === sb.previewDocId) : null;
  const cpProfile = sb.counterpartyName ? cp.getOrCreate(sb.counterpartyName) : null;
  const cpSummary = sb.counterpartyName
    ? uniqueParties.find((p) => p.name === sb.counterpartyName) : undefined;

  return (
    <div className="h-screen flex flex-col bg-white">
      <Header onChat={sb.toggleChat} chatActive={sb.mode === 'chat'} />

      {isProcurement ? (
        <>
          {/* Procurement toolbar */}
          <div className="shrink-0 px-4 py-2 border-b border-slate-200 bg-slate-50
            flex items-center gap-2 flex-wrap">
            <button onClick={handleClearGrid}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                rounded-lg border border-slate-200 bg-white text-slate-500
                hover:bg-slate-50 hover:text-slate-700 transition-all mr-2">
              <PlusCircle className="w-3.5 h-3.5" /> New Upload
            </button>
            <div className="w-px h-4 bg-slate-200 mr-1" />
            <button onClick={sb.openWeighting}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                rounded-lg border border-slate-200 bg-white text-slate-700
                hover:bg-slate-50 transition-all">
              <Scale className="w-3.5 h-3.5" /> Scoring Weights
            </button>
            <button onClick={() => procurementExport(manifest!, procurement.state, bidTabRows, weightedScores)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                rounded-lg border border-slate-200 bg-white text-slate-700
                hover:bg-slate-50 transition-all">
              <Download className="w-3.5 h-3.5" /> Export to Excel
            </button>
            <button onClick={handleGenerateRecommendation}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold
                rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700
                hover:bg-indigo-100 transition-all">
              <Star className="w-3.5 h-3.5" /> Generate Recommendation
            </button>
          </div>

          {/* Recommendation section */}
          {procurement.state.recommendation && (
            <div className="shrink-0 px-4 py-2 border-b border-slate-200 bg-amber-50">
              <button
                onClick={() => setShowRecommendation((v) => !v)}
                className="text-xs font-semibold text-amber-800 hover:underline">
                {showRecommendation ? 'Hide' : 'Show'} Award Recommendation
              </button>
              {showRecommendation && (
                <p className="mt-1 text-xs text-amber-900 leading-relaxed whitespace-pre-wrap">
                  {procurement.state.recommendation}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <GridToolbar manifest={ext}
          verifiedCount={ver.counts.verified} flaggedCount={ver.counts.flagged}
          selectedModel={selectedModel} onModelChange={setSelectedModel}
          onAddColumn={sb.openColumnEditor} onActions={sb.openActions}
          onGrouping={sb.openGrouping} groupCount={grp.groups.length}
          onCounterparties={sb.openCounterpartyList} partyCount={uniqueParties.length}
          wrapText={wrapText} onToggleWrap={() => setWrapText((w) => !w)}
          onClearGrid={handleClearGrid} />
      )}

      <div className="flex-1 flex overflow-hidden">
        {isProcurement ? (
          <BidTabView manifest={manifest!} state={procurement.state}
            rows={bidTabRows} weightedScores={weightedScores}
            onCellClick={handleProcurementCellClick}
            onAdjustmentClick={handleAdjustmentClick} />
        ) : (
          <DataGrid manifest={ext} columnOrder={cols.columnOrder}
            selectedCell={sb.selectedCell}
            groups={grp.groups} wrapText={wrapText} onGroupToggle={grp.toggleExpand}
            onCellClick={sb.openCellDetail} onDocClick={sb.openDocPreview}
            onColumnReorder={cols.setColumnOrder} getVerification={ver.getStatus}
            onCounterpartyClick={sb.openCounterpartyProfile}
            getConsentStatus={cp.getConsentStatus}
            onDeleteRow={handleDeleteRow} />
        )}

        <div className={`shrink-0 bg-white z-20 relative transition-[width,opacity] duration-300
          ease-out overflow-hidden ${sb.isOpen ? 'border-l border-slate-200 shadow-xl' : ''}`}
          style={{ width: sb.isOpen ? sb.width : 0 }}>
          {sb.isOpen && (
            <ResizeHandle width={sb.width} min={320}
              max={Math.min(900, typeof window !== 'undefined' ? window.innerWidth * 0.6 : 900)}
              onResize={sb.setWidth} side="left" />
          )}
          <div className="w-full h-full" style={{ minWidth: 320 }}>
            {sb.mode === 'cell-detail' && selRow && selCol && selCell && sb.selectedCell && (
              <CellDetail row={selRow} column={selCol} cell={selCell}
                verification={ver.getStatus(sb.selectedCell.rowId, sb.selectedCell.colId)}
                onVerify={(n) => ver.verify(sb.selectedCell!.rowId, sb.selectedCell!.colId, n)}
                onFlag={(n) => ver.flag(sb.selectedCell!.rowId, sb.selectedCell!.colId, n)}
                onOverride={(v, n) => ver.override(sb.selectedCell!.rowId, sb.selectedCell!.colId, v, n)}
                onClear={() => ver.clear(sb.selectedCell!.rowId, sb.selectedCell!.colId)}
                onClose={sb.close}
                onViewSource={(rowId, quote, start, end, quotes) => sb.openDocPreview(rowId, quote, start, end, quotes)} />
            )}
            {sb.mode === 'column-editor' && (
              <ColumnEditor model={selectedModel}
                onColumnAdded={(id, prompt, ot) => cols.addColumn(id, prompt, ot)} onClose={sb.close} />
            )}
            {sb.mode === 'actions' && <ActionsPanel manifest={ext} onClose={sb.close} />}
            {sb.mode === 'grouping' && (
              <GroupPanel manifest={ext} groups={grp.groups}
                onAdd={grp.addGroup} onRemove={grp.removeGroup}
                onToggle={grp.toggleExpand}
                onAddDoc={grp.addToGroup} onRemoveDoc={grp.removeFromGroup}
                onRequestExtraction={handleGroupExtraction}
                onClose={sb.close} />
            )}
            {sb.mode === 'counterparty-profile' && sb.counterpartyName && cpProfile && (
              <CounterpartyProfile name={sb.counterpartyName} manifest={ext}
                summary={cpSummary} profile={cpProfile}
                onUpdate={(p) => cp.updateProfile(sb.counterpartyName!, p)}
                onUpdateStrategy={(s) => cp.updateStrategy(sb.counterpartyName!, s)}
                onUpdateNotice={(n) => cp.updateNotice(sb.counterpartyName!, n)}
                onDocClick={sb.openDocPreview} onClose={sb.close} />
            )}
            {sb.mode === 'counterparty-list' && (
              <CounterpartyList parties={uniqueParties}
                getConsentStatus={cp.getConsentStatus}
                onSelect={sb.openCounterpartyProfile} onClose={sb.close} />
            )}
            {sb.mode === 'document-preview' && previewRow && (
              <DocumentView documentName={previewRow._document}
                sourceQuote={sb.sourceQuote}
                sourceStart={sb.sourceStart} sourceEnd={sb.sourceEnd}
                sourceQuotes={sb.sourceQuotes}
                onClose={sb.close} />
            )}
            {sb.mode === 'chat' && <AnalystChat onClose={sb.close} />}
            {sb.mode === 'adjustment' && manifest && (
              <AdjustmentPanel
                manifest={manifest}
                state={procurement.state}
                focusedVendorId={focusedAdjVendorId}
                focusedColId={focusedAdjColId}
                onAdjustmentChange={(vId, cId, adj) => {
                  if (adj === null) procurement.removeAdjustment(vId, cId);
                  else procurement.setAdjustment(vId, cId, adj);
                }}
                onClose={sb.close}
              />
            )}
            {sb.mode === 'weighting' && manifest && (
              <WeightingPanel
                manifest={manifest}
                state={procurement.state}
                rows={bidTabRows}
                weightedScores={weightedScores}
                onWeightChange={procurement.setWeight}
                onClose={sb.close}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Header({ onChat, chatActive }: { onChat: () => void; chatActive: boolean }) {
  return (
    <header className="h-14 bg-white border-b border-slate-100 flex items-center justify-between px-6 shrink-0">
      <h1 className="text-lg font-bold text-slate-800 tracking-tight">LQ Grid</h1>
      <button onClick={onChat}
        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg
          transition-all duration-200
          ${chatActive
            ? 'bg-indigo-50 text-indigo-600 border border-indigo-200 shadow-sm'
            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
        <MessageSquare className="w-3.5 h-3.5" />
        Analyst
      </button>
    </header>
  );
}
