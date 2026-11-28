import { useState, useEffect } from 'react';

import {
  Receipt,
  CheckCircle2,
  Clock,
  Info,
  Utensils,
  Home,
  Wallet,
  BedDouble,
  ChevronDown,
  ChevronUp,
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
  getDaysInMonth,
  getMonthName,
  formatMonthLabel,
} from '@/lib/utils';

import {
  LoadingSpinner,
  EmptyState,
  ErrorBanner,
} from '@/components/Feedback';

type StudentFeesProps = {
  student: Student;
  hostel: Hostel;
  absences: Absence[];
};

function BillBreakdownCard({
  bill,
  variant,
  isAlumni,
}: {
  bill: Bill;
  variant: 'current' | 'past';
  isAlumni: boolean;
}) {

  const [expanded, setExpanded] = useState(
    variant === 'current'
  );

  const hasBreakdown =
    bill.mess_amount != null &&
    bill.common_amount != null &&
    bill.allowance_amount != null &&
    bill.room_rent_amount != null;

  const presentDays = bill.present_days;

  const messPerDay =
    presentDays > 0
      ? Math.ceil((bill.mess_amount || 0) / presentDays)
      : 0;

  const calculatedAmount = Math.max(
    0,
    Math.ceil(bill.mess_amount || 0) +
    Math.ceil(bill.common_amount || 0) +
    Math.ceil(bill.allowance_amount || 0)
  );

  const matchesMessTotal =
    hasBreakdown &&
    Math.ceil(bill.amount) === calculatedAmount;

  const unexpectedAlumniCharges =
    isAlumni &&
    (
      (bill.common_amount || 0) !== 0 ||
      (bill.allowance_amount || 0) !== 0 ||
      (bill.room_rent_amount || 0) !== 0
    );

  const cardClass =
    variant === 'current'
      ? 'rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg'
      : 'card';

  const labelClass =
    variant === 'current'
      ? 'text-teal-100'
      : 'text-slate-500';

  const valueClass =
    variant === 'current'
      ? 'text-white'
      : 'text-slate-900';

  const dividerClass =
    variant === 'current'
      ? 'border-white/20'
      : 'border-slate-100';

  return (
    <div className={`${cardClass} space-y-3`}>

      <div className="flex items-center justify-between">

        <div>

          <p className={`text-sm ${labelClass}`}>
            {formatMonthLabel(bill.month)}
          </p>

          <p className={`text-2xl font-bold ${valueClass}`}>
            {formatCurrency(bill.amount)}
          </p>

          <p className={`mt-1 text-xs ${labelClass}`}>
            {presentDays} days present
          </p>

          {isAlumni && (
            <p className={`mt-1 text-xs ${labelClass}`}>
              Alumni · Mess fees only
            </p>
          )}

          {(
            unexpectedAlumniCharges ||
            (!matchesMessTotal && bill.status === 'unpaid')
          ) && (
            <p className={`mt-1 text-xs ${labelClass}`}>
              Bill requires review by warden.
            </p>
          )}

        </div>

        <div className="flex flex-col items-end gap-2">

          {bill.status === 'paid' ? (

            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/20 px-3 py-2">

              <CheckCircle2 className="h-5 w-5 text-emerald-400" />

              <span className={`text-sm font-semibold ${valueClass}`}>
                Paid
              </span>

            </div>

          ) : (

            <div className="flex items-center gap-2 rounded-xl bg-amber-400/20 px-3 py-2">

              <Clock className="h-5 w-5 text-amber-400" />

              <span className={`text-sm font-semibold ${valueClass}`}>
                Unpaid
              </span>

            </div>

          )}

          {hasBreakdown && (

            <button
              onClick={() => setExpanded((e) => !e)}
              className={`flex items-center gap-1 text-xs ${labelClass}`}
            >

              {expanded
                ? <ChevronUp size={14} />
                : <ChevronDown size={14} />
              }

              {expanded ? 'Hide' : 'Details'}

            </button>

          )}

        </div>

      </div>

      {hasBreakdown && expanded && (

        <div className={`border-t ${dividerClass} pt-2`}>

          <div className="flex items-center justify-between py-2">

            <div className="flex items-center gap-2">
              <Utensils size={16} className="text-teal-300" />

              <span className={`text-sm ${labelClass}`}>
                Mess Bill
              </span>
            </div>

            <div className="text-right">

              <span className={`text-sm font-semibold ${valueClass}`}>
                {formatCurrency(bill.mess_amount || 0)}
              </span>

              {presentDays > 0 && (
                <p className={`text-[11px] ${labelClass}`}>
                  {formatCurrency(messPerDay)}/day × {presentDays} days
                </p>
              )}

            </div>

          </div>

          <div className="flex items-center justify-between py-2">

            <div className="flex items-center gap-2">
              <Home size={16} className="text-blue-300" />

              <span className={`text-sm ${labelClass}`}>
                Common Bill
              </span>
            </div>

            <span className={`text-sm font-semibold ${valueClass}`}>
              {formatCurrency(bill.common_amount || 0)}
            </span>

          </div>

          <div className="flex items-center justify-between py-2">

            <div className="flex items-center gap-2">
              <Wallet size={16} className="text-amber-300" />

              <span className={`text-sm ${labelClass}`}>
                Allowance
              </span>
            </div>

            <span className={`text-sm font-semibold ${valueClass}`}>
              {formatCurrency(bill.allowance_amount || 0)}
            </span>

          </div>

          <div className="flex items-center justify-between py-2">

            <div className="flex items-center gap-2">
              <BedDouble size={16} className="text-violet-300" />

              <span className={`text-sm ${labelClass}`}>
                {matchesMessTotal
                  ? 'Room Rent (separate)'
                  : 'Room Rent'
                }
              </span>
            </div>

            <span className={`text-sm font-semibold ${valueClass}`}>
              {formatCurrency(bill.room_rent_amount || 0)}
            </span>

          </div>

          <div className={`flex items-center justify-between border-t ${dividerClass} pt-3`}>

            <span className={`text-sm font-medium ${labelClass}`}>
              {matchesMessTotal
                ? 'Mess Fees Total'
                : 'Recorded Total'
              }
            </span>

            <span className={`text-lg font-bold ${valueClass}`}>
              {formatCurrency(bill.amount)}
            </span>

          </div>

        </div>

      )}

    </div>
  );
}

