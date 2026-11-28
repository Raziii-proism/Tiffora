import { useState } from 'react';
import {
  Calculator,
  UserPlus,
  Users,
  ChevronRight,
  CalendarCheck,
  Clock,
  CalendarOff,
  Trash2,
  Loader2,
  UserCheck,
  Plus,
  Pencil,
  Copy,
} from 'lucide-react';

import type {
  Hostel,
  Student,
  Absence,
  MessLeave,
  ExpenseItem,
  ExpenseItemType,
  AlumniAttendance,
} from '@/lib/supabase';

import { supabase } from '@/lib/supabase';

import {
  formatCurrency,
  getDaysInMonth,
  getMonthName,
  formatDate,
} from '@/lib/utils';

import {
  billingDates,
  monthDates,
} from '@/lib/alumniAttendance';

import { ErrorBanner } from '@/components/Feedback';
import { CopyPreviousExpensesModal } from '@/components/CopyPreviousExpensesModal';


type WardenHomeProps = {
  hostel: Hostel;
  students: Student[];
  studentCount: number;
  absences: Absence[];
  messLeaves: MessLeave[];
  expenseItems: ExpenseItem[];
  alumniAttendance: AlumniAttendance[];
  onSettings: () => void;
  onStudents: () => void;
  onDataChange: () => void;
};


const EXPENSE_TYPES: {
  value: ExpenseItemType;
  label: string;
  color: string;
}[] = [
  {
    value: 'common_bill',
    label: 'Common Bill',
    color: 'bg-blue-50 text-blue-600 border-blue-200',
  },
  {
    value: 'mess_bill',
    label: 'Mess Bill',
    color: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  },
  {
    value: 'allowance',
    label: 'Allowance',
    color: 'bg-amber-50 text-amber-600 border-amber-200',
  },
  {
    value: 'room_rent',
    label: 'Room Rent',
    color: 'bg-violet-50 text-violet-600 border-violet-200',
  },
];


function typeLabel(type: ExpenseItemType): string {
  return EXPENSE_TYPES.find(
    (t) => t.value === type
  )?.label || type;
}


function typeColor(type: ExpenseItemType): string {
  return EXPENSE_TYPES.find(
    (t) => t.value === type
  )?.color ||
    'bg-slate-50 text-slate-600 border-slate-200';
}


