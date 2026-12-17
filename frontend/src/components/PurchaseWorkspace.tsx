import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitCommitHorizontal,
  Mail,
  MessageCircle,
  Monitor,
  Plus,
  Scale,
  Split,
  Upload,
} from 'lucide-react';
import type { ProjectBundle, Quote, QuoteChannel, User, WorkspaceTab } from '../types';
import {
  createRfq,
  createVendorMagicLink,
  downloadPoPdf,
  downloadRfqExcel,
  formatCurrency,
  formatShortDate,
  selectVendors,
  uploadQuoteExcel,
} from '../api';
import { FileDropZone } from './FileDropZone';
import { ConfirmDialog } from './ConfirmDialog';

interface PurchaseWorkspaceProps {
  bundle: ProjectBundle | null;
  users: User[];
  draftRfqRequest?: { packageIds: string[]; title?: string; nonce: number } | null;
  onClearDraftRfq?: () => void;
  onBundleUpdated: (b: ProjectBundle) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onPoIssued?: () => void;
}

function ChannelBadge({ channel }: { channel: string }) {
  const icon =
    channel === 'WhatsApp' ? (
      <MessageCircle className="h-3 w-3 text-[#1b6b46]" />
    ) : channel === 'Email' ? (
      <Mail className="h-3 w-3 text-[#0066cc]" />
    ) : (
      <Monitor className="h-3 w-3 text-[#30302e]" />
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#e5e5e5] bg-[#ffffff] px-2 py-0.5 text-[11px] font-medium text-[#30302e]">
      {icon}
      {channel}
    </span>
  );
}

