import { useMemo, useState } from 'react';
import { History, Search, TrendingDown } from 'lucide-react';
import type { PriceHistoryEntry } from '../types';
import { formatCurrency, formatShortDate } from '../api';

interface PriceHistoryViewProps {
  entries: PriceHistoryEntry[];
}

export function PriceHistoryView({ entries }: PriceHistoryViewProps) {
  const [query, setQuery] = useState('');
  const [pkgFilter, setPkgFilter] = useState('ALL');

  const packages = useMemo(() => {
    const set = new Set(entries.map((e) => e.package_name).filter(Boolean));
    return ['ALL', ...Array.from(set)];
  }, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      const matchPkg = pkgFilter === 'ALL' || e.package_name === pkgFilter;
      const matchQ =
        !q ||
        e.item_name.toLowerCase().includes(q) ||
        e.vendor_name.toLowerCase().includes(q) ||
        e.project_name.toLowerCase().includes(q) ||
        e.rfq_code.toLowerCase().includes(q);
      return matchPkg && matchQ;
    });
  }, [entries, query, pkgFilter]);

  // Aggregate item-wise summary (min / avg / latest)
  const itemSummaries = useMemo(() => {
    const map = new Map<
      string,
      { item: string; unit: string; rates: number[]; latest: PriceHistoryEntry }
    >();
    for (const e of filtered) {
      const key = `${e.normalized_key}__${e.unit}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { item: e.item_name, unit: e.unit, rates: [e.rate], latest: e });
      } else {
        existing.rates.push(e.rate);
      }
    }
    return Array.from(map.values());
  }, [filtered]);

  return (
    <div className="space-y-10 pb-16">
      {/* Header & Anthropic Section Count Bar */}
      <div className="border-b border-[#e5e5e5] pb-5">
        <div className="text-[13px] font-medium text-[#5e5d59]">
          Price history intelligence
        </div>
        <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
          Item-wise Rate Archive
        </h1>
        <p className="mt-1 text-[15px] text-[#5e5d59]">
          Automatically populated whenever a vendor quote is saved, and surfaced as rate benchmarks for new interior packages.
        </p>

        {/* Airbnb Pill Search + Filter Strip */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#87867f]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item, vendor, project, or RFQ code..."
              className="h-11 w-full rounded-full border border-[#e5e5e5] bg-white pr-4 pl-10 text-[14px] text-[#141413] outline-none surface-float focus:border-[#141413]"
            />
          </div>

          <div className="text-[13px] font-medium text-[#5e5d59]">
            {filtered.length} recorded rates · {itemSummaries.length} unique items
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {packages.map((p) => (
            <button
              key={p}
              onClick={() => setPkgFilter(p)}
              className={`pressable rounded-full border px-3.5 py-1 text-[12px] font-medium ${
                pkgFilter === p
                  ? 'border-[#141413] bg-[#141413] text-[#ffffff]'
                  : 'border-[#e5e5e5] bg-[#f7f7f7] text-[#5e5d59] hover:bg-[#f0f0f0]'
              }`}
            >
              {p === 'ALL' ? 'All Packages' : p}
            </button>
          ))}
        </div>
      </div>

      {/* Item-wise Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {itemSummaries.slice(0, 6).map((sum) => {
          const minRate = Math.min(...sum.rates);
          const avgRate = sum.rates.reduce((a, b) => a + b, 0) / sum.rates.length;
          return (
            <div
              key={`${sum.item}-${sum.unit}`}
              className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-5"
            >
              <div className="flex items-center justify-between text-[12px] text-[#5e5d59]">
                <span>{sum.latest.package_name}</span>
                <span>{sum.rates.length} quote(s)</span>
              </div>
              <h3 className="mt-2 text-[16px] font-semibold text-[#141413]">{sum.item}</h3>
              <div className="mt-4 flex items-baseline justify-between border-t border-[#e5e5e5] pt-3">
                <div>
                  <div className="text-[11px] text-[#87867f]">Lowest recorded</div>
                  <div className="tabular-nums flex items-center gap-1 text-[20px] font-semibold text-[#1b6b46]">
                    <TrendingDown className="h-4 w-4" />
                    {formatCurrency(minRate)}
                    <span className="text-[12px] font-normal text-[#5e5d59]">/{sum.unit}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#87867f]">Average</div>
                  <div className="tabular-nums text-[14px] font-medium text-[#30302e]">
                    {formatCurrency(avgRate)}/{sum.unit}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hairline-Ruled Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#e5e5e5] bg-[#f7f7f7] text-[12px] font-medium text-[#5e5d59]">
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Package</th>
                <th className="py-3 px-4">Rate</th>
                <th className="py-3 px-4">Vendor</th>
                <th className="py-3 px-4">Project & RFQ</th>
                <th className="py-3 px-4">Recorded</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id} className="border-b border-[#e5e5e5]/70 last:border-b-0 hover:bg-[#f7f7f7] dark:hover:bg-[#26262a]">
                  <td className="py-3 px-4 font-medium text-[#141413]">{entry.item_name}</td>
                  <td className="py-3 px-4 text-[#5e5d59]">{entry.package_name}</td>
                  <td className="tabular-nums py-3 px-4 font-semibold text-[#141413]">
                    {formatCurrency(entry.rate)}{' '}
                    <span className="text-[11px] font-normal text-[#87867f]">/ {entry.unit}</span>
                  </td>
                  <td className="py-3 px-4 text-[#30302e]">{entry.vendor_name}</td>
                  <td className="py-3 px-4">
                    <span className="font-mono-index rounded bg-[#f7f7f7] px-2 py-0.5 text-[11px] text-[#30302e]">
                      {entry.rfq_code}
                    </span>
                    <span className="ml-2 text-[12px] text-[#5e5d59]">{entry.project_name}</span>
                  </td>
                  <td className="py-3 px-4 text-[#87867f]">{formatShortDate(entry.recorded_at)}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#87867f]">
                    <History className="mx-auto mb-2 h-5 w-5" />
                    No price history records match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
