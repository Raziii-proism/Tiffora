import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Loader2,
} from 'lucide-react';

import type {
  Absence,
  Student,
  Hostel,
} from '@/lib/supabase';

import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/utils';
import { dayKey } from '@/lib/alumniAttendance';

type StudentCalendarProps = {
  student: Student;
  hostel: Hostel;
  absences: Absence[];
  messLeaveDates: Set<string>;
  month: number;
  year: number;
  onMonthChange: (month: number, year: number) => void;
  presentDays: number;
  daysInMonth: number;
  monthName: string;
  isAlumni?: boolean;
  onDataChange: () => void | Promise<void>;
};

export function StudentCalendar({
  student,
  hostel,
  absences,
  messLeaveDates,
  month,
  year,
  onMonthChange,
  presentDays,
  daysInMonth,
  monthName,
  isAlumni = false,
  onDataChange,
}: StudentCalendarProps) {

  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [action, setAction] = useState<'present' | 'absent'>('present');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const absenceDates = new Set(
    absences.map((a) => a.absent_date)
  );

  const today = formatDate(new Date());

  const firstDay = new Date(year, month, 1).getDay();
  const days: (number | null)[] = [];

  for (let i = 0; i < firstDay; i++) {
    days.push(null);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    days.push(d);
  }

  function shiftMonth(delta: number) {
    if (saving) return;

    const next = new Date(year, month + delta, 1);

    setSelectedDates([]);
    setError(null);
    setSuccess(null);

    onMonthChange(next.getMonth(), next.getFullYear());
  }

  function canEdit(date: string): boolean {
    if (!isAlumni || messLeaveDates.has(date)) {
      return false;
    }

    const current = new Date();
    const target = new Date(date + 'T00:00:00');

    const nextMonthLastDay = new Date(
      current.getFullYear(),
      current.getMonth() + 2,
      0
    ).getDate();

    const maximum = new Date(
      current.getFullYear(),
      current.getMonth() + 1,
      Math.min(current.getDate(), nextMonthLastDay)
    );

    if (
      date <= dayKey(current) ||
      date > dayKey(maximum)
    ) {
      return false;
    }

    target.setDate(target.getDate() - 1);

    const [hours, minutes] = (
      hostel.absence_cutoff_time || '12:10'
    ).split(':').map(Number);

    target.setHours(hours, minutes, 0, 0);

    return current <= target;
  }

  function toggleDate(date: string) {
    if (saving) return;

    setError(null);
    setSuccess(null);

    if (selectedDates.includes(date)) {
      setSelectedDates((previous) =>
        previous.filter((d) => d !== date)
      );
      return;
    }

    if (!canEdit(date)) {
      setError(
        'This date is unavailable or its attendance cutoff has passed.'
      );
      return;
    }

    const currentlyAbsent = absenceDates.has(date);

    if (
      (action === 'present' && !currentlyAbsent) ||
      (action === 'absent' && currentlyAbsent)
    ) {
      return;
    }

    setSelectedDates((previous) =>
      [...previous, date].sort()
    );
  }

  async function saveAttendance() {
    if (!isAlumni || saving || selectedDates.length === 0) {
      return;
    }

    if (selectedDates.some((d) => !canEdit(d))) {
      setError('One or more selected dates are no longer editable.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      if (action === 'present') {
        const records = selectedDates.map((date) => ({
          student_id: student.id,
          present_date: date,
        }));

        const { error: err } = await supabase
          .from('alumni_attendance')
          .insert(records);

        if (err) throw err;

      } else {
        const { data, error: err } = await supabase
          .from('alumni_attendance')
          .delete()
          .eq('student_id', student.id)
          .in('present_date', selectedDates)
          .select('present_date');

        if (err) throw err;

        if ((data || []).length !== selectedDates.length) {
          throw new Error(
            'Some dates could not be cancelled. Check the cutoff or contact the warden.'
          );
        }
      }

      setSuccess(
        action === 'present'
          ? `${selectedDates.length} attendance dates saved.`
          : `${selectedDates.length} attendance dates cancelled.`
      );

      setSelectedDates([]);

    } catch (err) {
      setError(
        (err as { message?: string }).message ||
        'Unable to update attendance.'
      );

    } finally {
      await onDataChange();
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg">

        <p className="text-sm text-teal-100">
          {isAlumni ? 'Alumni Attendance' : 'Attendance Summary'}
        </p>

        <div className="mt-2 flex items-end gap-2">
          <span className="text-4xl font-bold">
            {presentDays}
          </span>

          <span className="mb-1 text-sm text-teal-100">
            / {daysInMonth} days present
          </span>
        </div>

        <div className="mt-3 flex gap-4 text-xs">
          <span>Present: {presentDays}</span>
          <span>Absent: {daysInMonth - presentDays}</span>
        </div>

        {isAlumni && (
          <p className="mt-3 text-xs text-teal-100">
            Only marked present dates count toward your mess fees.
          </p>
        )}
      </div>

      {isAlumni && (
        <div className="card space-y-3">

          <p className="text-sm font-bold text-slate-900">
            Manage Attendance
          </p>

          <p className="text-xs text-slate-500">
            Select future dates up to one month ahead before
            the previous day's attendance cutoff.
          </p>

          <div className="flex gap-2">

            <button
              disabled={saving}
              onClick={() => {
                setAction('present');
                setSelectedDates([]);
                setError(null);
              }}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm ${
                action === 'present'
                  ? 'bg-teal-50 border-teal-500 text-teal-700'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              Mark Present
            </button>

            <button
              disabled={saving}
              onClick={() => {
                setAction('absent');
                setSelectedDates([]);
                setError(null);
              }}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm ${
                action === 'absent'
                  ? 'bg-rose-50 border-rose-500 text-rose-700'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              Cancel Visit
            </button>

          </div>
        </div>
      )}

      <div className="card">

        <div className="flex items-center justify-between mb-4">

          <button
            disabled={saving}
            onClick={() => shiftMonth(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"
          >
            <ChevronLeft size={20} />
          </button>

          <p className="text-base font-bold text-slate-900">
            {monthName} {year}
          </p>

          <button
            disabled={saving}
            onClick={() => shiftMonth(1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"
          >
            <ChevronRight size={20} />
          </button>

        </div>

        <div className="grid grid-cols-7 gap-1 mb-2">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div
              key={i}
              className="text-center text-[11px] font-semibold text-slate-400"
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">

          {days.map((day, i) => {
            if (day === null) {
              return <div key={i} />;
            }

            const date =
              `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

            const isAbsent = absenceDates.has(date);
            const isFuture = date > today;
            const isToday = date === today;
            const isLeave = messLeaveDates.has(date);
            const selected = selectedDates.includes(date);

            const editable =
              canEdit(date) &&
              (
                action === 'present'
                  ? isAbsent
                  : !isAbsent
              );

            return (
              <button
                key={i}
                type="button"
                disabled={!isAlumni || !editable || saving}
                onClick={() => toggleDate(date)}
                className={`flex aspect-square items-center justify-center rounded-lg text-sm relative ${
                  selected
                    ? 'bg-teal-600 text-white'
                    : isLeave
                      ? 'bg-slate-100 text-slate-400 line-through'
                      : isAbsent
                        ? 'bg-rose-50 text-rose-500'
                        : isFuture && !isAlumni
                          ? 'bg-slate-50 text-slate-300'
                          : 'bg-emerald-50 text-emerald-700'
                } ${isToday ? 'ring-2 ring-teal-500 ring-offset-1' : ''}`}
              >
                {day}

                {!selected && !isLeave && isAbsent && (
                  <XCircle className="absolute top-0.5 right-0.5 h-3 w-3 text-rose-400" />
                )}

                {!selected && !isLeave && !isAbsent && (!isFuture || isAlumni) && (
                  <CheckCircle2 className="absolute top-0.5 right-0.5 h-3 w-3 text-emerald-400" />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-3 text-xs text-slate-500">

          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-50 border border-emerald-200" />
            Present
          </span>

          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-rose-50 border border-rose-200" />
            Absent
          </span>

          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-slate-100 border border-slate-200" />
            {isAlumni ? 'Mess Leave' : 'Future / Mess Leave'}
          </span>
        </div>

        {isAlumni && (
          <div className="mt-4 space-y-3">

            <div className="flex justify-between">
              <p className="text-sm font-semibold text-slate-700">
                {selectedDates.length} dates selected
              </p>

              <button
                disabled={saving}
                onClick={() => setSelectedDates([])}
                className="text-xs text-slate-500"
              >
                Clear all
              </button>
            </div>

            <button
              disabled={saving || selectedDates.length === 0}
              onClick={saveAttendance}
              className="btn-primary w-full disabled:opacity-50"
            >
              <span className="flex items-center justify-center gap-2">
                {saving && <Loader2 size={16} className="animate-spin" />}

                {saving
                  ? 'Saving...'
                  : action === 'present'
                    ? 'Confirm Attendance'
                    : 'Cancel Selected Visits'}
              </span>
            </button>

            {error && (
              <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-600">
                {error}
              </p>
            )}

            {success && (
              <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-600">
                {success}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}