export function WardenHome({
  hostel,
  students,
  studentCount,
  absences,
  messLeaves,
  expenseItems,
  alumniAttendance,
  onStudents,
  onDataChange,
}: WardenHomeProps) {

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


  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);


  const [showExpenseForm, setShowExpenseForm] =
    useState(false);

  const [editingExpense, setEditingExpense] =
    useState<ExpenseItem | null>(null);

  const [expenseLabel, setExpenseLabel] =
    useState('');

  const [expenseType, setExpenseType] =
    useState<ExpenseItemType>('mess_bill');

  const [expenseAmount, setExpenseAmount] =
    useState('');

  const [expenseSaving, setExpenseSaving] =
    useState(false);

  const [expenseError, setExpenseError] =
    useState<string | null>(null);

  const [removingExpenseId, setRemovingExpenseId] =
    useState<string | null>(null);


  const [selectedMonthStr, setSelectedMonthStr] =
    useState(() => {
      const n = new Date();

      return `${n.getFullYear()}-${String(
        n.getMonth() + 1
      ).padStart(2, '0')}-01`;
    });


  const [expenseMonth, setExpenseMonth] =
    useState(() => {
      const n = new Date();

      return `${n.getFullYear()}-${String(
        n.getMonth() + 1
      ).padStart(2, '0')}-01`;
    });


  const [showCopyPrevModal, setShowCopyPrevModal] =
    useState(false);


  const [showLeave, setShowLeave] =
    useState(false);

  const [leaveStart, setLeaveStart] =
    useState('');

  const [leaveEnd, setLeaveEnd] =
    useState('');

  const [leaveReason, setLeaveReason] =
    useState('');

  const [leaveSaving, setLeaveSaving] =
    useState(false);

  const [leaveError, setLeaveError] =
    useState<string | null>(null);

  const [removingLeaveId, setRemovingLeaveId] =
    useState<string | null>(null);


  const now = new Date();

  const month = now.getMonth();

  const year = now.getFullYear();

  const daysInMonth = getDaysInMonth(year, month);

  const todayStr = formatDate(now);


  // =====================================================
  // MESS LEAVE DATES
  // =====================================================

  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {

    const start = new Date(
      ml.start_date + 'T00:00:00'
    );

    const end = new Date(
      ml.end_date + 'T00:00:00'
    );

    for (
      let d = new Date(start);
      d <= end;
      d.setDate(d.getDate() + 1)
    ) {
      messLeaveDates.add(
        formatDate(new Date(d))
      );
    }

  }


  // =====================================================
  // TODAY'S ATTENDANCE
  // =====================================================

  const todayMessLeave =
    messLeaveDates.has(todayStr);


  const todayAbsentIds = new Set(

    absences

      .filter(
        (a) =>
          permanentIds.has(a.student_id) &&
          a.absent_date === todayStr
      )

      .map((a) => a.student_id)

  );


  const permanentPresentToday = todayMessLeave

    ? 0

    : permanentCount - todayAbsentIds.size;


  const alumniPresentToday = todayMessLeave

    ? 0

    : new Set(

        alumniAttendance

          .filter(
            (a) =>
              alumniIds.has(a.student_id) &&
              a.present_date === todayStr
          )

          .map((a) => a.student_id)

      ).size;


  const studentsPresentToday =

    permanentPresentToday +

    alumniPresentToday;


  // =====================================================
  // CURRENT CALENDAR MONTH ATTENDANCE
  // =====================================================

  const currentCalendarDates = new Set(
    monthDates(year, month)
  );


  const monthAbsences = absences.filter(

    (a) =>
      permanentIds.has(a.student_id) &&
      currentCalendarDates.has(a.absent_date)

  );


  const monthMessLeaveDays =
    Array.from(messLeaveDates)

      .filter(
        (d) => currentCalendarDates.has(d)
      ).length;


  const permanentPresentDays =

    permanentCount * daysInMonth

    - monthAbsences.length

    - monthMessLeaveDays * permanentCount;


  const alumniPresentDays = new Set(

    alumniAttendance

      .filter(
        (a) =>
          alumniIds.has(a.student_id) &&
          currentCalendarDates.has(a.present_date) &&
          !messLeaveDates.has(a.present_date)
      )

      .map(
        (a) => `${a.student_id}/${a.present_date}`
      )

  ).size;


  const totalPresentDays =

    permanentPresentDays +

    alumniPresentDays;


  // =====================================================
  // MONTH SELECTION
  // =====================================================

  const currentMonthStr =
    `${year}-${String(month + 1).padStart(2, '0')}-01`;


  const prevMonth = month === 0

    ? 11

    : month - 1;


  const prevYear = month === 0

    ? year - 1

    : year;


  const prevMonthStr =
    `${prevYear}-${String(
      prevMonth + 1
    ).padStart(2, '0')}-01`;


  const [selYear, selMonthNum] =
    selectedMonthStr.split('-').map(Number);

  const selMonthIndex =
    selMonthNum - 1;


  const selMonthLabel =
    `${getMonthName(selMonthIndex)} ${selYear}`;


  const targetPrevMonthNum =
    selMonthNum === 1

      ? 12

      : selMonthNum - 1;


  const targetPrevYear =
    selMonthNum === 1

      ? selYear - 1

      : selYear;


  const targetPrevMonthStr =
    `${targetPrevYear}-${String(
      targetPrevMonthNum
    ).padStart(2, '0')}-01`;


  const targetPrevMonthLabel =
    `${getMonthName(
      targetPrevMonthNum - 1
    )} ${targetPrevYear}`;


  const currentMonthExpenses =
    expenseItems.filter(
      (item) => item.month === selectedMonthStr
    );


  const prevMonthExpenses =
    expenseItems.filter(
      (item) => item.month === targetPrevMonthStr
    );


  // =====================================================
  // EXISTING 31-DAY BILLING PREVIEW
  // =====================================================

  const selectedBillingDates = new Set(

    billingDates(
      selYear,
      selMonthIndex
    )

  );


  const selectedCalendarDates = new Set(

    monthDates(
      selYear,
      selMonthIndex
    )

  );


  const selMonthAbsences = absences.filter(

    (a) =>
      permanentIds.has(a.student_id) &&
      selectedBillingDates.has(a.absent_date)

  );


  const selMonthMessLeaveDays =
    Array.from(messLeaveDates)

      .filter(
        (d) => selectedBillingDates.has(d)
      ).length;


  // Preserve permanent student billing arithmetic.

  const selPermanentPresentDays =

    permanentCount * 31

    - selMonthAbsences.length

    - selMonthMessLeaveDays * permanentCount;


  // Include only marked alumni attendance dates.

  const selAlumniPresentDays = new Set(

    alumniAttendance

      .filter(
        (a) =>
          alumniIds.has(a.student_id) &&
          selectedCalendarDates.has(a.present_date) &&
          !messLeaveDates.has(a.present_date)
      )

      .map(
        (a) => `${a.student_id}/${a.present_date}`
      )

  ).size;


  // Combined present days.

  const selTotalPresentDays =

    selPermanentPresentDays +

    selAlumniPresentDays;


  // =====================================================
  // EXISTING EXPENSE CALCULATION
  // =====================================================

  const expenseByType =
    currentMonthExpenses.reduce(

      (acc, item) => {

        acc[item.type] =
          (acc[item.type] || 0) + item.amount;

        return acc;

      },

      {} as Record<ExpenseItemType, number>

    );


  const commonBillTotal =
    expenseByType.common_bill || 0;

  const messBillTotal =
    expenseByType.mess_bill || 0;

  const allowanceTotal =
    expenseByType.allowance || 0;

  const roomRentTotal =
    expenseByType.room_rent || 0;


  const totalExpenseNum =

    commonBillTotal +

    messBillTotal +

    allowanceTotal +

    roomRentTotal;


  // EXISTING MESS RATE FORMULA.
  // Only the total present days now includes alumni.

  const messPerDayCost =
    selTotalPresentDays > 0

      ? Math.ceil(
          messBillTotal / selTotalPresentDays
        )

      : 0;


  // Common bill applies to permanent students only.

  const commonBillPerStudent =
    permanentCount > 0

      ? Math.ceil(
          commonBillTotal / permanentCount
        )

      : 0;


  // Preserve latest uploaded billing conventions.

  const allowancePerStudent =
    Math.ceil(allowanceTotal);

  const roomRentPerStudent =
    Math.ceil(roomRentTotal);


  // =====================================================
  // ADD AND EDIT EXPENSES
  // =====================================================

  function openAddExpense() {

    setEditingExpense(null);
    setExpenseLabel('');
    setExpenseType('mess_bill');
    setExpenseAmount('');
    setExpenseMonth(selectedMonthStr);
    setExpenseError(null);
    setShowExpenseForm(true);

  }


  function openEditExpense(item: ExpenseItem) {

    setEditingExpense(item);
    setExpenseLabel(item.label);
    setExpenseType(item.type);
    setExpenseAmount(String(item.amount));
    setExpenseMonth(item.month || selectedMonthStr);
    setExpenseError(null);
    setShowExpenseForm(true);

  }


  async function handleSaveExpense() {

    const amountNum = parseFloat(expenseAmount);


    if (!expenseLabel.trim()) {

      setExpenseError(
        'Please enter a label for this expense.'
      );

      return;

    }


    if (!Number.isFinite(amountNum) || amountNum <= 0) {

      setExpenseError(
        'Please enter a valid amount.'
      );

      return;

    }


    setExpenseSaving(true);

    setExpenseError(null);


    try {

      if (editingExpense) {

        const { error: err } = await supabase

          .from('expense_items')

          .update({
            label: expenseLabel.trim(),
            type: expenseType,
            amount: amountNum,
            month: expenseMonth,
          })

          .eq('id', editingExpense.id);


        if (err) throw err;


        setSuccess('Expense item updated.');


      } else {

        const { error: err } = await supabase

          .from('expense_items')

          .insert({

            hostel_id: hostel.id,

            label: expenseLabel.trim(),

            type: expenseType,

            amount: amountNum,

            month: expenseMonth,

          });


        if (err) throw err;


        const [eY, eM] =
          expenseMonth.split('-').map(Number);


        setSuccess(

          `Expense item added for ${getMonthName(
            eM - 1
          )} ${eY}.`

        );

        setSelectedMonthStr(expenseMonth);

      }


      onDataChange();

      setTimeout(
        () => setSuccess(null),
        3000
      );

      setShowExpenseForm(false);


    } catch (err) {

      setExpenseError(

        (err as { message?: string }).message ||

        'Unable to save expense.'

      );

    } finally {

      setExpenseSaving(false);

    }

  }


  async function handleRemoveExpense(
    item: ExpenseItem
  ) {

    setRemovingExpenseId(item.id);

    const { error: err } = await supabase

      .from('expense_items')

      .delete()

      .eq('id', item.id);


    if (err) {

      setError(err.message);

    } else {

      setSuccess('Expense item removed.');

      onDataChange();

      setTimeout(
        () => setSuccess(null),
        3000
      );

    }


    setRemovingExpenseId(null);

  }


  // =====================================================
  // MESS LEAVE MANAGEMENT
  // =====================================================

  async function handleSaveLeave() {

    if (!leaveStart || !leaveEnd) {

      setLeaveError(
        'Please select both start and end dates.'
      );

      return;

    }


    if (leaveEnd < leaveStart) {

      setLeaveError(
        'End date must be on or after the start date.'
      );

      return;

    }


    setLeaveSaving(true);

    setLeaveError(null);


    const { error: err } = await supabase

      .from('mess_leaves')

      .insert({

        hostel_id: hostel.id,

        start_date: leaveStart,

        end_date: leaveEnd,

        reason: leaveReason || null,

      });


    if (err) {

      setLeaveError(err.message);

    } else {

      setSuccess(
        'Mess leave declared for the selected period.'
      );

      onDataChange();

      setTimeout(
        () => setSuccess(null),
        3000
      );

      setShowLeave(false);

      setLeaveStart('');

      setLeaveEnd('');

      setLeaveReason('');

    }


    setLeaveSaving(false);

  }


  async function handleRemoveLeave(
    leave: MessLeave
  ) {

    setRemovingLeaveId(leave.id);


    const { error: err } = await supabase

      .from('mess_leaves')

      .delete()

      .eq('id', leave.id);


    if (err) {

      setError(err.message);

    } else {

      setSuccess('Mess leave cancelled.');

      onDataChange();

      setTimeout(
        () => setSuccess(null),
        3000
      );

    }


    setRemovingLeaveId(null);

  }


  return (

    <div className="space-y-4 animate-fade-in">


      {/* Students present today */}

      <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-4 text-white shadow-lg shadow-teal-600/20">

        <div className="flex items-center gap-2 mb-1">

          <UserCheck className="h-5 w-5 text-teal-100" />

          <p className="text-xs text-teal-100">

            Students Present Today

          </p>

        </div>


        <div className="flex items-baseline gap-2">

          <p className="text-3xl font-bold">

            {studentsPresentToday}

          </p>

          <p className="text-sm text-teal-100">

            / {studentCount}

          </p>

        </div>


        {alumniCount > 0 && (

          <div className="mt-3 flex gap-4 text-xs text-teal-100">

            <span>

              Permanent: {permanentPresentToday}

            </span>

            <span>

              Alumni: {alumniPresentToday}

            </span>

          </div>

        )}

      </div>


      {/* Student statistics */}

      <div className="grid grid-cols-2 gap-3">

        <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-4 text-white shadow-lg shadow-teal-600/20">

          <Users className="h-5 w-5 text-teal-100 mb-2" />

          <p className="text-2xl font-bold">

            {studentCount}

          </p>

          <p className="text-xs text-teal-100">

            Students

          </p>


          {alumniCount > 0 && (

            <p className="text-[11px] text-teal-200 mt-0.5">

              {permanentCount} permanent · {alumniCount} alumni

            </p>

          )}

        </div>


        <div className="rounded-2xl bg-white p-4 border border-slate-100 shadow-sm">

          <CalendarCheck className="h-5 w-5 text-emerald-500 mb-2" />

          <p className="text-2xl font-bold text-slate-900">

            {totalPresentDays}

          </p>

          <p className="text-xs text-slate-500">

            Total presents ({getMonthName(month)})

          </p>


          {alumniCount > 0 && (

            <p className="text-[11px] text-teal-600 mt-1">

              Includes {alumniPresentDays} alumni days

            </p>

          )}

        </div>

      </div>


      {error && (

        <ErrorBanner message={error} />

      )}


      {success && (

        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">

          <p className="text-sm font-medium text-emerald-700">

            {success}

          </p>

        </div>

      )}


      {/* Monthly Expense Items */}

      <div className="card">

        <div className="flex items-start gap-3 mb-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50">

            <Calculator className="h-5 w-5 text-amber-500" />

          </div>


          <div className="flex-1">

            <p className="text-sm font-bold text-slate-900">

              Monthly Expense Items — {selMonthLabel}

            </p>

            <p className="text-xs text-slate-500">

              Mess bill is divided by the total present
              days of permanent students and alumni.
              Other expenses apply only to permanent
              students.

            </p>

          </div>

        </div>


        {/* Month selection */}

        <div className="flex gap-2 mb-3">

          <button
            onClick={() =>
              setSelectedMonthStr(prevMonthStr)
            }
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
              selectedMonthStr === prevMonthStr

                ? 'border-teal-500 bg-teal-50 text-teal-700 font-semibold ring-1 ring-teal-500'

                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >

            {getMonthName(prevMonth)} {prevYear} (Previous)

          </button>


          <button
            onClick={() =>
              setSelectedMonthStr(currentMonthStr)
            }
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
              selectedMonthStr === currentMonthStr

                ? 'border-teal-500 bg-teal-50 text-teal-700 font-semibold ring-1 ring-teal-500'

                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >

            {getMonthName(month)} {year} (Current)

          </button>

        </div>


        {/* Empty expenses */}

        {currentMonthExpenses.length === 0 && (

          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center mb-3">

            <p className="text-xs text-slate-500">

              No expense items for {selMonthLabel} yet.

            </p>


            {prevMonthExpenses.length > 0 && (

              <button
                type="button"
                onClick={() =>
                  setShowCopyPrevModal(true)
                }
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 hover:text-teal-700"
              >

                <Copy size={13} />

                Add {prevMonthExpenses.length} item
                {prevMonthExpenses.length > 1 ? 's' : ''}
                {' '}from {targetPrevMonthLabel}

              </button>

            )}

          </div>

        )}


        {/* Expense list */}

        {currentMonthExpenses.length > 0 && (

          <div className="mb-3 space-y-2">

            {currentMonthExpenses.map((item) => (

              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3"
              >

                <div className="min-w-0 flex-1">

                  <div className="flex items-center gap-2 flex-wrap">

                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${typeColor(item.type)}`}>

                      {typeLabel(item.type)}

                    </span>


                    <p className="text-sm font-semibold text-slate-900 truncate">

                      {item.label}

                    </p>

                  </div>


                  <p className="text-xs text-slate-500 mt-0.5">

                    {formatCurrency(item.amount)}

                  </p>

                </div>


                <div className="flex items-center gap-1 shrink-0 ml-2">

                  <button
                    onClick={() =>
                      openEditExpense(item)
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                  >

                    <Pencil size={14} />

                  </button>


                  <button
                    onClick={() =>
                      handleRemoveExpense(item)
                    }
                    disabled={
                      removingExpenseId === item.id
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                  >

                    {removingExpenseId === item.id ? (

                      <Loader2
                        size={14}
                        className="animate-spin"
                      />

                    ) : (

                      <Trash2 size={14} />

                    )}

                  </button>

                </div>

              </div>

            ))}

          </div>

        )}


        {/* Expense calculation preview */}

        {totalExpenseNum > 0 && studentCount > 0 && (

          <div className="mb-3 rounded-xl bg-slate-50 px-4 py-3 text-sm space-y-2">


            {alumniCount > 0 && (

              <div className="mb-2 rounded-lg border border-teal-100 bg-teal-50 p-3 space-y-1">

                <div className="flex justify-between text-xs">

                  <span className="text-slate-600">

                    Permanent present days

                  </span>

                  <span className="font-semibold">

                    {selPermanentPresentDays}

                  </span>

                </div>


                <div className="flex justify-between text-xs">

                  <span className="text-slate-600">

                    Alumni present days

                  </span>

                  <span className="font-semibold">

                    {selAlumniPresentDays}

                  </span>

                </div>


                <div className="flex justify-between text-xs border-t border-teal-200 pt-2">

                  <span className="font-medium text-teal-700">

                    Total billing present days

                  </span>

                  <span className="font-bold text-teal-700">

                    {selTotalPresentDays}

                  </span>

                </div>

              </div>

            )}


            {messBillTotal > 0 && (

              <div className="flex justify-between">

                <span className="text-slate-500">

                  Mess bill (per day)

                </span>

                <span className="font-semibold text-slate-900">

                  {selTotalPresentDays > 0

                    ? formatCurrency(messPerDayCost)

                    : 'Unavailable'

                  }

                </span>

              </div>

            )}


            {commonBillTotal > 0 && (

              <div className="flex justify-between">

                <span className="text-slate-500">

                  Common bill (per permanent student)

                </span>

                <span className="font-semibold text-slate-900">

                  {formatCurrency(commonBillPerStudent)}

                </span>

              </div>

            )}


            {allowanceTotal > 0 && (

              <div className="flex justify-between">

                <span className="text-slate-500">

                  Allowance (per permanent student)

                </span>

                <span className="font-semibold text-amber-600">

                  {formatCurrency(allowancePerStudent)}

                </span>

              </div>

            )}


            {roomRentTotal > 0 && (

              <div className="flex justify-between">

                <span className="text-slate-500">

                  Room rent (separate)

                </span>

                <span className="font-semibold text-slate-900">

                  {formatCurrency(roomRentPerStudent)}

                </span>

              </div>

            )}


            {alumniCount > 0 && (

              <p className="text-[11px] text-teal-700">

                Alumni pay mess fees only.

              </p>

            )}


            <div className="border-t border-slate-200 mt-1 pt-1 flex justify-between">

              <span className="font-medium text-slate-700">

                Total expense

              </span>

              <span className="font-bold text-slate-900">

                {formatCurrency(totalExpenseNum)}

              </span>

            </div>

          </div>

        )}


        {/* Add expense */}

        {!showExpenseForm ? (

          <div className="flex flex-col sm:flex-row gap-2">

            <button
              onClick={openAddExpense}
              className="btn-primary flex-1"
            >

              <span className="flex items-center justify-center gap-2">

                <Plus size={18} />

                Add Expense Item

              </span>

            </button>


            <button
              onClick={() =>
                setShowCopyPrevModal(true)
              }
              className="btn-secondary flex items-center justify-center gap-1.5 py-2.5 px-3.5 text-xs font-semibold"
            >

              <Copy size={16} />

              Add Previous Month Items

            </button>

          </div>

        ) : (

          <div className="space-y-3 animate-scale-in">

            <div>

              <label className="label-text">

                Billing Month

              </label>


              <div className="grid grid-cols-2 gap-2">

                <button
                  type="button"
                  onClick={() =>
                    setExpenseMonth(prevMonthStr)
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                    expenseMonth === prevMonthStr

                      ? 'border-teal-500 bg-teal-50 text-teal-700 font-semibold'

                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >

                  {getMonthName(prevMonth)} {prevYear} (Previous)

                </button>


                <button
                  type="button"
                  onClick={() =>
                    setExpenseMonth(currentMonthStr)
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                    expenseMonth === currentMonthStr

                      ? 'border-teal-500 bg-teal-50 text-teal-700 font-semibold'

                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >

                  {getMonthName(month)} {year} (Current)

                </button>

              </div>

            </div>


            {prevMonthExpenses.length > 0 && !editingExpense && (

              <div className="flex items-center justify-between rounded-xl bg-teal-50 border border-teal-100 px-3 py-2 text-xs">

                <span className="text-teal-800 font-medium">

                  {prevMonthExpenses.length} items in {targetPrevMonthLabel}

                </span>


                <button
                  type="button"
                  onClick={() => {

                    setShowExpenseForm(false);

                    setShowCopyPrevModal(true);

                  }}
                  className="font-semibold text-teal-700 underline"
                >

                  Copy from {targetPrevMonthLabel}

                </button>

              </div>

            )}


            <div>

              <label className="label-text">

                Type

              </label>


              <div className="grid grid-cols-2 gap-2">

                {EXPENSE_TYPES.map((t) => (

                  <button
                    key={t.value}
                    onClick={() =>
                      setExpenseType(t.value)
                    }
                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-all ${
                      expenseType === t.value

                        ? 'border-teal-500 bg-teal-50 text-teal-700 ring-1 ring-teal-500'

                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >

                    {t.label}

                  </button>

                ))}

              </div>

            </div>


            <div>

              <label className="label-text">

                Label

              </label>


              <input
                type="text"
                value={expenseLabel}
                onChange={(e) => {

                  setExpenseLabel(e.target.value);

                  setExpenseError(null);

                }}
                placeholder="e.g. September Mess, Electricity, Room 301"
                className="input-field"
              />

            </div>


            <div>

              <label className="label-text">

                Amount (Rs)

              </label>


              <input
                type="number"
                value={expenseAmount}
                onChange={(e) => {

                  setExpenseAmount(e.target.value);

                  setExpenseError(null);

                }}
                placeholder="e.g. 50000"
                className="input-field"
              />

            </div>


            {expenseError && (

              <ErrorBanner message={expenseError} />

            )}


            <div className="flex gap-2">

              <button
                disabled={expenseSaving}
                onClick={() => {

                  setShowExpenseForm(false);

                  setEditingExpense(null);

                  setExpenseLabel('');

                  setExpenseAmount('');

                  setExpenseError(null);

                }}
                className="btn-secondary flex-1"
              >

                Cancel

              </button>


              <button
                onClick={handleSaveExpense}
                disabled={expenseSaving}
                className="btn-primary flex-1"
              >

                {expenseSaving

                  ? 'Saving...'

                  : editingExpense

                    ? 'Update'

                    : 'Add'

                }

              </button>

            </div>

          </div>

        )}

      </div>


      {/* Mess Leave Section */}

      <div className="card">

        <div className="flex items-start gap-3 mb-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50">

            <CalendarOff className="h-5 w-5 text-rose-500" />

          </div>


          <div className="flex-1">

            <p className="text-sm font-bold text-slate-900">

              Mess Leave

            </p>

            <p className="text-xs text-slate-500">

              Declare a mess closed period. These dates
              are excluded from permanent and alumni
              attendance.

            </p>

          </div>

        </div>


        {messLeaves.length > 0 && (

          <div className="mb-3 space-y-2">

            {messLeaves.map((ml) => (

              <div
                key={ml.id}
                className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-100 px-4 py-3"
              >

                <div>

                  <p className="text-sm font-semibold text-rose-700">

                    {new Date(
                      ml.start_date + 'T00:00:00'
                    ).toLocaleDateString(
                      'en-US',
                      {
                        month: 'short',
                        day: 'numeric',
                      }
                    )}

                    {' — '}

                    {new Date(
                      ml.end_date + 'T00:00:00'
                    ).toLocaleDateString(
                      'en-US',
                      {
                        month: 'short',
                        day: 'numeric',
                      }
                    )}

                  </p>


                  {ml.reason && (

                    <p className="text-xs text-rose-500 mt-0.5">

                      {ml.reason}

                    </p>

                  )}

                </div>


                <button
                  onClick={() =>
                    handleRemoveLeave(ml)
                  }
                  disabled={
                    removingLeaveId === ml.id
                  }
                  className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 disabled:opacity-50"
                >

                  {removingLeaveId === ml.id ? (

                    <Loader2
                      size={14}
                      className="animate-spin"
                    />

                  ) : (

                    <Trash2 size={14} />

                  )}


                  {removingLeaveId === ml.id

                    ? 'Removing...'

                    : 'Remove'

                  }

                </button>

              </div>

            ))}

          </div>

        )}


        {monthMessLeaveDays > 0 && (

          <div className="mb-3 rounded-xl bg-amber-50 border border-amber-100 px-4 py-3">

            <p className="text-xs text-amber-700">

              <span className="font-semibold">

                {monthMessLeaveDays}

              </span>

              {' '}mess leave day
              {monthMessLeaveDays > 1 ? 's' : ''}
              {' '}in {getMonthName(month)} {year}.
              These are excluded from all students'
              present days.

            </p>

          </div>

        )}


        {!showLeave ? (

          <button
            onClick={() => setShowLeave(true)}
            className="btn-danger w-full"
          >

            <span className="flex items-center justify-center gap-2">

              <CalendarOff size={18} />

              Declare Mess Leave

            </span>

          </button>

        ) : (

          <div className="space-y-3 animate-scale-in">

            <div className="grid grid-cols-2 gap-3">

              <div>

                <label className="label-text">

                  Start Date

                </label>


                <input
                  type="date"
                  value={leaveStart}
                  onChange={(e) => {

                    setLeaveStart(e.target.value);

                    setLeaveError(null);

                  }}
                  className="input-field"
                />

              </div>


              <div>

                <label className="label-text">

                  End Date

                </label>


                <input
                  type="date"
                  value={leaveEnd}
                  min={leaveStart}
                  onChange={(e) => {

                    setLeaveEnd(e.target.value);

                    setLeaveError(null);

                  }}
                  className="input-field"
                />

              </div>

            </div>


            <div>

              <label className="label-text">

                Reason (optional)

              </label>


              <input
                type="text"
                value={leaveReason}
                onChange={(e) =>
                  setLeaveReason(e.target.value)
                }
                placeholder="e.g. Festival, maintenance..."
                className="input-field"
              />

            </div>


            {leaveError && (

              <ErrorBanner message={leaveError} />

            )}


            <div className="flex gap-2">

              <button
                disabled={leaveSaving}
                onClick={() => {

                  setShowLeave(false);

                  setLeaveStart('');

                  setLeaveEnd('');

                  setLeaveReason('');

                  setLeaveError(null);

                }}
                className="btn-secondary flex-1"
              >

                Cancel

              </button>


              <button
                onClick={handleSaveLeave}
                disabled={
                  leaveSaving ||
                  !leaveStart ||
                  !leaveEnd
                }
                className="btn-danger flex-1"
              >

                {leaveSaving

                  ? 'Saving...'

                  : 'Declare Leave'

                }

              </button>

            </div>

          </div>

        )}

      </div>


      {/* Attendance Cutoff */}

      <div className="card">

        <div className="flex items-start gap-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50">

            <Clock className="h-5 w-5 text-teal-600" />

          </div>


          <div className="flex-1">

            <p className="text-sm font-bold text-slate-900">

              Attendance Cutoff

            </p>


            <p className="text-xs text-slate-500">

              Attendance changes must be submitted
              before the previous day's cutoff time.

              {' '}

              <span className="font-semibold text-slate-700">

                {hostel.absence_cutoff_time || '12:10'}

              </span>

            </p>

          </div>

        </div>

      </div>


      {/* Student management quick link */}

      <button
        onClick={onStudents}
        className="card w-full text-left active:scale-[0.99] transition-transform"
      >

        <div className="flex items-center gap-3">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50">

            <UserPlus className="h-5 w-5 text-teal-600" />

          </div>


          <div className="flex-1">

            <p className="text-sm font-bold text-slate-900">

              Add & View Students

            </p>

            <p className="text-xs text-slate-500">

              Manage permanent students and add alumni

            </p>

          </div>


          <ChevronRight className="h-5 w-5 text-slate-300" />

        </div>

      </button>


      {/* Copy Previous Month Expenses */}

      <CopyPreviousExpensesModal

        isOpen={showCopyPrevModal}

        onClose={() =>
          setShowCopyPrevModal(false)
        }

        onSuccess={(count) => {

          setSuccess(

            `Added ${count} expense item${
              count > 1 ? 's' : ''
            } from ${targetPrevMonthLabel}.`

          );

          onDataChange();

          setTimeout(
            () => setSuccess(null),
            3500
          );

        }}

        hostelId={hostel.id}

        targetMonthStr={selectedMonthStr}

        previousMonthStr={targetPrevMonthStr}

        previousMonthItems={prevMonthExpenses}

        onSwitchToPreviousMonth={() =>
          setSelectedMonthStr(targetPrevMonthStr)
        }

      />

    </div>

  );

}