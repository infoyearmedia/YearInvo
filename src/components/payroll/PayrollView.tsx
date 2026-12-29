import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { saveUserCloudCollection } from '../../services/cloudSyncService';
import {
  Employee,
  SalaryType,
  EmployeeStatus,
  PayrollPayment,
  SalaryAdjustment,
  Expense,
} from '../../types';
import {
  DollarSign,
  Users,
  UserPlus,
  Calendar,
  CreditCard,
  Plus,
  FileText,
  Clock,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Filter,
  Search,
  Printer,
  Trash2,
  Edit2,
  Receipt,
  X,
  ChevronRight,
  Calculator,
  Percent,
  Briefcase,
  Layers,
  ArrowUpRight,
} from 'lucide-react';

/**
 * Advance settlement model (fields stored on the adjustment/payment objects
 * themselves; AppContext persists whole collections, so extra fields ride
 * along without a schema change):
 *
 * - Recording an advance expenses the cash ONCE, at advance time.
 * - A salary payment expenses only the net cash paid out then
 *   (gross salary - advance deducted), so advance + net cash = gross
 *   salary cost exactly once. No double count.
 * - Each advance tracks how much of it has been settled against salary
 *   payments (`settlements`), scoped by period: an advance is only
 *   eligible to settle against its own period or a later one, and the
 *   settled part is never deducted again in a following month.
 * - Legacy advances (recorded before settlement tracking) have no
 *   `settlements`; advance deductions already taken in past payments are
 *   inferred as a pool and allocated FIFO so they are not re-deducted.
 */
interface AdvanceSettlement {
  paymentId: string;
  period: string;
  amount: number;
}

type SalaryAdjustmentExt = SalaryAdjustment & {
  settledAmount?: number;
  settlements?: AdvanceSettlement[];
  expenseRecorded?: boolean;
};

type PayrollPaymentExt = PayrollPayment & {
  /** base + bonus + overtime - deduction, before advance deduction. */
  grossSalary?: number;
  advanceAdjustmentIds?: string[];
};

const adjustmentPeriod = (adj: SalaryAdjustment): string =>
  adj.period || (adj.date || '').slice(0, 7);

const markedSettled = (adj: SalaryAdjustmentExt): number =>
  Math.max(
    Number(adj.settledAmount) || 0,
    (adj.settlements || []).reduce((sum, x) => sum + (Number(x.amount) || 0), 0)
  );

/** Effective settled amount per advance id, including legacy inference. */
export function effectiveSettledById(
  adjustments: SalaryAdjustmentExt[],
  payments: PayrollPayment[]
): Map<string, number> {
  const advances = adjustments.filter((a) => a.type === 'advance');
  const result = new Map<string, number>();
  let markedTotal = 0;
  advances.forEach((a) => {
    const m = Math.min(markedSettled(a), Number(a.amount) || 0);
    result.set(a.id, m);
    markedTotal += m;
  });
  const deductedInPayments = payments.reduce((sum, pay) => sum + (Number(pay.advance) || 0), 0);
  let legacyPool = Math.max(0, deductedInPayments - markedTotal);
  if (legacyPool > 0) {
    const fifo = [...advances].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    for (const a of fifo) {
      if (legacyPool <= 0) break;
      const capacity = Math.max(0, (Number(a.amount) || 0) - (result.get(a.id) || 0));
      const alloc = Math.min(capacity, legacyPool);
      result.set(a.id, (result.get(a.id) || 0) + alloc);
      legacyPool -= alloc;
    }
  }
  return result;
}

/** Unsettled advance balance eligible to settle against `period`. */
export function unsettledAdvanceBalance(
  adjustments: SalaryAdjustmentExt[],
  payments: PayrollPayment[],
  employeeId: string,
  period: string
): number {
  const settled = effectiveSettledById(adjustments, payments);
  return adjustments
    .filter(
      (a) =>
        a.type === 'advance' &&
        a.employeeId === employeeId &&
        (!adjustmentPeriod(a) || adjustmentPeriod(a) <= period)
    )
    .reduce((sum, a) => sum + Math.max(0, (Number(a.amount) || 0) - (settled.get(a.id) || 0)), 0);
}

/**
 * Returns a new adjustments array with `amountToSettle` allocated FIFO
 * across the employee's eligible unsettled advances for `period`, after
 * first releasing any settlements previously made by `paymentId`
 * (so editing a payment re-allocates instead of double-settling).
 */
export function allocateAdvanceSettlement(args: {
  adjustments: SalaryAdjustmentExt[];
  payments: PayrollPayment[];
  employeeId: string;
  period: string;
  paymentId: string;
  amountToSettle: number;
}): { adjustments: SalaryAdjustmentExt[]; settledAdjustmentIds: string[] } {
  // 1. Release this payment's previous settlements.
  let next: SalaryAdjustmentExt[] = args.adjustments.map((a) => {
    if (!a.settlements?.some((x) => x.paymentId === args.paymentId)) return a;
    const settlements = a.settlements.filter((x) => x.paymentId !== args.paymentId);
    return {
      ...a,
      settlements,
      settledAmount: settlements.reduce((sum, x) => sum + (Number(x.amount) || 0), 0),
    };
  });

  // Payments as they will look after this save, for legacy-pool inference:
  // exclude this payment's old advance deduction (it is being replaced).
  const otherPayments = args.payments.filter((pay) => pay.id !== args.paymentId);
  const settled = effectiveSettledById(next, otherPayments);

  // 2. Allocate FIFO by advance date.
  let remaining = Math.max(0, args.amountToSettle);
  const settledAdjustmentIds: string[] = [];
  const eligibleIds = next
    .filter(
      (a) =>
        a.type === 'advance' &&
        a.employeeId === args.employeeId &&
        (!adjustmentPeriod(a) || adjustmentPeriod(a) <= args.period)
    )
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map((a) => a.id);

  for (const id of eligibleIds) {
    if (remaining <= 0) break;
    const adj = next.find((a) => a.id === id);
    if (!adj) continue;
    const capacity = Math.max(0, (Number(adj.amount) || 0) - (settled.get(id) || 0));
    const alloc = Math.min(capacity, remaining);
    if (alloc <= 0) continue;
    remaining -= alloc;
    settledAdjustmentIds.push(id);
    next = next.map((a) => {
      if (a.id !== id) return a;
      const settlements = [
        ...(a.settlements || []),
        { paymentId: args.paymentId, period: args.period, amount: alloc },
      ];
      return {
        ...a,
        settlements,
        settledAmount: Math.min(
          Number(a.amount) || 0,
          (settled.get(id) || 0) + alloc
        ),
      };
    });
  }

  return { adjustments: next, settledAdjustmentIds };
}

