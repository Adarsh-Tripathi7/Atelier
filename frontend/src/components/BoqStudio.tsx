import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  History,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BoqItem,
  BoqRoute,
  PriceHistoryEntry,
  ProjectBundle,
  WorkspaceTab,
} from '../types';
import {
  copyPastePackage,
  createPackagesFromBoq,
  downloadBoqTemplate,
  formatCurrency,
  revalidateBoq,
  uploadAiBoq,
  uploadExcelBoq,
} from '../api';
import { FileDropZone } from './FileDropZone';

interface BoqStudioProps {
  bundle: ProjectBundle | null;
  activeRoute: BoqRoute;
  onRouteChange: (r: BoqRoute) => void;
  priceHistory: PriceHistoryEntry[];
  onBundleUpdated: (b: ProjectBundle) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onCreateRfqFromPackages?: (packageIds: string[], suggestedTitle?: string) => void;
}

interface CopyRow {
  item_code: string;
  description: string;
  specification: string;
  quantity: string;
  unit: string;
}

interface SheetRow {
  item_code: string;
  description: string;
  specification: string;
  quantity: string;
  unit: string;
  package_name: string;
}

const SAMPLE_AI_BRIEF = `# Package: Architectural Joinery & Millwork
- Fluted White Oak Veneer Wall Panelling - 19mm BWR ply, matte PU: 480 Sq.ft
- Executive Boardroom Credenza (3600mm) - Smoked walnut + travertine: 1 Nos
- Acoustic Slatted Ceiling Baffles - 50x100mm ash wood: 260 R.ft

# Package: Stone, Terrazzo & Wall Cladding
- Honed Italian Travertine Slab Flooring - 20mm silver vein-cut: 1100 Sq.ft
- Bespoke Brass Floor Inlay Strips: 180`;

