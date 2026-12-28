'use client';

import React from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { getMonthsList } from '@/lib/utils/dates';
import { Calendar, Search, Menu, Building2 } from 'lucide-react';
import { format } from 'date-fns';
import { useCompany } from '@/context/CompanyContext';

interface TopBarProps {
  title?: string;
  showMonthSelector?: boolean;
  onMenuClick?: () => void;
}

export default function TopBar({ title, showMonthSelector = true, onMenuClick }: TopBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const currentMonth = searchParams.get('month') || format(new Date(), 'yyyy-MM');
  const months = getMonthsList(12);

  const { companies, selectedCompanyId, selectedCompany, defaultBankAccount, setSelectedCompanyId } = useCompany();

  const [zohoStatus, setZohoStatus] = React.useState<{
    configured: boolean;
    syncing: boolean;
    lastSynced?: string;
    message?: string;
  }>({
    configured: true,
    syncing: false
  });

  const checkZohoStatus = async () => {
    try {
      const res = await fetch('/api/zoho/status');
      const data = await res.json();
      setZohoStatus(prev => ({
        ...prev,
        configured: Boolean(data.configured)
      }));
    } catch (e) {
      console.warn('Failed to fetch Zoho status:', e);
    }
  };

  const handleManualSync = async () => {
    if (zohoStatus.syncing) return;
    setZohoStatus(prev => ({ ...prev, syncing: true, message: undefined }));
    try {
      const res = await fetch('/api/zoho/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: selectedCompany?.id || null,
          organization_id: selectedCompany?.zoho_organization_id || null
        })
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined' && Array.isArray(data.data?.vendors)) {
          localStorage.setItem('payables_tracker_v2_vendors', JSON.stringify(data.data.vendors));
        }
        const timeStr = format(new Date(), 'hh:mm a');
        setZohoStatus(prev => ({
          ...prev,
          syncing: false,
          lastSynced: timeStr,
          message: `Synced ${data.data?.syncedBillsCount || 0} bills & ${data.data?.totalZohoVendors || 0} vendors (Org: ${data.data?.organizationId || 'Default'})`
        }));
        router.refresh();
      } else {
        setZohoStatus(prev => ({
          ...prev,
          syncing: false,
          message: data.error || 'Sync failed'
        }));
      }
    } catch (err: any) {
      setZohoStatus(prev => ({
        ...prev,
        syncing: false,
        message: err.message || 'Sync network error'
      }));
    }
  };

  React.useEffect(() => {
    checkZohoStatus();
  }, []);

  const handleMonthChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newMonth = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    params.set('month', newMonth);
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 backdrop-blur-md px-4 sm:px-6 text-slate-900 sticky top-0 z-30">
      {/* Page Title & Hamburger */}
      <div className="flex items-center gap-3.5 truncate">
        {onMenuClick && (
          <button
            onClick={onMenuClick}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden cursor-pointer shrink-0 transition-colors"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <div>
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate font-sans">
            {title || 'Financial Operations'}
          </h1>
          <p className="text-[10px] text-slate-400 font-medium tracking-wide hidden sm:block uppercase">
            {selectedCompany ? selectedCompany.name : 'Consolidated Multi-Entity Overview'}
          </p>
        </div>
      </div>

      {/* Global Actions: Zoho Sync Status & Month Picker */}
      <div className="flex items-center gap-2.5">
        {/* Zoho Sync Live Status Indicator */}
        <div className="hidden lg:flex items-center gap-2">
          <button
            onClick={handleManualSync}
            disabled={zohoStatus.syncing}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
              zohoStatus.syncing 
                ? 'bg-blue-50/80 border-blue-200 text-blue-700' 
                : 'bg-emerald-50/70 border-emerald-200 text-emerald-800 hover:bg-emerald-100/80 cursor-pointer shadow-xs'
            }`}
            title="Default: Bank Muscat Corporate Account"
          >
            <span className={`h-2 w-2 rounded-full ${zohoStatus.syncing ? 'bg-blue-500 animate-ping' : 'bg-emerald-500'}`} />
            <span className="font-bold tracking-wider uppercase text-[10px] text-emerald-900">Zoho Books</span>
            <span className="text-slate-400">|</span>
            <span className="font-normal">{zohoStatus.syncing ? 'Syncing...' : (zohoStatus.lastSynced ? `Synced ${zohoStatus.lastSynced}` : 'Live')}</span>
          </button>
        </div>

        {/* Company Switcher Dropdown */}
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-2xs hover:border-slate-300 transition-colors">
          <Building2 className="h-3.5 w-3.5 text-slate-600 shrink-0" />
          <select
            value={selectedCompanyId}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            className="bg-transparent text-xs font-semibold text-slate-850 outline-none cursor-pointer max-w-[170px] truncate"
            title={selectedCompany ? `${selectedCompany.name} (Default: ${defaultBankAccount?.account_number || 'No Account'})` : 'All Companies'}
          >
            <option value="ALL" className="bg-white text-slate-900 font-semibold">
              All Corporate Entities
            </option>
            {companies.map((c) => {
              const defAcc = c.bank_accounts?.find(a => a.is_default) || c.bank_accounts?.[0];
              return (
                <option key={c.id} value={c.id} className="bg-white text-slate-800">
                  {c.short_name || c.name} {defAcc ? `• ${defAcc.bank_name}` : ''}
                </option>
              );
            })}
          </select>
        </div>

        {/* Primary Global Filter: Month Picker */}
        {showMonthSelector && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-2xs hover:border-slate-300 transition-colors">
            <Calendar className="h-3.5 w-3.5 text-slate-600 shrink-0" />
            <select
              value={currentMonth}
              onChange={handleMonthChange}
              className="bg-transparent text-xs font-semibold text-slate-850 outline-none cursor-pointer pr-1"
            >
              <option value="ALL" className="bg-white text-slate-900 font-semibold">
                All Months
              </option>
              {months.map((m) => (
                <option key={m.value} value={m.value} className="bg-white text-slate-800">
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </header>
  );
}
