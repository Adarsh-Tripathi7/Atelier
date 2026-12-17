import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitBranch,
  History,
  Mail,
  MessageCircle,
  Monitor,
  Send,
  Upload,
} from 'lucide-react';
import type { ProjectBundle, QuoteChannel, User, WorkspaceTab } from '../types';
import {
  downloadRfqExcel,
  formatCurrency,
  formatShortDate,
  submitQuote,
  uploadQuoteExcel,
} from '../api';
import { FileDropZone } from './FileDropZone';

interface VendorPortalProps {
  bundle: ProjectBundle | null;
  users: User[];
  isIsolated?: boolean;
  lockedRfqCode?: string;
  lockedVendor?: User;
  onBundleUpdated: (b: ProjectBundle) => void;
  onNavigate?: (tab: WorkspaceTab) => void;
}

export function VendorPortal({
  bundle,
  users,
  isIsolated = false,
  lockedRfqCode,
  lockedVendor,
  onBundleUpdated,
  onNavigate,
}: VendorPortalProps) {
  const rfqs = bundle?.rfqs ?? [];
  const boqItems = bundle?.boq_items ?? [];
  const vendors = useMemo(() => users.filter((u) => u.role === 'Vendor'), [users]);

  const [rfqCode, setRfqCode] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [channel, setChannel] = useState<QuoteChannel>('Portal');
  const [notes, setNotes] = useState('');
  const [rates, setRates] = useState<Record<string, string>>({});
  const [leadDays, setLeadDays] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [excelUploading, setExcelUploading] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (lockedRfqCode) {
      setRfqCode(lockedRfqCode);
    } else if (rfqs.length && !rfqCode) {
      setRfqCode(rfqs[0].rfq_code);
    }
  }, [rfqs, rfqCode, lockedRfqCode]);

  const matchedRfq = useMemo(
    () => rfqs.find((r) => r.rfq_code.toUpperCase() === rfqCode.trim().toUpperCase()) || null,
    [rfqs, rfqCode],
  );

  useEffect(() => {
    if (lockedVendor) {
      setVendorId(lockedVendor.id);
      return;
    }
    if (matchedRfq) {
      const invited = matchedRfq.vendor_ids;
      if (invited.length && (!vendorId || !invited.includes(vendorId))) {
        setVendorId(invited[0]);
      } else if (!vendorId && vendors.length) {
        setVendorId(vendors[0].id);
      }
    }
  }, [matchedRfq?.id, vendors, lockedVendor]);

  const rfqItems = useMemo(() => {
    if (!matchedRfq) return [];
    return boqItems.filter((b) => b.package_id && matchedRfq.package_ids.includes(b.package_id));
  }, [matchedRfq, boqItems]);

  const rfqClosedReason = useMemo(() => {
    if (!matchedRfq) return null;
    if (matchedRfq.status === 'awarded') {
      return `RFQ ${matchedRfq.rfq_code} has already been awarded and is closed for quote revisions.`;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (matchedRfq.due_date < todayIso) {
      return `RFQ ${matchedRfq.rfq_code} is past its due date (${matchedRfq.due_date}). Revisions are closed.`;
    }
    return null;
  }, [matchedRfq]);

  const vendorVersions = useMemo(() => {
    if (!matchedRfq || !vendorId) return [];
    return matchedRfq.quotes.filter((q) => q.vendor_id === vendorId);
  }, [matchedRfq, vendorId]);

  // Pre-fill latest quote rates when switching vendor or RFQ so revisions are seamless
  useEffect(() => {
    const latest = vendorVersions.find((q) => q.is_latest === 1);
    const nextRates: Record<string, string> = {};
    const nextLeads: Record<string, string> = {};
    for (const item of rfqItems) {
      const existing = latest?.items.find((x) => x.boq_item_id === item.id);
      nextRates[item.id] = existing ? String(existing.unit_rate) : '500';
      nextLeads[item.id] = existing ? String(existing.lead_time_days) : '15';
    }
    setRates(nextRates);
    setLeadDays(nextLeads);
    if (latest) {
      setNotes(`Revised quote (v${latest.version + 1})`);
    } else {
      setNotes('Initial quotation inclusive of supply & installation.');
    }
  }, [matchedRfq?.id, vendorId, vendorVersions.length]);

  const liveTotal = useMemo(() => {
    return rfqItems.reduce((sum, item) => {
      const r = Number(rates[item.id]) || 0;
      const q = Number(item.quantity) || 1;
      return sum + r * q;
    }, 0);
  }, [rfqItems, rates]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rfqCode.trim() || !vendorId || !rfqItems.length) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const updated = await submitQuote({
        rfq_code: rfqCode.trim(),
        vendor_id: vendorId,
        channel,
        notes,
        items: rfqItems.map((item) => ({
          boq_item_id: item.id,
          unit_rate: Number(rates[item.id]) || 0,
          lead_time_days: Number(leadDays[item.id]) || 14,
          remarks: '',
        })),
      });
      onBundleUpdated(updated);
      setStatus({
        type: 'ok',
        text: `Quote saved via ${channel} & matched to ${rfqCode.toUpperCase()}! Version preserved and Price History updated.`,
      });
    } catch (err) {
      setStatus({ type: 'err', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExcelAutoCapture = async (file: File) => {
    if (!vendorId) return;
    setExcelUploading(true);
    setStatus(null);
    try {
      const res = await uploadQuoteExcel(file, vendorId, channel, notes);
      onBundleUpdated(res.bundle);
      setRfqCode(res.captured_rfq_code);
      setStatus({
        type: 'ok',
        text: `Auto-detected ${res.captured_rfq_code} inside ${file.name}! Captured ${res.captured_items_count} line rates via ${channel} and updated Compare Quotes & Price History.`,
      });
    } catch (err) {
      setStatus({ type: 'err', text: (err as Error).message });
    } finally {
      setExcelUploading(false);
    }
  };

  return (
    <div className="space-y-10 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Vendors & quote capture
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Vendor Response & Quote Versioning
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Vendors respond via Portal, Email, or WhatsApp and can revise until due date. Software matches by RFQ code and preserves every version.
          </p>
        </div>

        {!isIsolated && onNavigate && (
          <button
            onClick={() => onNavigate('purchase')}
            className="pressable inline-flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-2 text-[13px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
          >
            View in Compare Quotes <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {status && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 text-[14px] ${
            status.type === 'ok'
              ? 'border-[#1b6b46]/30 bg-[#eef7f2] text-[#1b6b46]'
              : 'border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {status.text}
          </span>
          {status.type === 'ok' && !isIsolated && onNavigate && (
            <div className="flex gap-2">
              <button
                onClick={() => onNavigate('purchase')}
                className="rounded-full bg-[#141413] px-3 py-1 text-[12px] font-medium text-white"
              >
                Compare Quotes
              </button>
              <button
                onClick={() => onNavigate('history')}
                className="inline-flex items-center gap-1 rounded-full border border-[#1b6b46]/40 bg-white px-3 py-1 text-[12px] font-medium text-[#1b6b46]"
              >
                <History className="h-3 w-3" /> Price History
              </button>
            </div>
          )}
        </div>
      )}

      {/* Auto-Capture Filled RFQ Excel Upload Banner */}
      <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[16px] font-semibold text-[#141413]">
              <FileSpreadsheet className="h-4 w-4 text-[#1b6b46]" />
              Reply by Uploading Filled RFQ Excel (Auto-Matched by RFQ Code)
            </div>
            <p className="mt-1 text-[13px] text-[#5e5d59]">
              Vendors who received an RFQ Excel on Email or WhatsApp simply fill rates and return the <span className="font-mono-index text-[12px]">.xlsx</span> file. No manual RFQ code entry required.
            </p>
          </div>
          {matchedRfq && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void downloadRfqExcel(matchedRfq.id, matchedRfq.rfq_code, false)}
                className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#141413] hover:border-[#141413]"
              >
                <Download className="h-3.5 w-3.5" />
                Blank {matchedRfq.rfq_code}.xlsx
              </button>
              <button
                type="button"
                onClick={() => void downloadRfqExcel(matchedRfq.id, matchedRfq.rfq_code, true)}
                className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#0066cc] hover:border-[#0066cc]"
              >
                <Download className="h-3.5 w-3.5" />
                Sample Filled Excel
              </button>
            </div>
          )}
        </div>

        <FileDropZone
          accept=".xlsx"
          disabled={excelUploading}
          onFileSelected={(f) => void handleExcelAutoCapture(f)}
          className="mt-4 flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[#c2c0b6] bg-white px-5 py-4 text-[13px] font-medium text-[#141413] transition-colors hover:border-[#141413]"
        >
          {(isDragging) => (
            <>
              <Upload className="h-4 w-4 text-[#ff385c]" />
              <span>
                {isDragging
                  ? 'Drop filled RFQ Excel (.xlsx) to auto-capture'
                  : excelUploading
                    ? 'Reading RFQ code & rates from Excel...'
                    : 'Drag & drop or select filled vendor RFQ Excel (.xlsx) — auto-captures RFQ code & line rates'}
              </span>
            </>
          )}
        </FileDropZone>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Quote Submission Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8 lg:col-span-8"
        >
          <div className="grid grid-cols-1 gap-4 border-b border-[#e5e5e5] pb-5 sm:grid-cols-3">
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">
                Match by Unique RFQ Code
              </label>
              <input
                readOnly={isIsolated}
                value={rfqCode}
                onChange={(e) => setRfqCode(e.target.value)}
                placeholder="RFQ-2026-104"
                className="font-mono-index mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[13px] font-semibold uppercase outline-none focus:border-2 focus:border-[#141413] read-only:opacity-80"
              />
              {!isIsolated && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {rfqs.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      onClick={() => setRfqCode(r.rfq_code)}
                      className={`font-mono-index rounded px-2 py-0.5 text-[10px] ${
                        r.rfq_code === rfqCode
                          ? 'bg-[#141413] text-white'
                          : 'bg-[#f7f7f7] text-[#5e5d59]'
                      }`}
                    >
                      {r.rfq_code}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Responding Vendor</label>
              {isIsolated && lockedVendor ? (
                <div className="mt-1 flex h-10 items-center rounded-lg border border-[#e5e5e5] bg-[#f7f7f7] px-3 text-[13px] font-medium text-[#141413]">
                  {lockedVendor.name}
                </div>
              ) : (
                <select
                  value={vendorId}
                  onChange={(e) => setVendorId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[13px] outline-none focus:border-2 focus:border-[#141413]"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Response Channel</label>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'Portal', icon: Monitor },
                    { id: 'Email', icon: Mail },
                    { id: 'WhatsApp', icon: MessageCircle },
                  ] as const
                ).map((ch) => {
                  const Icon = ch.icon;
                  const active = channel === ch.id;
                  return (
                    <button
                      type="button"
                      key={ch.id}
                      onClick={() => setChannel(ch.id)}
                      className={`pressable flex h-10 items-center justify-center gap-1 rounded-lg border text-[12px] font-medium ${
                        active
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : 'border-[#e5e5e5] bg-[#ffffff] text-[#5e5d59]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {ch.id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {matchedRfq ? (
            <>
              {rfqClosedReason && (
                <div className="mt-4 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-3 text-[13px] font-medium text-[#c13515]">
                  {rfqClosedReason}
                </div>
              )}
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#e5e5e5] text-[12px] font-medium text-[#5e5d59]">
                      <th className="py-2.5 pr-3">Item & Qty</th>
                      <th className="py-2.5 px-3 w-36">Unit Rate (INR)</th>
                      <th className="py-2.5 px-3 w-28">Lead (Days)</th>
                      <th className="py-2.5 pl-3 text-right">Line Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rfqItems.map((item) => {
                      const rateVal = Number(rates[item.id]) || 0;
                      const amt = rateVal * (Number(item.quantity) || 1);
                      return (
                        <tr key={item.id} className="border-b border-[#e5e5e5]/70">
                          <td className="py-3 pr-3">
                            <div className="font-medium text-[#141413]">{item.description}</div>
                            <div className="text-[12px] text-[#5e5d59]">
                              {item.quantity} {item.unit}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <input
                              type="number"
                              min={0}
                              value={rates[item.id] ?? ''}
                              onChange={(e) =>
                                setRates((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              className="tabular-nums h-9 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-2.5 font-medium outline-none focus:border-[#141413]"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <input
                              type="number"
                              min={1}
                              value={leadDays[item.id] ?? '14'}
                              onChange={(e) =>
                                setLeadDays((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              className="tabular-nums h-9 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-2.5 outline-none focus:border-[#141413]"
                            />
                          </td>
                          <td className="tabular-nums py-3 pl-3 text-right font-semibold text-[#141413]">
                            {formatCurrency(amt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
                <div className="w-full sm:max-w-md">
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    Revision / Commercial Notes
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[13px] outline-none focus:border-[#141413]"
                  />
                </div>

                <div className="flex items-center gap-5">
                  <div className="text-right">
                    <div className="text-[12px] font-medium text-[#5e5d59]">
                      Quote total (v{vendorVersions.length + 1})
                    </div>
                    <div className="tabular-nums text-[22px] font-semibold text-[#141413]">
                      {formatCurrency(liveTotal)}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || Boolean(rfqClosedReason)}
                    className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {submitting
                      ? 'Saving...'
                      : vendorVersions.length > 0
                        ? `Save Revision v${vendorVersions.length + 1}`
                        : 'Save Quote v1'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-[14px] text-[#87867f]">
              Enter a valid RFQ code from the project (e.g. <span className="font-mono-index">RFQ-2026-104</span>).
            </div>
          )}
        </form>

        {/* Version History Sidebar */}
        <div className="h-fit rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-4">
          <div className="flex items-center gap-2 text-[16px] font-semibold text-[#141413]">
            <GitBranch className="h-4 w-4 text-[#0066cc]" />
            Vendor Quote Versions
          </div>
          <p className="mt-1 text-[13px] text-[#5e5d59]">
            {matchedRfq
              ? `Due date: ${formatShortDate(matchedRfq.due_date)}. Every revision is retained.`
              : 'Select an RFQ to inspect revisions.'}
          </p>

          <div className="mt-5 space-y-3">
            {vendorVersions.map((q) => (
              <div
                key={q.id}
                className={`rounded-xl border p-4 ${
                  q.is_latest === 1 ? 'border-[#141413] bg-white' : 'border-[#e5e5e5] bg-[#ffffff]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-index text-[12px] font-semibold text-[#141413]">
                    Version v{q.version} · {q.channel}
                  </span>
                  {q.is_latest === 1 && (
                    <span className="rounded-full bg-[#eef7f2] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b46]">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="tabular-nums mt-2 text-[18px] font-semibold text-[#141413]">
                  {formatCurrency(q.total_amount)}
                </div>
                <div className="mt-1 text-[12px] text-[#5e5d59]">{q.notes}</div>
              </div>
            ))}

            {vendorVersions.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#c2c0b6] p-5 text-center text-[13px] text-[#87867f]">
                No quote submitted yet by this vendor for {rfqCode || 'this RFQ'}.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
