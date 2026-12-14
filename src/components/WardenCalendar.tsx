import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Users,
  X,
  Loader2,
  Search,
  UserCheck,
  GraduationCap,
  Download,
} from 'lucide-react';

import type {
  Absence,
  Student,
  MessLeave,
  AlumniAttendance,
  Hostel,
} from '@/lib/supabase';

import { supabase } from '@/lib/supabase';

import {
  formatDate,
  getDaysInMonth,
  getMonthName,
  dateRange,
} from '@/lib/utils';

import {
  attendanceIndex,
  monthDates,
  presentCount,
} from '@/lib/alumniAttendance';

import { downloadAttendanceCalendarPdf } from '@/lib/attendancePdf';


type AttendanceSnapshot = {
  students: Student[];
  absences: Absence[];
  messLeaves: MessLeave[];
  alumniAttendance: AlumniAttendance[];
};


type WardenCalendarProps = {
  hostel: Hostel;
  students: Student[];
  absences: Absence[];
  messLeaves: MessLeave[];
  alumniAttendance: AlumniAttendance[];
  onDataChange?: () => void;
  loadReportData?: () => Promise<AttendanceSnapshot>;
};


export function WardenCalendar({
  hostel,
  students,
  absences,
  messLeaves,
  alumniAttendance,
  onDataChange,
  loadReportData,
}: WardenCalendarProps) {

  const now = new Date();

  const [month, setMonth] =
    useState(now.getMonth());

  const [year, setYear] =
    useState(now.getFullYear());

  const [selectedDay, setSelectedDay] =
    useState<string | null>(null);

  const [togglingId, setTogglingId] =
    useState<string | null>(null);

  const [searchQuery, setSearchQuery] =
    useState('');

  const [mode, setMode] =
    useState<'byDay' | 'byStudent'>('byDay');

  const [selectedStudentId, setSelectedStudentId] =
    useState<string | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [downloading, setDownloading] =
    useState(false);

  const [downloadSuccess, setDownloadSuccess] =
    useState<string | null>(null);


  const studentCount = students.length;

  const permanentStudents = students.filter(
    (s) => !s.is_alumni
  );

  const alumniStudents = students.filter(
    (s) => s.is_alumni
  );

  const daysInMonth =
    getDaysInMonth(year, month);

  const today = formatDate(now);

  const calendarDates =
    monthDates(year, month);


  // =====================================================
  // MESS LEAVE DATES
  // =====================================================

  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {

    for (
      const d of dateRange(
        ml.start_date,
        ml.end_date
      )
    ) {

      messLeaveDates.add(d);

    }

  }


  // =====================================================
  // ATTENDANCE
  //
  // Permanent: present unless marked absent.
  // Alumni: absent unless marked present.
  // =====================================================

  const isPresent = attendanceIndex(
    absences,
    alumniAttendance,
    messLeaveDates
  );


  const permanentPresentDays =
    permanentStudents.reduce(

      (total, student) =>

        total + presentCount(
          student,
          calendarDates,
          isPresent
        ),

      0

    );


  const alumniPresentDays =
    alumniStudents.reduce(

      (total, student) =>

        total + presentCount(
          student,
          calendarDates,
          isPresent
        ),

      0

    );


  const totalPresentDays =

    permanentPresentDays +

    alumniPresentDays;


  const totalPossibleDays =

    studentCount * daysInMonth;


  // =====================================================
  // CALENDAR NAVIGATION
  // =====================================================

  function shiftMonth(delta: number) {

    const next = new Date(
      year,
      month + delta,
      1
    );

    setMonth(next.getMonth());

    setYear(next.getFullYear());

    setSelectedDay(null);

    setError(null);

    setDownloadSuccess(null);

  }


  const firstDay =
    new Date(year, month, 1).getDay();


  const days: (number | null)[] = [];


  for (let i = 0; i < firstDay; i++) {

    days.push(null);

  }


  for (let d = 1; d <= daysInMonth; d++) {

    days.push(d);

  }


  function getPresentStudents(
    dateStr: string
  ): Student[] {

    return students.filter(

      (student) =>
        isPresent(student, dateStr)

    );

  }


  function getPresentCount(
    dateStr: string
  ): number {

    return getPresentStudents(
      dateStr
    ).length;

  }


  const selectedPresent = selectedDay

    ? getPresentStudents(selectedDay)

    : [];


  const selectedAbsent = selectedDay

    ? students.filter(

        (s) => !isPresent(s, selectedDay)

      )

    : [];


  const q = searchQuery.trim().toLowerCase();


  const filterFn = (s: Student) =>

    !q ||

    s.full_name.toLowerCase().includes(q) ||

    (s.room_no || '').toLowerCase().includes(q) ||

    (s.is_alumni && 'alumni'.includes(q));


  const filteredPresent =
    selectedPresent.filter(filterFn);

  const filteredAbsent =
    selectedAbsent.filter(filterFn);


  const selectedStudent =

    students.find(
      (s) => s.id === selectedStudentId
    ) || null;


  // =====================================================
  // TOGGLE ATTENDANCE
  // =====================================================

  async function toggleAttendance(
    student: Student,
    dateStr: string
  ) {

    if (
      togglingId ||
      messLeaveDates.has(dateStr)
    ) {

      return;

    }


    setTogglingId(student.id);

    setError(null);

    setDownloadSuccess(null);


    try {

      const currentlyPresent =
        isPresent(student, dateStr);


      if (student.is_alumni) {

        // =============================================
        // ALUMNI ATTENDANCE
        // =============================================

        if (currentlyPresent) {

          // Remove their present date

          const { error: err } = await supabase

            .from('alumni_attendance')

            .delete()

            .eq('student_id', student.id)

            .eq('present_date', dateStr);


          if (err) throw err;


        } else {

          // Mark alumni present

          const { error: err } = await supabase

            .from('alumni_attendance')

            .insert({

              student_id: student.id,

              present_date: dateStr,

            });


          if (err) throw err;

        }


      } else {

        // =============================================
        // EXISTING PERMANENT STUDENT ATTENDANCE
        // =============================================

        if (currentlyPresent) {

          const { error: err } = await supabase

            .from('absences')

            .insert({

              student_id: student.id,

              absent_date: dateStr,

            });


          if (err) throw err;


        } else {

          const { error: err } = await supabase

            .from('absences')

            .delete()

            .eq('student_id', student.id)

            .eq('absent_date', dateStr);


          if (err) throw err;

        }

      }


      await onDataChange?.();


    } catch (err) {

      setError(

        (err as { message?: string }).message ||

        'Unable to update attendance.'

      );


    } finally {

      setTogglingId(null);

    }

  }


  // =====================================================
  // DOWNLOAD ATTENDANCE PDF
  // =====================================================

  async function handleDownloadPDF(
    targetStudentId?: string
  ) {

    if (downloading) return;

    setDownloading(true);
    setError(null);
    setDownloadSuccess(null);

    try {

      // Fetch latest attendance records before generating PDF.
      const snapshot = loadReportData
        ? await loadReportData()
        : {
            students,
            absences,
            messLeaves,
            alumniAttendance,
          };

      const targetStudents = targetStudentId
        ? snapshot.students.filter(
            (s) => s.id === targetStudentId
          )
        : snapshot.students;

      if (targetStudentId && targetStudents.length === 0) {
        throw new Error(
          'Selected student was not found in the latest records.'
        );
      }

      if (targetStudents.length === 0) {
        throw new Error('No students available to export.');
      }

      await downloadAttendanceCalendarPdf({
        hostelName: hostel.name,
        year,
        month,
        students: targetStudents,
        absences: snapshot.absences,
        alumniAttendance: snapshot.alumniAttendance,
        messLeaves: snapshot.messLeaves,
        singleStudentMode: Boolean(targetStudentId),
      });

      setDownloadSuccess(
        targetStudentId
          ? `Downloaded latest ${getMonthName(month)} ${year} PDF for ${targetStudents[0].full_name}.`
          : `Downloaded latest ${getMonthName(month)} ${year} attendance PDF (${targetStudents.length} students).`
      );

    } catch (err) {

      setError(
        (err as { message?: string }).message ||
        'Unable to download attendance PDF.'
      );

    } finally {

      setDownloading(false);

    }

  }



  return (

    <div className="space-y-4 animate-fade-in">


      {/* Attendance summary */}

      <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg shadow-teal-600/20">

        <p className="text-sm text-teal-100">

          Total Presents — {getMonthName(month)} {year}

        </p>


        <div className="mt-2 flex items-end gap-2">

          <span className="text-4xl font-bold">

            {totalPresentDays}

          </span>


          <span className="mb-1 text-sm text-teal-100">

            / {totalPossibleDays} possible

          </span>

        </div>


        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">

          <span className="flex items-center gap-1.5">

            <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />

            Present: {totalPresentDays}

          </span>


          <span className="flex items-center gap-1.5">

            <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />

            Absent: {totalPossibleDays - totalPresentDays}

          </span>

        </div>


        {alumniStudents.length > 0 && (

          <div className="mt-4 border-t border-white/20 pt-3 grid grid-cols-2 gap-3">

            <div>

              <p className="text-xs text-teal-100">

                Permanent present days

              </p>

              <p className="text-xl font-bold">

                {permanentPresentDays}

              </p>

            </div>


            <div>

              <p className="text-xs text-teal-100">

                Alumni present days

              </p>

              <p className="text-xl font-bold">

                {alumniPresentDays}

              </p>

            </div>

          </div>

        )}

      </div>


      {/* Download latest attendance PDF */}

      <button
        type="button"
        disabled={downloading || !!togglingId}
        onClick={() => handleDownloadPDF()}
        className="w-full flex items-center justify-center gap-2 rounded-xl border border-teal-200 bg-white px-4 py-3 text-sm font-semibold text-teal-700 shadow-sm transition-all hover:bg-teal-50 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
      >

        {downloading ? (

          <Loader2
            size={18}
            className="animate-spin"
          />

        ) : (

          <Download size={18} />

        )}

        <span>

          {downloading
            ? 'Fetching latest attendance...'
            : `Download Attendance PDF (${getMonthName(month)} ${year})`
          }

        </span>

      </button>


      {/* Success message */}

      {downloadSuccess && (

        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">

          <p className="text-sm text-emerald-700">

            {downloadSuccess}

          </p>

        </div>

      )}


      {/* Error message */}

      {error && (

        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">

          <p className="text-sm text-rose-700">

            {error}

          </p>

        </div>

      )}


      {/* Mode selection */}

      <div className="flex gap-2">

        <button
          type="button"
          disabled={!!togglingId}
          onClick={() => {

            setMode('byDay');

            setSelectedStudentId(null);

            setSelectedDay(null);

            setSearchQuery('');

          }}
          className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all ${
            mode === 'byDay'

              ? 'border-teal-500 bg-teal-50 text-teal-700'

              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
          }`}
        >

          By Day

        </button>


        <button
          type="button"
          disabled={!!togglingId}
          onClick={() => {

            setMode('byStudent');

            setSelectedDay(null);

            setSearchQuery('');

          }}
          className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all ${
            mode === 'byStudent'

              ? 'border-teal-500 bg-teal-50 text-teal-700'

              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
          }`}
        >

          By Student

        </button>

      </div>


      {/* Select student */}

      {mode === 'byStudent' && (

        <div className="card animate-scale-in">

          <div className="flex items-center gap-2 mb-3">

            <UserCheck className="h-5 w-5 text-teal-500" />

            <p className="text-sm font-bold text-slate-900">

              Select a Student

            </p>

          </div>


          <div className="relative mb-3">

            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />

            <input
              type="text"
              value={searchQuery}
              onChange={(e) =>
                setSearchQuery(e.target.value)
              }
              placeholder="Search students or alumni..."
              className="input-field pl-9"
            />


            {searchQuery && (

              <button
                type="button"
                onClick={() =>
                  setSearchQuery('')
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >

                <X size={14} />

              </button>

            )}

          </div>


          <div className="space-y-1.5 max-h-64 overflow-y-auto">

            {students.filter(filterFn).map((s) => {

              const studentPresentDays =
                presentCount(
                  s,
                  calendarDates,
                  isPresent
                );


              const absentDays =
                daysInMonth - studentPresentDays;


              return (

                <button
                  key={s.id}
                  type="button"
                  disabled={!!togglingId}
                  onClick={() =>
                    setSelectedStudentId(

                      s.id === selectedStudentId

                        ? null

                        : s.id

                    )
                  }
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 transition-all ${
                    selectedStudentId === s.id

                      ? 'bg-teal-50 border border-teal-300 ring-1 ring-teal-300'

                      : 'bg-slate-50 border border-transparent hover:bg-slate-100'
                  }`}
                >

                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    selectedStudentId === s.id

                      ? 'bg-teal-500 text-white'

                      : s.is_alumni

                        ? 'bg-violet-100 text-violet-600'

                        : 'bg-slate-200 text-slate-500'
                  }`}>

                    {s.is_alumni ? (

                      <GraduationCap size={17} />

                    ) : (

                      <Users size={16} />

                    )}

                  </div>


                  <div className="flex-1 text-left min-w-0">

                    <p className="text-sm font-medium text-slate-700 truncate">

                      {s.full_name}

                    </p>


                    {s.is_alumni ? (

                      <p className="text-[11px] font-medium text-violet-600">

                        Alumni

                      </p>

                    ) : (

                      s.room_no && (

                        <p className="text-[11px] text-slate-400">

                          Room {s.room_no}

                        </p>

                      )

                    )}

                  </div>


                  {s.is_alumni ? (

                    <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">

                      {studentPresentDays} present

                    </span>

                  ) : (

                    absentDays > 0 && (

                      <span className="text-[11px] font-semibold text-rose-500 bg-rose-50 px-2 py-0.5 rounded-md">

                        {absentDays} absent

                      </span>

                    )

                  )}

                </button>

              );

            })}

          </div>


          {selectedStudent && (

            <div className="mt-3 rounded-xl bg-teal-50 border border-teal-100 px-4 py-2.5">

              <p className="text-xs text-teal-700">

                <span className="font-semibold">

                  {selectedStudent.full_name}

                </span>

                {' '}selected.

                {selectedStudent.is_alumni

                  ? ' Tap dates to mark or remove attendance.'

                  : ' Tap dates to toggle absence.'

                }

              </p>


              {selectedStudent.is_alumni && (

                <p className="mt-1 text-[11px] text-teal-600">

                  Alumni are absent by default.
                  Only marked present days are billed.

                </p>

              )}


              <button
                type="button"
                disabled={downloading || !!togglingId}
                onClick={() =>
                  handleDownloadPDF(selectedStudent.id)
                }
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100/50 transition-colors disabled:opacity-50"
              >

                {downloading ? (

                  <Loader2
                    size={13}
                    className="animate-spin"
                  />

                ) : (

                  <Download size={13} />

                )}

                <span>

                  Download {selectedStudent.full_name} PDF

                </span>

              </button>

            </div>

          )}

        </div>

      )}


      {/* Main calendar */}

      <div className="card">

        <div className="flex items-center justify-between mb-4">

          <button
            type="button"
            disabled={!!togglingId}
            onClick={() => shiftMonth(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"
          >

            <ChevronLeft
              size={20}
              className="text-slate-600"
            />

          </button>


          <p className="text-base font-bold text-slate-900">

            {getMonthName(month)} {year}

          </p>


          <button
            type="button"
            disabled={!!togglingId}
            onClick={() => shiftMonth(1)}
            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100"
          >

            <ChevronRight
              size={20}
              className="text-slate-600"
            />

          </button>

        </div>


        <div className="grid grid-cols-7 gap-1 mb-2">

          {[
            'S',
            'M',
            'T',
            'W',
            'T',
            'F',
            'S',
          ].map((day, i) => (

            <div
              key={i}
              className="text-center text-[11px] font-semibold text-slate-400"
            >

              {day}

            </div>

          ))}

        </div>


        <div className="grid grid-cols-7 gap-1">

          {days.map((day, i) => {

            if (day === null) {

              return <div key={i} />;

            }


            const dateStr =
              `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;


            const dailyPresentCount =
              getPresentCount(dateStr);


            const isToday =
              dateStr === today;


            const isMessLeave =
              messLeaveDates.has(dateStr);


            const isSelected =
              selectedDay === dateStr;


            const studentMode =
              mode === 'byStudent' &&
              selectedStudent !== null;


            const studentIsPresent =

              selectedStudent

                ? isPresent(
                    selectedStudent,
                    dateStr
                  )

                : false;


            const studentIsAbsent =
              !studentIsPresent;


            return (

              <button
                key={i}
                type="button"
                aria-label={dateStr}
                disabled={
                  !!togglingId ||

                  (
                    mode === 'byStudent' &&
                    (
                      !selectedStudent ||
                      isMessLeave
                    )
                  )
                }
                onClick={() => {

                  if (
                    mode === 'byStudent' &&
                    selectedStudent
                  ) {

                    toggleAttendance(
                      selectedStudent,
                      dateStr
                    );

                  } else {

                    setSelectedDay(

                      isSelected

                        ? null

                        : dateStr

                    );

                  }

                }}
                className={`flex aspect-square flex-col items-center justify-center rounded-lg text-xs relative transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${

                  studentMode

                    ? isMessLeave

                      ? 'bg-slate-100 text-slate-400'

                      : studentIsAbsent

                        ? selectedStudent?.is_alumni

                          ? 'bg-rose-50 text-rose-500'

                          : 'bg-rose-500 text-white'

                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'

                    : isSelected

                      ? 'bg-teal-600 text-white ring-2 ring-teal-500 ring-offset-1'

                      : isMessLeave

                        ? 'bg-rose-50 text-rose-400'

                        : dailyPresentCount === 0

                          ? 'bg-rose-50 text-rose-500 hover:bg-rose-100'

                          : dailyPresentCount === studentCount

                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'

                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100'

                } ${

                  isToday && !isSelected

                    ? 'ring-2 ring-teal-400 ring-offset-1'

                    : ''

                }`}
              >

                <span className="font-semibold">

                  {day}

                </span>


                {studentMode ? (

                  <span className="text-[10px] leading-none mt-0.5">

                    {isMessLeave ? (

                      '—'

                    ) : studentIsAbsent ? (

                      <XCircle className="h-3 w-3 mx-auto" />

                    ) : (

                      <CheckCircle2 className="h-3 w-3 mx-auto text-emerald-500" />

                    )}

                  </span>

                ) : (

                  <span className={`text-[10px] leading-none mt-0.5 ${
                    isSelected

                      ? 'text-teal-100'

                      : 'opacity-70'
                  }`}>

                    {dailyPresentCount}/{studentCount}

                  </span>

                )}

              </button>

            );

          })}

        </div>


        {/* Calendar legend */}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500">

          <span className="flex items-center gap-1.5">

            <span className="h-3 w-3 rounded bg-emerald-50 border border-emerald-200" />

            {mode === 'byStudent'

              ? 'Present'

              : 'All present'

            }

          </span>


          {mode === 'byDay' && (

            <span className="flex items-center gap-1.5">

              <span className="h-3 w-3 rounded bg-amber-50 border border-amber-200" />

              Partial

            </span>

          )}


          <span className="flex items-center gap-1.5">

            <span className="h-3 w-3 rounded bg-rose-50 border border-rose-200" />

            {mode === 'byStudent'

              ? 'Absent'

              : 'None / Mess leave'

            }

          </span>


          {mode === 'byStudent' && (

            <span className="flex items-center gap-1.5">

              <span className="h-3 w-3 rounded bg-slate-100 border border-slate-200" />

              Mess leave

            </span>

          )}

        </div>


        {togglingId && (

          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-teal-600">

            <Loader2
              size={14}
              className="animate-spin"
            />

            Updating attendance...

          </div>

        )}

      </div>


      {/* Selected day details */}

      {mode === 'byDay' && selectedDay && (

        <div className="card animate-scale-in">

          <div className="flex items-center justify-between mb-3">

            <div>

              <p className="text-sm font-bold text-slate-900">

                {new Date(
                  selectedDay + 'T00:00:00'
                ).toLocaleDateString(
                  'en-US',
                  {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                  }
                )}

              </p>


              <p className="text-xs text-slate-500 mt-0.5">

                {selectedPresent.length} present /
                {' '}{selectedAbsent.length} absent

              </p>

            </div>


            <button
              type="button"
              onClick={() =>
                setSelectedDay(null)
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
            >

              <X size={18} />

            </button>

          </div>


          {alumniStudents.length > 0 && (

            <div className="mb-3 grid grid-cols-2 gap-2">

              <div className="rounded-lg bg-teal-50 p-3">

                <p className="text-xs text-teal-600">

                  Permanent present

                </p>

                <p className="text-lg font-bold text-teal-700">

                  {selectedPresent.filter(
                    (s) => !s.is_alumni
                  ).length}

                </p>

              </div>


              <div className="rounded-lg bg-violet-50 p-3">

                <p className="text-xs text-violet-600">

                  Alumni present

                </p>

                <p className="text-lg font-bold text-violet-700">

                  {selectedPresent.filter(
                    (s) => s.is_alumni
                  ).length}

                </p>

              </div>

            </div>

          )}


          {messLeaveDates.has(selectedDay) ? (

            <div className="rounded-xl bg-rose-50 border border-rose-100 px-4 py-3">

              <p className="text-sm font-medium text-rose-700">

                Mess Leave — no students present

              </p>

            </div>

          ) : (

            <div className="space-y-3">


              <div className="relative">

                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />


                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) =>
                    setSearchQuery(e.target.value)
                  }
                  placeholder="Search students or alumni..."
                  className="input-field pl-9"
                />


                {searchQuery && (

                  <button
                    type="button"
                    onClick={() =>
                      setSearchQuery('')
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                  >

                    <X size={14} />

                  </button>

                )}

              </div>


              <p className="text-xs text-slate-400">

                Tap a student to change their attendance
                for this day.

              </p>


              {/* Present students */}

              <div>

                <div className="flex items-center gap-2 mb-2">

                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />

                  <p className="text-xs font-semibold text-emerald-700">

                    Present ({filteredPresent.length})

                  </p>

                </div>


                {filteredPresent.length === 0 ? (

                  <p className="text-xs text-slate-400 ml-6">

                    No matching students present

                  </p>

                ) : (

                  <div className="space-y-1.5 ml-6">

                    {filteredPresent.map((s) => (

                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          toggleAttendance(
                            s,
                            selectedDay
                          )
                        }
                        disabled={!!togglingId}
                        className="flex w-full items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 hover:bg-rose-50 transition-colors disabled:opacity-50"
                      >

                        {togglingId === s.id ? (

                          <Loader2 className="h-3.5 w-3.5 text-slate-400 animate-spin" />

                        ) : s.is_alumni ? (

                          <GraduationCap className="h-3.5 w-3.5 text-violet-500" />

                        ) : (

                          <Users className="h-3.5 w-3.5 text-emerald-400" />

                        )}


                        <p className="text-xs font-medium text-slate-700 flex-1 text-left">

                          {s.full_name}

                        </p>


                        {s.is_alumni ? (

                          <span className="text-[10px] font-medium text-violet-600">

                            Alumni

                          </span>

                        ) : (

                          s.room_no && (

                            <span className="text-[11px] text-slate-400">

                              Room {s.room_no}

                            </span>

                          )

                        )}


                        <XCircle className="h-3.5 w-3.5 text-rose-400" />

                      </button>

                    ))}

                  </div>

                )}

              </div>


              {/* Absent students */}

              <div>

                <div className="flex items-center gap-2 mb-2">

                  <XCircle className="h-4 w-4 text-rose-500" />

                  <p className="text-xs font-semibold text-rose-700">

                    Absent ({filteredAbsent.length})

                  </p>

                </div>


                {filteredAbsent.length === 0 ? (

                  <p className="text-xs text-slate-400 ml-6">

                    No matching absent students

                  </p>

                ) : (

                  <div className="space-y-1.5 ml-6">

                    {filteredAbsent.map((s) => (

                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          toggleAttendance(
                            s,
                            selectedDay
                          )
                        }
                        disabled={!!togglingId}
                        className="flex w-full items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                      >

                        {togglingId === s.id ? (

                          <Loader2 className="h-3.5 w-3.5 text-slate-400 animate-spin" />

                        ) : s.is_alumni ? (

                          <GraduationCap className="h-3.5 w-3.5 text-violet-500" />

                        ) : (

                          <Users className="h-3.5 w-3.5 text-rose-400" />

                        )}


                        <p className="text-xs font-medium text-slate-700 flex-1 text-left">

                          {s.full_name}

                        </p>


                        {s.is_alumni ? (

                          <span className="text-[10px] font-medium text-violet-600">

                            Alumni

                          </span>

                        ) : (

                          s.room_no && (

                            <span className="text-[11px] text-slate-400">

                              Room {s.room_no}

                            </span>

                          )

                        )}


                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />

                      </button>

                    ))}

                  </div>

                )}

              </div>

            </div>

          )}

        </div>

      )}

    </div>

  );

}