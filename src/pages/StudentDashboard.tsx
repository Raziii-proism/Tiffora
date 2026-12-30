import { useState, useEffect, useCallback } from 'react';
import { LogOut, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { StudentBottomNav } from '@/components/BottomNav';
import { StudentCalendar } from '@/components/StudentCalendar';
import { StudentFees } from '@/components/StudentFees';
import { StudentSettings } from '@/components/StudentSettings';
import { StudentHome } from '@/components/StudentHome';
import { StudentMenu } from '@/components/StudentMenu';

import type {
  Absence,
  AlumniAttendance,
  Bill,
  MessLeave,
  MenuItem,
} from '@/lib/supabase';

import {
  monthDates,
  attendanceIndex,
} from '@/lib/alumniAttendance';

import {
  getDaysInMonth,
  getMonthName,
  todayString,
  dateRange,
} from '@/lib/utils';

export function StudentDashboard() {
  const { student, hostel, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState('home');
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [alumniAttendance, setAlumniAttendance] =
    useState<AlumniAttendance[]>([]);
  const [messLeaves, setMessLeaves] =
    useState<MessLeave[]>([]);
  const [menuItems, setMenuItems] =
    useState<MenuItem[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [billsLoading, setBillsLoading] = useState(true);
  const [billsError, setBillsError] = useState<string | null>(null);
  const [attendanceError, setAttendanceError] =
    useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const now = new Date();

  const [calendarMonth, setCalendarMonth] =
    useState(now.getMonth());
  const [calendarYear, setCalendarYear] =
    useState(now.getFullYear());

  const loadBills = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!student) return;
      const silent = options?.silent ?? false;
      if (!silent) {
        setBillsLoading(true);
      }
      setBillsError(null);

      try {
        const { data, error } = await supabase
          .from('bills')
          .select('*')
          .eq('student_id', student.id)
          .order('month', { ascending: false });

        if (error) throw error;
        setBills(data || []);
      } catch (err) {
        setBillsError(
          (err as { message?: string }).message ||
            'Unable to load bills.'
        );
      } finally {
        if (!silent) {
          setBillsLoading(false);
        }
      }
    },
    [student?.id]
  );

  useEffect(() => {
    if (!student) return;
    setReady(false);
    loadAbsences();
    loadBills();
  }, [student, loadBills]);

  useEffect(() => {
    if (!student) return;

    function handleFocus() {
      void loadBills({ silent: true });
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void loadBills({ silent: true });
      }
    }

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const channel = supabase
      .channel(`student-bills-${student.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bills',
          filter: `student_id=eq.${student.id}`,
        },
        () => {
          void loadBills({ silent: true });
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [student?.id, loadBills]);

  useEffect(() => {
    if ((activeTab === 'fees' || activeTab === 'home') && student) {
      void loadBills({ silent: true });
    }
  }, [activeTab, student?.id, loadBills]);

  async function loadAbsences() {
    if (!student) return;

    try {
      const [absRes, leavesRes, menuRes] =
        await Promise.all([
          supabase
            .from('absences')
            .select('*')
            .eq('student_id', student.id)
            .order('absent_date', { ascending: true }),

          supabase
            .from('mess_leaves')
            .select('*')
            .eq('hostel_id', student.hostel_id)
            .order('start_date', { ascending: true }),

          supabase
            .from('menu_items')
            .select('*')
            .eq('hostel_id', student.hostel_id)
            .order('day_of_week', { ascending: true }),
        ]);

      const failure =
        absRes.error ||
        leavesRes.error ||
        menuRes.error;

      if (failure) throw failure;

      const visits: AlumniAttendance[] = [];

      if (student.is_alumni) {
        const pageSize = 500;
        let offset = 0;

        while (true) {
          const { data, error } = await supabase
            .from('alumni_attendance')
            .select('student_id, present_date')
            .eq('student_id', student.id)
            .order('present_date')
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          const page = data || [];

          visits.push(...page);

          if (page.length < pageSize) break;

          offset += pageSize;
        }
      }

      setAbsences(absRes.data || []);
      setMessLeaves(leavesRes.data || []);
      setMenuItems(menuRes.data || []);
      setAlumniAttendance(visits);
      setAttendanceError(null);
      setReady(true);

    } catch (err) {
      setAttendanceError(
        (err as { message?: string }).message ||
        'Unable to load attendance.'
      );
    }
  }

  if (!student || !hostel) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Loading student profile...
      </div>
    );
  }

  const today = todayString();

  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {
    for (const d of dateRange(
      ml.start_date,
      ml.end_date
    )) {
      messLeaveDates.add(d);
    }
  }

  const messLeaveAbsences: Absence[] =
    Array.from(messLeaveDates).map((d) => ({
      id: `mess-leave-${d}`,
      student_id: student.id,
      absent_date: d,
      created_at: '',
    }));

  const ordinaryAbsences = Array.from(
    new Map(
      [...absences, ...messLeaveAbsences]
        .map((a) => [a.absent_date, a])
    ).values()
  );

  const isPresent = attendanceIndex(
    absences,
    alumniAttendance,
    messLeaveDates
  );

  const displayDates = Array.from(
    new Set([
      ...monthDates(
        now.getFullYear(),
        now.getMonth()
      ),
      ...monthDates(
        calendarYear,
        calendarMonth
      ),
    ])
  );

  const allAbsences: Absence[] =
    student.is_alumni

      ? displayDates
          .filter((d) => !isPresent(student, d))
          .map((d) => ({
            id: `alumni-not-present-${d}`,
            student_id: student.id,
            absent_date: d,
            created_at: '',
          }))

      : ordinaryAbsences;

  const isAbsentToday = allAbsences.some(
    (a) => a.absent_date === today
  );

  const daysInMonth = getDaysInMonth(
    calendarYear,
    calendarMonth
  );

  const monthPrefix =
    `${calendarYear}-${String(
      calendarMonth + 1
    ).padStart(2, '0')}-`;

  const monthAbsences = allAbsences.filter(
    (a) => a.absent_date.startsWith(monthPrefix)
  );

  const presentDays =
    daysInMonth - monthAbsences.length;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">

      {/* Top bar */}

      <div className="sticky top-0 z-40 bg-white/95 backdrop-blur-lg border-b border-slate-100">

        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">

          <div className="flex items-center gap-2">

            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600">

              <UtensilsCrossed
                className="h-5 w-5 text-white"
                strokeWidth={2.5}
              />

            </div>

            <div>

              <p className="text-sm font-bold text-slate-900">
                Tiffora
              </p>

              <p className="text-[11px] text-slate-500">
                {hostel.name}
                {student.is_alumni && ' · Alumni'}
              </p>

            </div>

          </div>

          <button
            onClick={signOut}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <LogOut size={18} />
          </button>

        </div>

      </div>

      {/* Main content */}

      <div className="mx-auto max-w-md px-4 py-4">

        {attendanceError && (
          <div
            role="alert"
            className="card text-rose-600"
          >

            <p>{attendanceError}</p>

            <button
              onClick={loadAbsences}
              className="btn-secondary mt-3"
            >
              Retry
            </button>

          </div>
        )}

        {!ready && !attendanceError && (
          <p className="py-10 text-center text-sm text-slate-500">
            Loading attendance...
          </p>
        )}

        {/* Student Home */}

        {ready &&
          !attendanceError &&
          activeTab === 'home' && (

            <StudentHome
              student={student}
              hostel={hostel}
              isAbsentToday={isAbsentToday}
              absences={allAbsences}
              bills={bills}
              onNavigate={setActiveTab}
              onAbsenceChange={loadAbsences}
            />

        )}

        {/* Student Calendar */}

        {ready &&
          !attendanceError &&
          activeTab === 'calendar' && (

            <StudentCalendar

              student={student}

              hostel={hostel}

              isAlumni={student.is_alumni}

              absences={allAbsences}

              messLeaveDates={messLeaveDates}

              month={calendarMonth}

              year={calendarYear}

              onMonthChange={(m, y) => {
                setCalendarMonth(m);
                setCalendarYear(y);
              }}

              presentDays={presentDays}

              daysInMonth={daysInMonth}

              monthName={
                getMonthName(calendarMonth)
              }

              onDataChange={loadAbsences}

            />

        )}

        {/* Student Menu */}

        {activeTab === 'menu' && (

          <StudentMenu
            menuItems={menuItems}
          />

        )}

        {/* Student Fees */}

        {ready &&
          !attendanceError &&
          activeTab === 'fees' && (

            <StudentFees
              student={student}
              hostel={hostel}
              absences={allAbsences}
              bills={bills}
              loading={billsLoading}
              error={billsError}
              onRefresh={() => loadBills()}
            />

        )}

        {/* Student Settings */}

        {activeTab === 'settings' && (

          <StudentSettings
            student={student}
            hostel={hostel}
            onSignOut={signOut}
          />

        )}

      </div>

      {/* Bottom Navigation */}

      <StudentBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

    </div>
  );
}