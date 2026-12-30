import { useState } from 'react';
import {
  CalendarX,
  Receipt,
  TrendingUp,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronRight,
  ChevronLeft,
  CalendarPlus,
  Trash2,
  GraduationCap,
  CalendarCheck,
} from 'lucide-react';

import type {
  Student,
  Hostel,
  Absence,
  Bill,
} from '@/lib/supabase';

import { supabase } from '@/lib/supabase';

import {
  formatCurrency,
  formatMonthLabel,
  getDaysInMonth,
  getMonthName,
} from '@/lib/utils';

import { monthFirstDate } from '@/lib/billing';
import { dayKey } from '@/lib/alumniAttendance';

type StudentHomeProps = {
  student: Student;
  hostel: Hostel;
  isAbsentToday: boolean;
  absences: Absence[];
  bills: Bill[];
  onNavigate: (tab: string) => void;
  onAbsenceChange: () => void | Promise<void>;
};

function FeePreviewCard({
  title,
  fallbackSubtitle,
  displayBill,
  onClick,
}: {
  title: string;
  fallbackSubtitle: string;
  displayBill?: Bill;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="card w-full text-left"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50">
          <Receipt className="h-6 w-6 text-teal-600" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-900">
            {title}
          </p>

          <p className="text-xs text-slate-500 truncate">
            {displayBill
              ? `${formatMonthLabel(displayBill.month)} · ${displayBill.present_days} days present`
              : fallbackSubtitle}
          </p>
        </div>

        {displayBill && (
          <div className="text-right shrink-0">
            <p className="text-sm font-bold text-slate-900">
              {formatCurrency(displayBill.amount)}
            </p>
            <span
              className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                displayBill.status === 'paid'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {displayBill.status === 'paid' ? 'Paid' : 'Unpaid'}
            </span>
          </div>
        )}

        <ChevronRight className="text-slate-300 shrink-0" />
      </div>
    </button>
  );
}

function dateLimits(now: Date) {
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );

  const nextMonthLastDay = new Date(
    now.getFullYear(),
    now.getMonth() + 2,
    0
  ).getDate();

  const maximum = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    Math.min(now.getDate(), nextMonthLastDay)
  );

  return {
    min: dayKey(tomorrow),
    max: dayKey(maximum),
  };
}

function dateLabel(date: string): string {
  return new Date(date + 'T00:00:00')
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
}

