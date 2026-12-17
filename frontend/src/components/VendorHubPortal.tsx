import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Send,
  TrendingDown,
  Trophy,
  Upload,
} from 'lucide-react';
import type { PurchaseOrder, QuoteChannel, User, VendorRfqOverview } from '../types';
import {
  acknowledgePurchaseOrder,
  downloadPoPdf,
  downloadRfqExcel,
  fetchPurchaseOrders,
  fetchVendorAllRfqs,
  formatCurrency,
  formatShortDate,
  submitQuote,
  uploadQuoteExcel,
} from '../api';
import { FileDropZone } from './FileDropZone';
import { ConfirmDialog } from './ConfirmDialog';

interface VendorHubPortalProps {
  orgId: string;
  orgName: string;
  vendorUser: User;
  initialSubTab?: 'rfqs' | 'pos';
  onQuoteSubmitted?: () => void;
  onPoAcknowledged?: () => void;
}

export function VendorHubPortal({
  orgId,
  orgName,
  vendorUser,
  initialSubTab = 'rfqs',
  onQuoteSubmitted,
  onPoAcknowledged,
}: VendorHubPortalProps) {
  const [subTab, setSubTab] = useState<'rfqs' | 'pos'>(initialSubTab);
  const [rfqs, setRfqs] = useState<VendorRfqOverview[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRfqId, setSelectedRfqId] = useState<string>('');
  const [filter, setFilter] = useState<'all' | 'open' | 'awarded' | 'mine'>('all');
  const [search, setSearch] = useState('');

  // PO ack state
  const [ackNotes, setAckNotes] = useState<Record<string, string>>({});
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [confirmAckPo, setConfirmAckPo] = useState<PurchaseOrder | null>(null);
  const [confirmSubmitBid, setConfirmSubmitBid] = useState(false);

  // Bidding form states
  const [rates, setRates] = useState<Record<string, string>>({});
  const [leadDays, setLeadDays] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [channel] = useState<QuoteChannel>('Portal');
  const [submitting, setSubmitting] = useState(false);
  const [excelUploading, setExcelUploading] = useState(false);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadRfqs = async () => {
    setLoading(true);
    try {
      const [list, poList] = await Promise.all([
        fetchVendorAllRfqs(orgId),
        fetchPurchaseOrders(orgId, vendorUser.id),
      ]);
      setRfqs(list);
      setPurchaseOrders(poList);
      if (list.length && (!selectedRfqId || !list.some((r) => r.id === selectedRfqId))) {
        setSelectedRfqId(list[0].id);
      }
    } catch (e) {
      setStatusMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRfqs();
  }, [orgId, vendorUser.id]);

  const handleAcknowledgePo = async (po: PurchaseOrder) => {
    setAckingId(po.id);
    setStatusMsg(null);
    try {
      const updated = await acknowledgePurchaseOrder(po.id, vendorUser.id, ackNotes[po.id] || '');
      setPurchaseOrders((prev) => prev.map((p) => (p.id === po.id ? updated : p)));
      setConfirmAckPo(null);
      setStatusMsg({
        type: 'ok',
        text: `Acknowledged ${po.po_number}. Studio Procurement has been notified.`,
      });
      onPoAcknowledged?.();
    } catch (err) {
      setStatusMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setAckingId(null);
    }
  };

  const pendingPoCount = purchaseOrders.filter((p) => p.status !== 'acknowledged').length;

  const filteredRfqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rfqs.filter((r) => {
      if (filter === 'open' && r.status !== 'open') return false;
      if (filter === 'awarded' && r.status !== 'awarded') return false;
      if (filter === 'mine' && !r.quotes.some((qt) => qt.vendor_id === vendorUser.id)) return false;
      if (!q) return true;
      return (
        r.rfq_code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.project_name.toLowerCase().includes(q)
      );
    });
  }, [rfqs, filter, search, vendorUser.id]);

  const activeRfq = useMemo(
    () => rfqs.find((r) => r.id === selectedRfqId) || filteredRfqs[0] || null,
    [rfqs, selectedRfqId, filteredRfqs],
  );

  // Hydrate rate inputs from vendor's latest quote on active RFQ (or empty for first bid)
  useEffect(() => {
    if (!activeRfq) return;
    const myLatest = activeRfq.quotes.find(
      (q) => q.vendor_id === vendorUser.id && q.is_latest === 1,
    );
    const nextRates: Record<string, string> = {};
    const nextLeads: Record<string, string> = {};
    activeRfq.boq_items.forEach((it) => {
      const prevLine = myLatest?.items.find((x) => x.boq_item_id === it.id);
      nextRates[it.id] = prevLine ? String(prevLine.unit_rate) : '';
      nextLeads[it.id] = prevLine ? String(prevLine.lead_time_days) : '14';
    });
    setRates(nextRates);
    setLeadDays(nextLeads);
    setNotes(myLatest?.notes || '');
    setStatusMsg(null);
  }, [activeRfq?.id, vendorUser.id]);

  const metrics = useMemo(() => {
    const openCount = rfqs.filter((r) => r.status === 'open').length;
    const myBids = rfqs.filter((r) => r.quotes.some((q) => q.vendor_id === vendorUser.id)).length;
    const leadingCount = rfqs.filter(
      (r) => r.best_overall_vendor_id === vendorUser.id,
    ).length;
    const totalQuotesVisible = rfqs.reduce(
      (sum, r) => sum + r.quotes.filter((q) => q.is_latest === 1).length,
      0,
    );
    return { total: rfqs.length, openCount, myBids, leadingCount, totalQuotesVisible };
  }, [rfqs, vendorUser.id]);

  const rankedLatestBids = useMemo(() => {
    if (!activeRfq) return [];
    return activeRfq.quotes
      .filter((q) => q.is_latest === 1)
      .slice()
      .sort((a, b) => a.total_amount - b.total_amount);
  }, [activeRfq]);

  const myLatestBid = useMemo(() => {
    if (!activeRfq) return null;
    return activeRfq.quotes.find((q) => q.vendor_id === vendorUser.id && q.is_latest === 1) || null;
  }, [activeRfq, vendorUser.id]);

  const rfqClosedReason = useMemo(() => {
    if (!activeRfq) return null;
    if (activeRfq.status === 'awarded') {
      return `RFQ ${activeRfq.rfq_code} has been awarded and is closed for further revisions.`;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (activeRfq.due_date < todayIso) {
      return `RFQ ${activeRfq.rfq_code} passed its due date (${activeRfq.due_date}).`;
    }
    return null;
  }, [activeRfq]);

  const liveDraftTotal = useMemo(() => {
    if (!activeRfq) return 0;
    return activeRfq.boq_items.reduce((sum, it) => {
      const rate = Number(rates[it.id] || 0);
      if (Number.isNaN(rate) || rate <= 0) return sum;
      return sum + (it.quantity || 1) * rate;
    }, 0);
  }, [activeRfq, rates]);

  const handleBeatBestRates = () => {
    if (!activeRfq) return;
    const next: Record<string, string> = { ...rates };
    activeRfq.boq_items.forEach((it) => {
      const best = activeRfq.best_line_rates[it.id];
      if (best && best.rate > 0) {
        const target = Math.max(1, Math.round(best.rate * 0.98));
        next[it.id] = String(target);
      }
    });
    setRates(next);
  };

  const submitBidNow = async () => {
    if (!activeRfq || rfqClosedReason) return;
    const items = activeRfq.boq_items
      .map((it) => ({
        boq_item_id: it.id,
        unit_rate: Number(rates[it.id] || 0),
        lead_time_days: Number(leadDays[it.id] || 14),
        remarks: '',
      }))
      .filter((x) => x.unit_rate > 0);

    if (!items.length) {
      setConfirmSubmitBid(false);
      setStatusMsg({ type: 'err', text: 'Enter a positive unit rate for at least one line item.' });
      return;
    }

    setSubmitting(true);
    setStatusMsg(null);
    try {
      await submitQuote({
        rfq_code: activeRfq.rfq_code,
        vendor_id: vendorUser.id,
        channel,
        notes: notes.trim() || `Submitted via Vendor Portal by ${vendorUser.name}`,
        items,
      });
      setConfirmSubmitBid(false);
      await loadRfqs();
      onQuoteSubmitted?.();
      setStatusMsg({
        type: 'ok',
        text: `Bid submitted for ${activeRfq.rfq_code}. Rankings & Best Bid (L1) updated.`,
      });
    } catch (err) {
      setConfirmSubmitBid(false);
      const msg = (err as Error).message;
      if (msg.includes('No RFQ matched')) {
        void loadRfqs();
        setStatusMsg({
          type: 'err',
          text: `${msg} — Live RFQ list refreshed (the cloud server may have restarted on a deploy). Please pick an active RFQ and submit again.`,
        });
      } else {
        setStatusMsg({ type: 'err', text: msg });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRfq || rfqClosedReason) return;
    const hasPositive = activeRfq.boq_items.some((it) => Number(rates[it.id] || 0) > 0);
    if (!hasPositive) {
      setStatusMsg({ type: 'err', text: 'Enter a positive unit rate for at least one line item.' });
      return;
    }
    setConfirmSubmitBid(true);
  };

  const handleExcelUpload = async (file: File) => {
    setExcelUploading(true);
    setStatusMsg(null);
    try {
      const res = await uploadQuoteExcel(
        file,
        vendorUser.id,
        'Portal',
        `Uploaded RFQ quote workbook (${file.name})`,
      );
      await loadRfqs();
      onQuoteSubmitted?.();
      setStatusMsg({
        type: 'ok',
        text: `Auto-captured ${res.captured_items_count} line rates for ${res.captured_rfq_code} from ${file.name}.`,
      });
    } catch (err) {
      setStatusMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setExcelUploading(false);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[12.5px] font-medium text-[#5e5d59]">
            {orgName} · Live Reverse-Auction Vendor Portal
          </div>
          <h1 className="mt-1 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Open RFQs & Live Best Bids
          </h1>
          <p className="mt-1 text-[14.5px] text-[#5e5d59]">
            View every RFQ and competing bid visible to the studio, inspect the current lowest L1 bid overall and per line item, and submit or revise your quote.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
            <button
              type="button"
              onClick={() => setSubTab('rfqs')}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-medium ${
                subTab === 'rfqs' ? 'bg-[#141413] text-white' : 'text-[#5e5d59] hover:text-[#141413]'
              }`}
            >
              Open RFQs ({rfqs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pos')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium ${
                subTab === 'pos' ? 'bg-[#141413] text-white' : 'text-[#5e5d59] hover:text-[#141413]'
              }`}
            >
              My Purchase Orders ({purchaseOrders.length})
              {pendingPoCount > 0 && (
                <span className="rounded-full bg-[#ff385c] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingPoCount} new
                </span>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadRfqs()}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-4 text-[13px] font-medium text-[#141413] hover:border-[#141413]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-[13px] ${
            statusMsg.type === 'ok'
              ? 'border-[#1b6b46]/30 bg-[#eef7f2] text-[#1b6b46]'
              : 'border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[11px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {subTab === 'pos' ? (
        <div className="space-y-5">
          {purchaseOrders.length === 0 ? (
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-12 text-center">
              <Award className="mx-auto h-8 w-8 text-[#87867f]" />
              <div className="mt-3 text-[16px] font-semibold text-[#141413]">
                No Purchase Orders Issued Yet
              </div>
              <p className="mx-auto mt-1 max-w-md text-[13.5px] text-[#5e5d59]">
                When the studio awards an RFQ to {vendorUser.name}, your official Purchase Order (.xlsx) will appear here instantly alongside an in-app and desktop notification.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('rfqs')}
                className="pressable mt-5 inline-flex h-10 items-center rounded-full bg-[#ff385c] px-5 text-[13px] font-medium text-white hover:bg-[#e00b41]"
              >
                Browse Open RFQs & Submit Quotes
              </button>
            </div>
          ) : (
            purchaseOrders.map((po) => (
              <div
                key={po.id}
                className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e5e5e5] bg-[#f7f7f7] px-6 py-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="rounded-full bg-[#141413] px-3 py-1 text-[12px] font-semibold text-white">
                        {po.po_number}
                      </span>
                      <span className="text-[15px] font-semibold text-[#141413]">
                        {po.project_name || 'Interior Project'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          po.status === 'acknowledged'
                            ? 'bg-[#eef7f2] text-[#1b6b46]'
                            : 'bg-[#fef9ec] text-[#7c4606]'
                        }`}
                      >
                        {po.status === 'acknowledged'
                          ? 'Acknowledged'
                          : 'Pending Acknowledgement'}
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] text-[#5e5d59]">
                      RFQ Ref: <strong className="text-[#141413]">{po.rfq_code}</strong> · Site:{' '}
                      {po.project_location || 'Client Site'} · Issued {formatShortDate(po.issued_at)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] text-[#5e5d59]">Grand Total (incl. {po.gst_percent}% GST)</div>
                      <div className="tabular-nums text-[20px] font-bold text-[#141413]">
                        {formatCurrency(po.total_amount)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void downloadPoPdf(po.id, po.po_number)}
                      className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#c2c0b6] bg-white px-4 text-[12.5px] font-medium text-[#141413] hover:border-[#141413]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PO (.pdf)
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#e5e5e5] bg-[#f7f7f7] text-[11px] font-semibold uppercase tracking-wide text-[#5e5d59]">
                      <tr>
                        <th className="px-5 py-2.5">Code</th>
                        <th className="px-4 py-2.5">Description</th>
                        <th className="px-4 py-2.5">Qty</th>
                        <th className="px-4 py-2.5">Awarded Rate</th>
                        <th className="px-4 py-2.5">Lead Time</th>
                        <th className="px-5 py-2.5 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5e5e5]">
                      {po.items.map((it) => (
                        <tr key={it.id}>
                          <td className="px-5 py-3 font-mono text-[12px] text-[#5e5d59]">
                            {it.item_code}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#141413]">{it.description}</div>
                            {it.specification && (
                              <div className="text-[11.5px] text-[#5e5d59]">{it.specification}</div>
                            )}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-[#141413]">
                            {it.quantity} {it.unit}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-[#141413]">
                            {formatCurrency(it.unit_rate)}
                          </td>
                          <td className="px-4 py-3 text-[#5e5d59]">{it.lead_time_days}d</td>
                          <td className="tabular-nums px-5 py-3 text-right font-semibold text-[#141413]">
                            {formatCurrency(it.line_total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-[#e5e5e5] bg-[#f7f7f7] px-6 py-4">
                  <div className="mb-3 flex flex-wrap justify-end gap-6 text-[12.5px] text-[#5e5d59]">
                    <span>
                      Subtotal:{' '}
                      <strong className="tabular-nums text-[#141413]">
                        {formatCurrency(po.subtotal)}
                      </strong>
                    </span>
                    <span>
                      GST ({po.gst_percent}%):{' '}
                      <strong className="tabular-nums text-[#141413]">
                        {formatCurrency(po.gst_amount)}
                      </strong>
                    </span>
                    <span>
                      Grand Total:{' '}
                      <strong className="tabular-nums text-[#1b6b46]">
                        {formatCurrency(po.total_amount)}
                      </strong>
                    </span>
                  </div>

                  {po.status === 'acknowledged' ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1b6b46]/25 bg-[#eef7f2] px-4 py-2.5 text-[12.5px] text-[#1b6b46]">
                      <div className="flex items-center gap-2 font-medium">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          Acknowledged on {formatShortDate(po.acknowledged_at)}
                        </span>
                      </div>
                      <span className="text-[12px]">
                        Note sent to studio: &ldquo;{po.vendor_note}&rdquo;
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        value={ackNotes[po.id] ?? ''}
                        onChange={(e) =>
                          setAckNotes((prev) => ({ ...prev, [po.id]: e.target.value }))
                        }
                        placeholder="Optional dispatch ETA or confirmation note..."
                        className="h-10 min-w-[240px] flex-1 rounded-xl border border-[#e5e5e5] bg-white px-3.5 text-[13px] outline-none focus:border-[#141413]"
                      />
                      <button
                        type="button"
                        disabled={ackingId === po.id}
                        onClick={() => setConfirmAckPo(po)}
                        className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#1b6b46] px-5 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {ackingId === po.id ? 'Acknowledging...' : 'Acknowledge Purchase Order'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Total Business RFQs</div>
          <div className="num mt-2 text-[26px] font-semibold text-[#141413]">{metrics.total}</div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Open for Bidding</div>
          <div className="num mt-2 text-[26px] font-semibold text-[#0066cc]">{metrics.openCount}</div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">RFQs You Quoted</div>
          <div className="num mt-2 text-[26px] font-semibold text-[#141413]">{metrics.myBids}</div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Leading L1 (Best Bid)</div>
          <div className="num mt-2 text-[26px] font-semibold text-[#1b6b46]">{metrics.leadingCount}</div>
        </div>
      </div>

      {/* Main Split: RFQ List + Selected RFQ Competitive Bidding */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: All Business RFQs */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="space-y-2.5 rounded-2xl border border-[#e5e5e5] bg-white p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#87867f]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search RFQ code or project..."
                className="h-9 w-full rounded-full border border-[#e5e5e5] bg-[#f7f7f7] pr-3 pl-9 text-[13px] outline-none focus:bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['open', 'Open'],
                  ['mine', 'My Bids'],
                  ['awarded', 'Awarded'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`rounded-full px-3 py-1 text-[11.5px] font-medium ${
                    filter === id ? 'bg-[#141413] text-white' : 'bg-[#f7f7f7] text-[#5e5d59]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredRfqs.map((r) => {
              const selected = activeRfq?.id === r.id;
              const isLeading = r.best_overall_vendor_id === vendorUser.id;
              const bidCount = r.quotes.filter((q) => q.is_latest === 1).length;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRfqId(r.id)}
                  className={`pressable w-full rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-[#141413] bg-white surface-float'
                      : 'border-[#e5e5e5] bg-[#f7f7f7] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-index rounded-full bg-[#f0f0f0] px-2.5 py-0.5 text-[11px] font-semibold text-[#141413]">
                      {r.rfq_code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        r.status === 'awarded'
                          ? 'bg-[#eef7f2] text-[#1b6b46]'
                          : 'bg-[#f0f6fc] text-[#0066cc]'
                      }`}
                    >
                      {r.status === 'awarded' ? 'Awarded' : 'Open'}
                    </span>
                  </div>
                  <div className="mt-2 text-[14.5px] font-semibold text-[#141413]">{r.title}</div>
                  <div className="mt-0.5 text-[12px] text-[#5e5d59]">{r.project_name}</div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5e5] pt-2.5 text-[12px]">
                    <div>
                      <span className="text-[#87867f]">Best Bid: </span>
                      <span className="num font-semibold text-[#1b6b46]">
                        {r.best_overall_amount != null ? formatCurrency(r.best_overall_amount) : 'No bids'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isLeading && (
                        <span className="rounded-full bg-[#eef7f2] px-2 py-0.5 text-[10.5px] font-semibold text-[#1b6b46]">
                          You Lead
                        </span>
                      )}
                      <span className="text-[#5e5d59]">{bidCount} bid{bidCount === 1 ? '' : 's'}</span>
                    </div>
                  </div>
                </button>
              );
            })}
            {filteredRfqs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#c2c0b6] p-8 text-center text-[13px] text-[#87867f]">
                No RFQs match your filter.
              </div>
            )}
          </div>
        </aside>

        {/* Right: Selected RFQ Competitive Market & Bid Form */}
        <div className="space-y-6 lg:col-span-8">
          {!activeRfq ? (
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-12 text-center text-[#5e5d59]">
              Select an RFQ on the left to inspect all competing bids and submit your rates.
            </div>
          ) : (
            <>
              {/* Best Bid Comparison Banner */}
              <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e5e5] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-index rounded-full bg-[#141413] px-3 py-0.5 text-[11px] font-semibold text-white">
                        {activeRfq.rfq_code}
                      </span>
                      <span className="text-[12.5px] text-[#5e5d59]">
                        {activeRfq.project_name} · Due {formatShortDate(activeRfq.due_date)}
                      </span>
                    </div>
                    <h2 className="mt-2 text-[21px] font-semibold text-[#141413]">{activeRfq.title}</h2>
                    {activeRfq.notes && (
                      <p className="mt-1 text-[13px] text-[#5e5d59]">{activeRfq.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadRfqExcel(activeRfq.id, activeRfq.rfq_code, false)}
                      className="pressable inline-flex h-9 items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-3.5 text-[12px] font-medium text-[#141413] hover:bg-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download RFQ Excel
                    </button>
                    <FileDropZone
                      accept=".xlsx"
                      disabled={Boolean(rfqClosedReason) || excelUploading}
                      onFileSelected={(f) => void handleExcelUpload(f)}
                      onInvalidFile={(msg) => setStatusMsg({ type: 'err', text: msg })}
                      className="pressable inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 text-[12px] font-medium text-[#141413] hover:border-[#141413]"
                    >
                      {(isDragging) => (
                        <>
                          <Upload className="h-3.5 w-3.5" />
                          {isDragging
                            ? 'Drop .xlsx here'
                            : excelUploading
                              ? 'Uploading...'
                              : 'Drop or Upload Quote Excel'}
                        </>
                      )}
                    </FileDropZone>
                  </div>
                </div>

                {/* Current Best Bid vs Your Bid */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#1b6b46]/30 bg-[#eef7f2] p-4">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#1b6b46]">
                      <Trophy className="h-3.5 w-3.5" />
                      Current Best Bid (L1)
                    </div>
                    <div className="num mt-1.5 text-[22px] font-bold text-[#141413]">
                      {activeRfq.best_overall_amount != null
                        ? formatCurrency(activeRfq.best_overall_amount)
                        : 'No bids yet'}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#5e5d59]">
                      {activeRfq.best_overall_vendor_name
                        ? `Leading: ${activeRfq.best_overall_vendor_name}`
                        : 'Be the first to quote'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
                    <div className="text-[11.5px] font-medium text-[#5e5d59]">Your Submitted Bid</div>
                    <div className="num mt-1.5 text-[22px] font-bold text-[#141413]">
                      {myLatestBid ? formatCurrency(myLatestBid.total_amount) : 'Not quoted'}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#5e5d59]">
                      {myLatestBid
                        ? `Version v${myLatestBid.version} · ${myLatestBid.channel}`
                        : 'Submit rates below'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#5e5d59]">
                      <TrendingDown className="h-3.5 w-3.5" />
                      Your Draft vs Best Bid
                    </div>
                    <div className="num mt-1.5 text-[22px] font-bold text-[#141413]">
                      {liveDraftTotal > 0 ? formatCurrency(liveDraftTotal) : '—'}
                    </div>
                    <div className="mt-0.5 text-[11.5px]">
                      {liveDraftTotal > 0 && activeRfq.best_overall_amount != null ? (
                        liveDraftTotal <= activeRfq.best_overall_amount ? (
                          <span className="font-semibold text-[#1b6b46]">
                            Leads Best Bid by {formatCurrency(activeRfq.best_overall_amount - liveDraftTotal)}
                          </span>
                        ) : (
                          <span className="font-semibold text-[#7c4606]">
                            {formatCurrency(liveDraftTotal - activeRfq.best_overall_amount)} above Best Bid
                          </span>
                        )
                      ) : (
                        <span className="text-[#87867f]">Enter line rates below</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* All Visible Bids Table */}
              <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#141413]">
                      All Competing Bids on {activeRfq.rfq_code}
                    </h3>
                    <p className="text-[12.5px] text-[#5e5d59]">
                      Ranked from lowest (L1) to highest so you can calibrate your pricing transparently.
                    </p>
                  </div>
                  {activeRfq.quotes.length > rankedLatestBids.length && (
                    <button
                      type="button"
                      onClick={() => setShowAllVersions((v) => !v)}
                      className="text-[12px] font-medium text-[#0066cc] hover:underline"
                    >
                      {showAllVersions
                        ? 'Show latest per vendor'
                        : `Show all ${activeRfq.quotes.length} revisions`}
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-[13px]">
                    <thead className="border-y border-[#e5e5e5] bg-[#f7f7f7] text-[11px] uppercase tracking-wider text-[#5e5d59]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Rank</th>
                        <th className="px-3 py-2.5 font-semibold">Vendor</th>
                        <th className="px-3 py-2.5 font-semibold">Version / Channel</th>
                        <th className="px-3 py-2.5 font-semibold">Total Bid</th>
                        <th className="px-3 py-2.5 text-right font-semibold">vs Best Bid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5e5e5]">
                      {(showAllVersions
                        ? activeRfq.quotes.slice().sort((a, b) => a.total_amount - b.total_amount)
                        : rankedLatestBids
                      ).map((q, idx) => {
                        const isBest = q.id === activeRfq.best_overall_quote_id;
                        const isMe = q.vendor_id === vendorUser.id;
                        const diff =
                          activeRfq.best_overall_amount != null
                            ? q.total_amount - activeRfq.best_overall_amount
                            : 0;
                        return (
                          <tr key={q.id} className={isMe ? 'bg-[#f0f6fc]' : ''}>
                            <td className="px-3 py-2.5">
                              {isBest ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46]">
                                  <Award className="h-3 w-3" />
                                  L1 Best
                                </span>
                              ) : (
                                <span className="font-mono-index text-[12px] text-[#5e5d59]">
                                  L{idx + 1}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-[#141413]">
                              {q.vendor_name}
                              {isMe && (
                                <span className="ml-2 rounded-full bg-[#141413] px-2 py-0.5 text-[10px] font-semibold text-white">
                                  You
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-[#5e5d59]">
                              v{q.version} · {q.channel} · {formatShortDate(q.submitted_at)}
                            </td>
                            <td className="num px-3 py-2.5 font-semibold text-[#141413]">
                              {formatCurrency(q.total_amount)}
                            </td>
                            <td className="num px-3 py-2.5 text-right">
                              {isBest ? (
                                <span className="font-semibold text-[#1b6b46]">Lowest</span>
                              ) : (
                                <span className="text-[#7c4606]">+{formatCurrency(diff)}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {rankedLatestBids.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-[#87867f]">
                            No bids have been submitted yet for {activeRfq.rfq_code}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Line-by-Line Bidding Form */}
              <form
                onSubmit={handleSubmitBid}
                className="rounded-2xl border border-[#e5e5e5] bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#141413]">
                      {myLatestBid ? `Update Your Bid (New Revision v${myLatestBid.version + 1})` : 'Submit Your Line-Item Bid'}
                    </h3>
                    <p className="text-[12.5px] text-[#5e5d59]">
                      Compare each BOQ item against the current lowest L1 unit rate before submitting.
                    </p>
                  </div>
                  {!rfqClosedReason && Object.keys(activeRfq.best_line_rates).length > 0 && (
                    <button
                      type="button"
                      onClick={handleBeatBestRates}
                      className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#1b6b46]/40 bg-[#eef7f2] px-3.5 py-1.5 text-[12px] font-medium text-[#1b6b46]"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Prefill 2% Below Best Rates
                    </button>
                  )}
                </div>

                {rfqClosedReason && (
                  <div className="rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-3 text-[13px] text-[#c13515]">
                    {rfqClosedReason}
                  </div>
                )}

                {statusMsg && (
                  <div
                    className={`flex items-center gap-2 rounded-xl px-4 py-3 text-[13px] ${
                      statusMsg.type === 'ok'
                        ? 'border border-[#1b6b46]/30 bg-[#eef7f2] text-[#1b6b46]'
                        : 'border border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {statusMsg.text}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-[13px]">
                    <thead className="border-y border-[#e5e5e5] bg-[#f7f7f7] text-[11px] uppercase tracking-wider text-[#5e5d59]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">BOQ Line Item</th>
                        <th className="px-3 py-2.5 font-semibold">Qty</th>
                        <th className="px-3 py-2.5 font-semibold">Current Best Rate (L1)</th>
                        <th className="px-3 py-2.5 font-semibold">Your Rate (₹)</th>
                        <th className="px-3 py-2.5 font-semibold">Lead (Days)</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5e5e5]">
                      {activeRfq.boq_items.map((it) => {
                        const best = activeRfq.best_line_rates[it.id];
                        const val = Number(rates[it.id] || 0);
                        const lineAmt = val > 0 ? val * (it.quantity || 1) : 0;
                        const beatsL1 = best && val > 0 && val <= best.rate;
                        return (
                          <tr key={it.id}>
                            <td className="px-3 py-3">
                              <div className="font-medium text-[#141413]">
                                <span className="font-mono-index mr-1.5 text-[11px] text-[#87867f]">
                                  {it.item_code}
                                </span>
                                {it.description}
                              </div>
                              <div className="text-[11.5px] text-[#5e5d59]">{it.specification}</div>
                            </td>
                            <td className="num px-3 py-3 text-[#30302e]">
                              {it.quantity} {it.unit}
                            </td>
                            <td className="px-3 py-3">
                              {best ? (
                                <div>
                                  <div className="num font-semibold text-[#1b6b46]">
                                    {formatCurrency(best.rate)} / {it.unit}
                                  </div>
                                  <div className="text-[11px] text-[#87867f]">{best.vendor_name}</div>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#87867f]">No bids yet</span>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                disabled={Boolean(rfqClosedReason)}
                                value={rates[it.id] ?? ''}
                                onChange={(e) =>
                                  setRates((prev) => ({ ...prev, [it.id]: e.target.value }))
                                }
                                placeholder={best ? String(best.rate) : '0'}
                                className="h-9 w-28 rounded-lg border border-[#e5e5e5] bg-white px-2.5 text-[13px] outline-none focus:border-[#141413] disabled:opacity-60"
                              />
                              {best && val > 0 && (
                                <div
                                  className={`mt-0.5 text-[10.5px] font-medium ${
                                    beatsL1 ? 'text-[#1b6b46]' : 'text-[#7c4606]'
                                  }`}
                                >
                                  {beatsL1
                                    ? 'Leads L1'
                                    : `+${formatCurrency(val - best.rate)} vs Best`}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <input
                                type="number"
                                min="1"
                                disabled={Boolean(rfqClosedReason)}
                                value={leadDays[it.id] ?? '14'}
                                onChange={(e) =>
                                  setLeadDays((prev) => ({ ...prev, [it.id]: e.target.value }))
                                }
                                className="h-9 w-20 rounded-lg border border-[#e5e5e5] bg-white px-2 text-[13px] outline-none disabled:opacity-60"
                              />
                            </td>
                            <td className="num px-3 py-3 text-right font-semibold text-[#141413]">
                              {lineAmt > 0 ? formatCurrency(lineAmt) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#e5e5e5] pt-4">
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={Boolean(rfqClosedReason)}
                    placeholder="Optional notes (GST terms, sample dispatch, warranty)..."
                    className="h-10 min-w-[260px] flex-1 rounded-xl border border-[#e5e5e5] bg-white px-3.5 text-[13px] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting || Boolean(rfqClosedReason)}
                    className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[13.5px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {submitting
                      ? 'Submitting Bid...'
                      : `Submit Bid (${liveDraftTotal > 0 ? formatCurrency(liveDraftTotal) : 'Enter Rates'})`}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmAckPo)}
        title={confirmAckPo ? `Acknowledge ${confirmAckPo.po_number}?` : ''}
        description="Once acknowledged, this Purchase Order and your quoted rates are locked for fulfillment, and the studio procurement team will be notified."
        confirmLabel="Confirm & Acknowledge PO"
        tone="success"
        busy={Boolean(confirmAckPo && ackingId === confirmAckPo.id)}
        details={
          confirmAckPo
            ? [
                { label: 'Purchase Order', value: confirmAckPo.po_number },
                { label: 'RFQ Reference', value: confirmAckPo.rfq_code },
                { label: 'Grand Total (incl. GST)', value: formatCurrency(confirmAckPo.total_amount) },
                {
                  label: 'Confirmation Note',
                  value: (ackNotes[confirmAckPo.id] || '').trim() || 'Order accepted & delivery schedule confirmed.',
                },
              ]
            : undefined
        }
        onCancel={() => setConfirmAckPo(null)}
        onConfirm={() => {
          if (confirmAckPo) void handleAcknowledgePo(confirmAckPo);
        }}
      />

      <ConfirmDialog
        open={confirmSubmitBid}
        title={activeRfq ? `Submit Bid for ${activeRfq.rfq_code}?` : ''}
        description="Your quoted rates will be logged as an official quote revision and visible in the studio quote comparison matrix."
        confirmLabel="Submit Binding Quote"
        tone="primary"
        busy={submitting}
        details={
          activeRfq
            ? [
                { label: 'RFQ Code', value: activeRfq.rfq_code },
                {
                  label: 'Quote Revision',
                  value: `v${myLatestBid ? myLatestBid.version + 1 : 1}`,
                },
                {
                  label: 'Items Priced',
                  value: `${activeRfq.boq_items.filter((it) => Number(rates[it.id] || 0) > 0).length} / ${activeRfq.boq_items.length}`,
                },
                { label: 'Total Bid Value', value: formatCurrency(liveDraftTotal) },
              ]
            : undefined
        }
        onCancel={() => setConfirmSubmitBid(false)}
        onConfirm={() => void submitBidNow()}
      />
    </div>
  );
}