export function BoqStudio({
  bundle,
  activeRoute,
  onRouteChange,
  priceHistory,
  onBundleUpdated,
  onNavigate,
  onCreateRfqFromPackages,
}: BoqStudioProps) {
  const project = bundle?.project;
  const boqItems = bundle?.boq_items ?? [];
  const packages = bundle?.packages ?? [];
  const errorReport = bundle?.error_report ?? [];

  // Route A: Copy-paste state
  const [cpPkgName, setCpPkgName] = useState('Lounge & Reception Loose Furniture');
  const [cpBulkText, setCpBulkText] = useState('');
  const [cpRows, setCpRows] = useState<CopyRow[]>([
    {
      item_code: 'FF-101',
      description: 'Curved Boucle Modular Lounge Sofa',
      specification: '4.2m custom beechwood frame, Belgian oatmeal boucle',
      quantity: '1',
      unit: 'Set',
    },
    {
      item_code: 'FF-102',
      description: 'Monolithic Travertine Coffee Table',
      specification: '1400mm diameter honed Roman travertine drum',
      quantity: '2',
      unit: 'Nos',
    },
  ]);

  // Route B: Excel state
  const [excelFile, setExcelFile] = useState<File | null>(null);

  // Route B2: In-App Excel-Parity BOQ Spreadsheet state
  const [showInAppSheet, setShowInAppSheet] = useState(false);
  const [sheetRows, setSheetRows] = useState<SheetRow[]>([
    {
      item_code: 'ST-101',
      description: 'Italian Statuario Honed Marble Flooring',
      specification: '20mm slab, epoxy grout & mirror polish',
      quantity: '920',
      unit: 'Sq.ft',
      package_name: 'Stone & Flooring',
    },
    {
      item_code: 'ST-102',
      description: 'Brushed Brass Floor Transition Strips',
      specification: '8mm solid brass T-profile inlay',
      quantity: '160',
      unit: 'R.ft',
      package_name: 'Stone & Flooring',
    },
    {
      item_code: 'JN-101',
      description: 'Custom Fluted Walnut Reception Desk',
      specification: '4200mm x 850mm curved solid walnut + travertine top',
      quantity: '1',
      unit: 'Nos',
      package_name: 'Reception Joinery',
    },
    {
      item_code: 'LT-101',
      description: '2700K Recessed Magnetic Track',
      specification: '48V black anodized, DALI dimmable',
      quantity: '140',
      unit: 'R.ft',
      package_name: 'Architectural Lighting',
    },
  ]);

  // Route C: AI Upload state
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiText, setAiText] = useState('');

  // Inline editing for staged/error rows
  const [editableRows, setEditableRows] = useState<BoqItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const unstagedItems = useMemo(
    () => boqItems.filter((i) => !i.package_id),
    [boqItems],
  );

  useEffect(() => {
    setEditableRows(unstagedItems);
  }, [unstagedItems]);

  const findBenchmark = (desc: string): PriceHistoryEntry | undefined => {
    if (!desc || desc.trim().length < 4) return undefined;
    const low = desc.toLowerCase();
    return priceHistory.find(
      (ph) =>
        ph.item_name.toLowerCase().includes(low) ||
        low.includes(ph.normalized_key.split(' ').slice(0, 2).join(' ')),
    );
  };

  const handleParseBulkPaste = () => {
    const lines = cpBulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    const parsed: CopyRow[] = lines.map((ln, idx) => {
      const parts = ln.split(/\t|,|\|/).map((p) => p.trim());
      return {
        item_code: `CP-${idx + 1}`,
        description: parts[0] || ln,
        specification: parts[3] || '',
        quantity: parts[1] || '1',
        unit: parts[2] || 'Nos',
      };
    });
    setCpRows(parsed);
    setCpBulkText('');
  };

  const handleCopyPasteSubmit = async () => {
    if (!project) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await copyPastePackage(project.id, {
        package_name: cpPkgName,
        lines: cpRows.map((r) => ({
          item_code: r.item_code,
          description: r.description,
          specification: r.specification,
          quantity: Number(r.quantity) || 1,
          unit: r.unit || 'Nos',
        })),
      });
      onBundleUpdated(updated);
      setStatusMsg({
        type: 'ok',
        text: `Package "${cpPkgName}" created directly (bypassed BOQ validation) and ready for Create RFQ.`,
      });
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleExcelUpload = async (fileToUse?: File) => {
    const target = fileToUse || excelFile;
    if (!project || !target) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await uploadExcelBoq(project.id, target);
      onBundleUpdated(updated);
      setExcelFile(null);
      const errs = updated.error_report.length;
      setStatusMsg({
        type: errs > 0 ? 'err' : 'ok',
        text:
          errs > 0
            ? `Excel parsed: ${errs} row error(s) detected by Validate rows. Review error report below to fix or re-upload.`
            : `Excel parsed and all rows passed Validate rows! Ready to Create packages.`,
      });
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleAiUpload = async () => {
    if (!project) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await uploadAiBoq(project.id, {
        file: aiFile || undefined,
        rawText: aiText || undefined,
      });
      onBundleUpdated(updated);
      const errs = updated.error_report.length;
      setStatusMsg({
        type: errs > 0 ? 'err' : 'ok',
        text:
          errs > 0
            ? `AI drafted ${updated.boq_items.filter((i) => !i.package_id).length} lines. ${errs} row(s) need unit/quantity/package clarification.`
            : `AI drafted and validated all BOQ rows cleanly! Ready to Create packages.`,
      });
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleRevalidate = async () => {
    if (!project || !editableRows.length) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await revalidateBoq(
        project.id,
        editableRows.map((r) => ({
          id: r.id,
          item_code: r.item_code,
          description: r.description,
          specification: r.specification,
          quantity: r.quantity,
          unit: r.unit,
          package_name: r.package_name,
        })),
      );
      onBundleUpdated(updated);
      const errs = updated.error_report.length;
      setStatusMsg({
        type: errs > 0 ? 'err' : 'ok',
        text:
          errs > 0
            ? `${errs} validation error(s) remain.`
            : `All staged rows passed Validate rows! Click "Create packages" below.`,
      });
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePackages = async () => {
    if (!project) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated = await createPackagesFromBoq(project.id);
      onBundleUpdated(updated);
      setStatusMsg({
        type: 'ok',
        text: 'Packages created automatically from the package column! Purchase team can now Create RFQ.',
      });
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const buildSheetWorkbookBytes = (): Uint8Array => {
    const aoa: unknown[][] = [
      ['Item Code', 'Item Description', 'Specification', 'Quantity', 'Unit', 'Package'],
      ...sheetRows
        .filter(
          (r) =>
            r.description.trim() ||
            r.specification.trim() ||
            r.quantity.trim() ||
            r.unit.trim() ||
            r.package_name.trim(),
        )
        .map((r, idx) => [
          r.item_code.trim() || `BOQ-${idx + 1}`,
          r.description.trim(),
          r.specification.trim(),
          r.quantity.trim() === '' ? '' : Number.isNaN(Number(r.quantity)) ? r.quantity.trim() : Number(r.quantity),
          r.unit.trim(),
          r.package_name.trim(),
        ]),
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 12 }, { wch: 36 }, { wch: 38 }, { wch: 12 }, { wch: 10 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, ws, 'BOQ');
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;
  };

  const handleInAppSheetSubmit = async () => {
    if (!project) return;
    const nonEmpty = sheetRows.filter(
      (r) => r.description.trim() || r.quantity.trim() || r.unit.trim() || r.package_name.trim(),
    );
    if (!nonEmpty.length) {
      setStatusMsg({ type: 'err', text: 'Add at least one BOQ row before validating.' });
      return;
    }
    const bytes = buildSheetWorkbookBytes();
    const safeBuf = bytes.slice().buffer;
    const xlsxFile = new File([safeBuf], `${project.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}_BOQ.xlsx`, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await handleExcelUpload(xlsxFile);
  };

  const handleDownloadInAppSheet = () => {
    if (!project) return;
    const bytes = buildSheetWorkbookBytes();
    const blob = new Blob([bytes.slice().buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}_InApp_BOQ.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSheetGridPaste = (e: React.ClipboardEvent<HTMLInputElement>, startIdx: number) => {
    const raw = e.clipboardData.getData('text/plain');
    if (!raw || (!raw.includes('\t') && !raw.includes('\n'))) return;
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter(Boolean);
    if (!lines.length) return;
    e.preventDefault();
    const parsed: SheetRow[] = lines.map((line, i) => {
      const cols = line.split('\t').map((c) => c.trim());
      if (cols.length >= 6) {
        return {
          item_code: cols[0] || `BOQ-${startIdx + i + 1}`,
          description: cols[1] || '',
          specification: cols[2] || '',
          quantity: cols[3] || '',
          unit: cols[4] || '',
          package_name: cols[5] || '',
        };
      }
      return {
        item_code: `BOQ-${startIdx + i + 1}`,
        description: cols[0] || '',
        specification: cols[1] || '',
        quantity: cols[2] || '',
        unit: cols[3] || '',
        package_name: cols[4] || '',
      };
    });
    setSheetRows((prev) => {
      const next = [...prev];
      parsed.forEach((row, offset) => {
        next[startIdx + offset] = row;
      });
      return next;
    });
  };

  if (!project) {
    return (
      <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-10 text-center text-[#5e5d59]">
        Create or select a project in the Admin workspace first.
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Bill of Quantities & Trade Packages
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            BOQ Intake & Validation
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Project: <span className="font-medium text-[#141413]">{project.name}</span> · Choose how to enter line items.
          </p>
        </div>

        {/* Route Switcher Pills with Framer Motion shared layout */}
        <div className="inline-flex flex-wrap gap-1 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
          {[
            { id: 'copy_paste' as BoqRoute, label: 'Quick Paste', icon: ClipboardPaste, inApp: false },
            { id: 'excel' as BoqRoute, label: 'Excel Upload', icon: FileSpreadsheet, inApp: false },
            { id: 'excel' as BoqRoute, label: 'In-App BOQ Sheet', icon: Table2, inApp: true },
            { id: 'ai_upload' as BoqRoute, label: 'Brief / AI Reader', icon: Sparkles, inApp: false },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = tab.inApp ? showInAppSheet : !showInAppSheet && activeRoute === tab.id;
            return (
              <button
                key={tab.label}
                onClick={() => {
                  setShowInAppSheet(tab.inApp);
                  onRouteChange(tab.id);
                }}
                className={`pressable relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                  active ? 'text-[#ffffff] dark:text-[#111112]' : 'text-[#5e5d59] hover:text-[#141413]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="boqRoutePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[#141413]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feedback Banner */}
      <AnimatePresence>
        {statusMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`flex items-center justify-between gap-4 rounded-xl border px-5 py-3.5 text-[14px] ${
              statusMsg.type === 'ok'
                ? 'border-[#1b6b46]/30 bg-[#eef7f2] text-[#1b6b46]'
                : 'border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
            {statusMsg.type === 'ok' && packages.length > 0 && (
              <button
                onClick={() => {
                  const readyIds = packages.filter((p) => p.status === 'ready').map((p) => p.id);
                  const targetIds = readyIds.length ? readyIds : packages.map((p) => p.id);
                  if (onCreateRfqFromPackages) {
                    const firstPkg = packages.find((p) => targetIds.includes(p.id));
                    onCreateRfqFromPackages(
                      targetIds,
                      targetIds.length === 1 && firstPkg ? `${firstPkg.name} — RFQ` : `${project.name} — Package RFQ`,
                    );
                  } else {
                    onNavigate('purchase');
                  }
                }}
                className="pressable inline-flex shrink-0 items-center gap-1 rounded-full bg-[#141413] px-3.5 py-1 text-[12px] font-medium text-white"
              >
                Go to Create RFQ <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Route Panels */}
      <AnimatePresence mode="wait">
        {!showInAppSheet && activeRoute === 'copy_paste' && (
          <motion.div
            key="copy_paste"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e5e5] pb-5">
              <div>
                <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[11px] font-medium text-[#7c4606]">
                  Fast-track · Straight to Create RFQ
                </span>
                <h2 className="mt-2 text-[21px] font-semibold text-[#141413]">
                  Copy-paste a package
                </h2>
                <p className="mt-1 text-[14px] text-[#5e5d59]">
                  Paste lines and immediately send them as a package—bypasses Excel validation & package splitting.
                </p>
              </div>
              <div className="w-full sm:w-72">
                <label className="block text-[12px] font-medium text-[#5e5d59]">Package name</label>
                <input
                  value={cpPkgName}
                  onChange={(e) => setCpPkgName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] font-medium text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
            </div>

            {/* Optional Paste Area */}
            <div className="mt-5 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#30302e]">
                  Quick paste from spreadsheet / email (format: Description, Qty, Unit, Spec)
                </span>
                <button
                  type="button"
                  onClick={handleParseBulkPaste}
                  className="pressable rounded-full border border-[#c2c0b6] bg-white px-3 py-1 text-[12px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
                >
                  Parse pasted lines
                </button>
              </div>
              <textarea
                rows={2}
                value={cpBulkText}
                onChange={(e) => setCpBulkText(e.target.value)}
                placeholder="e.g. Custom Brass Wall Sconce, 12, Nos, Aged brushed brass 2700K"
                className="mt-2 w-full rounded-lg border border-[#e5e5e5] bg-white p-2.5 text-[13px] outline-none focus:border-[#141413]"
              />
            </div>

            {/* Line Editor */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#e5e5e5] text-[12px] font-medium text-[#5e5d59]">
                    <th className="py-2.5 pr-3">Item Description</th>
                    <th className="py-2.5 px-3">Specification</th>
                    <th className="py-2.5 px-3 w-24">Qty</th>
                    <th className="py-2.5 px-3 w-28">Unit</th>
                    <th className="py-2.5 px-3">Price History Hint</th>
                    <th className="py-2.5 pl-2 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {cpRows.map((row, idx) => {
                    const hint = findBenchmark(row.description);
                    return (
                      <tr key={idx} className="border-b border-[#e5e5e5]/70">
                        <td className="py-2.5 pr-3">
                          <input
                            value={row.description}
                            onChange={(e) => {
                              const next = [...cpRows];
                              next[idx].description = e.target.value;
                              setCpRows(next);
                            }}
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-[#ffffff] px-2.5 text-[#141413] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            value={row.specification}
                            onChange={(e) => {
                              const next = [...cpRows];
                              next[idx].specification = e.target.value;
                              setCpRows(next);
                            }}
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-[#ffffff] px-2.5 text-[#5e5d59] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            value={row.quantity}
                            onChange={(e) => {
                              const next = [...cpRows];
                              next[idx].quantity = e.target.value;
                              setCpRows(next);
                            }}
                            className="tabular-nums h-9 w-full rounded-md border border-[#e5e5e5] bg-[#ffffff] px-2.5 outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            list="atelier-boq-units"
                            value={row.unit}
                            onChange={(e) => {
                              const next = [...cpRows];
                              next[idx].unit = e.target.value;
                              setCpRows(next);
                            }}
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-[#ffffff] px-2.5 outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          {hint ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#f7f7f7] px-2.5 py-1 text-[11px] font-medium text-[#30302e]">
                              <History className="h-3 w-3 text-[#0066cc]" />
                              {formatCurrency(hint.rate)}/{hint.unit} ({hint.rfq_code})
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#b0aea5]">No prior rate</span>
                          )}
                        </td>
                        <td className="py-2.5 pl-2">
                          <button
                            type="button"
                            onClick={() => setCpRows(cpRows.filter((_, i) => i !== idx))}
                            className="rounded p-1.5 text-[#87867f] hover:bg-[#f7f7f7] hover:text-[#c13515]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setCpRows([
                    ...cpRows,
                    { item_code: `CP-${cpRows.length + 1}`, description: '', specification: '', quantity: '1', unit: 'Nos' },
                  ])
                }
                className="pressable inline-flex items-center gap-1.5 rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] px-3.5 py-2 text-[13px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
              >
                <Plus className="h-3.5 w-3.5" /> Add line
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleCopyPasteSubmit}
                className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
              >
                Save Package & Ready for RFQ
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}

        {!showInAppSheet && activeRoute === 'excel' && (
          <motion.div
            key="excel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8 lg:col-span-7">
              <span className="rounded-full bg-[#f0f6fc] px-2.5 py-0.5 text-[11px] font-medium text-[#0066cc]">
                Structured Excel Intake
              </span>
              <h2 className="mt-2 text-[21px] font-semibold text-[#141413]">
                Upload Excel BOQ
              </h2>
              <p className="mt-1 text-[14px] text-[#5e5d59]">
                Upload your <code className="font-mono-index rounded bg-[#f7f7f7] px-1 text-[12px]">.xlsx</code> BOQ sheet. Each row is checked for quantity, unit, and trade package before grouping.
              </p>

              <FileDropZone
                accept=".xlsx"
                disabled={busy}
                onFileSelected={(f) => {
                  setExcelFile(f);
                  setStatusMsg(null);
                }}
                onInvalidFile={(msg) => setStatusMsg({ type: 'err', text: msg })}
                className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#c2c0b6] bg-[#ffffff] px-6 py-10 text-center transition-colors hover:border-[#141413] hover:bg-[#f7f7f7]"
              >
                {(isDragging) => (
                  <>
                    <Upload className={`h-6 w-6 ${isDragging ? 'text-[#ff385c]' : 'text-[#5e5d59]'}`} />
                    <span className="mt-3 text-[14px] font-medium text-[#141413]">
                      {isDragging
                        ? 'Drop your .xlsx BOQ file here'
                        : excelFile
                          ? `${excelFile.name} (ready to validate)`
                          : 'Drag & drop or choose an .xlsx BOQ file'}
                    </span>
                    <span className="mt-1 text-[12px] text-[#87867f]">
                      Columns: Item Code, Item Description, Specification, Quantity, Unit, Package
                    </span>
                  </>
                )}
              </FileDropZone>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={!excelFile || busy}
                  onClick={() => handleExcelUpload()}
                  className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:cursor-not-allowed disabled:bg-[#ead8d0] disabled:text-[#5c5048] dark:disabled:bg-[#3a2026] dark:disabled:text-[#cfa3ac]"
                >
                  {busy ? 'Validating rows...' : 'Upload & Validate Rows'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowInAppSheet(true)}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#0066cc] hover:underline"
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Or create BOQ directly in app →
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-5">
              <div className="text-[12px] font-medium text-[#5e5d59]">
                Download Excel templates
              </div>
              <h3 className="mt-1.5 text-[17px] font-semibold text-[#141413]">
                Test the validation & error loop
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#5e5d59]">
                Download a clean Python-generated Excel template, or grab a sample containing intentional row errors (missing unit, non-numeric quantity, blank package) to see the <strong>Errors? → error report</strong> loop live.
              </p>

              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  onClick={() => void downloadBoqTemplate(false)}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-white px-4 py-3 text-[13px] font-medium text-[#141413] hover:border-[#141413]"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#1b6b46]" />
                    Clean BOQ Template (.xlsx)
                  </span>
                  <span className="font-mono-index text-[11px] text-[#87867f]">VALID</span>
                </button>
                <button
                  type="button"
                  onClick={() => void downloadBoqTemplate(true)}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-white px-4 py-3 text-[13px] font-medium text-[#141413] hover:border-[#c13515]"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#c13515]" />
                    Sample BOQ with Errors (.xlsx)
                  </span>
                  <span className="font-mono-index text-[11px] text-[#c13515]">TEST ERRORS</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {showInAppSheet && (
          <motion.div
            key="in_app_sheet"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e5e5] pb-4">
              <div>
                <span className="rounded-full bg-[#f0f6fc] px-2.5 py-0.5 text-[11px] font-medium text-[#0066cc]">
                  In-App Spreadsheet · Exact Excel Columns
                </span>
                <h2 className="mt-2 text-[21px] font-semibold text-[#141413]">
                  Create BOQ Directly in App
                </h2>
                <p className="mt-1 text-[13.5px] text-[#5e5d59]">
                  Edit cells inline or press <code className="font-mono-index rounded bg-[#f7f7f7] px-1 text-[11.5px]">Ctrl+V</code> in any cell to paste multi-row blocks straight from Excel. Runs the exact same validation &amp; package grouping as Excel Upload.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadInAppSheet}
                  className="pressable inline-flex h-9 items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 text-[12.5px] font-medium text-[#141413] hover:border-[#141413]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .xlsx
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSheetRows([
                      { item_code: 'BOQ-1', description: '', specification: '', quantity: '', unit: 'Nos', package_name: '' },
                    ])
                  }
                  className="pressable inline-flex h-9 items-center rounded-full border border-[#e5e5e5] bg-white px-3.5 text-[12.5px] font-medium text-[#5e5d59] hover:text-[#141413]"
                >
                  Clear Sheet
                </button>
              </div>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#e5e5e5] bg-[#f7f7f7] text-[11.5px] font-semibold uppercase tracking-wide text-[#5e5d59]">
                    <th className="px-2.5 py-2.5 w-24">Item Code</th>
                    <th className="px-2.5 py-2.5">Item Description</th>
                    <th className="px-2.5 py-2.5">Specification</th>
                    <th className="px-2.5 py-2.5 w-24">Quantity</th>
                    <th className="px-2.5 py-2.5 w-28">Unit</th>
                    <th className="px-2.5 py-2.5 w-52">Package</th>
                    <th className="px-2 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e5e5]">
                  {sheetRows.map((row, idx) => {
                    const hint = findBenchmark(row.description);
                    return (
                      <tr key={idx}>
                        <td className="px-2 py-2">
                          <input
                            value={row.item_code}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], item_code: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder={`BOQ-${idx + 1}`}
                            className="font-mono-index h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2 text-[12px] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            value={row.description}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], description: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder="e.g. Fluted White Oak Wall Panelling"
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2.5 text-[13px] outline-none focus:border-[#141413]"
                          />
                          {hint && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-medium text-[#0066cc]">
                              <History className="h-3 w-3" />
                              Hist: {formatCurrency(hint.rate)}/{hint.unit} ({hint.rfq_code})
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            value={row.specification}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], specification: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder="Dimensions, finish, grade..."
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2.5 text-[12.5px] text-[#5e5d59] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            value={row.quantity}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], quantity: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder="0"
                            className="tabular-nums h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2.5 text-[13px] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            list="atelier-boq-units"
                            value={row.unit}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], unit: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder="Sq.ft"
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2 text-[13px] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            list="atelier-boq-packages"
                            value={row.package_name}
                            onPaste={(e) => handleSheetGridPaste(e, idx)}
                            onChange={(e) => {
                              const next = [...sheetRows];
                              next[idx] = { ...next[idx], package_name: e.target.value };
                              setSheetRows(next);
                            }}
                            placeholder="Select or type package"
                            className="h-9 w-full rounded-md border border-[#e5e5e5] bg-white px-2.5 text-[13px] outline-none focus:border-[#141413]"
                          />
                        </td>
                        <td className="px-1 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSheetRows((prev) =>
                                prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev,
                              )
                            }
                            className="rounded p-1.5 text-[#87867f] hover:bg-[#f7f7f7] hover:text-[#c13515]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e5e5] pt-4">
              <button
                type="button"
                onClick={() =>
                  setSheetRows((prev) => [
                    ...prev,
                    {
                      item_code: `BOQ-${prev.length + 1}`,
                      description: '',
                      specification: '',
                      quantity: '',
                      unit: 'Nos',
                      package_name: prev[prev.length - 1]?.package_name || '',
                    },
                  ])
                }
                className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-2 text-[13px] font-medium text-[#141413] hover:border-[#141413]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Row
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleInAppSheetSubmit()}
                className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? 'Validating BOQ Rows...' : 'Validate & Stage BOQ'}
              </button>
            </div>
          </motion.div>
        )}

        {!showInAppSheet && activeRoute === 'ai_upload' && (
          <motion.div
            key="ai_upload"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="rounded-full bg-[#f0f6fc] px-2.5 py-0.5 text-[11px] font-medium text-[#0066cc]">
                  AI-Assisted Scope Reader
                </span>
                <h2 className="mt-2 text-[21px] font-semibold text-[#141413]">
                  Extract BOQ from Brief or File
                </h2>
                <p className="mt-1 text-[14px] text-[#5e5d59]">
                  Upload notes or spreadsheets (<code className="font-mono-index text-[12px]">.txt</code>,{' '}
                  <code className="font-mono-index text-[12px]">.csv</code>,{' '}
                  <code className="font-mono-index text-[12px]">.md</code>,{' '}
                  <code className="font-mono-index text-[12px]">.xlsx</code>) or paste room specifications to draft validated BOQ lines.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiText(SAMPLE_AI_BRIEF)}
                className="pressable rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-1.5 text-[12px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
              >
                Load sample interior brief
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <label className="block text-[12px] font-medium text-[#5e5d59]">
                  Unstructured room brief / scope text
                </label>
                <textarea
                  rows={7}
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                  placeholder="Paste architectural scope notes, room schedules, or bullet lists with quantities and units..."
                  className="mt-1.5 w-full rounded-xl border border-[#e5e5e5] bg-[#ffffff] p-3.5 font-mono-index text-[12.5px] leading-relaxed text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
                />
              </div>

              <div className="flex flex-col justify-between lg:col-span-5">
                <FileDropZone
                  accept=".txt,.csv,.md,.xlsx"
                  disabled={busy}
                  onFileSelected={(f) => {
                    setAiFile(f);
                    setStatusMsg(null);
                  }}
                  onInvalidFile={(msg) => setStatusMsg({ type: 'err', text: msg })}
                  className="flex h-full min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#c2c0b6] bg-[#ffffff] p-5 text-center transition-colors hover:border-[#141413] hover:bg-[#f7f7f7]"
                >
                  {(isDragging) => (
                    <>
                      <Sparkles className={`h-5 w-5 ${isDragging ? 'text-[#ff385c]' : 'text-[#0066cc]'}`} />
                      <span className="mt-2 text-[13px] font-medium text-[#141413]">
                        {isDragging
                          ? 'Drop brief or spreadsheet here'
                          : aiFile
                            ? aiFile.name
                            : 'Drag & drop or attach a brief / CSV / Excel file'}
                      </span>
                      <span className="mt-1 text-[11px] text-[#87867f]">.txt, .csv, .md, .xlsx</span>
                    </>
                  )}
                </FileDropZone>

                <button
                  type="button"
                  disabled={busy || (!aiFile && !aiText.trim())}
                  onClick={handleAiUpload}
                  className="pressable mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#141413] text-[14px] font-medium text-[#ffffff] hover:bg-[#30302e] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <Sparkles className="h-4 w-4" />
                  {busy ? 'AI Drafting & Validating...' : 'Draft BOQ Lines & Validate'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lane 03: Validate rows + Errors? Error Report + Create packages */}
      {editableRows.length > 0 && (
        <section className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5e5e5] pb-5">
            <div>
              <div className="text-[12px] font-medium text-[#5e5d59]">
                BOQ Validation Review
              </div>
              <h2 className="mt-0.5 text-[21px] font-semibold text-[#141413]">
                Staged BOQ Items ({editableRows.length} rows)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleRevalidate}
                className="pressable inline-flex h-10 items-center gap-2 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 text-[13px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-run Validate Rows
              </button>
              <button
                type="button"
                disabled={busy || errorReport.length > 0}
                onClick={handleCreatePackages}
                className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-5 text-[13px] font-medium text-white hover:bg-[#e00b41] disabled:cursor-not-allowed disabled:bg-[#ead8d0] disabled:text-[#5c5048] dark:disabled:bg-[#3a2026] dark:disabled:text-[#cfa3ac]"
              >
                <Layers className="h-4 w-4" />
                Create Packages from Column
              </button>
            </div>
          </div>

          {/* Error Report Banner when Errors? = Yes */}
          {errorReport.length > 0 && (
            <div className="mt-5 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] p-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#c13515]">
                <AlertTriangle className="h-4 w-4" />
                Error Report ({errorReport.length} row{errorReport.length > 1 ? 's' : ''} failed validation — fix inline below & re-validate, or re-upload Excel)
              </div>
              <ul className="mt-2 space-y-1 text-[13px] text-[#7f1d1d]">
                {errorReport.map((err) => (
                  <li key={err.id}>
                    <span className="font-mono-index font-semibold">Row {err.row_number}</span> ({err.description}): {err.error}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Editable Hairline Table */}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#e5e5e5] text-[12px] font-medium text-[#5e5d59]">
                  <th className="py-2.5 pr-3">Row</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 w-24">Quantity</th>
                  <th className="py-2.5 px-3 w-28">Unit</th>
                  <th className="py-2.5 px-3 w-52">Package Column</th>
                  <th className="py-2.5 pl-3">Validation Status</th>
                </tr>
              </thead>
              <tbody>
                {editableRows.map((row, idx) => {
                  const isErr = row.validation_status === 'error';
                  return (
                    <tr
                      key={row.id}
                      className={`border-b border-[#e5e5e5]/70 ${isErr ? 'bg-[#fef2f2]/60' : ''}`}
                    >
                      <td className="font-mono-index py-2.5 pr-3 text-[12px] text-[#5e5d59]">
                        #{row.row_number}
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={row.description}
                          onChange={(e) => {
                            const next = [...editableRows];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setEditableRows(next);
                          }}
                          className="h-8 w-full rounded border border-[#e5e5e5] bg-white px-2 text-[13px] outline-none focus:border-[#141413]"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={row.quantity ?? ''}
                          onChange={(e) => {
                            const next = [...editableRows];
                            next[idx] = { ...next[idx], quantity: e.target.value as unknown as number };
                            setEditableRows(next);
                          }}
                          placeholder="Qty"
                          className={`tabular-nums h-8 w-full rounded border px-2 text-[13px] outline-none ${
                            isErr && !row.quantity ? 'border-[#c13515] bg-white' : 'border-[#e5e5e5] bg-white'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          list="atelier-boq-units"
                          value={row.unit}
                          onChange={(e) => {
                            const next = [...editableRows];
                            next[idx] = { ...next[idx], unit: e.target.value };
                            setEditableRows(next);
                          }}
                          placeholder="Sq.ft / Nos"
                          className={`h-8 w-full rounded border px-2 text-[13px] outline-none ${
                            isErr && !row.unit ? 'border-[#c13515] bg-white' : 'border-[#e5e5e5] bg-white'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          list="atelier-boq-packages"
                          value={row.package_name}
                          onChange={(e) => {
                            const next = [...editableRows];
                            next[idx] = { ...next[idx], package_name: e.target.value };
                            setEditableRows(next);
                          }}
                          placeholder="Package name"
                          className={`h-8 w-full rounded border px-2 text-[13px] outline-none ${
                            isErr && !row.package_name ? 'border-[#c13515] bg-white' : 'border-[#e5e5e5] bg-white'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 pl-3">
                        {isErr ? (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#c13515]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            {row.validation_error}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1b6b46]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Valid
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Existing Packages + Price History Benchmarks */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[13px] font-medium text-[#5e5d59]">
              Created packages ({packages.length})
            </div>
            <h2 className="mt-0.5 text-[21px] font-semibold text-[#141413]">
              Project Packages & Item-Wise Price Benchmarks
            </h2>
          </div>
          {packages.length > 0 && (
            <button
              onClick={() => {
                const readyIds = packages.filter((p) => p.status === 'ready').map((p) => p.id);
                const targetIds = readyIds.length ? readyIds : packages.map((p) => p.id);
                if (onCreateRfqFromPackages) {
                  const firstPkg = packages.find((p) => targetIds.includes(p.id));
                  onCreateRfqFromPackages(
                    targetIds,
                    targetIds.length === 1 && firstPkg ? `${firstPkg.name} — RFQ` : `${project.name} — Package RFQ`,
                  );
                } else {
                  onNavigate('purchase');
                }
              }}
              className="pressable inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-2 text-[13px] font-medium text-[#ffffff]"
            >
              Issue RFQ in Purchase Workspace <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {packages.map((pkg) => {
            const pkgItems = boqItems.filter((i) => i.package_id === pkg.id);
            return (
              <div
                key={pkg.id}
                className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6"
              >
                <div className="flex items-start justify-between gap-3 border-b border-[#e5e5e5] pb-4">
                  <div>
                    <span className="text-[12px] text-[#5e5d59]">
                      Route: {pkg.source_route.replace('_', ' ')}
                    </span>
                    <h3 className="mt-0.5 text-[17px] font-semibold text-[#141413]">{pkg.name}</h3>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                        pkg.status === 'awarded'
                          ? 'bg-[#eef7f2] text-[#1b6b46]'
                          : pkg.status === 'rfq_issued'
                            ? 'bg-[#f0f6fc] text-[#0066cc]'
                            : 'bg-white text-[#30302e]'
                      }`}
                    >
                      {pkg.status.replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (onCreateRfqFromPackages) {
                          onCreateRfqFromPackages([pkg.id], `${pkg.name} — RFQ`);
                        } else {
                          onNavigate('purchase');
                        }
                      }}
                      className="pressable inline-flex items-center gap-1 rounded-full bg-[#ff385c] px-3 py-1 text-[11.5px] font-medium text-white hover:bg-[#e00b41]"
                    >
                      Create RFQ <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 divide-y divide-[#e5e5e5]">
                  {pkgItems.map((item) => {
                    const bench = findBenchmark(item.description);
                    return (
                      <div key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
                        <div>
                          <div className="font-medium text-[#141413]">{item.description}</div>
                          <div className="text-[12px] text-[#5e5d59]">
                            {item.quantity} {item.unit} · {item.specification || item.item_code}
                          </div>
                        </div>
                        {bench && (
                          <div className="shrink-0 text-right">
                            <div className="font-mono-index inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-[#0066cc]">
                              <History className="h-3 w-3" />
                              {formatCurrency(bench.rate)}/{bench.unit}
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#87867f]">
                              Hist · {bench.rfq_code}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <datalist id="atelier-boq-units">
        <option value="Sq.ft" />
        <option value="R.ft" />
        <option value="Nos" />
        <option value="Set" />
        <option value="Sq.m" />
        <option value="Lot" />
        <option value="Kg" />
        <option value="Mtr" />
        <option value="Pair" />
      </datalist>
      <datalist id="atelier-boq-packages">
        {packages.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
        <option value="Architectural Joinery & Millwork" />
        <option value="Architectural Lighting & Automation" />
        <option value="Stone, Terrazzo & Wall Cladding" />
        <option value="Loose Furniture & Soft Furnishings" />
      </datalist>
    </div>
  );
}