export function StudentHome({
  student,
  hostel,
  isAbsentToday,
  absences,
  bills,
  onNavigate,
  onAbsenceChange,
}: StudentHomeProps) {

  const [showMarkAbsent, setShowMarkAbsent] = useState(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const [calendarMonth, setCalendarMonth] = useState(() => {
    const first = new Date(
      dateLimits(new Date()).min + 'T00:00:00'
    );

    return new Date(
      first.getFullYear(),
      first.getMonth(),
      1
    );
  });

  const [marking, setMarking] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [message, setMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();

  const daysInMonth = getDaysInMonth(year, month);

  const monthPrefix =
    `${year}-${String(month + 1).padStart(2, '0')}-`;

  const monthAbsences = absences.filter(
    (a) => a.absent_date.startsWith(monthPrefix)
  );

  const presentDays =
    daysInMonth - monthAbsences.length;

  const currentMonthFirst = monthFirstDate(year, month);
  const currentBill = bills.find(
    (b) => b.month.slice(0, 10) === currentMonthFirst
  );
  const latestUnpaidPastBill = bills.find(
    (b) => b.month.slice(0, 10) !== currentMonthFirst && b.status !== 'paid'
  );
  const displayBill = currentBill ?? latestUnpaidPastBill;

  const {
    min: tomorrowStr,
    max: maxDateStr,
  } = dateLimits(now);

  const calendarYear = calendarMonth.getFullYear();
  const calendarIndex = calendarMonth.getMonth();

  const calendarKey =
    dayKey(calendarMonth).slice(0, 7);

  const firstWeekday = new Date(
    calendarYear,
    calendarIndex,
    1
  ).getDay();

  const calendarDays = getDaysInMonth(
    calendarYear,
    calendarIndex
  );

  const upcomingAbsences = absences
    .filter(
      (a) => a.absent_date >= dayKey(now)
    )
    .sort(
      (a, b) => a.absent_date.localeCompare(b.absent_date)
    );

  const cutoffLabel = (() => {
    const [h, m] = (
      hostel.absence_cutoff_time || '12:10'
    ).split(':').map(Number);

    const period = h >= 12 ? 'PM' : 'AM';

    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${period}`;
  })();

  function canMarkAbsentForDate(date: string): {
    allowed: boolean;
    reason: string;
  } {
    const current = new Date();
    const limits = dateLimits(current);

    const target = new Date(date + 'T00:00:00');

    if (
      !date ||
      !Number.isFinite(target.getTime()) ||
      dayKey(target) !== date
    ) {
      return {
        allowed: false,
        reason: 'Please select a valid date.',
      };
    }

    if (date < limits.min) {
      return {
        allowed: false,
        reason: 'You can only mark absence starting tomorrow.',
      };
    }

    if (date > limits.max) {
      return {
        allowed: false,
        reason: 'You can only mark absence up to one month ahead.',
      };
    }

    target.setDate(target.getDate() - 1);

    const [hours, minutes] = (
      hostel.absence_cutoff_time || '12:10'
    ).split(':').map(Number);

    target.setHours(hours, minutes, 0, 0);

    if (current > target) {
      return {
        allowed: false,
        reason: `The ${cutoffLabel} attendance cutoff has passed.`,
      };
    }

    return {
      allowed: true,
      reason: '',
    };
  }

  function validateDate(date: string): string | null {
    const check = canMarkAbsentForDate(date);

    if (!check.allowed) return check.reason;

    if (absences.some((a) => a.absent_date === date)) {
      return 'You are already marked absent for this date.';
    }

    return null;
  }

  function moveCalendar(offset: number) {
    if (marking) return;

    const limits = dateLimits(new Date());

    setCalendarMonth((previous) => {
      const next = new Date(
        previous.getFullYear(),
        previous.getMonth() + offset,
        1
      );

      const key = dayKey(next).slice(0, 7);

      if (
        key < limits.min.slice(0, 7) ||
        key > limits.max.slice(0, 7)
      ) {
        return previous;
      }

      return next;
    });
  }

  function toggleDate(date: string) {
    if (marking) return;

    setMessage(null);

    if (selectedDates.includes(date)) {
      setSelectedDates((previous) =>
        previous.filter((d) => d !== date)
      );

      return;
    }

    const error = validateDate(date);

    if (error) {
      setMessage({
        type: 'error',
        text: error,
      });

      return;
    }

    setSelectedDates((previous) =>
      [...new Set([...previous, date])].sort()
    );
  }

  async function handleMarkAbsent() {
    if (
      student.is_alumni ||
      marking ||
      removingId !== null
    ) return;

    const dates = [...new Set(selectedDates)].sort();

    if (dates.length === 0) {
      setMessage({
        type: 'error',
        text: 'Please select at least one date.',
      });

      return;
    }

    for (const date of dates) {
      const error = validateDate(date);

      if (error) {
        setMessage({
          type: 'error',
          text: `${dateLabel(date)}: ${error}`,
        });

        return;
      }
    }

    setMarking(true);
    setMessage(null);

    try {
      const records = dates.map((date) => ({
        student_id: student.id,
        absent_date: date,
      }));

      const { error } = await supabase
        .from('absences')
        .insert(records);

      if (error) throw error;

      setMessage({
        type: 'success',
        text: `Successfully marked absent for ${dates.length} day(s).`,
      });

      setSelectedDates([]);
      setShowMarkAbsent(false);

      await onAbsenceChange();

    } catch (err) {
      setMessage({
        type: 'error',
        text:
          (err as { message?: string }).message ||
          'Unable to confirm absences.',
      });

      await onAbsenceChange();

    } finally {
      setMarking(false);
    }
  }

  function canRemoveAbsence(absence: Absence): boolean {
    if (absence.id.startsWith('mess-leave-')) {
      return false;
    }

    const target = new Date(
      absence.absent_date + 'T00:00:00'
    );

    target.setDate(target.getDate() - 1);

    const [hours, minutes] = (
      hostel.absence_cutoff_time || '12:10'
    ).split(':').map(Number);

    target.setHours(hours, minutes, 0, 0);

    return new Date() <= target;
  }

  async function handleRemoveAbsence(absence: Absence) {
    if (
      student.is_alumni ||
      marking ||
      removingId !== null
    ) return;

    if (!canRemoveAbsence(absence)) {
      setMessage({
        type: 'error',
        text: 'This absence cannot be removed.',
      });

      return;
    }

    setRemovingId(absence.id);

    try {
      const { error } = await supabase
        .from('absences')
        .delete()
        .eq('id', absence.id)
        .eq('student_id', student.id);

      if (error) throw error;

      setMessage({
        type: 'success',
        text: `Removed absence for ${dateLabel(absence.absent_date)}.`,
      });

      await onAbsenceChange();

    } catch (err) {
      setMessage({
        type: 'error',
        text:
          (err as { message?: string }).message ||
          'Unable to remove absence.',
      });

    } finally {
      setRemovingId(null);
    }
  }

  // Alumni home screen

  if (student.is_alumni) {
    return (
      <div className="space-y-4 animate-fade-in">

        <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg">

          <div className="flex items-center gap-2 mb-2">
            <GraduationCap size={20} />
            <p className="text-sm text-teal-100">
              Alumni Account
            </p>
          </div>

          <h2 className="text-xl font-bold">
            {student.full_name}
          </h2>

          <p className="mt-2 text-xs text-teal-100">
            {hostel.name}
          </p>

          <p className="mt-2 text-xs text-teal-100">
            Mess fees only
          </p>

        </div>

        <div className="card">

          <div className="flex items-center justify-between">

            <div>
              <p className="text-xs text-slate-500">
                Today's Status
              </p>

              <p className="mt-1 text-lg font-bold">
                {dateLabel(dayKey(now))}
              </p>
            </div>

            <span className={`rounded-xl px-3 py-2 text-sm font-semibold ${
              isAbsentToday
                ? 'bg-rose-50 text-rose-600'
                : 'bg-emerald-50 text-emerald-600'
            }`}>
              {isAbsentToday ? 'Absent' : 'Present'}
            </span>

          </div>

        </div>

        <div className="grid grid-cols-2 gap-3">

          <div className="card">
            <p className="text-xs text-slate-500">
              Days Present
            </p>

            <p className="mt-2 text-2xl font-bold text-teal-600">
              {presentDays}
            </p>

            <p className="text-xs text-slate-400">
              {getMonthName(month)} {year}
            </p>
          </div>

          <div className="card">
            <p className="text-xs text-slate-500">
              Other Expenses
            </p>

            <p className="mt-2 text-2xl font-bold">
              ₹0
            </p>

            <p className="text-xs text-slate-400">
              No common bill or rent
            </p>
          </div>

        </div>

        <div className="card">

          <div className="flex items-center gap-3 mb-3">

            <CalendarCheck className="h-6 w-6 text-teal-600" />

            <div>
              <p className="font-bold text-slate-900">
                Manage Attendance
              </p>

              <p className="text-xs text-slate-500">
                Select the dates you will attend the mess.
              </p>
            </div>

          </div>

          <button
            onClick={() => onNavigate('calendar')}
            className="btn-primary w-full"
          >
            Mark Attendance
          </button>

          <p className="mt-3 text-xs text-slate-500">
            Changes must be made before {cutoffLabel}
            {' '}on the previous day. Contact the Usthad
            if you need to correct a locked date.
          </p>

        </div>

        <FeePreviewCard
          title="View Mess Fees"
          fallbackSubtitle="Fees based on your marked attendance dates."
          displayBill={displayBill}
          onClick={() => onNavigate('fees')}
        />

      </div>
    );
  }

  // Permanent student home screen

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg">

        <p className="text-sm text-teal-100">
          Welcome back,
        </p>

        <h2 className="text-xl font-bold">
          {student.full_name}
        </h2>

        <div className="mt-3 flex gap-4 text-xs text-teal-100">
          <span>{hostel.name}</span>

          {student.room_no && (
            <span>Room {student.room_no}</span>
          )}
        </div>

      </div>

      <div className="card">

        <div className="flex items-center justify-between">

          <div>
            <p className="text-xs font-medium text-slate-500">
              Today's Status
            </p>

            <p className="mt-1 text-lg font-bold text-slate-900">
              {dateLabel(dayKey(now))}
            </p>
          </div>

          {isAbsentToday ? (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2">
              <XCircle className="h-5 w-5 text-rose-500" />
              <span className="text-sm font-semibold text-rose-600">
                Absent
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <span className="text-sm font-semibold text-emerald-600">
                Present
              </span>
            </div>
          )}

        </div>

      </div>

      <div className="card">

        <div className="flex items-start gap-3">

          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50">
            <CalendarX className="h-6 w-6 text-amber-500" />
          </div>

          <div className="flex-1">

            <p className="text-sm font-bold text-slate-900">
              Mark Absent
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Select multiple dates up to one month ahead.
              Mark absence before {cutoffLabel} on the previous day.
            </p>

          </div>

        </div>

        {!showMarkAbsent ? (

          <button
            type="button"
            onClick={() => {
              const first = new Date(
                dateLimits(new Date()).min + 'T00:00:00'
              );

              setCalendarMonth(
                new Date(
                  first.getFullYear(),
                  first.getMonth(),
                  1
                )
              );

              setSelectedDates([]);
              setShowMarkAbsent(true);
              setMessage(null);
            }}
            className="btn-danger mt-3 w-full"
          >

            <span className="flex items-center justify-center gap-2">
              <CalendarPlus size={18} />
              Mark Absent for Dates
            </span>

          </button>

        ) : (

          <div className="mt-3 space-y-3">

            <div className="rounded-xl border border-slate-200 bg-white p-3">

              <div className="mb-4 flex items-center justify-between">

                <button
                  type="button"
                  onClick={() => moveCalendar(-1)}
                  disabled={
                    marking ||
                    calendarKey <= tomorrowStr.slice(0, 7)
                  }
                  className="rounded-full p-2 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronLeft size={20} />
                </button>

                <p className="text-sm font-semibold text-slate-900">
                  {getMonthName(calendarIndex)} {calendarYear}
                </p>

                <button
                  type="button"
                  onClick={() => moveCalendar(1)}
                  disabled={
                    marking ||
                    calendarKey >= maxDateStr.slice(0, 7)
                  }
                  className="rounded-full p-2 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronRight size={20} />
                </button>

              </div>

              <div className="grid grid-cols-7 gap-1 mb-2">
                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                  <div
                    key={d}
                    className="text-center text-xs text-slate-400"
                  >
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">

                {Array.from({ length: firstWeekday }).map((_, i) => (
                  <div key={`blank-${i}`} />
                ))}

                {Array.from({ length: calendarDays }, (_, i) => i + 1)
                  .map((day) => {

                    const date = dayKey(
                      new Date(calendarYear, calendarIndex, day)
                    );

                    const selected =
                      selectedDates.includes(date);

                    const alreadyAbsent =
                      absences.some((a) => a.absent_date === date);

                    const available =
                      canMarkAbsentForDate(date).allowed &&
                      !alreadyAbsent;

                    return (
                      <button
                        key={date}
                        type="button"
                        disabled={
                          marking ||
                          (!available && !selected)
                        }
                        onClick={() => toggleDate(date)}
                        className={`flex aspect-square items-center justify-center rounded-lg text-sm ${
                          selected
                            ? 'bg-slate-800 text-white'
                            : alreadyAbsent
                              ? 'bg-rose-50 text-rose-400 line-through'
                              : available
                                ? 'bg-white text-slate-800 hover:bg-slate-100'
                                : 'bg-slate-50 text-slate-300'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}

              </div>

              <p className="mt-3 text-xs text-slate-400">
                Grey dates are unavailable. Crossed-out
                dates are already marked absent.
              </p>

            </div>

            <div className="flex items-center justify-between">

              <p className="text-sm font-semibold">
                Selected Dates ({selectedDates.length})
              </p>

              <button
                disabled={marking}
                onClick={() => setSelectedDates([])}
                className="text-xs text-slate-500"
              >
                Clear all
              </button>

            </div>

            {selectedDates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedDates.map((date) => (
                  <button
                    key={date}
                    disabled={marking}
                    onClick={() => toggleDate(date)}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    {dateLabel(date)}
                    <XCircle size={14} />
                  </button>
                ))}
              </div>
            )}

            <div className="flex gap-2">

              <button
                disabled={marking}
                onClick={() => {
                  setShowMarkAbsent(false);
                  setSelectedDates([]);
                  setMessage(null);
                }}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>

              <button
                disabled={
                  marking ||
                  removingId !== null ||
                  selectedDates.length === 0
                }
                onClick={handleMarkAbsent}
                className="btn-danger flex-1"
              >
                {marking
                  ? 'Marking...'
                  : `Confirm (${selectedDates.length})`
                }
              </button>

            </div>

          </div>

        )}

        {message && (
          <div className={`mt-3 rounded-xl p-3 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-rose-50 text-rose-700'
          }`}>
            {message.text}
          </div>
        )}

      </div>

      {upcomingAbsences.length > 0 && (

        <div className="card">

          <p className="mb-3 text-sm font-bold text-slate-900">
            Upcoming Absences
          </p>

          <div className="space-y-2">

            {upcomingAbsences.map((a) => (

              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl bg-rose-50 border border-rose-100 px-4 py-2.5"
              >

                <div className="flex items-center gap-2">

                  <XCircle className="h-4 w-4 text-rose-400" />

                  <span className="text-sm text-rose-700">
                    {dateLabel(a.absent_date)}
                  </span>

                </div>

                {canRemoveAbsence(a) ? (

                  <button
                    disabled={
                      marking ||
                      removingId !== null
                    }
                    onClick={() => handleRemoveAbsence(a)}
                    className="flex items-center gap-1 text-xs font-medium text-slate-500"
                  >

                    <Trash2 size={14} />

                    {removingId === a.id
                      ? 'Removing...'
                      : 'Remove'
                    }

                  </button>

                ) : (

                  <span className="text-xs text-slate-400">
                    {a.id.startsWith('mess-leave-')
                      ? 'Mess Leave'
                      : 'Locked'
                    }
                  </span>

                )}

              </div>

            ))}

          </div>

          <p className="mt-2 text-xs text-slate-400">
            Remove an upcoming absence before its cutoff
            to be marked present again.
          </p>

        </div>

      )}

      <FeePreviewCard
        title="Pay Mess Fee"
        fallbackSubtitle={`${presentDays} days present this month · Bill pending`}
        displayBill={displayBill}
        onClick={() => onNavigate('fees')}
      />

      <div className="grid grid-cols-2 gap-3">

        <div className="card">

          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            <p className="text-xs text-slate-500">
              Days Present
            </p>
          </div>

          <p className="mt-2 text-2xl font-bold">
            {presentDays}
            <span className="text-sm font-normal text-slate-400">
              {' '}/ {daysInMonth}
            </span>
          </p>

          <p className="text-xs text-slate-400">
            {getMonthName(month)} {year}
          </p>

        </div>

        <div className="card">

          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-500" />
            <p className="text-xs text-slate-500">
              Days Absent
            </p>
          </div>

          <p className="mt-2 text-2xl font-bold">
            {monthAbsences.length}
            <span className="text-sm font-normal text-slate-400">
              {' '}/ {daysInMonth}
            </span>
          </p>

          <p className="text-xs text-slate-400">
            {getMonthName(month)} {year}
          </p>

        </div>

      </div>

    </div>
  );
}