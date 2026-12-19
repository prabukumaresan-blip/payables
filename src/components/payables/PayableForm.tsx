'use client';

import React, { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as zod from 'zod';
import { Payable, Category, PDC, LoanSchedule, Vendor, Employee, Landowner } from '@/lib/supabase/mockDb';
import { createPayable, updatePayable, getVendors, createVendor, getEmployees, createEmployee, deleteVendor, getLandowners, createLandowner, deleteLandowner } from '@/lib/supabase/queries';
import { useCompany } from '@/context/CompanyContext';
import { AlertCircle, HelpCircle, Plus, Check, Trash2, Search, Building2 } from 'lucide-react';

const formSchema = zod.object({
  company_id: zod.string().optional(),
  title: zod.string().min(1, 'Title is required'),
  category_id: zod.string().min(1, 'Category is required'),
  vendor_name: zod.string().optional().nullable(),
  amount: zod.preprocess(
    (val) => (val === '' || val === null || val === undefined ? 0 : Number(val)),
    zod.number().min(0.001, 'Amount must be greater than 0 OMR')
  ),
  currency: zod.string().default('OMR'),
  due_date: zod.string().optional().nullable(),
  recurrence: zod.enum(['once', 'monthly', 'quarterly', 'annual']).default('once'),
  reference_no: zod.string().optional().nullable(),
  bank_account: zod.string().optional().nullable(),
  notes: zod.string().optional().nullable(),
  attachment_url: zod.string().optional().nullable(),
  // PDC Fields
  cheque_no: zod.string().optional().nullable(),
  bank_name: zod.string().optional().nullable(),
  cheque_date: zod.string().optional().nullable(),
  pdc_status: zod.enum(['pending', 'presented', 'cleared', 'bounced']).default('pending').optional(),
  // Loan Fields
  installment_no: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  principal: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  interest: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  balance_after: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  // Rent Fields
  rent_start_month: zod.string().optional().nullable(),
  rent_repeat_sequence: zod.enum(['monthly', 'weekly', 'quarterly']).optional(),
  rent_due_day: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  // PDC Generator Fields
  pdc_start_date: zod.string().optional().nullable(),
  pdc_no_of_cheques: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
  pdc_reminder_days: zod.preprocess((val) => (val === '' || val === null || val === undefined ? undefined : Number(val)), zod.number().optional()),
});

type FormValues = zod.infer<typeof formSchema>;

interface PayableFormProps {
  categories: Category[];
  payable?: Payable | null; // Pass if editing
  defaultVendorName?: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function PayableForm({ categories, payable, defaultVendorName, onSuccess, onCancel }: PayableFormProps) {
  const isEdit = !!payable;
  const { companies, selectedCompanyId } = useCompany();

  const activeCompanyDefault = payable?.company_id 
    || (selectedCompanyId && selectedCompanyId !== 'ALL' ? selectedCompanyId : (companies[0]?.id || 'comp-1'));

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting }
  } = useForm<any>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      company_id: activeCompanyDefault,
      title: '',
      category_id: categories[0]?.id || 'cat-1',
      vendor_name: payable?.vendor_name || defaultVendorName || '',
      amount: '',
      currency: 'OMR',
      due_date: new Date().toISOString().split('T')[0],
      recurrence: 'once',
      reference_no: '',
      bank_account: '',
      notes: '',
      attachment_url: '',
      cheque_no: '',
      bank_name: '',
      cheque_date: new Date().toISOString().split('T')[0],
      pdc_status: 'pending',
      installment_no: 1,
      principal: 0,
      interest: 0,
      balance_after: 0,
      rent_start_month: new Date().toISOString().split('T')[0].substring(0, 7),
      rent_repeat_sequence: 'monthly',
      rent_due_day: 5,
      pdc_start_date: new Date().toISOString().split('T')[0],
      pdc_no_of_cheques: 1,
      pdc_reminder_days: 3,
    }
  });

  // Watch category selection
  const selectedCategoryId = useWatch({ control, name: 'category_id' });
  const selectedCategory = categories.find(c => c.id === selectedCategoryId);
  const selectedRecurrence = useWatch({ control, name: 'recurrence' });

  // Vendors state
  const [vendors, setVendors] = React.useState<Vendor[]>([]);
  const [showAddVendor, setShowAddVendor] = React.useState(false);
  const [newVendorName, setNewVendorName] = React.useState('');
  const [newVendorBankName, setNewVendorBankName] = React.useState('');
  const [newVendorAccountNo, setNewVendorAccountNo] = React.useState('');
  const [newVendorEmail, setNewVendorEmail] = React.useState('');
  const [newVendorSwiftCode, setNewVendorSwiftCode] = React.useState('');
  const [newVendorBankType, setNewVendorBankType] = React.useState<'BANK_MUSCAT' | 'OTHER_BANK'>('BANK_MUSCAT');

  // Watch selected vendor
  const selectedVendorName = useWatch({ control, name: 'vendor_name' });

  // Searchable combobox states
  const [vendorSearch, setVendorSearch] = React.useState('');
  const [isVendorDropdownOpen, setIsVendorDropdownOpen] = React.useState(false);
  const vendorDropdownRef = React.useRef<HTMLDivElement>(null);

  // Landowners state
  const [landowners, setLandowners] = React.useState<Landowner[]>([]);
  const [showAddLandowner, setShowAddLandowner] = React.useState(false);
  const [newLandownerName, setNewLandownerName] = React.useState('');
  const [newLandownerBankName, setNewLandownerBankName] = React.useState('');
  const [newLandownerAccountNo, setNewLandownerAccountNo] = React.useState('');
  const [newLandownerEmail, setNewLandownerEmail] = React.useState('');
  const [newLandownerSwiftCode, setNewLandownerSwiftCode] = React.useState('');
  const [newLandownerBankType, setNewLandownerBankType] = React.useState<'BANK_MUSCAT' | 'OTHER_BANK'>('BANK_MUSCAT');
  const [landownerSearch, setLandownerSearch] = React.useState('');
  const [isLandownerDropdownOpen, setIsLandownerDropdownOpen] = React.useState(false);
  const landownerDropdownRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (vendorDropdownRef.current && !vendorDropdownRef.current.contains(event.target as Node)) {
        setIsVendorDropdownOpen(false);
      }
      if (landownerDropdownRef.current && !landownerDropdownRef.current.contains(event.target as Node)) {
        setIsLandownerDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Employees state
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [showAddEmployee, setShowAddEmployee] = React.useState(false);
  const [newEmployeeName, setNewEmployeeName] = React.useState('');
  const [newEmployeeDept, setNewEmployeeDept] = React.useState('');
  const [newEmployeeEmail, setNewEmployeeEmail] = React.useState('');

  // Fetch vendors on mount
  useEffect(() => {
    async function loadVendors() {
      const list = await getVendors();
      setVendors(list);
    }
    loadVendors();
  }, []);

  // Fetch employees on mount
  useEffect(() => {
    async function loadEmployees() {
      const list = await getEmployees();
      setEmployees(list);
    }
    loadEmployees();
  }, []);

  // Fetch landowners on mount
  useEffect(() => {
    async function loadLandowners() {
      const list = await getLandowners();
      setLandowners(list);
    }
    loadLandowners();
  }, []);

  // Auto-populate bank account when vendor/employee/landowner changes
  useEffect(() => {
    if (selectedVendorName) {
      if (selectedCategory?.name === 'Petty Cash') {
        const found = employees.find(e => e.name === selectedVendorName);
        if (found) {
          setValue('bank_account', found.bank_account || found.account_no || '');
        }
      } else if (selectedCategory?.name === 'Rent') {
        const found = landowners.find(l => l.name === selectedVendorName);
        if (found) {
          setValue('bank_account', found.bank_account || found.account_no || '');
        }
      } else {
        const found = vendors.find(v => v.name === selectedVendorName);
        if (found) {
          setValue('bank_account', found.bank_account || found.account_no || '');
        }
      }
    }
  }, [selectedVendorName, selectedCategory, vendors, employees, landowners, setValue]);

  // If editing, populate form defaults
  useEffect(() => {
    if (payable) {
      setValue('company_id', payable.company_id || companies[0]?.id || 'comp-1');
      setValue('title', payable.title);
      setValue('category_id', payable.category_id);
      setValue('vendor_name', payable.vendor_name || '');
      setValue('amount', payable.amount);
      setValue('currency', payable.currency);
      setValue('due_date', payable.due_date);
      setValue('recurrence', payable.recurrence);
      setValue('reference_no', payable.reference_no || '');
      setValue('bank_account', payable.bank_account || '');
      setValue('notes', payable.notes || '');
      setValue('attachment_url', payable.attachment_url || '');

      if (payable.pdc) {
        setValue('cheque_no', payable.pdc.cheque_no);
        setValue('bank_name', payable.pdc.bank_name || '');
        setValue('cheque_date', payable.pdc.cheque_date);
        setValue('pdc_status', payable.pdc.status);
      }
      if (payable.loan) {
        setValue('installment_no', payable.loan.installment_no);
        setValue('principal', payable.loan.principal);
        setValue('interest', payable.loan.interest);
        setValue('balance_after', payable.loan.balance_after);
      }
      if (payable.rent_start_month) {
        setValue('rent_start_month', payable.rent_start_month);
        setValue('rent_repeat_sequence', payable.rent_repeat_sequence || 'monthly');
        setValue('rent_due_day', payable.rent_due_day || 5);
      }
    } else if (defaultVendorName) {
      setValue('vendor_name', defaultVendorName);
    }
  }, [payable, defaultVendorName, setValue, companies]);

  const [formError, setFormError] = React.useState<string | null>(null);

  // Auto-set category_id if initial value was empty or categories just loaded
  useEffect(() => {
    if (!payable && categories.length > 0) {
      const currentCat = control._formValues?.category_id;
      if (!currentCat || !categories.some(c => c.id === currentCat)) {
        setValue('category_id', categories[0].id);
      }
    }
  }, [categories, payable, setValue, control]);

  const onSubmit = async (values: any) => {
    setFormError(null);
    try {
      const finalPayableData: any = {
        company_id: values.company_id || companies[0]?.id || 'comp-1',
        title: values.title?.trim(),
        category_id: values.category_id || categories[0]?.id || 'cat-1',
        vendor_name: values.vendor_name ? values.vendor_name.trim() : null,
        amount: Number(values.amount) || 0,
        currency: values.currency || 'OMR',
        reference_no: values.reference_no ? values.reference_no.trim() : null,
        bank_account: values.bank_account ? values.bank_account.trim() : null,
        notes: values.notes ? values.notes.trim() : null,
        attachment_url: values.attachment_url ? values.attachment_url.trim() : null,
        status: isEdit && payable ? payable.status : 'pending',
      };

      if (!finalPayableData.title) {
        setFormError('Title is required');
        return;
      }

      if (!finalPayableData.amount || finalPayableData.amount <= 0) {
        setFormError('Amount must be greater than 0 OMR');
        return;
      }

      if (selectedCategory?.name === 'Rent') {
        const startMonth = values.rent_start_month || new Date().toISOString().split('T')[0].substring(0, 7);
        const dueDay = values.rent_due_day || 5;
        
        finalPayableData.rent_start_month = startMonth;
        finalPayableData.rent_repeat_sequence = values.rent_repeat_sequence || 'monthly';
        finalPayableData.rent_due_day = dueDay;
        finalPayableData.pdc_no_of_cheques = values.pdc_no_of_cheques || 1;
        
        // Populate base due_date for compatibility
        finalPayableData.due_date = `${startMonth}-${String(dueDay).padStart(2, '0')}`;
        finalPayableData.month_year = startMonth;
        finalPayableData.recurrence = 'once'; // Handled by rent generator
      } else if (selectedCategory?.name === 'PDC') {
        const startDate = values.pdc_start_date || new Date().toISOString().split('T')[0];
        finalPayableData.pdc_start_date = startDate;
        finalPayableData.pdc_no_of_cheques = values.pdc_no_of_cheques || 1;
        
        finalPayableData.due_date = startDate;
        finalPayableData.month_year = startDate.substring(0, 7);
        finalPayableData.recurrence = 'once'; // Handled by custom sequence generator
        
        finalPayableData.pdc = {
          cheque_no: values.cheque_no || '',
          bank_name: values.bank_name || null,
          cheque_date: startDate,
          status: values.pdc_status || 'pending',
          reminder_days: values.pdc_reminder_days || 3
        };
      } else {
        finalPayableData.due_date = values.due_date || new Date().toISOString().split('T')[0];
        finalPayableData.month_year = finalPayableData.due_date.substring(0, 7);
        finalPayableData.recurrence = values.recurrence || 'once';
      }

      // Handle Loan category fields
      if (selectedCategory?.name === 'Loan') {
        finalPayableData.loan = {
          installment_no: values.installment_no || 1,
          principal: values.principal || 0,
          interest: values.interest || 0,
          balance_after: values.balance_after || 0,
        };
      }

      if (isEdit && payable) {
        await updatePayable(payable.id, finalPayableData);
      } else {
        await createPayable(finalPayableData);
      }

      onSuccess();
    } catch (e: any) {
      console.error('Error submitting form:', e);
      setFormError(e?.message || 'Failed to save payable. Please check your inputs.');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit, (errs) => {
      console.warn('Form validation failed:', errs);
      if (errs.amount) {
        setFormError('Please enter a valid amount greater than 0 OMR');
      } else if (errs.title) {
        setFormError('Please enter a title for the payable');
      } else if (errs.category_id) {
        setFormError('Please select a category');
      } else {
        setFormError('Please fill in all required fields');
      }
    })} className="space-y-5 text-slate-700">
      {/* Global Form Error Message */}
      {formError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{formError}</span>
        </div>
      )}

      {/* Company Selection */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5 text-indigo-600" />
          Entity / Company <span className="text-rose-500">*</span>
        </label>
        <select
          {...register('company_id')}
          className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
        >
          {companies.map((comp) => {
            const defAcc = comp.bank_accounts?.find(a => a.is_default) || comp.bank_accounts?.[0];
            return (
              <option key={comp.id} value={comp.id}>
                {comp.name} {defAcc ? `• ${defAcc.bank_name} (${defAcc.account_number})` : ''}
              </option>
            );
          })}
        </select>
      </div>

      {/* Title */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Title <span className="text-rose-500">*</span>
        </label>
        <input
          {...register('title')}
          placeholder="e.g. Office Rent, IT Consultancy"
          className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
        />
        {errors.title && (
          <p className="text-xs text-rose-500 flex items-center gap-1 mt-1">
            <AlertCircle className="h-3 w-3" /> {String(errors.title.message || '')}
          </p>
        )}
      </div>

      {/* Row: Category & Amount */}
      <div className="grid grid-cols-2 gap-4">
        {/* Category */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Category <span className="text-rose-500">*</span>
          </label>
          <select
            {...register('category_id')}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-800 outline-none focus:border-indigo-500"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Amount */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Amount (OMR) <span className="text-rose-500">*</span>
          </label>
          <input
            type="number"
            step="0.001"
            {...register('amount')}
            placeholder="0.000"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500 font-numeric"
          />
          {errors.amount && (
            <p className="text-xs text-rose-500 flex items-center gap-1 mt-1">
              <AlertCircle className="h-3 w-3" /> {String(errors.amount.message || '')}
            </p>
          )}
        </div>
      </div>

      {/* Row: Vendor Name & Due Date (Conditioned for non-Rent) */}
      <div className={showAddVendor || showAddEmployee || showAddLandowner ? "grid grid-cols-1 gap-4" : "grid grid-cols-2 gap-4"}>
        {/* Vendor / Employee */}
        <div className="space-y-1.5 relative">
          <div className="flex justify-between items-center">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {selectedCategory?.name === 'Petty Cash' ? 'Employee Name' : selectedCategory?.name === 'Rent' ? 'Landowner Name' : selectedCategory?.name === 'Tax' ? 'TAX Name' : selectedCategory?.name === 'Loan' ? 'Loan Name' : 'Vendor / Payee'}
            </label>
            {selectedCategory?.name === 'Petty Cash' ? (
              <button
                type="button"
                onClick={() => setShowAddEmployee(!showAddEmployee)}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" />
                {showAddEmployee ? 'Select Existing' : 'New Employee'}
              </button>
            ) : selectedCategory?.name === 'Rent' ? (
              <button
                type="button"
                onClick={() => setShowAddLandowner(!showAddLandowner)}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" />
                {showAddLandowner ? 'Select Existing' : 'New Landowner'}
              </button>
            ) : (selectedCategory?.name === 'Tax' || selectedCategory?.name === 'Loan') ? null : (
              <button
                type="button"
                onClick={() => setShowAddVendor(!showAddVendor)}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" />
                {showAddVendor ? 'Select Existing' : 'New Vendor'}
              </button>
            )}
          </div>
          
          {selectedCategory?.name === 'Petty Cash' ? (
            showAddEmployee ? (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-3 space-y-3">
                <div className="space-y-1">
                  <input
                    type="text"
                    placeholder="New Employee Name *"
                    value={newEmployeeName}
                    onChange={(e) => setNewEmployeeName(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Department"
                    value={newEmployeeDept}
                    onChange={(e) => setNewEmployeeDept(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="email"
                    placeholder="Email Address"
                    value={newEmployeeEmail}
                    onChange={(e) => setNewEmployeeEmail(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newEmployeeName.trim()) return;
                    try {
                      const created = await createEmployee({
                        name: newEmployeeName.trim(),
                        department: newEmployeeDept.trim() || null,
                        email: newEmployeeEmail.trim() || null
                      });
                      setEmployees(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
                      setValue('vendor_name', created.name);
                      setShowAddEmployee(false);
                      setNewEmployeeName('');
                      setNewEmployeeDept('');
                      setNewEmployeeEmail('');
                    } catch (err) {
                      console.error('Error creating employee:', err);
                    }
                  }}
                  className="w-full rounded bg-indigo-600 py-1.5 px-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-indigo-500 flex items-center justify-center gap-1"
                >
                  <Check className="h-3 w-3" /> Save & Select Employee
                </button>
              </div>
            ) : (
              <select
                {...register('vendor_name')}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-855 outline-none focus:border-indigo-500"
              >
                <option value="">Select Employee</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.name}>
                    {emp.name} {emp.department ? `(${emp.department})` : ''}
                  </option>
                ))}
              </select>
            )
          ) : selectedCategory?.name === 'Rent' ? (
            showAddLandowner ? (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Landowner Name *"
                    value={newLandownerName}
                    onChange={(e) => setNewLandownerName(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="email"
                    placeholder="Email Address"
                    value={newLandownerEmail}
                    onChange={(e) => setNewLandownerEmail(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Bank Name"
                    value={newLandownerBankName}
                    onChange={(e) => setNewLandownerBankName(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="text"
                    placeholder="Account No"
                    value={newLandownerAccountNo}
                    onChange={(e) => setNewLandownerAccountNo(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                  <select
                    value={newLandownerBankType}
                    onChange={(e) => setNewLandownerBankType(e.target.value as 'BANK_MUSCAT' | 'OTHER_BANK')}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  >
                    <option value="BANK_MUSCAT">BANK MUSCAT</option>
                    <option value="OTHER_BANK">OTHER BANK</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="SWIFT Code"
                    value={newLandownerSwiftCode}
                    onChange={(e) => setNewLandownerSwiftCode(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newLandownerName.trim()) return;
                    try {
                      const bName = newLandownerBankName.trim();
                      const accNo = newLandownerAccountNo.trim();
                      const swiftCode = newLandownerSwiftCode.trim();
                      let combinedBankAcc = null;
                      if (bName && accNo) {
                        combinedBankAcc = `${bName} - ${accNo}`;
                      } else {
                        combinedBankAcc = bName || accNo || null;
                      }

                      const created = await createLandowner({
                        name: newLandownerName.trim(),
                        bank_name: bName || null,
                        account_no: accNo || null,
                        swift_code: swiftCode || null,
                        bank_type: newLandownerBankType,
                        bank_account: combinedBankAcc,
                        email: newLandownerEmail.trim() || null
                      });
                      setLandowners(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
                      setValue('vendor_name', created.name);
                      if (created.bank_account) {
                        setValue('bank_account', created.bank_account);
                      }
                      setShowAddLandowner(false);
                      setNewLandownerName('');
                      setNewLandownerBankName('');
                      setNewLandownerAccountNo('');
                      setNewLandownerEmail('');
                      setNewLandownerSwiftCode('');
                      setNewLandownerBankType('BANK_MUSCAT');
                    } catch (err) {
                      console.error('Error creating landowner:', err);
                    }
                  }}
                  className="w-full rounded bg-indigo-600 py-1.5 px-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-indigo-500 flex items-center justify-center gap-1"
                >
                  <Check className="h-3 w-3" /> Save & Select Landowner
                </button>
              </div>
            ) : (
              <div className="relative" ref={landownerDropdownRef}>
                <div 
                  onClick={() => setIsLandownerDropdownOpen(!isLandownerDropdownOpen)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500 cursor-pointer flex justify-between items-center"
                >
                  <span className={selectedVendorName ? "text-slate-850 font-medium" : "text-slate-400"}>
                    {selectedVendorName || "Select Landowner"}
                  </span>
                  <span className="text-slate-400 text-xs">▼</span>
                </div>
                
                {isLandownerDropdownOpen && (
                  <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl space-y-2 max-h-[260px] flex flex-col" onClick={(e) => e.stopPropagation()}>
                    <div className="relative shrink-0">
                      <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search landowner..."
                        value={landownerSearch}
                        onChange={(e) => setLandownerSearch(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-50 min-h-[50px]">
                      {landowners.filter(l => l.name.toLowerCase().includes(landownerSearch.toLowerCase())).length === 0 ? (
                        <div className="py-4 text-center text-xs text-slate-400">No landowners found</div>
                      ) : (
                        landowners
                          .filter(l => l.name.toLowerCase().includes(landownerSearch.toLowerCase()))
                          .map((l) => (
                            <div 
                              key={l.id}
                              onClick={() => {
                                setValue('vendor_name', l.name);
                                setIsLandownerDropdownOpen(false);
                                setLandownerSearch('');
                              }}
                              className="flex items-center justify-between py-2 px-2.5 text-xs text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                            >
                              <span className="font-semibold">{l.name}</span>
                              <button
                                type="button"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (confirm(`Are you sure you want to delete landowner "${l.name}"?`)) {
                                    try {
                                      await deleteLandowner(l.id);
                                      const list = await getLandowners();
                                      setLandowners(list);
                                      if (selectedVendorName === l.name) {
                                        setValue('vendor_name', '');
                                      }
                                    } catch (err) {
                                      console.error('Error deleting landowner:', err);
                                    }
                                  }
                                }}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 transition-colors"
                                title="Delete Landowner"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                )}
                <input type="hidden" {...register('vendor_name')} />
              </div>
            )
          ) : (selectedCategory?.name === 'Tax' || selectedCategory?.name === 'Loan') ? (
            <input
              type="text"
              {...register('vendor_name')}
              placeholder={selectedCategory?.name === 'Tax' ? "e.g. VAT, Corporate Tax" : "e.g. Car Loan, Business Loan"}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
            />
          ) : showAddVendor ? (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-3 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="New Vendor Name *"
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
                <input
                  type="email"
                  placeholder="Email Address"
                  value={newVendorEmail}
                  onChange={(e) => setNewVendorEmail(e.target.value)}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
                <select
                  value={newVendorBankType}
                  onChange={(e) => setNewVendorBankType(e.target.value as 'BANK_MUSCAT' | 'OTHER_BANK')}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                >
                  <option value="BANK_MUSCAT">BANK MUSCAT</option>
                  <option value="OTHER_BANK">OTHER BANK</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Bank Name"
                  value={newVendorBankName}
                  onChange={(e) => setNewVendorBankName(e.target.value)}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  placeholder="Account No / Details"
                  value={newVendorAccountNo}
                  onChange={(e) => setNewVendorAccountNo(e.target.value)}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  placeholder="SWIFT Code"
                  value={newVendorSwiftCode}
                  onChange={(e) => setNewVendorSwiftCode(e.target.value)}
                  className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!newVendorName.trim()) return;
                  try {
                    const bName = newVendorBankName.trim();
                    const accNo = newVendorAccountNo.trim();
                    const swiftCode = newVendorSwiftCode.trim();
                    let combinedBankAcc = null;
                    if (bName && accNo) {
                      combinedBankAcc = `${bName} - ${accNo}`;
                    } else {
                      combinedBankAcc = bName || accNo || null;
                    }

                    const created = await createVendor({
                      name: newVendorName.trim(),
                      bank_name: bName || null,
                      account_no: accNo || null,
                      swift_code: swiftCode || null,
                      bank_type: newVendorBankType,
                      bank_account: combinedBankAcc,
                      email: newVendorEmail.trim() || null
                    });
                    setVendors(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
                    setValue('vendor_name', created.name);
                    if (created.bank_account) {
                      setValue('bank_account', created.bank_account);
                    }
                    setShowAddVendor(false);
                    setNewVendorName('');
                    setNewVendorBankName('');
                    setNewVendorAccountNo('');
                    setNewVendorEmail('');
                    setNewVendorSwiftCode('');
                    setNewVendorBankType('BANK_MUSCAT');
                  } catch (err) {
                    console.error('Error creating vendor:', err);
                  }
                }}
                className="w-full rounded bg-indigo-600 py-1.5 px-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-indigo-500 flex items-center justify-center gap-1"
              >
                <Check className="h-3 w-3" /> Save & Select Vendor
              </button>
            </div>
          ) : (
            <div className="relative" ref={vendorDropdownRef}>
              <div 
                onClick={() => setIsVendorDropdownOpen(!isVendorDropdownOpen)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500 cursor-pointer flex justify-between items-center"
              >
                <span className={selectedVendorName ? "text-slate-850 font-medium" : "text-slate-400"}>
                  {selectedVendorName || "Select Vendor"}
                </span>
                <span className="text-slate-400 text-xs">▼</span>
              </div>
              
              {isVendorDropdownOpen && (
                <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl space-y-2 max-h-[260px] flex flex-col">
                  {/* Search input inside dropdown */}
                  <div className="relative shrink-0">
                    <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search vendor..."
                      value={vendorSearch}
                      onChange={(e) => setVendorSearch(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500"
                      onClick={(e) => e.stopPropagation()}
                    />
                  </div>
                  
                  {/* Vendor list */}
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-50 min-h-[50px]">
                    {vendors.filter(v => v.name.toLowerCase().includes(vendorSearch.toLowerCase())).length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400">No vendors found</div>
                    ) : (
                      Array.from(
                        vendors
                          .filter(v => v.name.toLowerCase().includes(vendorSearch.toLowerCase()))
                          .reduce((map, v) => {
                            const key = v.name.trim().toLowerCase();
                            const existing = map.get(key);
                            if (!existing || (selectedCompanyId && v.company_id === selectedCompanyId)) {
                              map.set(key, v);
                            }
                            return map;
                          }, new Map<string, Vendor>())
                          .values()
                      )
                        .map((v) => (
                          <div 
                            key={v.id}
                            onClick={() => {
                              setValue('vendor_name', v.name);
                              setIsVendorDropdownOpen(false);
                              setVendorSearch('');
                            }}
                            className="flex items-center justify-between py-2 px-2.5 text-xs text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                          >
                            <span className="font-semibold">{v.name}</span>
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (confirm(`Are you sure you want to delete vendor "${v.name}"?`)) {
                                  try {
                                    await deleteVendor(v.id);
                                    // Refresh vendors list
                                    const list = await getVendors();
                                    setVendors(list);
                                    // If the deleted vendor was selected, clear it
                                    if (selectedVendorName === v.name) {
                                      setValue('vendor_name', '');
                                    }
                                  } catch (err) {
                                    console.error('Error deleting vendor:', err);
                                  }
                                }
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 transition-colors"
                              title="Delete Vendor"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}
              {/* Keep a hidden input so react-hook-form can register it */}
              <input type="hidden" {...register('vendor_name')} />
            </div>
          )}
        </div>

        {/* Due Date (only if not Rent, PDC, Petty Cash, Tax, or Loan) */}
        {selectedCategory?.name !== 'Rent' && selectedCategory?.name !== 'PDC' && selectedCategory?.name !== 'Petty Cash' && selectedCategory?.name !== 'Tax' && selectedCategory?.name !== 'Loan' ? (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Due Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              {...register('due_date')}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
            />
            {errors.due_date && (
              <p className="text-xs text-rose-500 flex items-center gap-1 mt-1">
                <AlertCircle className="h-3 w-3" /> {String(errors.due_date.message || '')}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-1.5" />
        )}
      </div>

      {/* Dynamic Fields for Rent */}
      {selectedCategory?.name === 'Rent' && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-violet-750">
            Rent Schedule Details
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Starting Month & Year <span className="text-rose-500">*</span>
              </label>
              <input
                type="month"
                {...register('rent_start_month')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-violet-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Number of Months (Dues) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                {...register('pdc_no_of_cheques')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-violet-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Due Day of Month
              </label>
              <input
                type="number"
                min={1}
                max={31}
                {...register('rent_due_day')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-violet-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Repeat Sequence
              </label>
              <select
                {...register('rent_repeat_sequence')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-violet-500"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="quarterly">Quarterly</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Row: Recurrence & Bank Account */}
      <div className={(selectedCategory?.name === 'Rent' || selectedCategory?.name === 'PDC' || selectedCategory?.name === 'Petty Cash' || selectedCategory?.name === 'Tax') ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-4'}>
        {/* Recurrence */}
        {selectedCategory?.name !== 'Rent' && selectedCategory?.name !== 'PDC' && selectedCategory?.name !== 'Petty Cash' && selectedCategory?.name !== 'Tax' && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              Recurrence
              <span title="Select 'Monthly' or others to auto-schedule future occurrences"><HelpCircle className="h-3 w-3 text-slate-400" /></span>
            </label>
            <select
              {...register('recurrence')}
              disabled={isEdit}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-880 outline-none focus:border-indigo-500 disabled:opacity-50"
            >
              <option value="once">Once</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>

            {/* Repeat count if recurrence is enabled */}
            {selectedRecurrence && selectedRecurrence !== 'once' && (
              <div className="space-y-1.5 mt-3">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Number of Occurrences (Repeat Count)
                </label>
                <input
                  type="number"
                  min={1}
                  {...register('pdc_no_of_cheques')}
                  placeholder={selectedRecurrence === 'monthly' ? "e.g. 12 months" : "e.g. 4"}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500 font-numeric"
                />
              </div>
            )}
          </div>
        )}        {/* Bank Account */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Bank Account
          </label>
          <input
            {...register('bank_account')}
            placeholder="e.g. Bank Muscat Main"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Dynamic Fields for PDC */}
      {selectedCategory?.name === 'PDC' && (
        <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-4 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Post-Dated Cheque (PDC) Schedule Details
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Starting Cheque Number <span className="text-rose-500">*</span>
              </label>
              <input
                {...register('cheque_no')}
                placeholder="e.g. CHQ-1001"
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Starting Cheque Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                {...register('pdc_start_date')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Number of Cheques / Dues <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                {...register('pdc_no_of_cheques')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Bank Name
              </label>
              <input
                {...register('bank_name')}
                placeholder="e.g. Sohar International"
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Reminder (Days Before Cheque Date)
                </label>
                <span title="Set how many days before the cheque date you want to be alerted on the dashboard"><HelpCircle className="h-3 w-3 text-slate-400" /></span>
              </div>
              <input
                type="number"
                min={0}
                {...register('pdc_reminder_days')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Cheque Status
              </label>
              <select
                {...register('pdc_status')}
                className="w-full rounded border border-slate-200 bg-white py-1.5 px-2.5 text-xs text-slate-800 outline-none focus:border-orange-500"
              >
                <option value="pending">Pending</option>
                <option value="presented">Presented</option>
                <option value="cleared">Cleared</option>
                <option value="bounced">Bounced</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Row: Reference No & Attachment */}
      <div className={(selectedCategory?.name === 'Petty Cash' || selectedCategory?.name === 'Tax' || selectedCategory?.name === 'Loan') ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-4'}>
        {/* Reference No */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Reference No / Invoice #
          </label>
          <input
            {...register('reference_no')}
            placeholder="e.g. INV-900821"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
          />
        </div>

        {/* Attachment Mock */}
        {selectedCategory?.name !== 'Petty Cash' && selectedCategory?.name !== 'Tax' && selectedCategory?.name !== 'Loan' && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Attachment URL
            </label>
            <input
              {...register('attachment_url')}
              placeholder="e.g. invoice.pdf"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
            />
          </div>
        )}
      </div>

      {/* Notes */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Notes
        </label>
        <textarea
          {...register('notes')}
          rows={3}
          placeholder="Additional comments or descriptions..."
          className="w-full rounded-lg border border-slate-200 bg-white py-2 px-3 text-sm text-slate-850 outline-none focus:border-indigo-500"
        />
      </div>

      {/* Buttons */}
      <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-500 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-indigo-600 px-5 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-indigo-500"
        >
          {isSubmitting ? 'Saving...' : 'Save Payable'}
        </button>
      </div>
    </form>
  );
}
