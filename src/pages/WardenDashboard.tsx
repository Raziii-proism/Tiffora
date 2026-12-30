import { useState, useEffect } from 'react';
import {
  UtensilsCrossed,
  LogOut,
} from 'lucide-react';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

import { WardenBottomNav } from '@/components/BottomNav';
import { WardenHome } from '@/components/WardenHome';
import { WardenStudents } from '@/components/WardenStudents';
import { WardenFeeStatus } from '@/components/WardenFeeStatus';
import { WardenSettings } from '@/components/WardenSettings';
import { WardenCalendar } from '@/components/WardenCalendar';
import { WardenMenu } from '@/components/WardenMenu';
import { WardenAnalytics } from '@/components/WardenAnalytics';

import type {
  Student,
  Absence,
  Bill,
  MessLeave,
  ExpenseItem,
  MenuItem,
  AlumniAttendance,
} from '@/lib/supabase';


export function WardenDashboard() {

  const {
    warden,
    hostel,
    signOut,
  } = useAuth();


  const [activeTab, setActiveTab] =
    useState('home');

  const [students, setStudents] =
    useState<Student[]>([]);

  const [absences, setAbsences] =
    useState<Absence[]>([]);

  const [bills, setBills] =
    useState<Bill[]>([]);

  const [messLeaves, setMessLeaves] =
    useState<MessLeave[]>([]);

  const [expenseItems, setExpenseItems] =
    useState<ExpenseItem[]>([]);

  const [menuItems, setMenuItems] =
    useState<MenuItem[]>([]);

  const [alumniAttendance, setAlumniAttendance] =
    useState<AlumniAttendance[]>([]);

  const [loadError, setLoadError] =
    useState<string | null>(null);

  const [dataReady, setDataReady] =
    useState(false);


  useEffect(() => {

    if (!warden || !hostel) return;

    loadData();

  }, [warden, hostel]);

  useEffect(() => {
    if ((activeTab === 'fees' || activeTab === 'calendar' || activeTab === 'students') && warden && hostel) {
      loadData();
    }
  }, [activeTab]);


  // Load all absences with pagination so older months (e.g. for bills/PDF)
  // are never truncated by PostgREST's 1,000-row limit.

  async function loadAbsences(
    studentIds: string[]
  ): Promise<Absence[]> {

    if (studentIds.length === 0) {
      return [];
    }

    const records: Absence[] = [];
    const batchSize = 150;
    const pageSize = 1000;

    for (let i = 0; i < studentIds.length; i += batchSize) {

      const batchIds = studentIds.slice(i, i + batchSize);
      let offset = 0;

      while (true) {

        const { data, error } = await supabase
          .from('absences')
          .select('*, student_id')
          .in('student_id', batchIds)
          .order('absent_date', { ascending: false })
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          throw new Error(error.message);
        }

        const page = data || [];
        records.push(...page);

        if (page.length === 0) {
          break;
        }

        offset += page.length;
      }
    }

    return records;
  }

  async function loadBills(
    hostelId: string
  ): Promise<Bill[]> {

    const records: Bill[] = [];
    const pageSize = 1000;
    let offset = 0;

    while (true) {

      const { data, error } = await supabase
        .from('bills')
        .select('*')
        .eq('hostel_id', hostelId)
        .order('month', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message);
      }

      const page = data || [];
      records.push(...page);

      if (page.length === 0) {
          break;
        }

        offset += page.length;
    }

    return records;
  }

  async function loadExpenseItems(
    hostelId: string
  ): Promise<ExpenseItem[]> {

    const records: ExpenseItem[] = [];
    const pageSize = 1000;
    let offset = 0;

    while (true) {

      const { data, error } = await supabase
        .from('expense_items')
        .select('*')
        .eq('hostel_id', hostelId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message);
      }

      const page = data || [];
      records.push(...page);

      if (page.length === 0) {
          break;
        }

        offset += page.length;
    }

    return records;
  }

  // Load all alumni attendance records

  async function loadAlumniAttendance(
    studentIds: string[]
  ): Promise<AlumniAttendance[]> {

    if (studentIds.length === 0) {
      return [];
    }

    const records: AlumniAttendance[] = [];
    const batchSize = 150;
    const pageSize = 500;

    for (let i = 0; i < studentIds.length; i += batchSize) {

      const batchIds = studentIds.slice(i, i + batchSize);
      let offset = 0;

      while (true) {

        const { data, error } = await supabase

          .from('alumni_attendance')

          .select('student_id, present_date')

          .in('student_id', batchIds)

          .order('student_id', {
            ascending: true,
          })

          .order('present_date', {
            ascending: true,
          })

          .range(
            offset,
            offset + pageSize - 1
          );


        if (error) {

          throw new Error(error.message);

        }


        const page = data || [];

        records.push(...page);


        if (page.length === 0) {
          break;
        }

        offset += page.length;

      }

    }


    return records;

  }



  // Fetch a complete snapshot for dashboard and PDF export.

  async function loadReportData() {

    if (!warden || !hostel) throw new Error('Hostel session is unavailable.');

      const {
        data: studentRows,
        error: studentError,
      } = await supabase

        .from('students')

        .select('*')

        .eq('hostel_id', hostel.id)

        .order('full_name');


      if (studentError) {

        throw new Error(
          studentError.message
        );

      }


      const studentList: Student[] =
        studentRows || [];


      const studentIds =
        studentList.map(
          (s) => s.id
        );


      const alumniIds =
        studentList

          .filter(
            (s) => s.is_alumni
          )

          .map(
            (s) => s.id
          );


      const [

        absenceRows,

        billRows,

        leavesRes,

        expenseRows,

        menuRes,

        alumniRows,

      ] = await Promise.all([


        // Existing attendance records (paginated)

        loadAbsences(studentIds),


        // Existing monthly bills (paginated)

        loadBills(hostel.id),


        // Existing mess leaves

        supabase

          .from('mess_leaves')

          .select('*')

          .eq('hostel_id', hostel.id)

          .order('start_date', {
            ascending: false,
          }),


        // Existing expenses (paginated)

        loadExpenseItems(hostel.id),


        // Existing menu items

        supabase

          .from('menu_items')

          .select('*')

          .eq('hostel_id', hostel.id)

          .order('day_of_week', {
            ascending: true,
          }),


        // Alumni attendance

        loadAlumniAttendance(alumniIds),

      ]);


      const queryError =

        leavesRes.error ||

        menuRes.error;


      if (queryError) {

        throw new Error(
          queryError.message
        );

      }


      return {
        students: studentList,
        absences: absenceRows,
        bills: billRows,
        messLeaves: leavesRes.data || [],
        expenseItems: expenseRows,
        menuItems: menuRes.data || [],
        alumniAttendance: alumniRows,
      };
  }

  async function refreshReportData() {
    const snapshot = await loadReportData();
    setStudents(snapshot.students);
    setAbsences(snapshot.absences);
    setBills(snapshot.bills);
    setMessLeaves(snapshot.messLeaves);
    setExpenseItems(snapshot.expenseItems);
    setMenuItems(snapshot.menuItems);
    setAlumniAttendance(snapshot.alumniAttendance);
    setLoadError(null);
    setDataReady(true);
    return snapshot;
  }

  async function loadData() {
    if (!warden || !hostel) return;
    try {
      await refreshReportData();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load hostel data.');
    }
  }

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

                Usthad Panel

              </p>


              <p className="text-[11px] text-slate-500">

                {hostel?.name || 'Hostel'}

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


        {/* Loading error */}

        {loadError && (

          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4">

            <p className="text-sm font-semibold text-rose-700">

              Unable to load complete hostel data

            </p>


            <p className="mt-1 text-xs text-rose-600">

              {loadError}

            </p>


            <button
              type="button"
              onClick={loadData}
              className="mt-3 rounded-lg bg-rose-100 px-3 py-2 text-xs font-semibold text-rose-700"
            >

              Try Again

            </button>

          </div>

        )}


        {!dataReady && !loadError && (

          <div className="py-10 text-center text-sm text-slate-500">

            Loading hostel data...

          </div>

        )}



        {/* Warden home */}

        {dataReady && activeTab === 'home' && (

          <WardenHome

            hostel={hostel!}

            students={students}

            studentCount={students.length}

            absences={absences}

            messLeaves={messLeaves}

            expenseItems={expenseItems}

            bills={bills}

            alumniAttendance={alumniAttendance}

            onSettings={() =>
              setActiveTab('settings')
            }

            onStudents={() =>
              setActiveTab('students')
            }

            onDataChange={loadData}

          />

        )}



        {/* Attendance calendar */}

        {dataReady && activeTab === 'calendar' && (

          <WardenCalendar

            hostel={hostel!}

            students={students}

            absences={absences}

            messLeaves={messLeaves}

            alumniAttendance={alumniAttendance}

            onDataChange={loadData}

            loadReportData={refreshReportData}

          />

        )}



        {/* Student management */}

        {dataReady && activeTab === 'students' && (

          <WardenStudents

            students={students}

            bills={bills}

            absences={absences}

            messLeaves={messLeaves}

            alumniAttendance={alumniAttendance}

            hostel={hostel!}

            onDataChange={loadData}

          />

        )}



        {/* Mess menu */}

        {dataReady && activeTab === 'menu' && (

          <WardenMenu

            hostel={hostel!}

            menuItems={menuItems}

            onDataChange={loadData}

          />

        )}



        {/* Fee status */}

        {dataReady && activeTab === 'fees' && !loadError && (

          <WardenFeeStatus

            students={students}

            bills={bills}

            absences={absences}

            messLeaves={messLeaves}

            alumniAttendance={alumniAttendance}

            hostel={hostel!}

            expenseItems={expenseItems}

            onDataChange={loadData}

            loadReportData={loadReportData}

          />

        )}



        {/* Prevent billing with incomplete data */}

        {activeTab === 'fees' && loadError && (

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">

            <p className="text-sm text-amber-700">

              Fee generation is unavailable until all
              hostel and alumni attendance data has
              loaded successfully.

            </p>

          </div>

        )}



        {/* Analytics */}

        {dataReady && activeTab === 'analytics' && (

          <WardenAnalytics

            expenseItems={expenseItems}

          />

        )}



        {/* Settings */}

        {activeTab === 'settings' && (

          <WardenSettings

            hostel={hostel!}

            onSignOut={signOut}

            onDataChange={loadData}

          />

        )}


      </div>



      {/* Bottom navigation */}

      <WardenBottomNav

        activeTab={activeTab}

        onTabChange={setActiveTab}

      />


    </div>

  );

}