export function StudentFees({
  student,
  absences,
}: StudentFeesProps) {

  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadBills();
  }, [student.id]);

  async function loadBills() {
    setLoading(true);
    setError(null);

    try {
      const { data, error: err } = await supabase
        .from('bills')
        .select('*')
        .eq('student_id', student.id)
        .order('month', { ascending: false });

      if (err) throw err;

      setBills(data || []);

    } catch (err) {
      setError(
        (err as { message?: string }).message ||
        'Unable to load bills.'
      );

    } finally {
      setLoading(false);
    }
  }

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

  const monthFirstStr = `${monthPrefix}01`;

  const currentBill = bills.find(
    (b) => b.month === monthFirstStr
  );

  const pastBills = bills.filter(
    (b) => b.month !== monthFirstStr
  );

  if (loading) {
    return (
      <LoadingSpinner message="Loading your bills..." />
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">

      <h2 className="text-lg font-bold text-slate-900">
        Mess Bills
      </h2>

      {error && (
        <>
          <ErrorBanner message={error} />

          <button
            onClick={loadBills}
            className="btn-secondary w-full"
          >
            Retry
          </button>
        </>
      )}

      {student.is_alumni && (

        <div className="rounded-xl bg-teal-50 border border-teal-100 p-4">

          <p className="text-sm font-semibold text-teal-700">
            Alumni Billing
          </p>

          <p className="mt-1 text-xs text-teal-600">
            You pay only mess fees based on your marked
            present days. Common bill, allowance and
            room rent do not apply.
          </p>

        </div>

      )}

      {!error && (

        currentBill ? (

          <BillBreakdownCard
            bill={currentBill}
            variant="current"
            isAlumni={student.is_alumni}
          />

        ) : (

          <div className="rounded-2xl bg-gradient-to-br from-slate-700 to-slate-800 p-5 text-white shadow-lg">

            <p className="text-sm text-slate-300">
              {getMonthName(month)} {year} — Pending
            </p>

            <p className="mt-2 text-2xl font-bold">
              {presentDays} days present
            </p>

            <div className="mt-3 flex items-start gap-2 rounded-xl bg-white/10 px-3 py-2.5">

              <Info className="h-4 w-4 shrink-0 text-slate-300" />

              <p className="text-xs text-slate-300">
                Your bill will be generated by the warden.
                The existing mess rate includes attendance
                from permanent students and alumni.
              </p>

            </div>

          </div>

        )

      )}

      {!error && (

        pastBills.length === 0 ? (

          <EmptyState
            icon={Receipt}
            title="No past bills"
            description="Your previous month bills will appear here."
          />

        ) : (

          <div className="space-y-3">

            <p className="text-sm font-semibold text-slate-700">
              Bill History
            </p>

            {pastBills.map((bill) => (

              <BillBreakdownCard
                key={bill.id}
                bill={bill}
                variant="past"
                isAlumni={student.is_alumni}
              />

            ))}

          </div>

        )

      )}

    </div>
  );
}