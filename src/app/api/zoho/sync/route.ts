import { NextRequest, NextResponse } from 'next/server';
import { fetchZohoVendors, fetchZohoUnpaidBills, getZohoConfig } from '@/lib/zoho/client';
import { createClient as createSupabaseServerClient } from '@supabase/supabase-js';
import { format } from 'date-fns';

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return null;
  return createSupabaseServerClient(supabaseUrl, supabaseKey);
}

export async function POST(req: NextRequest) {
  try {
    const config = getZohoConfig();
    if (!config.clientId || !config.clientSecret || !config.refreshToken) {
      return NextResponse.json(
        {
          success: false,
          error: 'Zoho Books credentials not configured. Please set ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, and ZOHO_REFRESH_TOKEN in .env.local'
        },
        { status: 400 }
      );
    }

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const { company_id, organization_id } = body;
    const targetOrgId = organization_id || config.organizationId;
    const targetCompanyId = company_id || 'comp-1';

    // 1. Fetch live Zoho Vendors & Balances for target org
    const zohoVendors = await fetchZohoVendors(targetOrgId);

    // 2. Fetch live Zoho Unpaid Bills for target org
    const zohoBills = await fetchZohoUnpaidBills(targetOrgId);

    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();

    let updatedVendorsCount = 0;
    let createdVendorsCount = 0;
    let syncedBillsCount = 0;
    let vendorsToUpsert: any[] = [];
    let payablesToUpsert: any[] = [];

    if (supabase) {
      // 3. Fetch existing Supabase vendors (paginated to avoid 1000-row limit)
      const existingVendorsList: any[] = [];
      let vFrom = 0;
      const vPageSize = 1000;
      while (true) {
        let vendorQuery = supabase.from('vendors').select('*').range(vFrom, vFrom + vPageSize - 1);
        if (targetCompanyId) {
          vendorQuery = vendorQuery.or(`company_id.eq.${targetCompanyId},company_id.is.null`);
        }
        const { data: vPage, error: vendorFetchError } = await vendorQuery;
        if (vendorFetchError) {
          throw new Error(`Failed to fetch vendors from Supabase: ${vendorFetchError.message}`);
        }
        if (!vPage || vPage.length === 0) break;
        existingVendorsList.push(...vPage);
        if (vPage.length < vPageSize) break;
        vFrom += vPageSize;
      }

      // 4. Batch Prepare Vendors for Upsert
      vendorsToUpsert = zohoVendors.map((zv) => {
        const zvName = (zv.company_name || zv.contact_name || '').trim();
        const match = existingVendorsList.find(
          (v: any) =>
            v.zoho_contact_id === zv.contact_id ||
            v.name.toLowerCase().trim() === zvName.toLowerCase()
        );

        if (match) {
          return {
            id: match.id,
            name: match.name,
            contact_person: match.contact_person || (zv.contact_name !== zvName ? zv.contact_name : null),
            email: match.email || zv.email || null,
            phone: match.phone || zv.phone || null,
            bank_name: match.bank_name || zv.bank_name || null,
            account_no: match.account_no || zv.bank_account_number || null,
            swift_code: match.swift_code || zv.swift_code || null,
            bank_type: match.bank_type || 'BANK_MUSCAT',
            bank_account: match.bank_account || (zv.bank_name && zv.bank_account_number ? `${zv.bank_name} - ${zv.bank_account_number}` : null),
            zoho_contact_id: zv.contact_id,
            outstanding_payable_amount: zv.outstanding_payable_amount,
            unused_credits_payable_amount: zv.unused_credits_payable_amount,
            zoho_last_synced_at: now,
            company_id: match.company_id || targetCompanyId,
            created_at: match.created_at || now
          };
        } else {
          return {
            id: crypto.randomUUID(),
            name: zvName,
            contact_person: zv.contact_name !== zvName ? zv.contact_name : null,
            email: zv.email || null,
            phone: zv.phone || null,
            bank_name: zv.bank_name || null,
            account_no: zv.bank_account_number || null,
            swift_code: zv.swift_code || null,
            bank_type: 'BANK_MUSCAT',
            bank_account: zv.bank_name && zv.bank_account_number ? `${zv.bank_name} - ${zv.bank_account_number}` : null,
            zoho_contact_id: zv.contact_id,
            outstanding_payable_amount: zv.outstanding_payable_amount,
            unused_credits_payable_amount: zv.unused_credits_payable_amount,
            zoho_last_synced_at: now,
            company_id: targetCompanyId,
            created_at: now
          };
        }
      }).filter(v => Boolean(v.name));

      // Deduplicate vendors by ID to avoid Postgres ON CONFLICT batch errors
      const vendorsById = new Map<string, any>();
      vendorsToUpsert.forEach((v) => {
        vendorsById.set(v.id, v);
      });
      vendorsToUpsert = Array.from(vendorsById.values());

      // Batch Upsert Vendors in chunks of 100
      for (let i = 0; i < vendorsToUpsert.length; i += 100) {
        const chunk = vendorsToUpsert.slice(i, i + 100).map(v => ({
          id: v.id,
          name: v.name,
          contact_person: v.contact_person || null,
          email: v.email || null,
          phone: v.phone || null,
          bank_name: v.bank_name || null,
          account_no: v.account_no || null,
          swift_code: v.swift_code || null,
          bank_type: v.bank_type || 'BANK_MUSCAT',
          bank_account: v.bank_account || null,
          zoho_contact_id: v.zoho_contact_id || null,
          outstanding_payable_amount: v.outstanding_payable_amount || 0,
          unused_credits_payable_amount: v.unused_credits_payable_amount || 0,
          zoho_last_synced_at: v.zoho_last_synced_at || now,
          company_id: v.company_id || null,
          created_at: v.created_at || now
        }));
        const { error: upsertErr } = await supabase.from('vendors').upsert(chunk, { onConflict: 'id' });
        if (upsertErr) {
          console.error('Vendor batch upsert error:', upsertErr);
        }
      }
      updatedVendorsCount = vendorsToUpsert.length;

      // 5. Fetch existing Payables for matching (paginated to avoid 1000-row limit)
      const existingPayablesList: any[] = [];
      let pFrom = 0;
      const pPageSize = 1000;
      while (true) {
        let payablesQuery = supabase.from('payables').select('*').range(pFrom, pFrom + pPageSize - 1);
        if (targetCompanyId) {
          payablesQuery = payablesQuery.or(`company_id.eq.${targetCompanyId},company_id.is.null`);
        }
        const { data: pPage, error: pFetchError } = await payablesQuery;
        if (pFetchError) {
          throw new Error(`Failed to fetch payables from Supabase: ${pFetchError.message}`);
        }
        if (!pPage || pPage.length === 0) break;
        existingPayablesList.push(...pPage);
        if (pPage.length < pPageSize) break;
        pFrom += pPageSize;
      }

      // Map unpaid Zoho bills by bill_id
      const unpaidZohoBillsMap = new Map<string, typeof zohoBills[0]>();
      zohoBills.forEach(b => {
        if (b.bill_id) unpaidZohoBillsMap.set(b.bill_id, b);
      });

      // A. Upsert currently unpaid or partially paid bills
      const activeZohoPayables = zohoBills
        .filter((bill) => bill.bill_id && bill.balance > 0)
        .map((bill) => {
          const dueDateStr = bill.due_date || bill.date || format(new Date(), 'yyyy-MM-dd');
          const monthYear = dueDateStr.substring(0, 7);
          
          // Match by reference_no (bill_number) + vendor_name OR notes containing bill_id
          const match = existingPayablesList.find((p: any) => 
            (p.zoho_bill_id && p.zoho_bill_id === bill.bill_id) ||
            (p.notes && p.notes.includes(`[ZOHO_BILL:${bill.bill_id}]`)) ||
            (p.reference_no && p.reference_no.trim() === bill.bill_number.trim() && p.vendor_name?.toLowerCase().trim() === bill.vendor_name.toLowerCase().trim())
          );

          const currencyNote = bill.currency_code !== 'OMR' ? `(Converted from ${bill.currency_code} ${bill.raw_total} @ rate ${bill.exchange_rate}) ` : '';
          const notesTag = `[ZOHO_BILL:${bill.bill_id}] ${currencyNote}${bill.notes || `Imported from Zoho Books Bill #${bill.bill_number}`}`;
          const isOverdue = new Date(dueDateStr) < new Date();
          const isPartial = bill.balance < bill.total && bill.balance > 0;
          const status = isPartial ? 'partial' : (isOverdue ? 'overdue' : 'pending');
          const paidAmount = bill.total > bill.balance ? Number((bill.total - bill.balance).toFixed(3)) : 0;

          const item: any = {
            id: match ? match.id : crypto.randomUUID(),
            company_id: match?.company_id || targetCompanyId,
            title: `Bill #${bill.bill_number} - ${bill.vendor_name}`,
            category_id: match?.category_id || 'cat-1', // Vendor Payment
            vendor_name: bill.vendor_name,
            amount: bill.total || bill.balance,
            currency: 'OMR',
            due_date: dueDateStr,
            month_year: monthYear,
            status: status,
            paid_amount: paidAmount,
            recurrence: 'once',
            reference_no: bill.bill_number,
            zoho_bill_id: bill.bill_id,
            zoho_bill_number: bill.bill_number,
            zoho_contact_id: bill.vendor_id || match?.zoho_contact_id || null,
            notes: notesTag,
            created_at: match?.created_at || now,
            updated_at: now
          };

          return item;
        });

      // Deduplicate active Zoho payables by ID
      const activePayablesById = new Map<string, any>();
      activeZohoPayables.forEach((p: any) => {
        activePayablesById.set(p.id, p);
      });
      const dedupedActiveZohoPayables = Array.from(activePayablesById.values());

      // Track Zoho vendors with 0 outstanding balance by contact_id, contact_name, company_name, and linked local vendor name
      const zeroBalanceZohoContactIds = new Set<string>();
      const zeroBalanceZohoVendors = new Set<string>();
      zohoVendors.forEach(v => {
        if (Number(v.outstanding_payable_amount || 0) <= 0) {
          if (v.contact_id) zeroBalanceZohoContactIds.add(String(v.contact_id));
          if (v.contact_name) zeroBalanceZohoVendors.add(v.contact_name.trim().toLowerCase());
          if (v.company_name) zeroBalanceZohoVendors.add(v.company_name.trim().toLowerCase());
        }
      });

      // Include local vendor names that are linked to zero-balance Zoho contacts
      vendorsToUpsert.forEach((v: any) => {
        if (Number(v.outstanding_payable_amount || 0) <= 0) {
          if (v.name) zeroBalanceZohoVendors.add(v.name.trim().toLowerCase());
          if (v.zoho_contact_id) zeroBalanceZohoContactIds.add(String(v.zoho_contact_id));
        }
      });
      existingVendorsList.forEach((v: any) => {
        if (v.zoho_contact_id && zeroBalanceZohoContactIds.has(String(v.zoho_contact_id)) && v.name) {
          zeroBalanceZohoVendors.add(v.name.trim().toLowerCase());
        }
      });

      // B. Identify any payables that are settled in Zoho:
      // 1) Previously imported Zoho payables not in unpaid bills
      // 2) Any pending/overdue/partial payables for vendors confirmed by Zoho to have 0 outstanding balance
      const settledZohoPayables = existingPayablesList
        .filter((p: any) => {
          if (p.status === 'paid' || p.status === 'cancelled') return false;
          if (activePayablesById.has(p.id)) return false;

          const zohoMatch = p.notes?.match(/\[ZOHO_BILL:([a-zA-Z0-9_-]+)\]/);
          const zohoBillId = p.zoho_bill_id || (zohoMatch ? zohoMatch[1] : null);
          if (zohoBillId && !unpaidZohoBillsMap.has(zohoBillId)) {
            return true;
          }

          if (p.zoho_contact_id && zeroBalanceZohoContactIds.has(String(p.zoho_contact_id))) {
            return true;
          }

          const vName = (p.vendor_name || '').trim().toLowerCase();
          if (vName && zeroBalanceZohoVendors.has(vName)) {
            return true;
          }

          return false;
        })
        .map((p: any) => ({
          ...p,
          status: 'paid',
          paid_amount: Number(p.amount) || 0,
          payment_date: p.payment_date || p.due_date || now.substring(0, 10),
          updated_at: now
        }));

      payablesToUpsert = [...dedupedActiveZohoPayables, ...settledZohoPayables];

      // Batch Upsert Payables in chunks of 100
      for (let i = 0; i < payablesToUpsert.length; i += 100) {
        const chunk = payablesToUpsert.slice(i, i + 100);
        const { error: pUpsertErr } = await supabase.from('payables').upsert(chunk, { onConflict: 'id' });
        if (pUpsertErr) {
          console.error('Payables batch upsert error:', pUpsertErr);
        }
      }
      syncedBillsCount = payablesToUpsert.length;
    }

    return NextResponse.json({
      success: true,
      data: {
        organizationId: targetOrgId,
        companyId: targetCompanyId,
        totalZohoVendors: zohoVendors.length,
        totalZohoBills: zohoBills.length,
        updatedVendorsCount,
        createdVendorsCount,
        syncedBillsCount,
        syncedAt: now,
        vendors: vendorsToUpsert,
        payables: payablesToUpsert
      }
    });
  } catch (error: any) {
    console.error('Zoho sync error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'An error occurred while syncing with Zoho Books'
      },
      { status: 500 }
    );
  }
}

