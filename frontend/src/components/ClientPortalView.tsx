import { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  Lock,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import type { ClientPortal, Organization, ProjectBundle } from '../types';
import { approveClientPortal, approveIsolatedClientPortal, formatCurrency, formatShortDate } from '../api';
import { ConfirmDialog } from './ConfirmDialog';

interface ClientPortalViewProps {
  org: Organization;
  portal: ClientPortal | null;
  bundle: ProjectBundle | null;
  isIsolated?: boolean;
  onBootstrapUpdate?: (data: any) => void;
  onIsolatedUpdate?: (data: any) => void;
  onExitToAgency?: () => void;
}

export function ClientPortalView({
  org,
  portal,
  bundle,
  isIsolated = false,
  onBootstrapUpdate,
  onIsolatedUpdate,
  onExitToAgency,
}: ClientPortalViewProps) {
  const [note, setNote] = useState('');
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [confirmSignOff, setConfirmSignOff] = useState(false);

  if (!bundle) {
    return (
      <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-10 text-center text-[#5e5d59]">
        No client project selected for this portal.
      </div>
    );
  }

  const { project, packages, boq_items, rfqs, selections } = bundle;
  const showVendors = portal ? Boolean(portal.show_vendor_names) : true;
  const showRates = portal ? Boolean(portal.show_unit_rates) : true;
  const allowApproval = portal ? Boolean(portal.allow_client_approval) : true;

  const handleApprove = async () => {
    if (!portal) return;
    setApproving(true);
    setApprovalError(null);
    try {
      const approvalText = note || 'Approved commercial recommendations for PO execution.';
      if (isIsolated && onIsolatedUpdate) {
        const updated = await approveIsolatedClientPortal(
          portal.portal_slug,
          portal.access_token,
          approvalText,
        );
        onIsolatedUpdate(updated);
      } else if (onBootstrapUpdate) {
        const updated = await approveClientPortal(
          portal.portal_slug,
          portal.access_token,
          approvalText,
          org.id,
          project.id,
        );
        onBootstrapUpdate(updated);
      }
    } catch (err) {
      setApprovalError((err as Error).message);
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="space-y-10 pb-16">
      {/* Dedicated Single-Client Banner */}
      <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8 surface-float">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e5e5] pb-5">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f7f7f7] px-3 py-1 text-[12px] font-medium text-[#30302e]">
              <Lock className="h-3.5 w-3.5 text-[#1b6b46]" />
              Dedicated Single-Client Portal · Provided by {org.name}
            </div>
            <h1 className="mt-3 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
              {project.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px] text-[#5e5d59]">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#87867f]" />
                {portal?.client_name || project.client}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#87867f]" />
                {project.location} · {project.area_sqft.toLocaleString('en-IN')} sq.ft
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <span className="rounded-full bg-[#eef7f2] px-3.5 py-1 text-[12px] font-semibold text-[#1b6b46]">
              Stage: {project.status}
            </span>
            {!isIsolated && onExitToAgency && org.portal_mode === 'multi_client' && (
              <button
                type="button"
                onClick={onExitToAgency}
                className="text-[12px] font-medium text-[#0066cc] hover:underline"
              >
                Return to Multi-Client Agency View
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
            <div className="text-[12px] text-[#5e5d59]">Trade Packages</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold text-[#141413]">{packages.length}</div>
          </div>
          <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
            <div className="text-[12px] text-[#5e5d59]">BOQ Line Items</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold text-[#141413]">{boq_items.length}</div>
          </div>
          <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
            <div className="text-[12px] text-[#5e5d59]">Active RFQs</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold text-[#141413]">{rfqs.length}</div>
          </div>
          <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-4">
            <div className="text-[12px] text-[#5e5d59]">Finalized Awards</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold text-[#1b6b46]">{selections.length}</div>
          </div>
        </div>
      </div>

      {/* Quote Summaries per RFQ (Respecting Client Visibility Rules) */}
      <section className="space-y-4">
        <h2 className="text-[22px] font-semibold text-[#141413]">
          Package Tender & Quote Summary
        </h2>
        {rfqs.map((r) => {
          const latest = r.quotes.filter((q) => q.is_latest === 1);
          const lowest = latest.length
            ? latest.reduce((b, q) => (q.total_amount < b.total_amount ? q : b), latest[0])
            : null;
          return (
            <div key={r.id} className="rounded-2xl border border-[#e5e5e5] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e5e5] pb-4">
                <div>
                  <span className="font-mono-index text-[12px] font-medium text-[#5e5d59]">{r.rfq_code}</span>
                  <h3 className="text-[17px] font-semibold text-[#141413]">{r.title}</h3>
                </div>
                <span className="text-[13px] text-[#5e5d59]">Due {formatShortDate(r.due_date)}</span>
              </div>

              {latest.length > 0 ? (
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {latest.map((q, idx) => {
                    const isBest = lowest?.id === q.id;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-4 ${
                          isBest ? 'border-[#1b6b46] bg-[#eef7f2]/50' : 'border-[#e5e5e5] bg-[#ffffff]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[14px] font-semibold text-[#141413]">
                            {showVendors ? q.vendor_name : `Shortlisted Bidder #${idx + 1}`}
                          </span>
                          {isBest && (
                            <span className="rounded-full bg-[#1b6b46] px-2 py-0.5 text-[10px] font-semibold text-white">
                              Recommended
                            </span>
                          )}
                        </div>
                        <div className="tabular-nums mt-2 text-[22px] font-semibold text-[#141413]">
                          {formatCurrency(q.total_amount)}
                        </div>
                        {showRates && (
                          <div className="mt-3 space-y-1 border-t border-[#e5e5e5] pt-2 text-[12px] text-[#5e5d59]">
                            {q.items.slice(0, 3).map((qi) => {
                              const item = boq_items.find((b) => b.id === qi.boq_item_id);
                              return (
                                <div key={qi.id} className="flex justify-between gap-2">
                                  <span className="truncate">{item?.description || 'Item'}</span>
                                  <span className="tabular-nums shrink-0 font-medium text-[#141413]">
                                    {formatCurrency(qi.unit_rate)}/{item?.unit}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-4 text-[13px] text-[#87867f]">Awaiting vendor submissions.</p>
              )}
            </div>
          );
        })}
      </section>

      {/* Client Sign-off & Final Approval */}
      {allowApproval && portal && (
        <section className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[17px] font-semibold text-[#141413]">
                <ShieldCheck className="h-5 w-5 text-[#1b6b46]" />
                Client Commercial Sign-Off
              </div>
              <p className="mt-1 text-[14px] text-[#5e5d59]">
                Confirm recommended vendor selections so the studio can hand off to PO issuance.
              </p>
            </div>
            {portal.client_approved_at && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1b6b46] px-4 py-1.5 text-[12px] font-semibold text-white">
                <CheckCircle2 className="h-4 w-4" />
                Approved on {formatShortDate(portal.client_approved_at)}
              </span>
            )}
          </div>

          {approvalError && (
            <div className="mt-4 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-2.5 text-[13px] text-[#c13515]">
              {approvalError}
            </div>
          )}

          {!portal.client_approved_at ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional client approval remarks..."
                className="h-11 flex-1 min-w-[240px] rounded-xl border border-[#e5e5e5] bg-white px-4 text-[14px] outline-none focus:border-[#141413]"
              />
              <button
                type="button"
                disabled={approving}
                onClick={() => setConfirmSignOff(true)}
                className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41]"
              >
                <FileCheck2 className="h-4 w-4" />
                {approving ? 'Recording Sign-Off...' : 'Approve & Sign Off'}
              </button>
            </div>
          ) : (
            portal.client_approval_note && (
              <p className="mt-3 text-[13px] text-[#30302e]">
                Client note: <em>"{portal.client_approval_note}"</em>
              </p>
            )
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmSignOff}
        title="Confirm Commercial Sign-Off?"
        description="Recording your client sign-off notifies the design & procurement team to proceed with Purchase Order execution."
        confirmLabel="Approve & Sign Off"
        tone="success"
        busy={approving}
        details={[
          { label: 'Client Portal', value: portal?.client_name || org.name },
          {
            label: 'Remarks',
            value: note.trim() || 'Approved commercial recommendations for PO execution.',
          },
        ]}
        onCancel={() => setConfirmSignOff(false)}
        onConfirm={async () => {
          await handleApprove();
          setConfirmSignOff(false);
        }}
      />
    </div>
  );
}