export const PayrollView: React.FC = () => {
  const {
    user,
    storeOwnerId,
    expenses,
    addExpense,
    deleteExpense,
    importDataJSON,
    isDemoMode,
    formatMoney,
    displayCurrency,
    language,
    t,
    employees: contextEmployees,
    saveEmployees: contextSaveEmployees,
    payrollPayments: contextPayrollPayments,
    savePayrollPayments: contextSavePayrollPayments,
    salaryAdjustments: contextSalaryAdjustments,
    saveSalaryAdjustments: contextSaveSalaryAdjustments,
  } = useApp();
  const isBn = language === 'bn';
  // Stored values (department/status/salary type/method) stay English
  // in the data; only their display is mapped.
  const deptLabel = (d?: string) =>
    isBn
      ? ({ 'Sales & POS': 'বিক্রয় ও পিওএস', Operations: 'পরিচালনা', Inventory: 'মজুদ', Accounts: 'হিসাব', 'Kitchen / Service': 'রান্নাঘর / সেবা', 'General Staff': 'সাধারণ কর্মী' } as Record<string, string>)[d || ''] || d || ''
      : d || '';
  const statusLabel = (s?: string) =>
    isBn
      ? ({ Active: 'সক্রিয়', 'On Leave': 'ছুটিতে', Terminated: 'চাকরিচ্যুত', Paid: 'পরিশোধিত', 'Partially Paid': 'আংশিক পরিশোধিত', Pending: 'অপেক্ষমাণ' } as Record<string, string>)[s || ''] || s || ''
      : s || '';
  const salaryTypeLabel = (s?: string) =>
    isBn
      ? ({ Monthly: 'মাসিক', Weekly: 'সাপ্তাহিক', Daily: 'দৈনিক', Hourly: 'ঘণ্টাভিত্তিক', Custom: 'কাস্টম' } as Record<string, string>)[s || ''] || s || ''
      : s || '';
  const methodLabel = (m?: string) =>
    isBn
      ? ({ Cash: 'নগদ', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', bKash: 'bKash', Nagad: 'Nagad', Rocket: 'Rocket' } as Record<string, string>)[m || ''] || m || ''
      : m || '';
  const adjTypeLabel = (t?: string) =>
    isBn
      ? ({ advance: 'অগ্রিম', bonus: 'বোনাস', commission: 'কমিশন', overtime: 'অতিরিক্ত কাজ', deduction: 'কর্তন' } as Record<string, string>)[t || ''] || t || ''
      : t || '';
  const friendlyError = (raw: string | undefined, bnFallback: string, enFallback: string) =>
    isBn ? bnFallback : raw || enFallback;

  // Synced with Supabase cloud state. Cache keys are scoped to the
  // STORE OWNER (a team member's payroll data belongs to the owner's
  // store, never their own user id, and never an unscoped/'default' key
  // shared between accounts). Saves are awaited by callers in sequence
  // so the whole-collection cloud writes cannot race each other.
  const employees = contextEmployees || [];
  const saveEmployees = async (updated: Employee[]) => {
    await (contextSaveEmployees as any)?.(updated);
    try {
      if (storeOwnerId && !isDemoMode) {
        localStorage.setItem(`biz_employees_${storeOwnerId}`, JSON.stringify(updated));
      }
    } catch (e) {}
  };

  const payrollPayments = contextPayrollPayments || [];
  const savePayrollPayments = async (updated: PayrollPayment[]) => {
    await (contextSavePayrollPayments as any)?.(updated);
    try {
      if (storeOwnerId && !isDemoMode) {
        localStorage.setItem(`biz_payroll_payments_${storeOwnerId}`, JSON.stringify(updated));
      }
    } catch (e) {}
  };

  const salaryAdjustments = contextSalaryAdjustments || [];
  const saveSalaryAdjustments = async (updated: SalaryAdjustment[]) => {
    await (contextSaveSalaryAdjustments as any)?.(updated);
    try {
      if (storeOwnerId && !isDemoMode) {
        localStorage.setItem(`biz_salary_adjustments_${storeOwnerId}`, JSON.stringify(updated));
      }
    } catch (e) {}
  };

  const [isSavingEmployee, setIsSavingEmployee] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isSavingAdjustment, setIsSavingAdjustment] = useState(false);
  const [deletingAdjustmentId, setDeletingAdjustmentId] = useState<string | null>(null);
  // Stable id for the payment being created in the open modal, so a
  // retry after a failed expense sync updates the same record instead
  // of creating a duplicate payment.
  const [payPaymentId, setPayPaymentId] = useState('');

  // Navigation Tabs inside Payroll
  const [activePayrollTab, setActivePayrollTab] = useState<'dashboard' | 'employees' | 'process' | 'advances' | 'reports'>('dashboard');

  // Search and Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // Modal States
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);

  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [selectedEmployeeForPay, setSelectedEmployeeForPay] = useState<Employee | null>(null);
  const [existingPaymentRecord, setExistingPaymentRecord] = useState<PayrollPayment | null>(null);

  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);

  // Payslip Print Modal
  const [printPayslipRecord, setPrintPayslipRecord] = useState<PayrollPayment | null>(null);

  // Employee Form State
  const [empId, setEmpId] = useState('');
  const [empFullName, setEmpFullName] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empJobTitle, setEmpJobTitle] = useState('');
  const [empDepartment, setEmpDepartment] = useState('Sales & POS');
  const [empRole, setEmpRole] = useState('Cashier');
  const [empJoiningDate, setEmpJoiningDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [empSalaryType, setEmpSalaryType] = useState<SalaryType>('Monthly');
  const [empBaseSalary, setEmpBaseSalary] = useState<number>(15000);
  const [empStatus, setEmpStatus] = useState<EmployeeStatus>('Active');
  const [empNotes, setEmpNotes] = useState('');

  // Payment Processing Form State
  const [payPeriod, setPayPeriod] = useState(selectedMonth);
  const [payBaseSalary, setPayBaseSalary] = useState<number>(0);
  const [payBonus, setPayBonus] = useState<number>(0);
  const [payOvertimeHours, setPayOvertimeHours] = useState<number>(0);
  const [payOvertimeRate, setPayOvertimeRate] = useState<number>(150);
  const [payOvertimeAmount, setPayOvertimeAmount] = useState<number>(0);
  const [payDeduction, setPayDeduction] = useState<number>(0);
  const [payAdvanceDeduction, setPayAdvanceDeduction] = useState<number>(0);
  const [payPaidAmount, setPayPaidAmount] = useState<number>(0);
  const [payPaymentMethod, setPayPaymentMethod] = useState('Cash');
  const [payNotes, setPayNotes] = useState('');
  const [paySyncExpense, setPaySyncExpense] = useState(true);

  // Adjustment Form State
  const [adjEmployeeId, setAdjEmployeeId] = useState('');
  const [adjType, setAdjType] = useState<'advance' | 'bonus' | 'commission' | 'overtime' | 'deduction'>('advance');
  const [adjAmount, setAdjAmount] = useState<number>(1000);
  const [adjReason, setAdjReason] = useState('');
  const [adjDate, setAdjDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Tenure calculation helper
  const calculateTenure = (joiningDateStr: string) => {
    if (!joiningDateStr) return isBn ? 'প্রযোজ্য নয়' : 'N/A';
    const start = new Date(joiningDateStr);
    const now = new Date();
    const diffMonths = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
    if (diffMonths <= 0) return isBn ? 'এই মাসে যোগ দিয়েছেন' : 'Joined this month';
    const years = Math.floor(diffMonths / 12);
    const months = diffMonths % 12;
    if (years === 0) return isBn ? `${months} মাস` : `${months} month${months > 1 ? 's' : ''}`;
    return isBn ? `${years} বছর ${months} মাস` : `${years} yr${years > 1 ? 's' : ''} ${months} mo${months > 1 ? 's' : ''}`;
  };

  // Open Employee Modal
  const openAddEmployeeModal = () => {
    setEditingEmployee(null);
    setEmpId(`EMP-${String(employees.length + 1).padStart(3, '0')}`);
    setEmpFullName('');
    setEmpPhone('');
    setEmpEmail('');
    setEmpJobTitle('');
    setEmpDepartment('Sales & POS');
    setEmpRole('Cashier');
    setEmpJoiningDate(new Date().toISOString().split('T')[0]);
    setEmpSalaryType('Monthly');
    setEmpBaseSalary(15000);
    setEmpStatus('Active');
    setEmpNotes('');
    setIsEmployeeModalOpen(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setEmpId(emp.employeeId);
    setEmpFullName(emp.fullName);
    setEmpPhone(emp.phone);
    setEmpEmail(emp.email || '');
    setEmpJobTitle(emp.jobTitle);
    setEmpDepartment(emp.department);
    setEmpRole(emp.role);
    setEmpJoiningDate(emp.joiningDate);
    setEmpSalaryType(emp.salaryType);
    setEmpBaseSalary(emp.baseSalary);
    setEmpStatus(emp.status);
    setEmpNotes(emp.notes || '');
    setIsEmployeeModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingEmployee) return;
    if (!empFullName.trim() || !empPhone.trim()) {
      alert(isBn ? 'কর্মচারীর নাম ও ফোন নম্বর দিন।' : 'Please enter employee name and phone number.');
      return;
    }
    setIsSavingEmployee(true);
    try {

    if (editingEmployee) {
      const updated = employees.map((emp) =>
        emp.id === editingEmployee.id
          ? {
              ...emp,
              employeeId: empId.trim(),
              fullName: empFullName.trim(),
              phone: empPhone.trim(),
              email: empEmail.trim(),
              jobTitle: empJobTitle.trim(),
              department: empDepartment,
              role: empRole,
              joiningDate: empJoiningDate,
              salaryType: empSalaryType,
              baseSalary: Number(empBaseSalary) || 0,
              status: empStatus,
              notes: empNotes.trim(),
            }
          : emp
      );
      await saveEmployees(updated);
    } else {
      const newEmp: Employee = {
        id: `emp-${Date.now()}`,
        employeeId: empId.trim() || `EMP-${String(employees.length + 1).padStart(3, '0')}`,
        fullName: empFullName.trim(),
        phone: empPhone.trim(),
        email: empEmail.trim(),
        jobTitle: empJobTitle.trim() || (isBn ? 'কর্মী' : 'Staff'),
        department: empDepartment,
        role: empRole,
        joiningDate: empJoiningDate,
        salaryType: empSalaryType,
        baseSalary: Number(empBaseSalary) || 0,
        status: empStatus,
        notes: empNotes.trim(),
        createdAt: new Date().toISOString().split('T')[0],
      };
      await saveEmployees([...employees, newEmp]);
    }

    setIsEmployeeModalOpen(false);
    } catch (err: any) {
      alert(friendlyError(err?.message, 'কর্মচারী সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।', `Could not save the employee: ${err?.message || 'Please try again.'}`));
    } finally {
      setIsSavingEmployee(false);
    }
  };

  const handleDeleteEmployee = async (id: string, name: string) => {
    if (isSavingEmployee) return;
    if (confirm(isBn ? `আপনি কি নিশ্চিত যে কর্মচারী "${name}"-কে মুছতে চান?` : `Are you sure you want to remove employee "${name}"?`)) {
      setIsSavingEmployee(true);
      try {
        await saveEmployees(employees.filter((e) => e.id !== id));
      } catch (err: any) {
        alert(friendlyError(err?.message, 'কর্মচারীকে মোছা যায়নি। আবার চেষ্টা করুন।', `Could not remove the employee: ${err?.message || 'Please try again.'}`));
      } finally {
        setIsSavingEmployee(false);
      }
    }
  };

  // Open Salary Payment Modal
  const openPaySalaryModal = (emp: Employee, existingRecord?: PayrollPayment) => {
    setSelectedEmployeeForPay(emp);
    setExistingPaymentRecord(existingRecord || null);
    setPayPaymentId(existingRecord?.id || `pay-${Date.now()}`);

    const period = existingRecord?.period || selectedMonth;
    setPayPeriod(period);

    if (existingRecord) {
      setPayBaseSalary(existingRecord.baseSalary);
      setPayBonus(existingRecord.bonus);
      setPayOvertimeHours(0);
      setPayOvertimeRate(150);
      // Preserve the recorded overtime amount (hours/rate are only a
      // calculator for it; editing must not silently zero it).
      setPayOvertimeAmount(existingRecord.overtime || 0);
      setPayDeduction(existingRecord.deduction);
      setPayAdvanceDeduction(existingRecord.advance);
      // "Amount Paying Now" is additional cash on top of what was paid.
      setPayPaidAmount(existingRecord.remainingAmount);
      setPayPaymentMethod(existingRecord.paymentMethod || 'Cash');
      setPayNotes(existingRecord.notes || '');
    } else {
      setPayBaseSalary(emp.baseSalary);
      setPayBonus(0);
      setPayOvertimeHours(0);
      setPayOvertimeRate(150);
      setPayOvertimeAmount(0);
      setPayDeduction(0);
      // Only the UNSETTLED advance balance for this period (or earlier)
      // is deducted — settled advances are never deducted again.
      const unsettled = unsettledAdvanceBalance(
        salaryAdjustments as SalaryAdjustmentExt[],
        payrollPayments,
        emp.id,
        period
      );
      const advanceDeduction = Math.min(unsettled, Math.max(0, emp.baseSalary));
      setPayAdvanceDeduction(advanceDeduction);
      setPayPaidAmount(Math.max(0, emp.baseSalary - advanceDeduction));
      setPayPaymentMethod('Cash');
      setPayNotes('');
    }

    setIsPayModalOpen(true);
  };

  // Salary maths: gross = base + bonus + overtime - deduction.
  // Net cash payable = gross - advance deducted (the advance cash was
  // already paid out and expensed when the advance was recorded).
  const calculatedOvertime = Math.max(0, Number(payOvertimeAmount) || 0);
  const grossSalary = Math.max(
    0,
    (Number(payBaseSalary) || 0) +
      (Number(payBonus) || 0) +
      calculatedOvertime -
      (Number(payDeduction) || 0)
  );
  const unsettledAdvanceForPay = selectedEmployeeForPay
    ? unsettledAdvanceBalance(
        salaryAdjustments as SalaryAdjustmentExt[],
        payrollPayments,
        selectedEmployeeForPay.id,
        payPeriod
      )
    : 0;
  // When editing, this payment's existing advance deduction is part of
  // what may be deducted (it gets released and re-allocated on save).
  const maxAdvanceDeduction = Math.min(
    grossSalary,
    unsettledAdvanceForPay + (existingPaymentRecord ? existingPaymentRecord.advance || 0 : 0)
  );
  const advanceDeductionClamped = Math.min(
    Math.max(0, Number(payAdvanceDeduction) || 0),
    maxAdvanceDeduction
  );
  const calculatedNetSalary = Math.max(0, grossSalary - advanceDeductionClamped);
  const previouslyPaid = existingPaymentRecord ? existingPaymentRecord.paidAmount || 0 : 0;
  const payingNowClamped = Math.min(
    Math.max(0, Number(payPaidAmount) || 0),
    Math.max(0, calculatedNetSalary - previouslyPaid)
  );
  const remainingDue = Math.max(0, calculatedNetSalary - previouslyPaid - payingNowClamped);

  // Double-payment guard (audit Medium 8): another payment record for
  // the same employee + period, excluding the record being edited.
  const duplicatePeriodPayments = selectedEmployeeForPay
    ? payrollPayments.filter(
        (pay) =>
          pay.employeeId === selectedEmployeeForPay.id &&
          pay.period === payPeriod &&
          pay.id !== existingPaymentRecord?.id
      )
    : [];
  const duplicatePeriodPaidTotal = duplicatePeriodPayments.reduce(
    (sum, pay) => sum + (Number(pay.paidAmount) || 0),
    0
  );

  const handleProcessPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeForPay || isProcessingPayment) return;
    if (duplicatePeriodPayments.length > 0) {
      if ((selectedEmployeeForPay.salaryType || 'Monthly') === 'Monthly') {
        // One salary record per employee per month: a second record is
        // almost always an accidental double payment. Top-ups belong
        // on the existing record (edit it — it tracks remaining due).
        alert(
          isBn
            ? `সতর্কতা: ${selectedEmployeeForPay.fullName}-এর ${payPeriod} মাসের বেতন ইতিমধ্যে দেওয়া হয়েছে (${formatMoney(duplicatePeriodPaidTotal)})। একই মাসে দ্বিতীয়বার বেতন দেওয়া বন্ধ করা হয়েছে। বাকি টাকা দিতে হলে আগের পরিশোধটি সম্পাদনা করুন।`
            : `Blocked: ${selectedEmployeeForPay.fullName} already has a salary payment for ${payPeriod} (${formatMoney(duplicatePeriodPaidTotal)} paid). A second monthly payment would double-pay them. Edit the existing payment instead to pay any remaining amount.`
        );
        return;
      }
      // Weekly/daily/hourly staff may legitimately be paid more than
      // once in a month — warn and require explicit confirmation.
      const proceed = confirm(
        isBn
          ? `সতর্কতা: ${selectedEmployeeForPay.fullName}-এর ${payPeriod} মাসে ইতিমধ্যে ${duplicatePeriodPayments.length}টি পরিশোধ আছে (মোট ${formatMoney(duplicatePeriodPaidTotal)})। এটি কি সত্যিই আলাদা আরেকটি পরিশোধ?`
          : `Warning: ${selectedEmployeeForPay.fullName} already has ${duplicatePeriodPayments.length} payment(s) in ${payPeriod} totalling ${formatMoney(duplicatePeriodPaidTotal)}. Is this really a separate additional payment?`
      );
      if (!proceed) return;
    }
    setIsProcessingPayment(true);
    try {

    const paymentId = existingPaymentRecord ? existingPaymentRecord.id : payPaymentId || `pay-${Date.now()}`;
    const paymentDateStr = new Date().toISOString().split('T')[0];
    const totalPaid = previouslyPaid + payingNowClamped;
    const newRemaining = Math.max(0, calculatedNetSalary - totalPaid);
    const newStatus: 'Pending' | 'Paid' | 'Partially Paid' =
      totalPaid <= 0 ? 'Pending' : newRemaining > 0 ? 'Partially Paid' : 'Paid';

    // Settle the deducted advance against the actual advance records
    // (releasing this payment's previous allocation first when editing).
    const allocation = allocateAdvanceSettlement({
      adjustments: salaryAdjustments as SalaryAdjustmentExt[],
      payments: payrollPayments,
      employeeId: selectedEmployeeForPay.id,
      period: payPeriod,
      paymentId,
      amountToSettle: advanceDeductionClamped,
    });

    const paymentHistoryEntry = {
      id: `pay-hist-${Date.now()}`,
      amount: payingNowClamped,
      date: paymentDateStr,
      method: payPaymentMethod,
      note: payNotes,
      paidBy: user?.ownerName || (isBn ? 'মালিক' : 'Owner'),
    };

    // Editing applies every field — period, base, bonus, overtime,
    // deduction, advance, method and notes — not just the paid amount.
    const updatedPayment: PayrollPaymentExt = {
      ...(existingPaymentRecord || ({} as PayrollPayment)),
      id: paymentId,
      employeeId: selectedEmployeeForPay.id,
      employeeName: selectedEmployeeForPay.fullName,
      period: payPeriod,
      baseSalary: Number(payBaseSalary) || 0,
      bonus: Number(payBonus) || 0,
      overtime: calculatedOvertime,
      deduction: Number(payDeduction) || 0,
      advance: advanceDeductionClamped,
      grossSalary,
      advanceAdjustmentIds: allocation.settledAdjustmentIds,
      netSalary: calculatedNetSalary,
      paidAmount: totalPaid,
      remainingAmount: newRemaining,
      status: newStatus,
      paymentDate:
        payingNowClamped > 0
          ? paymentDateStr
          : existingPaymentRecord?.paymentDate || paymentDateStr,
      paymentMethod: payPaymentMethod,
      notes: payNotes,
      currency: displayCurrency,
      expenseReferenceId: paymentId,
      paymentHistory: [
        ...(existingPaymentRecord?.paymentHistory || []),
        ...(payingNowClamped > 0 || !existingPaymentRecord ? [paymentHistoryEntry] : []),
      ],
      createdAt: existingPaymentRecord?.createdAt || new Date().toISOString(),
    };

    // Awaited in sequence: both saves write the whole payroll cloud
    // collection, so firing them together races and can lose one.
    const paymentAlreadyRecorded = payrollPayments.some((pay) => pay.id === paymentId);
    await savePayrollPayments(
      paymentAlreadyRecorded
        ? payrollPayments.map((pay) => (pay.id === paymentId ? updatedPayment : pay))
        : [updatedPayment, ...payrollPayments]
    );
    await saveSalaryAdjustments(allocation.adjustments);

    // Expense sync: the salary-payment expense total for this payment must
    // equal the net CASH actually paid (totalPaid). The advance portion
    // was already expensed when the advance was recorded, so expensing
    // gross here would double-count it. Reconcile against expenses already
    // linked to this payment instead of blindly adding another one.
    if (paySyncExpense) {
      const linkedExpenses = expenses.filter((exp) => exp.expenseReferenceId === paymentId);
      const linkedTotal = linkedExpenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
      const delta = totalPaid - linkedTotal;
      if (delta > 0) {
        await addExpense({
          title: isBn ? `বেতন পরিশোধ - ${selectedEmployeeForPay.fullName} (${payPeriod})` : `Salary Payment - ${selectedEmployeeForPay.fullName} (${payPeriod})`,
          category: 'Salary',
          amount: delta,
          currency: displayCurrency,
          date: paymentDateStr,
          note: isBn
            ? `${selectedEmployeeForPay.fullName}-এর নিট নগদ বেতন পরিশোধ (${payPeriod})। ` +
              `মোট বেতন ${grossSalary}, অগ্রিম কর্তন ${advanceDeductionClamped} ` +
              `(অগ্রিম দেওয়ার সময়ই খরচ ধরা হয়েছে), নিট পরিশোধযোগ্য ${calculatedNetSalary}। ` +
              `মাধ্যম: ${methodLabel(payPaymentMethod)}`
            : `Net cash salary payment for ${selectedEmployeeForPay.fullName} (${payPeriod}). ` +
              `Gross salary ${grossSalary}, advance deducted ${advanceDeductionClamped} ` +
              `(already expensed when the advance was paid), net payable ${calculatedNetSalary}. ` +
              `Method: ${payPaymentMethod}`,
          paymentMethod: payPaymentMethod,
          expenseReferenceId: paymentId,
        });
      } else if (delta < 0) {
        // Edit reduced the cash paid below what was expensed: shrink the
        // linked expense(s) in a single update.
        let toRemove = -delta;
        const nextExpenses = expenses
          .map((exp) => {
            if (exp.expenseReferenceId !== paymentId || toRemove <= 0) return exp;
            const cut = Math.min(Number(exp.amount) || 0, toRemove);
            toRemove -= cut;
            return { ...exp, amount: (Number(exp.amount) || 0) - cut };
          })
          .filter((exp) => !(exp.expenseReferenceId === paymentId && (Number(exp.amount) || 0) <= 0));
        importDataJSON(JSON.stringify({ expenses: nextExpenses }));
        try {
          if (storeOwnerId && !isDemoMode) {
            localStorage.setItem(`biz_expenses_${storeOwnerId}`, JSON.stringify(nextExpenses));
          }
        } catch (err) {}
        if (storeOwnerId && !isDemoMode) {
          await saveUserCloudCollection(storeOwnerId, 'expenses', { items: nextExpenses });
        }
      }
    }

    setIsPayModalOpen(false);
    } catch (err: any) {
      // The payment record may already be saved; reopening/editing it
      // reconciles the linked expense, so tell the user exactly that
      // instead of silently leaving a half-synced payment.
      alert(
        isBn
          ? 'পরিশোধটি পুরোপুরি সংরক্ষণ করা যায়নি। তালিকায় পরিশোধটি দেখা গেলে সম্পাদনা করে আবার সংরক্ষণ করুন, যাতে এর খরচ মিলে যায়।'
          : `Payment could not be fully saved: ${err?.message || 'Please try again.'} ` +
            'If the payment appears in the list, edit it and save again to finish syncing its expense.'
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Handle Adjustment Save
  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAdjustment) return;
    if (!adjEmployeeId || adjAmount <= 0) {
      alert(isBn ? 'একজন কর্মচারী বেছে নিন ও সঠিক পরিমাণ দিন।' : 'Please select an employee and enter a valid amount.');
      return;
    }
    setIsSavingAdjustment(true);
    const newAdj: SalaryAdjustmentExt = {
      id: `adj-${Date.now()}`,
      employeeId: adjEmployeeId,
      type: adjType,
      amount: adjAmount,
      currency: displayCurrency,
      reason: adjReason.trim() || (isBn ? `${adjTypeLabel(adjType)} রেকর্ড` : `${adjType.toUpperCase()} Record`),
      date: adjDate,
      // Period-scoped to the month the advance was actually paid, so it
      // settles against that month's (or a later) salary only.
      period: (adjDate || '').slice(0, 7) || selectedMonth,
      settledAmount: 0,
      settlements: [],
      expenseRecorded: adjType === 'advance',
    };

    try {
      await saveSalaryAdjustments([newAdj, ...salaryAdjustments]);

      // If it's a salary advance paid out, record it in expenses.
      // Awaited: closing the modal before this finished let a second
      // submit duplicate the advance + expense, and a failure here
      // left an advance with no expense (double-counted later).
      if (adjType === 'advance') {
        const emp = employees.find((e) => e.id === adjEmployeeId);
        try {
          await addExpense({
            title: isBn ? `বেতন অগ্রিম - ${emp?.fullName || 'কর্মী'}` : `Salary Advance - ${emp?.fullName || 'Staff'}`,
            category: 'Salary',
            amount: adjAmount,
            currency: displayCurrency,
            date: adjDate,
            note: isBn ? `${emp?.fullName || 'কর্মী'}-কে বেতন অগ্রিম দেওয়া হয়েছে (এখানে একবার খরচ ধরা হয়েছে; পরে নিট বেতন পরিশোধ থেকে কাটা হবে, আবার খরচ ধরা হবে না)। কারণ: ${adjReason}` : `Salary advance paid to ${emp?.fullName || 'Staff'} (expensed once here; deducted from net salary payment later, not expensed again). Reason: ${adjReason}`,
            paymentMethod: 'Cash',
            expenseReferenceId: newAdj.id,
          });
        } catch (expenseErr) {
          // Roll the adjustment back so retrying cannot duplicate it.
          await saveSalaryAdjustments(salaryAdjustments).catch(() => {});
          throw expenseErr;
        }
      }

      setIsAdjustmentModalOpen(false);
    } catch (err: any) {
      alert(friendlyError(err?.message, 'সমন্বয় সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।', `Could not save the adjustment: ${err?.message || 'Please try again.'}`));
    } finally {
      setIsSavingAdjustment(false);
    }
  };

  // Metrics Calculations
  const currentMonthPayments = useMemo(() => {
    return payrollPayments.filter((p) => p.period === selectedMonth);
  }, [payrollPayments, selectedMonth]);

  const totalEmployees = employees.length;
  const activeEmployees = employees.filter((e) => e.status === 'Active').length;

  const totalMonthlyPayrollExpected = employees
    .filter((e) => e.status === 'Active')
    .reduce((sum, e) => sum + e.baseSalary, 0);

  const totalPaidThisMonth = currentMonthPayments.reduce((sum, p) => sum + p.paidAmount, 0);
  const totalPendingThisMonth = currentMonthPayments.reduce((sum, p) => sum + p.remainingAmount, 0);

  const totalAdvancesThisMonth = salaryAdjustments
    .filter((a) => a.type === 'advance' && adjustmentPeriod(a) === selectedMonth)
    .reduce((sum, a) => sum + a.amount, 0);

  const settledById = effectiveSettledById(
    salaryAdjustments as SalaryAdjustmentExt[],
    payrollPayments
  );
  const totalUnsettledAdvances = salaryAdjustments
    .filter((a) => a.type === 'advance')
    .reduce(
      (sum, a) => sum + Math.max(0, (Number(a.amount) || 0) - (settledById.get(a.id) || 0)),
      0
    );

  const totalBonusesThisMonth = currentMonthPayments.reduce((sum, p) => sum + p.bonus, 0);
  const totalDeductionsThisMonth = currentMonthPayments.reduce((sum, p) => sum + p.deduction, 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                {isBn ? 'কর্মীবাহিনীর পারিশ্রমিক' : 'Workforce Compensation'}
              </span>
            </div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
              <DollarSign className="w-6 h-6 text-emerald-400" />
              <span>{isBn ? 'কর্মচারী বেতন ও পে-রোল' : 'Employee Salary & Payroll'}</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-xl">
              {isBn ? 'কর্মীদের পারিশ্রমিক, মূল বেতন, অতিরিক্ত কাজের হিসাব, অগ্রিম, আংশিক পরিশোধ ও বিস্তারিত বেতন স্লিপ অনুসরণ করুন।' : 'Track staff compensation, base salaries, overtime calculations, advances, partial disbursements, and detailed payslips.'}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              onClick={() => setIsAdjustmentModalOpen(true)}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-amber-400" />
              <span>{isBn ? 'অগ্রিম / বোনাস লিখুন' : 'Record Advance / Bonus'}</span>
            </button>

            <button
              onClick={openAddEmployeeModal}
              className="px-4 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-md shadow-[#ff5c01]/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isBn ? 'কর্মচারী যোগ করুন' : 'Add Employee'}</span>
            </button>
          </div>
        </div>

        {/* Month Selector Bar */}
        <div className="flex items-center justify-between mt-6 pt-5 border-t border-slate-800/80">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-semibold text-slate-300">{isBn ? 'বেতনের সময়কাল বেছে নিন:' : 'Select Payroll Period:'}</span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#ff5c01] cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-800/80 p-1 rounded-xl border border-slate-700">
            <button
              onClick={() => setActivePayrollTab('dashboard')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activePayrollTab === 'dashboard'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isBn ? 'সারসংক্ষেপ' : 'Overview'}
            </button>
            <button
              onClick={() => setActivePayrollTab('employees')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activePayrollTab === 'employees'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isBn ? 'কর্মচারী' : 'Employees'} ({employees.length})
            </button>
            <button
              onClick={() => setActivePayrollTab('process')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activePayrollTab === 'process'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isBn ? 'বেতন পরিশোধ' : 'Disburse Salary'}
            </button>
            <button
              onClick={() => setActivePayrollTab('advances')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activePayrollTab === 'advances'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isBn ? 'অগ্রিম ও বোনাস' : 'Advances & Bonuses'}
            </button>
            <button
              onClick={() => setActivePayrollTab('reports')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activePayrollTab === 'reports'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isBn ? 'ইতিহাস ও বেতন স্লিপ' : 'History & Payslips'}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-semibold">{isBn ? 'মোট মাসিক বেতন' : 'Total Monthly Payroll'}</span>
            <DollarSign className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-xl font-bold text-white mt-1">
            {formatMoney(totalMonthlyPayrollExpected)}
          </p>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            {activeEmployees} {isBn ? 'জন সক্রিয় কর্মচারী' : 'active employees'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-semibold text-emerald-400">{isBn ? 'এই মাসে পরিশোধিত' : 'Paid This Month'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-emerald-400 mt-1">
            {formatMoney(totalPaidThisMonth)}
          </p>
          <span className="text-[11px] text-emerald-500/80 mt-0.5 block">
            {isBn ? `${selectedMonth}-এ পরিশোধিত` : `Disbursed in ${selectedMonth}`}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-semibold text-amber-400">{isBn ? 'অপেক্ষমাণ বেতন' : 'Pending Salary'}</span>
            <AlertCircle className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl font-bold text-amber-400 mt-1">
            {formatMoney(Math.max(0, totalMonthlyPayrollExpected - totalPaidThisMonth))}
          </p>
          <span className="text-[11px] text-amber-500/80 mt-0.5 block">
            {isBn ? 'অপেক্ষমাণ পরিশোধ' : 'Pending disbursements'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-xs font-semibold text-purple-400">{isBn ? 'অমীমাংসিত অগ্রিম' : 'Unsettled Advances'}</span>
            <Receipt className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-xl font-bold text-purple-400 mt-1">
            {formatMoney(totalUnsettledAdvances)}
          </p>
          <span className="text-[11px] text-purple-400/80 mt-0.5 block">
            {formatMoney(totalAdvancesThisMonth)} {isBn ? `${selectedMonth}-এ অগ্রিম দেওয়া` : `advanced in ${selectedMonth}`}
          </span>
        </div>
      </div>

      {/* TAB 1: DASHBOARD OVERVIEW */}
      {activePayrollTab === 'dashboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Payroll Processing List */}
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#ff5c01]" />
                <span>{isBn ? 'চলতি মাসের বেতনের অবস্থা' : 'Current Month Payroll Status'} ({selectedMonth})</span>
              </h3>
              <button
                onClick={() => setActivePayrollTab('process')}
                className="text-xs font-bold text-[#ff5c01] hover:underline"
              >
                {isBn ? 'সব পরিশোধ করুন →' : 'Disburse All →'}
              </button>
            </div>

            <div className="divide-y divide-slate-800">
              {employees.map((emp) => {
                const payment = currentMonthPayments.find((p) => p.employeeId === emp.id);
                const isPaid = payment && payment.status === 'Paid';
                const isPartial = payment && payment.status === 'Partially Paid';

                return (
                  <div key={emp.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-white text-xs">
                        {emp.fullName.charAt(0)}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-white">{emp.fullName}</h4>
                        <p className="text-[11px] text-slate-400">
                          {emp.jobTitle} • {deptLabel(emp.department)} • {isBn ? 'মূল:' : 'Base:'} {formatMoney(emp.baseSalary)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          isPaid
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : isPartial
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {isPaid ? (isBn ? 'পরিশোধিত' : 'PAID') : isPartial ? (isBn ? 'আংশিক' : 'PARTIAL') : isBn ? 'অপেক্ষমাণ' : 'PENDING'}
                      </span>

                      {payment ? (
                        <div className="text-right">
                          <p className="text-xs font-bold text-emerald-400">
                            {formatMoney(payment.paidAmount)}
                          </p>
                          {payment.remainingAmount > 0 && (
                            <p className="text-[11px] text-amber-400">
                              {isBn ? 'বকেয়া:' : 'Due:'} {formatMoney(payment.remainingAmount)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <button
                          onClick={() => openPaySalaryModal(emp)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        >
                          {isBn ? 'বেতন দিন' : 'Pay Salary'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Quick Payroll Summary */}
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-400" />
                <span>{isBn ? 'মাসিক পারিশ্রমিকের বিবরণ' : 'Monthly Compensation Breakdown'}</span>
              </h3>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-slate-300 py-1.5 border-b border-slate-800">
                  <span>{isBn ? 'মোট মূল বেতন:' : 'Gross Base Salaries:'}</span>
                  <span className="font-bold text-white">{formatMoney(totalMonthlyPayrollExpected)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300 py-1.5 border-b border-slate-800">
                  <span>{isBn ? 'মোট বোনাস:' : 'Total Bonuses:'}</span>
                  <span className="font-bold text-emerald-400">+{formatMoney(totalBonusesThisMonth)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300 py-1.5 border-b border-slate-800">
                  <span>{isBn ? 'মোট অগ্রিম / কর্তন:' : 'Total Advances / Deductions:'}</span>
                  <span className="font-bold text-rose-400">-{formatMoney(totalDeductionsThisMonth + totalAdvancesThisMonth)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-200 py-2 font-bold text-sm bg-slate-850 px-2 rounded-lg mt-2">
                  <span>{isBn ? 'মোট নিট পরিশোধিত:' : 'Total Net Paid:'}</span>
                  <span className="text-emerald-400">{formatMoney(totalPaidThisMonth)}</span>
                </div>
              </div>
            </div>

            {/* Quick Links Card */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-850 border border-slate-800 rounded-2xl p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                {isBn ? 'স্মার্ট বেতন কাজ' : 'Smart Payroll Actions'}
              </h4>
              <div className="space-y-2">
                <button
                  onClick={openAddEmployeeModal}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#ff5c01]" />
                    <span>{isBn ? 'নতুন কর্মী যোগ করুন' : 'Add New Staff Employee'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-500" />
                </button>
                <button
                  onClick={() => setIsAdjustmentModalOpen(true)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-amber-400" />
                    <span>{isBn ? 'বেতন অগ্রিম দিন' : 'Disburse Salary Advance'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EMPLOYEES DIRECTORY */}
      {activePayrollTab === 'employees' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isBn ? 'নাম, আইডি বা ফোন দিয়ে কর্মচারী খুঁজুন...' : 'Search employee by name, ID or phone...'}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#ff5c01]"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff5c01] cursor-pointer"
              >
                <option value="all">{isBn ? 'সব বিভাগ' : 'All Departments'}</option>
                <option value="Sales & POS">{deptLabel('Sales & POS')}</option>
                <option value="Operations">{deptLabel('Operations')}</option>
                <option value="Inventory">{deptLabel('Inventory')}</option>
                <option value="Accounts">{deptLabel('Accounts')}</option>
                <option value="Kitchen / Service">{deptLabel('Kitchen / Service')}</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff5c01] cursor-pointer"
              >
                <option value="all">{isBn ? 'সব অবস্থা' : 'All Status'}</option>
                <option value="Active">{statusLabel('Active')}</option>
                <option value="On Leave">{statusLabel('On Leave')}</option>
                <option value="Terminated">{statusLabel('Terminated')}</option>
              </select>
            </div>
          </div>

          {/* Employees Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/80 text-slate-400 uppercase text-[11px] font-bold border-y border-slate-700/60">
                <tr>
                  <th className="py-3 px-4">{isBn ? 'কর্মচারী' : 'Employee'}</th>
                  <th className="py-3 px-4">{isBn ? 'পদবি ও বিভাগ' : 'Job Title & Dept'}</th>
                  <th className="py-3 px-4">{isBn ? 'বেতন কাঠামো' : 'Salary Structure'}</th>
                  <th className="py-3 px-4">{isBn ? 'যোগদান ও মেয়াদ' : 'Joining & Tenure'}</th>
                  <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'কাজ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <div>
                        <span className="text-[11px] font-bold text-[#ff5c01] uppercase">
                          {emp.employeeId}
                        </span>
                        <p className="font-bold text-white text-sm">{emp.fullName}</p>
                        <p className="text-[11px] text-slate-400">{emp.phone}</p>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-white">{emp.jobTitle}</p>
                      <p className="text-slate-400 text-[11px]">{deptLabel(emp.department)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-emerald-400 text-sm">
                        {formatMoney(emp.baseSalary)}
                      </p>
                      <span className="text-[11px] text-slate-400 uppercase font-semibold">
                        {salaryTypeLabel(emp.salaryType)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-white">{emp.joiningDate}</p>
                      <span className="text-[11px] text-slate-400 font-semibold">
                        {calculateTenure(emp.joiningDate)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          emp.status === 'Active'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : emp.status === 'On Leave'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {statusLabel(emp.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => openPaySalaryModal(emp)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-xs cursor-pointer"
                        >
                          {isBn ? 'পরিশোধ করুন' : 'Disburse'}
                        </button>
                        <button
                          onClick={() => openEditEmployeeModal(emp)}
                          className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
                          title={isBn ? 'সম্পাদনা করুন' : 'Edit'} aria-label={isBn ? 'সম্পাদনা করুন' : 'Edit'}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteEmployee(emp.id, emp.fullName)}
                          className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg cursor-pointer"
                          title={isBn ? 'মুছুন' : 'Delete'} aria-label={isBn ? 'মুছুন' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DISBURSE SALARY */}
      {activePayrollTab === 'process' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-base font-bold text-white">
                {isBn ? 'বেতন পরিশোধের তালিকা' : 'Salary Disbursement Sheet'} ({selectedMonth})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isBn ? 'মাসিক পরিশোধ করুন, অতিরিক্ত কাজের হিসাব করুন ও স্বয়ংক্রিয় খরচ লেখাসহ অগ্রিম কাটুন।' : 'Process monthly payouts, compute overtime and deduct advances with automatic expense logging.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {employees.map((emp) => {
              const payment = currentMonthPayments.find((p) => p.employeeId === emp.id);
              const isPaid = payment && payment.status === 'Paid';
              const isPartial = payment && payment.status === 'Partially Paid';

              return (
                <div
                  key={emp.id}
                  className="bg-slate-850 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <span className="text-[11px] font-bold text-[#ff5c01] uppercase">
                          {emp.employeeId}
                        </span>
                        <h4 className="text-sm font-bold text-white">{emp.fullName}</h4>
                        <p className="text-xs text-slate-400">{emp.jobTitle}</p>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          isPaid
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : isPartial
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {isPaid ? (isBn ? 'পরিশোধিত' : 'PAID') : isPartial ? (isBn ? 'আংশিক' : 'PARTIAL') : isBn ? 'অপেক্ষমাণ' : 'PENDING'}
                      </span>
                    </div>

                    <div className="space-y-1.5 py-2.5 border-y border-slate-800 text-xs">
                      <div className="flex justify-between text-slate-300">
                        <span>{isBn ? 'মূল বেতন:' : 'Base Salary:'}</span>
                        <span className="font-bold text-white">{formatMoney(emp.baseSalary)}</span>
                      </div>
                      {payment && (
                        <>
                          <div className="flex justify-between text-emerald-400">
                            <span>{isBn ? 'পরিশোধিত পরিমাণ:' : 'Paid Amount:'}</span>
                            <span className="font-bold">{formatMoney(payment.paidAmount)}</span>
                          </div>
                          {payment.remainingAmount > 0 && (
                            <div className="flex justify-between text-amber-400">
                              <span>{isBn ? 'অবশিষ্ট বকেয়া:' : 'Remaining Due:'}</span>
                              <span className="font-bold">{formatMoney(payment.remainingAmount)}</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 flex items-center justify-between gap-2">
                    {payment ? (
                      <button
                        onClick={() => setPrintPayslipRecord(payment)}
                        className="px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-400" />
                        <span>{isBn ? 'বেতন স্লিপ ছাপুন' : 'Print Payslip'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 italic">{isBn ? 'এখনো পরিশোধ হয়নি' : 'No disbursement yet'}</span>
                    )}

                    <button
                      onClick={() => openPaySalaryModal(emp, payment)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] text-xs font-bold text-white shadow-xs cursor-pointer"
                    >
                      {isPaid ? (isBn ? 'সমন্বয় যোগ করুন' : 'Add Adjustment') : isPartial ? (isBn ? 'বাকি পরিশোধ করুন' : 'Pay Remaining') : isBn ? 'বেতন পরিশোধ করুন' : 'Disburse Salary'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: ADVANCES & BONUSES */}
      {activePayrollTab === 'advances' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white">{isBn ? 'কর্মীদের অগ্রিম ও সমন্বয়' : 'Staff Advances & Adjustments'}</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isBn ? 'বেতন অগ্রিম, উৎসব বোনাস, কমিশন বা শৃঙ্খলাজনিত কর্তন লিখুন।' : 'Record salary advances, festival bonuses, commissions, or disciplinary deductions.'}
              </p>
            </div>
            <button
              onClick={() => setIsAdjustmentModalOpen(true)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'নতুন অগ্রিম লিখুন' : 'Record New Advance'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/80 text-slate-400 uppercase text-[11px] font-bold border-y border-slate-700/60">
                <tr>
                  <th className="py-3 px-4">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-3 px-4">{isBn ? 'কর্মচারী' : 'Employee'}</th>
                  <th className="py-3 px-4">{isBn ? 'ধরন' : 'Type'}</th>
                  <th className="py-3 px-4">{isBn ? 'কারণ / নোট' : 'Reason / Notes'}</th>
                  <th className="py-3 px-4">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                  <th className="py-3 px-4">{isBn ? 'মীমাংসা' : 'Settlement'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'কাজ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {salaryAdjustments.map((adj) => {
                  const emp = employees.find((e) => e.id === adj.employeeId);
                  return (
                    <tr key={adj.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 text-slate-400">{adj.date}</td>
                      <td className="py-3 px-4 font-bold text-white">
                        {emp?.fullName || (isBn ? 'অজানা কর্মচারী' : 'Unknown Employee')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full capitalize ${
                            adj.type === 'bonus' || adj.type === 'commission'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : adj.type === 'advance'
                              ? 'bg-purple-500/10 text-purple-400'
                              : 'bg-rose-500/10 text-rose-400'
                          }`}
                        >
                          {adjTypeLabel(adj.type)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{adj.reason}</td>
                      <td className="py-3 px-4 font-bold text-white text-sm">
                        {formatMoney(adj.amount)}
                      </td>
                      <td className="py-3 px-4">
                        {adj.type === 'advance' ? (
                          (() => {
                            const settledAmt = settledById.get(adj.id) || 0;
                            const unsettledAmt = Math.max(0, adj.amount - settledAmt);
                            return unsettledAmt <= 0 ? (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">
                                {isBn ? 'মীমাংসিত' : 'Settled'}
                              </span>
                            ) : settledAmt > 0 ? (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400">
                                {formatMoney(unsettledAmt)} {isBn ? 'অমীমাংসিত' : 'unsettled'}
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400">
                                {isBn ? 'অমীমাংসিত' : 'Unsettled'}
                              </span>
                            );
                          })()
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          aria-label={isBn ? `${emp?.fullName || 'কর্মচারী'}-এর সমন্বয় মুছুন` : `Delete adjustment for ${emp?.fullName || 'employee'}`}
                          disabled={deletingAdjustmentId === adj.id}
                          onClick={async () => {
                            if (deletingAdjustmentId) return;
                            const settledAmt = settledById.get(adj.id) || 0;
                            if (adj.type === 'advance' && settledAmt > 0) {
                              alert(
                                isBn
                                  ? 'এই অগ্রিম ইতিমধ্যে বেতন পরিশোধের সঙ্গে মীমাংসিত, তাই মোছা যাবে না। মীমাংসা ছাড়াতে প্রথমে সেই বেতন পরিশোধ সম্পাদনা করুন।'
                                  : 'This advance has already been settled against a salary payment, so it cannot be deleted. Edit that salary payment first to release the settlement.'
                              );
                              return;
                            }
                            if (confirm(isBn ? 'এই সমন্বয় রেকর্ড মুছবেন?' : 'Delete this adjustment record?')) {
                              setDeletingAdjustmentId(adj.id);
                              try {
                                // Remove the linked expense FIRST (awaited):
                                // if it fails, the adjustment stays, so the
                                // pair never ends up half-deleted.
                                const linked = expenses.find((exp) => exp.expenseReferenceId === adj.id);
                                if (linked) await deleteExpense(linked.id);
                                await saveSalaryAdjustments(salaryAdjustments.filter((a) => a.id !== adj.id));
                              } catch (err: any) {
                                alert(friendlyError(err?.message, 'সমন্বয় মোছা যায়নি। আবার চেষ্টা করুন।', `Could not delete the adjustment: ${err?.message || 'Please try again.'}`));
                              } finally {
                                setDeletingAdjustmentId(null);
                              }
                            }
                          }}
                          className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: REPORTS & PAYSLIPS */}
      {activePayrollTab === 'reports' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white">{isBn ? 'পরিশোধের সংরক্ষণ ও বেতন স্লিপ' : 'Disbursement Archive & Payslips'}</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isBn ? 'আগের লেনদেনের রসিদ ও আনুষ্ঠানিক কর্মচারী বেতন স্লিপ তৈরি।' : 'Past transaction receipts and official employee payslip generator.'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/80 text-slate-400 uppercase text-[11px] font-bold border-y border-slate-700/60">
                <tr>
                  <th className="py-3 px-4">{isBn ? 'সময়কাল' : 'Period'}</th>
                  <th className="py-3 px-4">{isBn ? 'কর্মচারী' : 'Employee'}</th>
                  <th className="py-3 px-4">{isBn ? 'মূল বেতন' : 'Base Salary'}</th>
                  <th className="py-3 px-4">{isBn ? 'বোনাস / অতিরিক্ত কাজ' : 'Bonus / OT'}</th>
                  <th className="py-3 px-4">{isBn ? 'কর্তন' : 'Deductions'}</th>
                  <th className="py-3 px-4">{isBn ? 'নিট বেতন' : 'Net Salary'}</th>
                  <th className="py-3 px-4">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                  <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'বেতন স্লিপ' : 'Payslip'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {payrollPayments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-semibold text-white">{pay.period}</td>
                    <td className="py-3 px-4 font-bold text-white">{pay.employeeName}</td>
                    <td className="py-3 px-4 text-slate-300">{formatMoney(pay.baseSalary)}</td>
                    <td className="py-3 px-4 text-emerald-400">
                      +{formatMoney(pay.bonus + (pay.overtime || 0))}
                    </td>
                    <td className="py-3 px-4 text-rose-400">
                      -{formatMoney(pay.deduction + (pay.advance || 0))}
                    </td>
                    <td className="py-3 px-4 font-bold text-white">{formatMoney(pay.netSalary)}</td>
                    <td className="py-3 px-4 font-bold text-emerald-400">{formatMoney(pay.paidAmount)}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          pay.status === 'Paid'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : 'bg-amber-500/10 text-amber-400'
                        }`}
                      >
                        {statusLabel(pay.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setPrintPayslipRecord(pay)}
                        className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-semibold flex items-center gap-1 ml-auto cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isBn ? 'বেতন স্লিপ' : 'Payslip'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD / EDIT EMPLOYEE */}
      {isEmployeeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl my-auto text-slate-200">
            <div className="p-6 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#ff5c01]" />
                <span>{editingEmployee ? (isBn ? 'কর্মচারী প্রোফাইল সম্পাদনা করুন' : 'Edit Employee Profile') : isBn ? 'নতুন কর্মী যোগ করুন' : 'Add New Staff Employee'}</span>
              </h2>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setIsEmployeeModalOpen(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee}>
              <div className="p-6 max-h-[65vh] overflow-y-auto custom-scrollbar space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'কর্মচারী আইডি *' : 'Employee ID *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={empId}
                      onChange={(e) => setEmpId(e.target.value)}
                      placeholder={isBn ? 'যেমন: ০০১' : 'e.g. EMP-001'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'পূর্ণ নাম *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={empFullName}
                      onChange={(e) => setEmpFullName(e.target.value)}
                      placeholder={isBn ? 'যেমন: তানভীর আহমেদ' : 'e.g. Tanvir Ahmed'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'ফোন নম্বর *' : 'Phone Number *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={empPhone}
                      onChange={(e) => setEmpPhone(e.target.value)}
                      placeholder={isBn ? '+৮৮০ ১৭০০ ০০০০০০' : '+880 1700 000000'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'ইমেইল ঠিকানা (ঐচ্ছিক)' : 'Email Address (Optional)'}
                    </label>
                    <input
                      type="email"
                      value={empEmail}
                      onChange={(e) => setEmpEmail(e.target.value)}
                      placeholder="staff@store.com"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'পদবি *' : 'Job Title / Designation *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={empJobTitle}
                      onChange={(e) => setEmpJobTitle(e.target.value)}
                      placeholder={isBn ? 'যেমন: স্টোর ম্যানেজার, ক্যাশিয়ার' : 'e.g. Store Manager, Cashier'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'বিভাগ' : 'Department'}
                    </label>
                    <select
                      value={empDepartment}
                      onChange={(e) => setEmpDepartment(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="Sales & POS">{deptLabel('Sales & POS')}</option>
                      <option value="Operations">{deptLabel('Operations')}</option>
                      <option value="Inventory">{deptLabel('Inventory')}</option>
                      <option value="Accounts">{deptLabel('Accounts')}</option>
                      <option value="Kitchen / Service">{deptLabel('Kitchen / Service')}</option>
                      <option value="General Staff">{deptLabel('General Staff')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'যোগদানের তারিখ *' : 'Joining Date *'}
                    </label>
                    <input
                      type="date"
                      required
                      value={empJoiningDate}
                      onChange={(e) => setEmpJoiningDate(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'বেতন কাঠামোর ধরন' : 'Salary Structure Type'}
                    </label>
                    <select
                      value={empSalaryType}
                      onChange={(e) => setEmpSalaryType(e.target.value as SalaryType)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="Monthly">{isBn ? 'মাসিক বেতন' : 'Monthly Salary'}</option>
                      <option value="Weekly">{isBn ? 'সাপ্তাহিক মজুরি' : 'Weekly Wage'}</option>
                      <option value="Daily">{isBn ? 'দৈনিক হার' : 'Daily Rate'}</option>
                      <option value="Hourly">{isBn ? 'ঘণ্টাভিত্তিক হার' : 'Hourly Rate'}</option>
                      <option value="Custom">{isBn ? 'কাস্টম / কমিশন' : 'Custom / Commission'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'মূল বেতনের পরিমাণ' : 'Base Salary Amount'} ({displayCurrency}) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={empBaseSalary}
                      onChange={(e) => setEmpBaseSalary(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'কর্মচারীর অবস্থা' : 'Employee Status'}
                    </label>
                    <select
                      value={empStatus}
                      onChange={(e) => setEmpStatus(e.target.value as EmployeeStatus)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="Active">{statusLabel('Active')}</option>
                      <option value="On Leave">{statusLabel('On Leave')}</option>
                      <option value="Terminated">{isBn ? 'চাকরিচ্যুত / নিষ্ক্রিয়' : 'Terminated / Inactive'}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {isBn ? 'নোট / মন্তব্য' : 'Notes / Comments'}
                  </label>
                  <textarea
                    rows={2}
                    value={empNotes}
                    onChange={(e) => setEmpNotes(e.target.value)}
                    placeholder={isBn ? 'অতিরিক্ত বিবরণ, জরুরি যোগাযোগ...' : 'Additional details, emergency contacts...'}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                  />
                </div>
              </div>

              <div className="p-5 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsEmployeeModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEmployee}
                  className="px-5 py-2 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] disabled:opacity-50 text-xs font-bold text-white shadow-md shadow-[#ff5c01]/20 cursor-pointer"
                >
                  {isSavingEmployee ? (isBn ? 'সংরক্ষণ করা হচ্ছে…' : 'Saving…') : editingEmployee ? (isBn ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Changes') : isBn ? 'কর্মচারী যোগ করুন' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: DISBURSE SALARY PAYMENT */}
      {isPayModalOpen && selectedEmployeeForPay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl my-auto text-slate-200">
            <div className="p-6 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-400" />
                  <span>{isBn ? 'বেতন পরিশোধ' : 'Salary Payment'} — {selectedEmployeeForPay.fullName}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isBn ? 'সময়কাল:' : 'Period:'} {payPeriod} • {isBn ? 'পদবি:' : 'Designation:'} {selectedEmployeeForPay.jobTitle}
                </p>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setIsPayModalOpen(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProcessPayment}>
              <div className="p-6 max-h-[65vh] overflow-y-auto custom-scrollbar space-y-4">
                {duplicatePeriodPayments.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-medium flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {language === 'bn'
                        ? `এই কর্মচারীর ${payPeriod} মাসের পেমেন্ট ইতিমধ্যে আছে (মোট দেওয়া ${formatMoney(duplicatePeriodPaidTotal)})।${(selectedEmployeeForPay.salaryType || 'Monthly') === 'Monthly' ? ' মাসিক বেতন একই মাসে দ্বিতীয়বার দেওয়া যাবে না — আগের পরিশোধটি সম্পাদনা করুন।' : ' সংরক্ষণের আগে নিশ্চিত করা হবে।'}`
                        : `This employee already has a payment for ${payPeriod} (${formatMoney(duplicatePeriodPaidTotal)} paid).${(selectedEmployeeForPay.salaryType || 'Monthly') === 'Monthly' ? ' A second monthly payment is blocked — edit the existing payment instead.' : ' You will be asked to confirm before saving.'}`}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'মূল বেতন' : 'Base Salary'} ({displayCurrency})
                    </label>
                    <input
                      type="number"
                      value={payBaseSalary}
                      onChange={(e) => setPayBaseSalary(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'বোনাস / উৎসব' : 'Bonus / Festival'} ({displayCurrency})
                    </label>
                    <input
                      type="number"
                      value={payBonus}
                      onChange={(e) => setPayBonus(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-emerald-400 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'অতিরিক্ত কাজের ঘণ্টা' : 'Overtime Hours'}
                    </label>
                    <input
                      type="number"
                      value={payOvertimeHours}
                      onChange={(e) => {
                        const hours = Number(e.target.value);
                        setPayOvertimeHours(hours);
                        setPayOvertimeAmount(hours * payOvertimeRate);
                      }}
                      placeholder="0"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'প্রতি ঘণ্টায় অতিরিক্ত কাজের হার' : 'Overtime Rate / Hour'}
                    </label>
                    <input
                      type="number"
                      value={payOvertimeRate}
                      onChange={(e) => {
                        const rate = Number(e.target.value);
                        setPayOvertimeRate(rate);
                        setPayOvertimeAmount(payOvertimeHours * rate);
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'অতিরিক্ত কাজের পরিমাণ' : 'Overtime Amount'} ({displayCurrency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={payOvertimeAmount}
                      onChange={(e) => setPayOvertimeAmount(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'অগ্রিম কর্তন' : 'Advance Deduction'} ({displayCurrency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={maxAdvanceDeduction}
                      value={payAdvanceDeduction}
                      onChange={(e) => setPayAdvanceDeduction(Number(e.target.value))}
                      placeholder="0"
                      aria-describedby="advance-deduction-hint"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-rose-400 font-bold"
                    />
                    <span id="advance-deduction-hint" className="text-[11px] text-slate-400 mt-1 block">
                      {isBn ? 'অমীমাংসিত অগ্রিমের ব্যালেন্স:' : 'Unsettled advance balance:'} {formatMoney(unsettledAdvanceForPay)}
                      {existingPaymentRecord
                        ? isBn
                          ? ` (+ ${formatMoney(existingPaymentRecord.advance || 0)} এই পরিশোধে ইতিমধ্যে কাটা হয়েছে)`
                          : ` (+ ${formatMoney(existingPaymentRecord.advance || 0)} already deducted in this payment)`
                        : ''}
                      {isBn ? '। মীমাংসিত অগ্রিম আর কখনো কাটা হয় না।' : '. Settled advances are never deducted again.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'অন্যান্য কর্তন' : 'Other Deductions'} ({displayCurrency})
                    </label>
                    <input
                      type="number"
                      value={payDeduction}
                      onChange={(e) => setPayDeduction(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-rose-400 font-bold"
                    />
                  </div>
                </div>

                {/* Net Salary Calculation Box */}
                <div className="bg-slate-850 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>{isBn ? 'মূল' : 'Base'} ({formatMoney(payBaseSalary)}) + {isBn ? 'বোনাস' : 'Bonus'} ({formatMoney(payBonus)}) + {isBn ? 'অতিরিক্ত কাজ' : 'Overtime'} ({formatMoney(calculatedOvertime)}) - {isBn ? 'কর্তন' : 'Deductions'} ({formatMoney(payDeduction)})</span>
                    <span>{formatMoney(grossSalary)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-semibold text-slate-200">
                    <span>{isBn ? 'মোট বেতন খরচ:' : 'Total Salary Cost (Gross):'}</span>
                    <span>{formatMoney(grossSalary)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-rose-400">
                    <span>{isBn ? 'বাদ: আগেই দেওয়া অগ্রিম (অগ্রিম দেওয়ার সময় খরচ ধরা হয়েছে)' : 'Less Advance Already Paid (expensed when advance was given)'}</span>
                    <span>-{formatMoney(advanceDeductionClamped)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-white pt-2 border-t border-slate-700">
                    <span>{isBn ? 'এখন নিট নগদ পরিশোধযোগ্য:' : 'Net Cash Payable Now:'}</span>
                    <span className="text-emerald-400">{formatMoney(calculatedNetSalary)}</span>
                  </div>
                  {previouslyPaid > 0 && (
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>{isBn ? 'এই বেতনের বিপরীতে ইতিমধ্যে পরিশোধিত:' : 'Already Paid Against This Salary:'}</span>
                      <span>{formatMoney(previouslyPaid)}</span>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400">
                    {isBn ? `অগ্রিম ${formatMoney(advanceDeductionClamped)} + নিট নগদ ${formatMoney(calculatedNetSalary)} = মোট বেতন খরচ ${formatMoney(grossSalary)}। অগ্রিম দেওয়ার সময় একবারই খরচ ধরা হয়।` : `Advance ${formatMoney(advanceDeductionClamped)} + net cash ${formatMoney(calculatedNetSalary)} = total salary cost ${formatMoney(grossSalary)}. The advance is expensed once, when it was paid.`}
                  </p>
                </div>

                {/* Payment Amount & Method */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'এখন পরিশোধের পরিমাণ' : 'Amount Paying Now'} ({displayCurrency}) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      max={Math.max(0, calculatedNetSalary - previouslyPaid)}
                      value={payPaidAmount}
                      onChange={(e) => setPayPaidAmount(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-emerald-600/60 rounded-xl px-3 py-2 text-xs text-emerald-400 font-black text-base"
                    />
                    {remainingDue > 0 && (
                      <span className="text-[11px] text-amber-400 mt-1 block">
                        {isBn ? `${formatMoney(remainingDue)} অবশিষ্ট ব্যালেন্স আংশিক হিসেবে অনুসরণ করা হবে।` : `Remaining balance of ${formatMoney(remainingDue)} will be tracked as Partial.`}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}
                    </label>
                    <select
                      value={payPaymentMethod}
                      onChange={(e) => setPayPaymentMethod(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="Cash">{isBn ? 'হাতে নগদ' : 'Cash In Hand'}</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Rocket">Rocket</option>
                      <option value="Bank Transfer">{methodLabel('Bank Transfer')}</option>
                    </select>
                  </div>
                </div>

                {/* Expense Sync Checkbox */}
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-850 border border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paySyncExpense}
                    onChange={(e) => setPaySyncExpense(e.target.checked)}
                    className="rounded text-emerald-500 focus:ring-emerald-500"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-white">{isBn ? 'পরিশোধিত নিট নগদ ব্যবসায়িক খরচ (বেতন) হিসেবে লিখুন' : 'Record Net Cash Paid as Business Expense (Salary)'}</p>
                    <p className="text-slate-400 text-[11px]">
                      {isBn ? 'এখানে শুধু এখন পরিশোধিত নগদ খরচ ধরা হয়। অগ্রিম দেওয়ার সময়ই খরচ ধরা হয়েছে, তাই মোট বেতন খরচ একবারই গণনা হয়।' : 'Only the cash paid now is expensed here. The advance was already expensed when it was given, so total salary cost is counted once.'}
                    </p>
                  </div>
                </label>
              </div>

              <div className="p-5 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isProcessingPayment}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  {isProcessingPayment ? (isBn ? 'প্রক্রিয়া হচ্ছে…' : 'Processing…') : isBn ? `পরিশোধ নিশ্চিত করুন (${formatMoney(payingNowClamped)})` : `Confirm Disbursement (${formatMoney(payingNowClamped)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RECORD ADJUSTMENT / ADVANCE */}
      {isAdjustmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl my-auto text-slate-200">
            <div className="p-6 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-400" />
                <span>{isBn ? 'অগ্রিম / সমন্বয় লিখুন' : 'Record Advance / Adjustment'}</span>
              </h2>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setIsAdjustmentModalOpen(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment}>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {isBn ? 'কর্মচারী বেছে নিন *' : 'Select Employee *'}
                  </label>
                  <select
                    required
                    value={adjEmployeeId}
                    onChange={(e) => setAdjEmployeeId(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                  >
                    <option value="">{isBn ? '-- কর্মচারী বেছে নিন --' : '-- Choose Employee --'}</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName} ({e.employeeId} - {e.jobTitle})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'সমন্বয়ের ধরন' : 'Adjustment Type'}
                    </label>
                    <select
                      value={adjType}
                      onChange={(e) => setAdjType(e.target.value as any)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="advance">{isBn ? 'বেতন অগ্রিম' : 'Salary Advance'}</option>
                      <option value="bonus">{isBn ? 'উৎসব / কর্মদক্ষতা বোনাস' : 'Festival / Performance Bonus'}</option>
                      <option value="commission">{isBn ? 'বিক্রয় কমিশন' : 'Sales Commission'}</option>
                      <option value="deduction">{isBn ? 'শৃঙ্খলাজনিত কর্তন' : 'Disciplinary Deduction'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'পরিমাণ' : 'Amount'} ({displayCurrency}) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {isBn ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={adjDate}
                    onChange={(e) => setAdjDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {isBn ? 'কারণ / বিবরণ' : 'Reason / Description'}
                  </label>
                  <textarea
                    rows={2}
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder={isBn ? 'যেমন: পরিবারের চিকিৎসা খরচের জন্য জরুরি অগ্রিম...' : 'e.g. Emergency advance for family medical expenses...'}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs text-white"
                  />
                </div>
              </div>

              <div className="p-5 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAdjustmentModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdjustment}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-bold text-white shadow-md shadow-amber-600/20 cursor-pointer"
                >
                  {isSavingAdjustment ? (isBn ? 'সংরক্ষণ করা হচ্ছে…' : 'Saving…') : isBn ? 'রেকর্ড সংরক্ষণ করুন' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINT PAYSLIP MODAL */}
      {printPayslipRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-black uppercase tracking-wider text-slate-900">
                  {user?.brandName || (isBn ? 'YearInvo স্টোর' : 'YearInvo Store')}
                </h2>
                <p className="text-xs text-slate-500">{isBn ? 'আনুষ্ঠানিক বেতন স্লিপ' : 'Official Salary Payslip'}</p>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setPrintPayslipRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700 print:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs py-2 border-b">
              <div>
                <span className="text-slate-500">{isBn ? 'কর্মচারীর নাম:' : 'Employee Name:'}</span>
                <p className="font-bold">{printPayslipRecord.employeeName}</p>
              </div>
              <div>
                <span className="text-slate-500">{isBn ? 'বেতনের সময়কাল:' : 'Pay Period:'}</span>
                <p className="font-bold">{printPayslipRecord.period}</p>
              </div>
              <div>
                <span className="text-slate-500">{isBn ? 'পরিশোধের তারিখ:' : 'Payment Date:'}</span>
                <p className="font-bold">{printPayslipRecord.paymentDate || (isBn ? 'প্রযোজ্য নয়' : 'N/A')}</p>
              </div>
              <div>
                <span className="text-slate-500">{isBn ? 'পরিশোধের মাধ্যম:' : 'Payment Method:'}</span>
                <p className="font-bold">{methodLabel(printPayslipRecord.paymentMethod)}</p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs py-2">
              <div className="flex justify-between">
                <span>{isBn ? 'মূল বেতন:' : 'Base Salary:'}</span>
                <span className="font-semibold">{formatMoney(printPayslipRecord.baseSalary)}</span>
              </div>
              {printPayslipRecord.bonus > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>{isBn ? 'বোনাস / প্রণোদনা:' : 'Bonus / Incentives:'}</span>
                  <span className="font-semibold">+{formatMoney(printPayslipRecord.bonus)}</span>
                </div>
              )}
              {printPayslipRecord.overtime > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>{isBn ? 'অতিরিক্ত কাজ:' : 'Overtime:'}</span>
                  <span className="font-semibold">+{formatMoney(printPayslipRecord.overtime)}</span>
                </div>
              )}
              {printPayslipRecord.advance > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>{isBn ? 'অগ্রিম কর্তন (আগেই পরিশোধিত):' : 'Advance Deducted (already paid earlier):'}</span>
                  <span className="font-semibold">-{formatMoney(printPayslipRecord.advance)}</span>
                </div>
              )}
              {printPayslipRecord.deduction > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>{isBn ? 'অন্যান্য কর্তন:' : 'Other Deductions:'}</span>
                  <span className="font-semibold">-{formatMoney(printPayslipRecord.deduction)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black border-t pt-2 mt-2">
                <span>{isBn ? 'নিট নগদ পরিশোধযোগ্য (অগ্রিমের পর):' : 'Net Cash Payable (after advance):'}</span>
                <span>{formatMoney(printPayslipRecord.netSalary)}</span>
              </div>
              <div className="flex justify-between text-sm font-black text-emerald-700">
                <span>{isBn ? 'পরিশোধিত পরিমাণ:' : 'Amount Paid:'}</span>
                <span>{formatMoney(printPayslipRecord.paidAmount)}</span>
              </div>
              {printPayslipRecord.remainingAmount > 0 && (
                <div className="flex justify-between text-xs font-bold text-amber-700">
                  <span>{isBn ? 'অবশিষ্ট ব্যালেন্স:' : 'Remaining Balance:'}</span>
                  <span>{formatMoney(printPayslipRecord.remainingAmount)}</span>
                </div>
              )}
            </div>

            <div className="border-t pt-4 flex items-center justify-between text-xs print:hidden">
              <span className="text-slate-400">{isBn ? 'YearInvo দিয়ে সিস্টেমে তৈরি' : 'System generated via YearInvo'}</span>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{isBn ? 'নথি ছাপুন' : 'Print Document'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
