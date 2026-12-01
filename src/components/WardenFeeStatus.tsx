import { useState } from 'react';
import {
  Receipt,
  CheckCircle2,
  Clock,
  Users,
  AlertCircle,
  Loader2,
  Download,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';

import type {
  Student,
  Hostel,
  Bill,
  Absence,
  AlumniAttendance,
  MessLeave,
  ExpenseItem,
  ExpenseItemType,
} from '@/lib/supabase';

import { supabase } from '@/lib/supabase';

import {
  formatCurrency,
  getDaysInMonth,
  getMonthName,
  formatMonthLabel,
  dateRange,
} from '@/lib/utils';

import { EmptyState, ErrorBanner } from '@/components/Feedback';

const BILLING_DAYS = 31;

type BillingSnapshot = {
  students: Student[];
  bills: Bill[];
  absences: Absence[];
  alumniAttendance: AlumniAttendance[];
  messLeaves: MessLeave[];
  expenseItems: ExpenseItem[];
};

// Format local calendar dates without converting midnight to UTC.
function localBillingDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function billingPeriod(year: number, month: number) {
  const monthFirstStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const monthEndStr = localBillingDate(new Date(year, month + 1, 0));
  const billingStart = localBillingDate(new Date(year, month, getDaysInMonth(year, month) - BILLING_DAYS + 1));
  return { monthFirstStr, monthEndStr, billingStart };
}

// The screen and the PDF preview both use this same calculation.
function calculateBilling(
  { students, bills, absences, alumniAttendance, messLeaves, expenseItems }: BillingSnapshot,
  year: number,
  month: number,
) {
  const { monthFirstStr, monthEndStr, billingStart } = billingPeriod(year, month);
  const now = new Date();
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  // =====================================================
  // STUDENT CLASSIFICATION
  // =====================================================

  const permanentStudents = students.filter(
    (s) => !s.is_alumni
  );

  const alumniStudents = students.filter(
    (s) => s.is_alumni
  );

  const permanentCount = permanentStudents.length;
  const alumniCount = alumniStudents.length;

  const permanentIds = new Set(
    permanentStudents.map((s) => s.id)
  );

  const alumniIds = new Set(
    alumniStudents.map((s) => s.id)
  );

  // =====================================================
  // PERMANENT STUDENT ATTENDANCE
  // PRESERVE EXISTING 31-DAY CALCULATION
  // =====================================================

  const monthAbsences = absences.filter(
    (a) =>
      permanentIds.has(a.student_id) &&
      a.absent_date.slice(0, 10) >= billingStart &&
      a.absent_date.slice(0, 10) <= monthEndStr
  );

  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {
    for (const date of dateRange(
      ml.start_date,
      ml.end_date
    )) {
      if (
        date >= billingStart &&
        date <= monthEndStr
      ) {
        messLeaveDates.add(date);
      }
    }
  }

  const messLeaveDayCount = messLeaveDates.size;

  const permanentPresentDays =
    permanentCount * BILLING_DAYS
    - monthAbsences.length
    - messLeaveDayCount * permanentCount;

  // =====================================================
  // ALUMNI ATTENDANCE
  // =====================================================

  const validAlumniAttendance = alumniAttendance.filter(
    (a) =>
      alumniIds.has(a.student_id) &&
      a.present_date.slice(0, 10) >= monthFirstStr &&
      a.present_date.slice(0, 10) <= monthEndStr &&
      !messLeaveDates.has(a.present_date.slice(0, 10))
  );

  const alumniPresentDays = new Set(
    validAlumniAttendance.map(
      (a) => `${a.student_id}/${a.present_date.slice(0, 10)}`
    )
  ).size;

  // Include alumni days in existing denominator.

  const totalPresentDays =
    permanentPresentDays + alumniPresentDays;

  const daysByStudent = new Map<string, number>();

  for (const student of students) {

    if (student.is_alumni) {

      const presentDates = new Set(
        validAlumniAttendance
          .filter(
            (a) => a.student_id === student.id
          )
          .map(
            (a) => a.present_date.slice(0, 10)
          )
      );

      daysByStudent.set(
        student.id,
        presentDates.size
      );

    } else {

      const studentAbsences = monthAbsences.filter(
        (a) => a.student_id === student.id
      ).length;

      daysByStudent.set(
        student.id,
        BILLING_DAYS
          - studentAbsences
          - messLeaveDayCount
      );
    }
  }

  // =====================================================
  // EXPENSES
  // =====================================================

  const monthExpenseItems = expenseItems.filter(
    (item) => item.month.slice(0, 10) === monthFirstStr
  );

  const expenseByType = monthExpenseItems.reduce(
    (acc, item) => {
      acc[item.type] =
        (acc[item.type] || 0) + Number(item.amount);

      return acc;
    },
    {} as Record<ExpenseItemType, number>
  );

  const messBillTotal = expenseByType.mess_bill || 0;
  const commonBillTotal = expenseByType.common_bill || 0;
  const allowanceTotal = expenseByType.allowance || 0;
  const roomRentTotal = expenseByType.room_rent || 0;

  const totalExpense =
    messBillTotal +
    commonBillTotal +
    allowanceTotal +
    roomRentTotal;

  // =====================================================
  // EXISTING FEE FORMULA
  // =====================================================

  const messPerDayCost =
    totalPresentDays > 0
      ? Math.ceil(messBillTotal / totalPresentDays)
      : 0;

  const commonBillPerStudent =
    permanentCount > 0
      ? Math.ceil(commonBillTotal / permanentCount)
      : 0;

  const allowancePerStudent = Math.ceil(allowanceTotal);

  const roomRentPerStudent = Math.ceil(roomRentTotal);

  const currentMonthBills = bills.filter(
    (b) => b.month.slice(0, 10) === monthFirstStr
  );

  // =====================================================
  // INDIVIDUAL STUDENT FEES
  // =====================================================

  const studentFeeStatus = students.map((student) => {

    const bill = currentMonthBills.find(
      (b) => b.student_id === student.id
    );

    const liveDays = daysByStudent.get(student.id) ?? 0;

    const expectedMess = Math.ceil(
      messPerDayCost * liveDays
    );

    const expectedCommon =
      student.is_alumni ? 0 : commonBillPerStudent;

    const expectedAllowance =
      student.is_alumni ? 0 : allowancePerStudent;

    const expectedRoom =
      student.is_alumni ? 0 : roomRentPerStudent;

    const presentDays =
      bill?.present_days ?? liveDays;

    const messPortion =
      bill?.mess_amount ?? expectedMess;

    const commonPortion =
      bill?.common_amount ?? expectedCommon;

    const allowancePortion =
      bill?.allowance_amount ?? expectedAllowance;

    const roomPortion =
      bill?.room_rent_amount ?? expectedRoom;

    // Room rent remains separate.

    const calculatedAmount = Math.max(
      0,
      Math.ceil(messPortion) +
      Math.ceil(commonPortion) +
      Math.ceil(allowancePortion)
    );

    const amount =
      bill ? Math.ceil(bill.amount) : calculatedAmount;

    const needsReview = !!bill && (
      amount !== calculatedAmount ||

      bill.mess_amount == null ||
      bill.common_amount == null ||
      bill.allowance_amount == null ||
      bill.room_rent_amount == null ||

      (
        student.is_alumni &&
        (
          commonPortion !== 0 ||
          allowancePortion !== 0 ||
          roomPortion !== 0
        )
      ) ||

      (
        isCurrentMonth &&
        bill.status === 'unpaid' &&
        (
          presentDays !== liveDays ||
          messPortion !== expectedMess ||
          commonPortion !== expectedCommon ||
          allowancePortion !== expectedAllowance ||
          roomPortion !== expectedRoom
        )
      )
    );

    return {
      student,
      bill,
      presentDays,
      messPortion,
      commonPortion,
      allowancePortion,
      roomPortion,
      amount,
      needsReview,
      status: bill?.status || 'unpaid',
    };
  });

  return {
    permanentCount,
    alumniCount,
    permanentPresentDays,
    alumniPresentDays,
    totalPresentDays,
    messBillTotal,
    commonBillTotal,
    allowanceTotal,
    roomRentTotal,
    totalExpense,
    messPerDayCost,
    commonBillPerStudent,
    allowancePerStudent,
    roomRentPerStudent,
    currentMonthBills,
    studentFeeStatus,
    recordedAbsences: monthAbsences.length,
  };
}

type WardenFeeStatusProps = {
  students: Student[];
  bills: Bill[];
  absences: Absence[];
  alumniAttendance: AlumniAttendance[];
  messLeaves: MessLeave[];
  hostel: Hostel;
  expenseItems: ExpenseItem[];
  onDataChange: () => void | Promise<void>;
  loadReportData: () => Promise<BillingSnapshot>;
};

export function WardenFeeStatus({
  students,
  bills,
  absences,
  alumniAttendance,
  messLeaves,
  hostel,
  expenseItems,
  onDataChange,
  loadReportData,
}: WardenFeeStatusProps) {

  const now = new Date();

  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [viewYear, setViewYear] = useState(now.getFullYear());

  const [error, setError] = useState<string | null>(null);
  const [genResult, setGenResult] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [updatingBillId, setUpdatingBillId] = useState<string | null>(null);

  const month = viewMonth;
  const year = viewYear;

  const isCurrentMonth =
    month === now.getMonth() &&
    year === now.getFullYear();

  const { monthFirstStr, monthEndStr, billingStart } = billingPeriod(year, month);

  const busy =
    generating || resetting || updatingBillId !== null;

  function shiftMonth(delta: number) {
    const date = new Date(year, month + delta, 1);

    setViewMonth(date.getMonth());
    setViewYear(date.getFullYear());
    setError(null);
    setGenResult(null);
  }

  const {
    permanentCount,
    alumniCount,
    permanentPresentDays,
    alumniPresentDays,
    totalPresentDays,
    messBillTotal,
    commonBillTotal,
    allowanceTotal,
    roomRentTotal,
    totalExpense,
    messPerDayCost,
    commonBillPerStudent,
    allowancePerStudent,
    roomRentPerStudent,
    currentMonthBills,
    studentFeeStatus,
    recordedAbsences,
  } = calculateBilling({ students, bills, absences, alumniAttendance, messLeaves, expenseItems }, year, month);

  const totalCollected = currentMonthBills
    .filter((b) => b.status === 'paid')
    .reduce(
      (sum, b) => sum + Number(b.amount),
      0
    );

  const totalPending = studentFeeStatus
    .filter((s) => s.status !== 'paid')
    .reduce(
      (sum, s) => sum + s.amount,
      0
    );

  const billsByMonth: Record<string, Bill[]> = {};

  for (const bill of bills) {
    if (bill.month === monthFirstStr) continue;

    if (!billsByMonth[bill.month]) {
      billsByMonth[bill.month] = [];
    }

    billsByMonth[bill.month].push(bill);
  }

  // =====================================================
  // GENERATE MONTHLY BILLS
  // =====================================================

  async function handleGenerateBills() {

    if (busy) return;

    if (totalExpense <= 0) {
      setError('Add expense items first.');
      return;
    }

    if (totalPresentDays <= 0) {
      setError('No valid present days recorded.');
      return;
    }

    setGenerating(true);
    setError(null);
    setGenResult(null);

    try {

      const { data, error: err } = await supabase.rpc(
        'generate_monthly_bills',
        {
          p_hostel_id: hostel.id,
          p_month: monthFirstStr,
        }
      );

      if (err) throw err;

      if (data?.error) {
        throw new Error(data.error);
      }

      setGenResult(
        `Bills generated for ${data?.bills_inserted ?? 0} students.`
      );

      await onDataChange();

    } catch (err) {

      setError(
        (err as { message?: string }).message ||
        'Unable to generate bills.'
      );

    } finally {
      setGenerating(false);
    }
  }

  // =====================================================
  // RESET MONTHLY BILLS
  // =====================================================

  async function handleResetMonthlyBills() {

    if (busy) return;

    if (currentMonthBills.length === 0) {
      setError('There are no generated bills to clear.');
      return;
    }

    const paidCount = currentMonthBills.filter(
      (b) => b.status === 'paid'
    ).length;

    const warning =
      paidCount > 0
        ? `\n\nWARNING: ${paidCount} paid bills will also be deleted.`
        : '';

    const confirmed = window.confirm(
      `Clear all bills for ${getMonthName(month)} ${year}?` +
      '\n\nExpense items will remain.' +
      warning +
      '\n\nThis action cannot be undone.'
    );

    if (!confirmed) return;

    setResetting(true);
    setError(null);
    setGenResult(null);

    try {

      const { data, error: err } = await supabase.rpc(
        'reset_monthly_bills',
        {
          p_hostel_id: hostel.id,
          p_month: monthFirstStr,
        }
      );

      if (err) throw err;

      if (data?.error) {
        throw new Error(data.error);
      }

      setGenResult('Monthly bills cleared.');

      await onDataChange();

    } catch (err) {

      setError(
        (err as { message?: string }).message ||
        'Unable to clear monthly bills.'
      );

    } finally {
      setResetting(false);
    }
  }

  // =====================================================
  // PAYMENT STATUS
  // =====================================================

  async function toggleBillStatus(
    billId: string,
    currentStatus: string
  ) {

    if (busy) return;

    setUpdatingBillId(billId);
    setError(null);

    const newStatus =
      currentStatus === 'paid' ? 'unpaid' : 'paid';

    try {

      const { data, error: err } = await supabase
        .from('bills')
        .update({
          status: newStatus,
        })
        .eq('id', billId)
        .eq('hostel_id', hostel.id)
        .select('id');

      if (err) throw err;

      if (!data?.length) {
        throw new Error('Payment status was not updated.');
      }

      await onDataChange();

    } catch (err) {

      setError(
        (err as { message?: string }).message ||
        'Unable to update payment status.'
      );

    } finally {
      setUpdatingBillId(null);
    }
  }

  // =====================================================
  // PDF REPORT
  // =====================================================

  async function handleDownloadPDF(
    monthKey = monthFirstStr
  ) {

    if (downloading) return;

    setDownloading(true);
    setError(null);

    try {

      const [
        { default: jsPDF },
        autoTableModule,
      ] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);

      const autoTable = autoTableModule.default;

      // Refresh from Supabase before exporting; never use stale dashboard attendance.
      const snapshot = await loadReportData();
      const [pdfYear, pdfMonth] = monthKey.split('-').map(Number);
      if (!Number.isInteger(pdfYear) || pdfMonth < 1 || pdfMonth > 12 || !Number.isInteger(pdfMonth)) {
        throw new Error('Invalid billing month.');
      }
      const monthLabel = `${getMonthName(pdfMonth - 1)} ${pdfYear}`;
      const report = calculateBilling(snapshot, pdfYear, pdfMonth - 1);
      const selectedBills = report.currentMonthBills;

      // Generated bills are financial records: keep their saved values and payment status.
      // If there are no generated bills, calculate each student's preview from fresh attendance.
      const rows = (selectedBills.length > 0
        ? selectedBills.map((bill) => {
            const student = snapshot.students.find((s) => s.id === bill.student_id);
            return {
              name: (student?.full_name || 'Unknown Student') + (student?.is_alumni ? ' (Alumni)' : ''),
              days: Number(bill.present_days),
              mess: Number(bill.mess_amount ?? 0),
              common: Number(bill.common_amount ?? 0),
              allowance: Number(bill.allowance_amount ?? 0),
              room: Number(bill.room_rent_amount ?? 0),
              amount: Number(bill.amount),
              status: bill.status,
            };
          })
        : report.studentFeeStatus.map((s) => ({
            name: s.student.full_name + (s.student.is_alumni ? ' (Alumni)' : ''),
            days: Number(s.presentDays),
            mess: Number(s.messPortion),
            common: Number(s.commonPortion),
            allowance: Number(s.allowancePortion),
            room: Number(s.roomPortion),
            amount: Number(s.amount),
            status: s.status,
          })))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (rows.length === 0) {
        throw new Error('No bills available to export.');
      }

      if (rows.some((row) => ![row.days, row.mess, row.common, row.allowance, row.room, row.amount].every(Number.isFinite))) {
        throw new Error('Invalid attendance or bill amount. Please check the source records.');
      }

      const fmt = (value: number) =>
        'Rs. ' + Math.ceil(value).toLocaleString('en-IN');

      const doc = new jsPDF({
        orientation: 'landscape',
      });

      const pageWidth = doc.internal.pageSize.getWidth();

      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(13, 148, 136);
      doc.text(hostel.name, 14, 20);

      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);

      doc.text(
        `Monthly Bill Report - ${monthLabel}` +
        (selectedBills.length === 0 ? ` (Preview - ${report.recordedAbsences} absence records)` : ''),
        14,
        29
      );

      const total = rows.reduce(
        (sum, row) => sum + Math.ceil(row.amount),
        0
      );

      const collected = rows
        .filter((row) => row.status === 'paid')
        .reduce(
          (sum, row) => sum + Math.ceil(row.amount),
          0
        );

      const roomRent = rows.reduce(
        (sum, row) => sum + Math.ceil(row.room),
        0
      );

      autoTable(doc, {
        startY: 36,
        head: [[
          'Total Billed',
          'Collected',
          'Pending',
          'Room Rent (Separate)',
        ]],
        body: [[
          fmt(total),
          fmt(collected),
          fmt(total - collected),
          fmt(roomRent),
        ]],
        headStyles: {
          fillColor: [13, 148, 136],
        },
        margin: {
          left: 14,
          right: 14,
        },
      });

      const finalY = (
        doc as unknown as {
          lastAutoTable: { finalY: number };
        }
      ).lastAutoTable.finalY;

      autoTable(doc, {
        startY: finalY + 10,

        head: [[
          '#',
          'Student Name',
          'Days',
          'Mess',
          'Common',
          'Allowance',
          'Room Rent',
          'Total',
          'Status',
        ]],

        body: rows.map((row, index) => [
          String(index + 1),
          row.name,
          String(row.days),
          fmt(row.mess),
          fmt(row.common),
          fmt(row.allowance),
          fmt(row.room),
          fmt(row.amount),
          row.status === 'paid' ? 'Paid' : 'Unpaid',
        ]),

        headStyles: {
          fillColor: [13, 148, 136],
          fontSize: 9,
        },

        bodyStyles: {
          fontSize: 9,
        },

        margin: {
          left: 14,
          right: 14,
        },
      });

      const pages = doc.getNumberOfPages();

      for (let i = 1; i <= pages; i++) {

        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);

        doc.text(
          `Generated by Tiffora | Page ${i} of ${pages}`,
          pageWidth / 2,
          doc.internal.pageSize.getHeight() - 7,
          { align: 'center' }
        );
      }

      doc.save(
        `${hostel.name.replace(/[^a-zA-Z0-9]/g, '_')}_${monthLabel.replace(/\s+/g, '_')}_Bills.pdf`
      );

    } catch (err) {

      setError(
        (err as { message?: string }).message ||
        'Unable to download PDF.'
      );

    } finally {
      setDownloading(false);
    }
  }

  // =====================================================
  // USER INTERFACE
  // =====================================================

  return (
    <div className="space-y-4 animate-fade-in">

      <h2 className="text-lg font-bold text-slate-900">
        Fee Status
      </h2>

      {error && (
        <ErrorBanner message={error} />
      )}

      {genResult && (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3">
          <p className="text-sm font-medium text-emerald-700">
            {genResult}
          </p>
        </div>
      )}

      {/* Month Navigation */}

      <div className="flex items-center justify-between rounded-2xl bg-white border border-slate-100 shadow-sm px-4 py-3">

        <button
          disabled={busy}
          onClick={() => shiftMonth(-1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
        >
          <ChevronLeft size={20} />
        </button>

        <div className="text-center">

          <p className="text-sm font-bold text-slate-900">
            {getMonthName(month)} {year}
          </p>

          {isCurrentMonth && (
            <p className="text-[11px] font-medium text-teal-600">
              Current Month
            </p>
          )}

        </div>

        <button
          disabled={busy}
          onClick={() => shiftMonth(1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
        >
          <ChevronRight size={20} />
        </button>

      </div>

      {/* Clear Bills */}

      {currentMonthBills.length > 0 && (
        <button
          disabled={busy}
          onClick={handleResetMonthlyBills}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
        >

          {resetting
            ? <Loader2 size={17} className="animate-spin" />
            : <Trash2 size={17} />
          }

          {resetting
            ? 'Clearing bills...'
            : `Clear All Bills for ${getMonthName(month)} ${year}`
          }

        </button>
      )}

      {/* Billing Breakdown */}

      <div className="rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 p-5 text-white shadow-lg">

        <p className="mb-4 text-sm text-slate-300">
          {getMonthName(month)} {year} — Billing Breakdown
        </p>

        <div className="space-y-3 text-sm">

          <div className="flex justify-between">
            <span className="text-slate-400">Mess Bill</span>
            <span className="font-semibold">
              {formatCurrency(messBillTotal)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">Common Bill</span>
            <span className="font-semibold">
              {formatCurrency(commonBillTotal)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">Allowance</span>
            <span className="font-semibold">
              {formatCurrency(allowanceTotal)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">Room Rent</span>
            <span className="font-semibold">
              {formatCurrency(roomRentTotal)}
            </span>
          </div>

          <div className="flex justify-between border-t border-slate-700 pt-3">
            <span className="font-medium text-slate-300">
              Total Expense
            </span>
            <span className="font-bold">
              {formatCurrency(totalExpense)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Permanent Students
            </span>
            <span>{permanentCount}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Alumni
            </span>
            <span>{alumniCount}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Permanent Present Days
            </span>
            <span className="font-semibold">
              {permanentPresentDays}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">Recorded Absences</span>
            <span className="font-semibold">{recordedAbsences}</span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Alumni Present Days
            </span>
            <span className="font-semibold text-teal-300">
              {alumniPresentDays}
            </span>
          </div>

          <div className="flex justify-between border-t border-slate-700 pt-3">
            <span className="font-medium text-slate-300">
              Total Present Days
            </span>
            <span className="font-bold text-teal-300">
              {totalPresentDays}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Mess Cost Per Day
            </span>
            <span className="font-bold text-teal-300">
              {formatCurrency(messPerDayCost)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Common Bill Per Student
            </span>
            <span className="font-semibold text-blue-300">
              {formatCurrency(commonBillPerStudent)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Allowance Per Student
            </span>
            <span className="font-semibold text-amber-300">
              {formatCurrency(allowancePerStudent)}
            </span>
          </div>

          <div className="flex justify-between">
            <span className="text-slate-400">
              Room Rent Per Student
            </span>
            <span className="font-semibold text-violet-300">
              {formatCurrency(roomRentPerStudent)}
            </span>
          </div>

        </div>

        {alumniCount > 0 && (
          <div className="mt-4 rounded-xl bg-white/10 p-3">
            <p className="text-xs text-teal-100">
              Alumni present days are included in the mess rate.
              Alumni do not pay common bills, allowance or room rent.
            </p>
          </div>
        )}

        {totalExpense <= 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/10 p-3">
            <AlertCircle size={16} className="text-amber-400" />
            <p className="text-xs text-amber-300">
              Add expense items from the Home tab.
            </p>
          </div>
        )}

      </div>

      {/* Collection Summary */}

      <div className="grid grid-cols-2 gap-3">

        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-4 text-white shadow-lg">

          <CheckCircle2 className="h-5 w-5 mb-2 text-emerald-100" />

          <p className="text-2xl font-bold">
            {formatCurrency(totalCollected)}
          </p>

          <p className="text-xs text-emerald-100">
            Collected
          </p>

        </div>

        <div className="rounded-2xl bg-white border border-slate-100 p-4 shadow-sm">

          <Clock className="h-5 w-5 mb-2 text-amber-500" />

          <p className="text-2xl font-bold text-slate-900">
            {formatCurrency(totalPending)}
          </p>

          <p className="text-xs text-slate-500">
            Pending / Estimated
          </p>

        </div>

      </div>

      {/* Billing Period */}

      <div className="card">

        <p className="text-sm font-bold text-slate-900">
          Billing Period
        </p>

        <p className="mt-1 text-xs text-slate-500">
          Permanent: {billingStart} to {monthEndStr}
          {' '}(31 days)
        </p>

        {alumniCount > 0 && (
          <p className="mt-1 text-xs text-teal-600">
            Alumni: marked present dates between
            {' '}{monthFirstStr} and {monthEndStr}
          </p>
        )}

      </div>

      {/* Generate Bills and PDF */}

      <div className="flex gap-3">

        <button
          disabled={
            busy ||
            totalExpense <= 0 ||
            totalPresentDays <= 0 ||
            students.length === 0
          }
          onClick={handleGenerateBills}
          className="btn-primary flex-1 disabled:opacity-50"
        >

          <span className="flex items-center justify-center gap-2">

            {generating
              ? <Loader2 size={18} className="animate-spin" />
              : <Receipt size={18} />
            }

            {generating ? 'Generating...' : 'Generate Bills'}

          </span>

        </button>

        <button
          disabled={downloading || busy}
          onClick={() => handleDownloadPDF()}
          className="btn-secondary px-4"
        >

          <span className="flex items-center justify-center gap-2">

            {downloading
              ? <Loader2 size={18} className="animate-spin" />
              : <Download size={18} />
            }

            PDF

          </span>

        </button>

      </div>

      {/* Individual Students */}

      {students.length === 0 ? (

        <EmptyState
          icon={Users}
          title="No Students"
          description="Add students to view their fees."
        />

      ) : (

        <div className="space-y-3">

          <p className="text-sm font-semibold text-slate-700">
            Individual Student Fees
          </p>

          {studentFeeStatus.map((s) => (

            <div key={s.student.id} className="card">

              <div className="flex items-center justify-between gap-3">

                <div className="min-w-0">

                  <p className="text-sm font-bold text-slate-900 truncate">
                    {s.student.full_name}
                  </p>

                  {s.student.is_alumni && (
                    <p className="text-[11px] font-semibold text-violet-600">
                      Alumni · Mess Fees Only
                    </p>
                  )}

                  <p className="mt-1 text-xs text-slate-500">
                    {s.presentDays} present days
                  </p>

                  <div className="mt-2 space-y-1">

                    <p className="text-[11px] text-slate-500">
                      Mess: {formatCurrency(s.messPortion)}
                    </p>

                    {(!s.student.is_alumni || s.commonPortion !== 0) && (
                      <p className="text-[11px] text-slate-500">
                        Common: {formatCurrency(s.commonPortion)}
                      </p>
                    )}

                    {(!s.student.is_alumni || s.allowancePortion !== 0) && (
                      <p className="text-[11px] text-amber-600">
                        Allowance: {formatCurrency(s.allowancePortion)}
                      </p>
                    )}

                    {(!s.student.is_alumni || s.roomPortion !== 0) && (
                      <p className="text-[11px] text-slate-500">
                        Room Rent (Separate): {formatCurrency(s.roomPortion)}
                      </p>
                    )}

                  </div>

                </div>

                <div className="shrink-0 text-right">

                  <p className="text-base font-bold text-slate-900">
                    {formatCurrency(s.amount)}
                  </p>

                  {s.needsReview && (
                    <p className="mt-1 text-[11px] text-amber-600">
                      {s.status === 'paid'
                        ? 'Review Paid Bill'
                        : 'Regenerate Bill'
                      }
                    </p>
                  )}

                  {s.bill ? (

                    <button
                      disabled={
                        busy ||
                        (
                          s.needsReview &&
                          s.status !== 'paid'
                        )
                      }
                      onClick={() =>
                        toggleBillStatus(
                          s.bill!.id,
                          s.status
                        )
                      }
                      className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold disabled:opacity-50 ${
                        s.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >

                      {updatingBillId === s.bill.id
                        ? <Loader2 size={12} className="animate-spin" />
                        : s.status === 'paid'
                          ? <CheckCircle2 size={12} />
                          : <Clock size={12} />
                      }

                      {s.status === 'paid' ? 'Paid' : 'Pending'}

                    </button>

                  ) : (

                    <p className="mt-2 text-[11px] text-amber-600">
                      Generate Bill First
                    </p>

                  )}

                </div>

              </div>

            </div>

          ))}

        </div>

      )}

      {/* Previous Month Bills */}

      {Object.keys(billsByMonth)
        .sort()
        .reverse()
        .map((monthKey) => (

          <div key={monthKey} className="space-y-3">

            <div className="flex items-center justify-between">

              <p className="text-sm font-semibold text-slate-700">
                {formatMonthLabel(monthKey)}
              </p>

              <button
                disabled={downloading}
                onClick={() => handleDownloadPDF(monthKey)}
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600"
              >
                <Download size={14} />
                PDF
              </button>

            </div>

            {billsByMonth[monthKey].map((bill) => {

              const student = students.find(
                (s) => s.id === bill.student_id
              );

              return (

                <div key={bill.id} className="card">

                  <div className="flex items-center justify-between">

                    <div>

                      <p className="text-sm font-bold text-slate-900">
                        {student?.full_name || 'Unknown Student'}
                      </p>

                      {student?.is_alumni && (
                        <p className="text-[11px] text-violet-600">
                          Alumni
                        </p>
                      )}

                      <p className="mt-1 text-xs text-slate-500">
                        {bill.present_days} present days
                      </p>

                    </div>

                    <div className="text-right">

                      <p className="text-base font-bold text-slate-900">
                        {formatCurrency(bill.amount)}
                      </p>

                      <button
                        disabled={busy}
                        onClick={() =>
                          toggleBillStatus(
                            bill.id,
                            bill.status
                          )
                        }
                        className={`mt-1 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                          bill.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-amber-50 text-amber-600'
                        }`}
                      >

                        {updatingBillId === bill.id
                          ? <Loader2 size={12} className="animate-spin" />
                          : bill.status === 'paid'
                            ? <CheckCircle2 size={12} />
                            : <Clock size={12} />
                        }

                        {bill.status === 'paid' ? 'Paid' : 'Unpaid'}

                      </button>

                    </div>

                  </div>

                </div>

              );

            })}

          </div>

        ))}

    </div>
  );
}