export function PurchaseWorkspace({
  bundle,
  users,
  draftRfqRequest,
  onClearDraftRfq,
  onBundleUpdated,
  onPoIssued,
}: PurchaseWorkspaceProps) {
  const project = bundle?.project;
  const packages = bundle?.packages ?? [];
  const boqItems = bundle?.boq_items ?? [];
  const rfqs = bundle?.rfqs ?? [];
  const selections = bundle?.selections ?? [];
  const vendors = useMemo(() => users.filter((u) => u.role === 'Vendor'), [users]);

  // Selected RFQ for comparison
  const [selectedRfqId, setSelectedRfqId] = useState<string>('');
  useEffect(() => {
    if (rfqs.length && (!selectedRfqId || !rfqs.some((r) => r.id === selectedRfqId))) {
      setSelectedRfqId(rfqs[0].id);
    }
  }, [rfqs, selectedRfqId]);

  const activeRfq = rfqs.find((r) => r.id === selectedRfqId) || null;

  // Create RFQ Modal/Panel toggle
  const [showCreateRfq, setShowCreateRfq] = useState(false);
  const [rfqTitle, setRfqTitle] = useState('');
  const [selectedPkgIds, setSelectedPkgIds] = useState<string[]>([]);
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState('2026-12-28');
  const [rfqNotes, setRfqNotes] = useState('');
  const [creatingRfq, setCreatingRfq] = useState(false);

  // Selection mode: per package or split per line
  const [awardMode, setAwardMode] = useState<'package' | 'split_line'>('package');
  const [pkgWinnerQuoteId, setPkgWinnerQuoteId] = useState<string>('');
  const [splitSelections, setSplitSelections] = useState<Record<string, string>>({}); // boq_item_id -> quote_id
  const [savingAward, setSavingAward] = useState(false);
  const [rfqStage, setRfqStage] = useState<'dispatch' | 'collect' | 'compare'>('compare');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [dispatched, setDispatched] = useState<Record<string, string[]>>({});
  const [replyVendorId, setReplyVendorId] = useState<string>('');
  const [replyChannel, setReplyChannel] = useState<QuoteChannel>('WhatsApp');
  const [uploadingReply, setUploadingReply] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<'award' | 'modify' | 'issue_rfq' | null>(null);
  const [editingAward, setEditingAward] = useState(false);

  useEffect(() => {
    setEditingAward(false);
  }, [activeRfq?.id]);

  useEffect(() => {
    if (!draftRfqRequest) return;
    setShowCreateRfq(true);
    if (draftRfqRequest.packageIds.length) {
      setSelectedPkgIds(draftRfqRequest.packageIds);
    }
    if (draftRfqRequest.title) {
      setRfqTitle(draftRfqRequest.title);
    }
    onClearDraftRfq?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [draftRfqRequest?.nonce]);

  // Latest quotes per vendor for activeRfq
  const latestQuotes: Quote[] = useMemo(() => {
    if (!activeRfq) return [];
    return activeRfq.quotes.filter((q) => q.is_latest === 1);
  }, [activeRfq]);

  useEffect(() => {
    if (!activeRfq) return;
    setRfqStage(activeRfq.quotes.some((q) => q.is_latest === 1) ? 'compare' : 'dispatch');
  }, [activeRfq?.id]);

  const bestOverallQuote = useMemo(() => {
    if (!latestQuotes.length) return null;
    return latestQuotes.reduce((best, q) => (q.total_amount < best.total_amount ? q : best), latestQuotes[0]);
  }, [latestQuotes]);

  const rfqBoqItems = useMemo(() => {
    if (!activeRfq) return [];
    return boqItems.filter((item) => item.package_id && activeRfq.package_ids.includes(item.package_id));
  }, [activeRfq, boqItems]);

  // Lowest quote per line item
  const lowestByLine = useMemo(() => {
    const map: Record<string, { quoteId: string; unitRate: number; amount: number }> = {};
    for (const item of rfqBoqItems) {
      let best: { quoteId: string; unitRate: number; amount: number } | null = null;
      for (const q of latestQuotes) {
        const qi = q.items.find((x) => x.boq_item_id === item.id);
        if (qi && (!best || qi.unit_rate < best.unitRate)) {
          best = { quoteId: q.id, unitRate: qi.unit_rate, amount: qi.amount };
        }
      }
      if (best) map[item.id] = best;
    }
    return map;
  }, [rfqBoqItems, latestQuotes]);

  // Pre-populate default selections when activeRfq changes
  useEffect(() => {
    if (bestOverallQuote) {
      setPkgWinnerQuoteId(bestOverallQuote.id);
    } else {
      setPkgWinnerQuoteId('');
    }
    const defaults: Record<string, string> = {};
    for (const [boqId, best] of Object.entries(lowestByLine)) {
      defaults[boqId] = best.quoteId;
    }
    setSplitSelections(defaults);
  }, [activeRfq?.id, bestOverallQuote?.id, Object.keys(lowestByLine).length]);

  useEffect(() => {
    if (activeRfq?.vendor_ids.length && !replyVendorId) {
      setReplyVendorId(activeRfq.vendor_ids[0]);
    } else if (!replyVendorId && vendors.length) {
      setReplyVendorId(vendors[0].id);
    }
  }, [activeRfq?.id, vendors, replyVendorId]);

  const handleOneClickSend = async (vendor: User, channel: 'Email' | 'WhatsApp') => {
    if (!activeRfq || !project) return;
    void downloadRfqExcel(activeRfq.id, activeRfq.rfq_code, false);

    let magicUrl = '';
    try {
      const linkRes = await createVendorMagicLink(activeRfq.id, vendor.id, channel);
      magicUrl = `${window.location.origin}${window.location.pathname}?vendor_token=${encodeURIComponent(linkRes.vendor_magic_token)}`;
    } catch {
      // ignore if link gen fails
    }

    const msgBody =
      `Hello ${vendor.name},\n\n` +
      `Please find attached the RFQ Excel sheet (${activeRfq.rfq_code}.xlsx) for "${project.name}" — ${activeRfq.title}.\n\n` +
      `Due Date: ${activeRfq.due_date}\n` +
      (magicUrl ? `Or submit/revise online via your private Vendor Portal link:\n${magicUrl}\n\n` : '\n') +
      `Kindly fill your Unit Rates, Lead Time, and Remarks in the shaded columns of the attached Excel file (keep the RFQ code ${activeRfq.rfq_code} intact) and reply directly on ${channel}.`;

    if (channel === 'Email') {
      const subject = encodeURIComponent(`[${activeRfq.rfq_code}] Request for Quotation — ${activeRfq.title}`);
      const body = encodeURIComponent(msgBody);
      window.open(`mailto:${encodeURIComponent(vendor.email)}?subject=${subject}&body=${body}`, '_blank');
    } else {
      const text = encodeURIComponent(msgBody);
      const digits = (vendor.phone || '').replace(/\D/g, '');
      const waUrl = digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
      window.open(waUrl, '_blank');
    }

    setDispatched((prev) => {
      const existing = prev[vendor.id] || [];
      return {
        ...prev,
        [vendor.id]: existing.includes(channel) ? existing : [...existing, channel],
      };
    });
    setFeedback(`Downloaded ${activeRfq.rfq_code}.xlsx & opened ${channel} compose for ${vendor.name}.`);
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleCopyVendorLink = async (vendor: User) => {
    if (!activeRfq) return;
    try {
      const res = await createVendorMagicLink(activeRfq.id, vendor.id, 'Email');
      const url = `${window.location.origin}${window.location.pathname}?vendor_token=${encodeURIComponent(res.vendor_magic_token)}`;
      await navigator.clipboard?.writeText(url);
      setFeedback(`Copied private Vendor Portal link for ${vendor.name} (${activeRfq.rfq_code}).`);
      setTimeout(() => setFeedback(null), 4000);
    } catch (e) {
      setFeedback((e as Error).message);
      setTimeout(() => setFeedback(null), 5000);
    }
  };

  const handleReturnedExcelUpload = async (file: File) => {
    if (!replyVendorId) return;
    setUploadingReply(true);
    try {
      const res = await uploadQuoteExcel(file, replyVendorId, replyChannel);
      onBundleUpdated(res.bundle);
      setFeedback(
        `Auto-captured ${res.captured_items_count} rates from ${file.name} and matched to ${res.captured_rfq_code} via ${replyChannel}!`,
      );
      setTimeout(() => setFeedback(null), 5000);
    } catch (e) {
      setFeedback((e as Error).message);
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setUploadingReply(false);
    }
  };

  const splitTotal = useMemo(() => {
    let sum = 0;
    for (const item of rfqBoqItems) {
      const qid = splitSelections[item.id];
      const q = latestQuotes.find((x) => x.id === qid);
      const qi = q?.items.find((x) => x.boq_item_id === item.id);
      if (qi) sum += qi.amount;
    }
    return sum;
  }, [rfqBoqItems, splitSelections, latestQuotes]);

  const handleCreateRfq = async () => {
    if (!project || !selectedPkgIds.length || !selectedVendorIds.length) return;
    const firstPkg = packages.find((p) => selectedPkgIds.includes(p.id));
    const finalTitle =
      rfqTitle.trim() ||
      (selectedPkgIds.length === 1 && firstPkg ? `${firstPkg.name} — RFQ` : `${project.name} — Package RFQ`);
    setCreatingRfq(true);
    try {
      const updated = await createRfq(project.id, {
        title: finalTitle,
        package_ids: selectedPkgIds,
        vendor_ids: selectedVendorIds,
        due_date: dueDate,
        notes: rfqNotes,
      });
      onBundleUpdated(updated);
      setShowCreateRfq(false);
      setPendingConfirm(null);
      setRfqTitle('');
      setSelectedPkgIds([]);
      setSelectedVendorIds([]);
      setRfqNotes('');
      if (updated.rfqs.length) setSelectedRfqId(updated.rfqs[0].id);
      setFeedback('RFQ created with unique tracking code.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFeedback((err as Error).message);
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setCreatingRfq(false);
    }
  };

  const handleSaveSelection = async () => {
    if (!project || !activeRfq) return;
    setSavingAward(true);
    try {
      let awards: Array<{
        package_id: string;
        boq_item_id: string | null;
        vendor_id: string;
        quote_id: string;
        awarded_amount: number;
      }> = [];

      if (awardMode === 'package') {
        const chosenQuote = latestQuotes.find((q) => q.id === pkgWinnerQuoteId);
        if (!chosenQuote) return;
        awards = activeRfq.package_ids.map((pid) => ({
          package_id: pid,
          boq_item_id: null,
          vendor_id: chosenQuote.vendor_id,
          quote_id: chosenQuote.id,
          awarded_amount: chosenQuote.total_amount,
        }));
      } else {
        awards = rfqBoqItems
          .map((item) => {
            const qid = splitSelections[item.id];
            const q = latestQuotes.find((x) => x.id === qid);
            const qi = q?.items.find((x) => x.boq_item_id === item.id);
            if (!q || !qi || !item.package_id) return null;
            return {
              package_id: item.package_id,
              boq_item_id: item.id,
              vendor_id: q.vendor_id,
              quote_id: q.id,
              awarded_amount: qi.amount,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
      }

      const updated = await selectVendors(project.id, {
        rfq_id: activeRfq.id,
        mode: awardMode,
        awards,
      });
      onBundleUpdated(updated);
      setEditingAward(false);
      setPendingConfirm(null);
      const issuedPos = (updated.purchase_orders || []).filter((p) => p.rfq_id === activeRfq.id);
      const poNums = issuedPos.map((p) => p.po_number).join(', ') || 'Purchase Order';
      setFeedback(`Issued ${poNums} to Vendor Portal. You will be notified when the vendor acknowledges.`);
      onPoIssued?.();
      setTimeout(() => setFeedback(null), 5000);
    } catch (err) {
      setFeedback((err as Error).message);
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setSavingAward(false);
    }
  };

  if (!project) return null;

  const activeSelections = activeRfq
    ? selections.filter((s) => s.rfq_id === activeRfq.id)
    : [];
  const activePos = activeRfq
    ? (bundle?.purchase_orders || []).filter((p) => p.rfq_id === activeRfq.id)
    : [];
  const isRfqAwarded = Boolean(activeRfq && (activeRfq.status === 'awarded' || activePos.length > 0));
  const hasAcknowledgedPo = activePos.some((p) => p.status === 'acknowledged');
  const awardLocked = isRfqAwarded && !editingAward;

  return (
    <div className="space-y-10 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Purchasing & Tender Comparison
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            RFQs & Quote Comparison
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Issue package RFQs, dispatch Excel sheets to vendors, compare versioned replies, and confirm awards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {feedback && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef7f2] px-3.5 py-1.5 text-[12px] font-medium text-[#1b6b46]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {feedback}
            </span>
          )}
          <button
            onClick={() => setShowCreateRfq((v) => !v)}
            className="pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-5 text-[14px] font-medium text-white hover:bg-[#e00b41]"
          >
            <Plus className="h-4 w-4" />
            {showCreateRfq ? 'Close RFQ Form' : 'Create RFQ'}
          </button>
        </div>
      </div>

      {/* Create RFQ Panel */}
      {showCreateRfq && (
        <motion.form
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedPkgIds.length || !selectedVendorIds.length) return;
            setPendingConfirm('issue_rfq');
          }}
          className="rounded-2xl border border-[#141413] bg-white p-6 md:p-8 surface-float"
        >
          <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-4">
            <div>
              <h2 className="text-[19px] font-semibold text-[#141413]">
                Create New RFQ
              </h2>
              <p className="text-[13px] text-[#5e5d59]">
                Select packages, invited vendors, and due date. A unique RFQ code is auto-generated.
              </p>
            </div>
            <span className="font-mono-index rounded-full bg-[#f7f7f7] px-3 py-1 text-[11px] font-medium text-[#30302e]">
              AUTO CODE: RFQ-2026-XXX
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">RFQ Title</label>
                <input
                  value={rfqTitle}
                  onChange={(e) => setRfqTitle(e.target.value)}
                  placeholder="e.g., Stone & Terrazzo Flooring Package"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Due Date (Revisions allowed until)</label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Commercial Notes</label>
                <textarea
                  rows={2}
                  value={rfqNotes}
                  onChange={(e) => setRfqNotes(e.target.value)}
                  placeholder="Delivery timeline, sample approval, warranty terms..."
                  className="mt-1 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] p-3 text-[13px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
            </div>

            <div className="lg:col-span-3">
              <div className="text-[12px] font-medium text-[#5e5d59]">Select Packages</div>
              <div className="mt-2 space-y-2">
                {packages.map((p) => {
                  const checked = selectedPkgIds.includes(p.id);
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() =>
                        setSelectedPkgIds(
                          checked
                            ? selectedPkgIds.filter((id) => id !== p.id)
                            : [...selectedPkgIds, p.id],
                        )
                      }
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-[13px] ${
                        checked
                          ? 'border-[#141413] bg-[#f7f7f7] font-medium text-[#141413]'
                          : 'border-[#e5e5e5] bg-white text-[#5e5d59]'
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {checked && <Check className="h-4 w-4 shrink-0 text-[#ff385c]" />}
                    </button>
                  );
                })}
                {packages.length === 0 && (
                  <p className="text-[12px] text-[#87867f]">Create packages in BOQ Studio first.</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="text-[12px] font-medium text-[#5e5d59]">Invite Vendors</div>
              <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pr-1">
                {vendors.map((v) => {
                  const checked = selectedVendorIds.includes(v.id);
                  return (
                    <button
                      type="button"
                      key={v.id}
                      onClick={() =>
                        setSelectedVendorIds(
                          checked
                            ? selectedVendorIds.filter((id) => id !== v.id)
                            : [...selectedVendorIds, v.id],
                        )
                      }
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-[13px] ${
                        checked
                          ? 'border-[#141413] bg-[#f7f7f7] font-medium text-[#141413]'
                          : 'border-[#e5e5e5] bg-white text-[#5e5d59]'
                      }`}
                    >
                      <div>
                        <div className="text-[#141413]">{v.name}</div>
                        <div className="text-[11px] text-[#87867f]">{v.specialty}</div>
                      </div>
                      {checked && <Check className="h-4 w-4 shrink-0 text-[#ff385c]" />}
                    </button>
                  );
                })}
                {vendors.length === 0 && (
                  <p className="rounded-xl border border-dashed border-[#e5e5e5] p-3 text-[12px] text-[#87867f]">
                    No vendors added yet. Add vendors under Studio &amp; Settings first.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e5e5] pt-4">
            <span className="text-[12px] text-[#5e5d59]">
              {selectedPkgIds.length === 0
                ? 'Select at least 1 package above'
                : selectedVendorIds.length === 0
                  ? 'Invite at least 1 vendor to enable RFQ issuance'
                  : `${selectedPkgIds.length} package(s) · ${selectedVendorIds.length} vendor(s) selected`}
            </span>
            <button
              type="submit"
              disabled={creatingRfq || !selectedPkgIds.length || !selectedVendorIds.length}
              className="pressable h-10 rounded-full bg-[#141413] px-6 text-[14px] font-medium text-[#ffffff] hover:bg-[#30302e] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {creatingRfq ? 'Issuing RFQ...' : 'Issue RFQ & Generate Code'}
            </button>
          </div>
        </motion.form>
      )}

      {/* RFQ Pill Selector */}
      <div className="flex flex-wrap items-center gap-2.5">
        {rfqs.map((r) => {
          const active = r.id === activeRfq?.id;
          return (
            <button
              key={r.id}
              onClick={() => setSelectedRfqId(r.id)}
              className={`pressable flex items-center gap-2.5 rounded-full border px-4 py-2 text-[13px] transition-colors ${
                active
                  ? 'border-[#141413] bg-[#141413] text-[#ffffff]'
                  : 'border-[#e5e5e5] bg-white text-[#30302e] hover:bg-[#f7f7f7]'
              }`}
            >
              <span className="font-mono-index text-[11px] font-semibold">{r.rfq_code}</span>
              <span className="opacity-80">·</span>
              <span className="font-medium">{r.title}</span>
              <span
                className={`font-mono-index rounded-full px-2 py-0.5 text-[10px] uppercase ${
                  active ? 'bg-white/15 text-white' : 'bg-[#f7f7f7] text-[#5e5d59]'
                }`}
              >
                {r.quotes.filter((q) => q.is_latest === 1).length === 1
                  ? '1 quote'
                  : `${r.quotes.filter((q) => q.is_latest === 1).length} quotes`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active RFQ Compare Quotes & Select Vendor */}
      {activeRfq ? (
        <div className="space-y-8">
          {/* RFQ Metadata & 3-Stage Stepper Strip */}
          <div className="space-y-4 rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <div className="text-[11px] font-medium text-[#87867f]">RFQ Code</div>
                  <div className="font-mono-index text-[15px] font-semibold text-[#141413]">
                    {activeRfq.rfq_code}
                  </div>
                </div>
                <div className="h-8 w-px bg-[#e5e5e5]" />
                <div>
                  <div className="text-[11px] font-medium text-[#87867f]">Due Date</div>
                  <div className="text-[14px] font-medium text-[#141413]">
                    {formatShortDate(activeRfq.due_date)}
                  </div>
                </div>
                <div className="h-8 w-px bg-[#e5e5e5]" />
                <div>
                  <div className="text-[11px] font-medium text-[#87867f]">Status</div>
                  <div className="text-[14px] font-medium capitalize text-[#141413]">
                    {activeRfq.status}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  const firstVendorId = activeRfq.vendor_ids[0] || vendors[0]?.id;
                  if (!firstVendorId) return;
                  const res = await createVendorMagicLink(activeRfq.id, firstVendorId, 'Email');
                  const url = `${window.location.origin}${window.location.pathname}?vendor_token=${encodeURIComponent(res.vendor_magic_token)}`;
                  window.open(url, '_blank');
                }}
                className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#141413] hover:border-[#141413]"
              >
                Preview Vendor Portal <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {/* Focused 3-Step Sub-Navigation */}
            <div className="flex flex-wrap gap-1.5 border-t border-[#e5e5e5] pt-3.5">
              {[
                { id: 'dispatch' as const, label: `1. Send to Vendors (${activeRfq.vendor_ids.length})` },
                {
                  id: 'collect' as const,
                  label: `2. Collect Quotes (${activeRfq.quotes.length} ${activeRfq.quotes.length === 1 ? 'version' : 'versions'})`,
                },
                { id: 'compare' as const, label: `3. Compare & Award (${latestQuotes.length})` },
              ].map((step) => {
                const active = rfqStage === step.id;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setRfqStage(step.id)}
                    className={`pressable rounded-full px-4 py-1.5 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'bg-[#141413] text-white'
                        : 'border border-[#e5e5e5] bg-white text-[#5e5d59] hover:text-[#141413]'
                    }`}
                  >
                    {step.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stage 1: Send RFQ to Vendors */}
          {rfqStage === 'dispatch' && (
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e5e5] pb-4">
                <div>
                  <h3 className="text-[17px] font-semibold text-[#141413]">
                    Send RFQ Excel to Invited Vendors
                  </h3>
                  <p className="text-[13px] text-[#5e5d59]">
                    Exports <span className="font-mono-index text-[12px] text-[#141413]">{activeRfq.rfq_code}.xlsx</span> with embedded RFQ code and launches Email or WhatsApp.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadRfqExcel(activeRfq.id, activeRfq.rfq_code, false)}
                  className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-3.5 py-1.5 text-[12px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Blank RFQ Excel
                </button>
              </div>

              <div className="mt-3 divide-y divide-[#e5e5e5]">
                {vendors
                  .filter((v) => activeRfq.vendor_ids.includes(v.id))
                  .map((v) => {
                    const sentChannels = dispatched[v.id] || [];
                    return (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                        <div>
                          <div className="text-[14px] font-medium text-[#141413]">{v.name}</div>
                          <div className="text-[12px] text-[#5e5d59]">{v.email} · {v.specialty}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyVendorLink(v)}
                            className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3 py-1.5 text-[12px] font-medium text-[#30302e] hover:border-[#141413]"
                          >
                            <Copy className="h-3 w-3" />
                            Portal Link
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOneClickSend(v, 'Email')}
                            className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#ffffff] px-3.5 py-1.5 text-[12px] font-medium text-[#141413] hover:border-[#0066cc] hover:text-[#0066cc]"
                          >
                            <Mail className="h-3.5 w-3.5 text-[#0066cc]" />
                            {sentChannels.includes('Email') ? 'Sent Email' : 'Send Email'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOneClickSend(v, 'WhatsApp')}
                            className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#1b6b46]/30 bg-[#eef7f2] px-3.5 py-1.5 text-[12px] font-medium text-[#1b6b46] hover:bg-[#1b6b46] hover:text-white"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {sentChannels.includes('WhatsApp') ? 'Sent WhatsApp' : 'Send WhatsApp'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Stage 2: Collect Quotes & Revision Log */}
          {rfqStage === 'collect' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[16px] font-semibold text-[#141413]">
                    Upload Returned Vendor Excel
                  </h3>
                  <FileSpreadsheet className="h-4 w-4 text-[#1b6b46]" />
                </div>
                <p className="mt-1 text-[13px] text-[#5e5d59]">
                  Upload any filled <span className="font-mono-index text-[12px]">.xlsx</span> sheet returned via Email or WhatsApp. The RFQ code and line rates are captured automatically.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5e5d59]">Vendor</label>
                    <select
                      value={replyVendorId}
                      onChange={(e) => setReplyVendorId(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#e5e5e5] bg-white px-2.5 text-[12px] outline-none"
                    >
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5e5d59]">Channel</label>
                    <select
                      value={replyChannel}
                      onChange={(e) => setReplyChannel(e.target.value as QuoteChannel)}
                      className="mt-1 h-9 w-full rounded-lg border border-[#e5e5e5] bg-white px-2.5 text-[12px] outline-none"
                    >
                      <option value="WhatsApp">WhatsApp</option>
                      <option value="Email">Email</option>
                      <option value="Portal">Portal</option>
                    </select>
                  </div>
                </div>

                <FileDropZone
                  accept=".xlsx"
                  disabled={uploadingReply}
                  onFileSelected={(f) => void handleReturnedExcelUpload(f)}
                  onInvalidFile={(msg) => {
                    setFeedback(msg);
                    setTimeout(() => setFeedback(null), 4000);
                  }}
                  className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#c2c0b6] bg-white px-4 py-5 text-[13px] font-medium text-[#141413] transition-colors hover:border-[#141413]"
                >
                  {(isDragging) => (
                    <>
                      <Upload className="h-4 w-4 text-[#ff385c]" />
                      <span>
                        {isDragging
                          ? 'Drop vendor .xlsx reply to auto-capture'
                          : uploadingReply
                            ? 'Capturing RFQ code & rates...'
                            : 'Drag & drop or select filled vendor .xlsx reply'}
                      </span>
                    </>
                  )}
                </FileDropZone>

                <div className="mt-3 text-right">
                  <button
                    type="button"
                    onClick={() => void downloadRfqExcel(activeRfq.id, activeRfq.rfq_code, true)}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline"
                  >
                    Download sample filled Excel
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 lg:col-span-7">
                <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-3">
                  <div className="flex items-center gap-2 text-[16px] font-semibold text-[#141413]">
                    <GitCommitHorizontal className="h-4 w-4 text-[#0066cc]" />
                    Quote Version History ({activeRfq.quotes.length})
                  </div>
                  <span className="font-mono-index text-[11px] text-[#87867f]">{activeRfq.rfq_code}</span>
                </div>

                {activeRfq.quotes.length > 0 ? (
                  <div className="divide-y divide-[#e5e5e5]">
                    {activeRfq.quotes.map((q) => (
                      <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-index rounded bg-[#f7f7f7] px-2 py-0.5 text-[11px] font-semibold">
                            v{q.version}
                          </span>
                          <span className="font-medium text-[#141413]">{q.vendor_name}</span>
                          <ChannelBadge channel={q.channel} />
                          {q.is_latest === 1 && (
                            <span className="rounded-full bg-[#eef7f2] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b46]">
                              LATEST
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-[12px] text-[#5e5d59]">{q.notes}</span>
                          <span className="tabular-nums font-semibold text-[#141413]">
                            {formatCurrency(q.total_amount)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-10 text-center text-[13.5px] text-[#87867f]">
                    No quotes captured yet for {activeRfq.rfq_code}. Upload a filled sheet on the left or share a Portal Link.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Stage 3: Compare Quotes Matrix */}
          {rfqStage === 'compare' && (latestQuotes.length > 0 ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-[20px] font-semibold text-[#141413]">
                    <Scale className="h-4 w-4 text-[#0066cc]" />
                    Compare Quotes
                  </h2>
                  <p className="text-[13px] text-[#5e5d59]">
                    Software-computed rates, totals, and best quote markers. Toggle award mode below to select per package or split per line.
                  </p>
                </div>

                {/* Award Mode Toggle / Lock Pill */}
                {awardLocked ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef7f2] px-3.5 py-1.5 text-[12px] font-semibold text-[#1b6b46]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {hasAcknowledgedPo ? 'PO Acknowledged · Award Finalized' : 'Award Finalized · PO Issued'}
                  </span>
                ) : (
                  <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
                    <button
                      onClick={() => setAwardMode('package')}
                      className={`pressable flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium ${
                        awardMode === 'package'
                          ? 'bg-[#141413] text-white'
                          : 'text-[#5e5d59] hover:text-[#141413]'
                      }`}
                    >
                      <Award className="h-3.5 w-3.5" />
                      Select per package
                    </button>
                    <button
                      onClick={() => setAwardMode('split_line')}
                      className={`pressable flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium ${
                        awardMode === 'split_line'
                          ? 'bg-[#141413] text-white'
                          : 'text-[#5e5d59] hover:text-[#141413]'
                      }`}
                    >
                      <Split className="h-3.5 w-3.5" />
                      Split per line
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#e5e5e5] bg-[#ffffff]">
                        <th className="p-4 text-[12px] font-medium text-[#5e5d59]">
                          BOQ Item & Quantity
                        </th>
                        {latestQuotes.map((q) => {
                          const isBest = bestOverallQuote?.id === q.id;
                          return (
                            <th key={q.id} className="min-w-[210px] border-l border-[#e5e5e5] p-4 align-top">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="text-[14px] font-semibold text-[#141413]">
                                    {q.vendor_name}
                                  </div>
                                  <div className="mt-1 flex items-center gap-1.5">
                                    <span className="font-mono-index rounded bg-[#f7f7f7] px-1.5 py-0.5 text-[10px] font-medium text-[#30302e]">
                                      v{q.version}
                                    </span>
                                    <ChannelBadge channel={q.channel} />
                                  </div>
                                </div>
                                {isBest && (
                                  <span className="rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46]">
                                    Best quote
                                  </span>
                                )}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>

                    <tbody>
                      {rfqBoqItems.map((item) => {
                        const lowestLine = lowestByLine[item.id];
                        return (
                          <tr key={item.id} className="border-b border-[#e5e5e5]/80">
                            <td className="p-4">
                              <div className="font-medium text-[#141413]">{item.description}</div>
                              <div className="mt-0.5 text-[12px] text-[#5e5d59]">
                                <span className="font-mono-index font-semibold text-[#30302e]">
                                  {item.quantity} {item.unit}
                                </span>{' '}
                                · {item.specification}
                              </div>
                            </td>

                            {latestQuotes.map((q) => {
                              const qi = q.items.find((x) => x.boq_item_id === item.id);
                              const isLowestLine = lowestLine?.quoteId === q.id;
                              const isPickedInSplit =
                                awardMode === 'split_line' && splitSelections[item.id] === q.id;
                              const isPickedInPkg =
                                awardMode === 'package' && pkgWinnerQuoteId === q.id;

                              return (
                                <td
                                  key={q.id}
                                  onClick={() => {
                                    if (!awardLocked && awardMode === 'split_line' && qi) {
                                      setSplitSelections((prev) => ({ ...prev, [item.id]: q.id }));
                                    }
                                  }}
                                  className={`border-l border-[#e5e5e5] p-4 transition-colors ${
                                    !awardLocked && awardMode === 'split_line'
                                      ? 'cursor-pointer hover:bg-[#f7f7f7] dark:hover:bg-[#26262a]'
                                      : ''
                                  } ${
                                    isPickedInSplit || isPickedInPkg ? 'bg-[#eef7f2]/55' : ''
                                  }`}
                                >
                                  {qi ? (
                                    <div>
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="tabular-nums text-[14px] font-semibold text-[#141413]">
                                          {formatCurrency(qi.unit_rate)}
                                          <span className="text-[11px] font-normal text-[#87867f]">
                                            /{item.unit}
                                          </span>
                                        </span>
                                        {isLowestLine && (
                                          <span className="rounded bg-[#eef7f2] px-1.5 py-0.5 text-[10px] font-semibold text-[#1b6b46]">
                                            LOWEST
                                          </span>
                                        )}
                                      </div>
                                      <div className="tabular-nums mt-1 text-[12px] text-[#5e5d59]">
                                        Total: {formatCurrency(qi.amount)} · {qi.lead_time_days}d
                                      </div>
                                      {awardMode === 'split_line' && (
                                        <div className="mt-2">
                                          <span
                                            className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                              isPickedInSplit ? 'text-[#1b6b46]' : 'text-[#87867f]'
                                            }`}
                                          >
                                            <CheckCircle2 className="h-3 w-3" />
                                            {isPickedInSplit ? 'Selected for line' : 'Click to pick'}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[12px] text-[#b0aea5]">Not quoted</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}

                      {/* Package Total Row */}
                      <tr className="bg-[#f7f7f7]">
                        <td className="p-4">
                          <div className="text-[12px] font-semibold text-[#5e5d59]">
                            Package total
                          </div>
                        </td>
                        {latestQuotes.map((q) => {
                          const isBest = bestOverallQuote?.id === q.id;
                          const isSelectedPkg = awardMode === 'package' && pkgWinnerQuoteId === q.id;
                          return (
                            <td key={q.id} className="border-l border-[#e5e5e5] p-4">
                              <div className="tabular-nums text-[19px] font-semibold text-[#141413]">
                                {formatCurrency(q.total_amount)}
                              </div>
                              {awardMode === 'package' && (
                                awardLocked ? (
                                  activeSelections.some((s) => s.quote_id === q.id || s.vendor_id === q.vendor_id) ? (
                                    <div className="mt-2.5 inline-flex w-full items-center justify-center gap-1 rounded-full bg-[#eef7f2] py-1.5 text-[12px] font-semibold text-[#1b6b46]">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Awarded Vendor
                                    </div>
                                  ) : (
                                    <div className="mt-2.5 text-center text-[11.5px] text-[#87867f]">
                                      Not selected
                                    </div>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setPkgWinnerQuoteId(q.id)}
                                    className={`pressable mt-2.5 w-full rounded-full py-1.5 text-[12px] font-medium ${
                                      isSelectedPkg
                                        ? 'bg-[#1b6b46] text-white'
                                        : 'border border-[#c2c0b6] bg-white text-[#141413] hover:border-[#141413]'
                                    }`}
                                  >
                                    {isSelectedPkg
                                      ? 'Selected Vendor'
                                      : isBest
                                        ? 'Select Best Quote'
                                        : 'Select Vendor'}
                                  </button>
                                )
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Finalized Award / Select Vendor Bar + Purchase Orders */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {awardLocked ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1b6b46]/30 bg-[#eef7f2] p-6 lg:col-span-6">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1b6b46]">
                        <CheckCircle2 className="h-4 w-4" />
                        {hasAcknowledgedPo
                          ? 'Vendor Acknowledged · Contract Locked'
                          : 'Vendor Selection Confirmed · PO Issued'}
                      </div>
                      <div className="tabular-nums mt-1 text-[24px] font-semibold text-[#141413]">
                        {formatCurrency(
                          activePos.reduce((s, p) => s + p.subtotal, 0) ||
                            activeSelections.reduce((s, a) => s + a.awarded_amount, 0),
                        )}
                      </div>
                      <div className="mt-1 text-[12.5px] text-[#5e5d59]">
                        {hasAcknowledgedPo
                          ? 'Official Purchase Order has been accepted by the vendor. Rate selection is locked.'
                          : 'Purchase Order dispatched to vendor portal. Awaiting vendor acknowledgement.'}
                      </div>
                    </div>

                    {!hasAcknowledgedPo && (
                      <button
                        type="button"
                        onClick={() => setPendingConfirm('modify')}
                        className="pressable inline-flex h-9 items-center rounded-full border border-[#c2c0b6] bg-white px-4 text-[12px] font-medium text-[#141413] hover:border-[#141413]"
                      >
                        Modify Selection
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5e5e5] bg-white p-6 lg:col-span-6">
                    <div>
                      <div className="text-[12px] font-medium text-[#5e5d59]">
                        Finalize selection ({awardMode === 'package' ? 'per package' : 'split per line'})
                      </div>
                      <div className="tabular-nums mt-1 text-[24px] font-semibold text-[#141413]">
                        {awardMode === 'package'
                          ? formatCurrency(
                              latestQuotes.find((q) => q.id === pkgWinnerQuoteId)?.total_amount,
                            )
                          : formatCurrency(splitTotal)}
                      </div>
                      {awardMode === 'split_line' && bestOverallQuote && splitTotal < bestOverallQuote.total_amount && (
                        <div className="mt-1 text-[13px] font-medium text-[#1b6b46]">
                          Saves {formatCurrency(bestOverallQuote.total_amount - splitTotal)} vs. best single-vendor quote
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {editingAward && (
                        <button
                          type="button"
                          onClick={() => setEditingAward(false)}
                          className="pressable inline-flex h-11 items-center rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 text-[13px] font-medium text-[#5e5d59]"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingAward}
                        onClick={() => setPendingConfirm('award')}
                        className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
                      >
                        <Award className="h-4 w-4" />
                        {savingAward ? 'Saving Selection...' : 'Confirm Vendor Selection'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Issued Purchase Orders & Vendor Status */}
                <div className="rounded-2xl border border-[#e5e5e5] bg-[#ffffff] p-6 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#5e5d59]">
                      Purchase Orders & Vendor Portal
                    </span>
                    <Award className="h-4 w-4 text-[#ff385c]" />
                  </div>
                  {activePos.length > 0 ? (
                    <div className="mt-3 space-y-3">
                      <div className="text-[13px] font-medium text-[#141413]">
                        Official Purchase Order(s) sent to winning vendor(s):
                      </div>
                      <div className="space-y-2">
                        {activePos.map((po) => (
                          <div
                            key={po.id}
                            className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="rounded-full bg-[#141413] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                                    {po.po_number}
                                  </span>
                                  <span className="text-[12.5px] font-semibold text-[#141413]">
                                    {po.vendor_name}
                                  </span>
                                </div>
                                <div className="mt-1 text-[11.5px] text-[#5e5d59]">
                                  Total incl. {po.gst_percent}% GST:{' '}
                                  <strong className="tabular-nums text-[#141413]">
                                    {formatCurrency(po.total_amount)}
                                  </strong>{' '}
                                  · {po.items.length} item(s)
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                    po.status === 'acknowledged'
                                      ? 'bg-[#eef7f2] text-[#1b6b46]'
                                      : 'bg-[#fef9ec] text-[#7c4606]'
                                  }`}
                                >
                                  {po.status === 'acknowledged'
                                    ? 'Vendor Acknowledged'
                                    : 'Sent · Awaiting Ack'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void downloadPoPdf(po.id, po.po_number)}
                                  className="pressable inline-flex items-center gap-1 rounded-full border border-[#c2c0b6] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#141413]"
                                >
                                  <Download className="h-3 w-3" />
                                  PO (.pdf)
                                </button>
                              </div>
                            </div>
                            {po.vendor_note && (
                              <div className="mt-2 rounded-lg bg-[#eef7f2] px-2.5 py-1.5 text-[11px] text-[#1b6b46]">
                                Vendor Note: &ldquo;{po.vendor_note}&rdquo;
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const payload = {
                            handoff_target: 'external_po_software',
                            rfq_code: activeRfq.rfq_code,
                            project: project.name,
                            client: project.client,
                            awards: activeSelections,
                            purchase_orders: activePos,
                          };
                          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${activeRfq.rfq_code}_PO_Handoff.json`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                        }}
                        className="pressable mt-1 inline-flex items-center gap-1.5 rounded-full border border-[#c2c0b6] bg-white px-3 py-1 text-[11.5px] font-medium text-[#141413] hover:border-[#141413]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Export ERP Handoff JSON
                      </button>
                    </div>
                  ) : activeSelections.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      <div className="text-[13px] font-medium text-[#141413]">
                        Selection finalized ({activeSelections[0].mode === 'split_line' ? 'Split per line' : 'Per package'}):
                      </div>
                      {activeSelections.map((s) => (
                        <div key={s.id} className="flex items-center justify-between text-[12px] text-[#5e5d59]">
                          <span>{s.vendor_name}</span>
                          <span className="tabular-nums font-medium text-[#141413]">
                            {formatCurrency(s.awarded_amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-[13px] leading-relaxed text-[#5e5d59]">
                      Confirming vendor selection automatically issues an official Purchase Order to the vendor&apos;s portal and sends instant in-app & desktop notifications.
                    </p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-10 text-center">
              <p className="text-[15px] text-[#5e5d59]">
                No vendor quotes saved yet for <strong className="text-[#141413]">{activeRfq.rfq_code}</strong>.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setRfqStage('dispatch')}
                  className="pressable inline-flex items-center gap-2 rounded-full bg-[#ff385c] px-5 py-2 text-[13px] font-medium text-white hover:bg-[#e00b41]"
                >
                  Send RFQ to Vendors <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRfqStage('collect')}
                  className="pressable inline-flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-5 py-2 text-[13px] font-medium text-[#141413]"
                >
                  Upload Returned Excel
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-10 text-center text-[#5e5d59]">
          No RFQs issued for this project yet. Click <strong>Create RFQ</strong> above.
        </div>
      )}

      <ConfirmDialog
        open={pendingConfirm === 'award'}
        title="Confirm Vendor Selection & Issue PO?"
        description="Official Purchase Order(s) will be generated and sent to the awarded vendor(s)' portal. Further quote revisions on this RFQ will be closed."
        confirmLabel="Confirm & Issue Purchase Order"
        tone="primary"
        busy={savingAward}
        details={
          activeRfq
            ? [
                { label: 'RFQ Reference', value: activeRfq.rfq_code },
                {
                  label: 'Award Mode',
                  value: awardMode === 'package' ? 'Per package' : 'Split per line',
                },
                {
                  label: 'Selected Subtotal',
                  value: formatCurrency(
                    awardMode === 'package'
                      ? latestQuotes.find((q) => q.id === pkgWinnerQuoteId)?.total_amount
                      : splitTotal,
                  ),
                },
              ]
            : undefined
        }
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => void handleSaveSelection()}
      />

      <ConfirmDialog
        open={pendingConfirm === 'modify'}
        title="Modify Issued Vendor Award?"
        description="Re-opening selection lets you pick a different vendor before acknowledgement. Confirming a new winner will replace the previously issued Purchase Order."
        confirmLabel="Unlock Selection"
        tone="primary"
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          setEditingAward(true);
          setPendingConfirm(null);
        }}
      />

      <ConfirmDialog
        open={pendingConfirm === 'issue_rfq'}
        title="Issue RFQ to Selected Vendors?"
        description="This will generate a unique RFQ tracking code and open bidding for the invited vendors until the due date."
        confirmLabel="Issue RFQ Now"
        tone="primary"
        busy={creatingRfq}
        details={[
          { label: 'Packages Included', value: `${selectedPkgIds.length} package(s)` },
          { label: 'Invited Vendors', value: `${selectedVendorIds.length} vendor(s)` },
          { label: 'Response Due Date', value: dueDate },
        ]}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => void handleCreateRfq()}
      />
    </div>
  );
}
