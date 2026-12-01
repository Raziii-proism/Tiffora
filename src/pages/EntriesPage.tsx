import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Users,
  CheckCircle2,
  XCircle,
  Building2,
  ChevronRight,
  RefreshCw,
  GraduationCap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type {
  Student,
  Absence,
  MessLeave,
  AlumniAttendance,
} from '@/lib/supabase';
import { attendanceIndex } from '@/lib/alumniAttendance';
import {
  getMonthName,
  getDaysInMonth,
  dateRange,
} from '@/lib/utils';
import {
  LoadingSpinner,
  ErrorBanner,
} from '@/components/Feedback';

type EntriesPageProps = {
  onBack: () => void;
};

type EntryHostel = {
  id: string;
  name: string;
  absence_cutoff_time: string | null;
};

const DEFAULT_CUTOFF_HOUR = 12;
const DEFAULT_CUTOFF_MINUTE = 10;
const IST_OFFSET = 330;
const PAGE_SIZE = 1000;
const REFRESH_INTERVAL_MS = 15000;

function parseCutoffMinutes(cutoffTime?: string | null): number {
  if (!cutoffTime) {
    return DEFAULT_CUTOFF_HOUR * 60 + DEFAULT_CUTOFF_MINUTE;
  }

  const parts = cutoffTime.split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return DEFAULT_CUTOFF_HOUR * 60 + DEFAULT_CUTOFF_MINUTE;
  }

  return hours * 60 + minutes;
}

// Attendance switches to the next day once the hostel's mess cut timing passes (IST).
function getAttendanceDate(
  cutoffTime?: string | null,
  now = new Date()
): string {
  const ist = new Date(
    now.getTime() + IST_OFFSET * 60 * 1000
  );

  const currentMinutes =
    ist.getUTCHours() * 60 + ist.getUTCMinutes();

  const cutoffMinutes = parseCutoffMinutes(cutoffTime);

  if (currentMinutes >= cutoffMinutes) {
    ist.setUTCDate(ist.getUTCDate() + 1);
  }

  return ist.toISOString().slice(0, 10);
}

async function fetchAllAbsences(studentIds: string[]): Promise<Absence[]> {
  if (studentIds.length === 0) return [];

  const records: Absence[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('absences')
      .select('*')
      .in('student_id', studentIds)
      .order('absent_date', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw error;
    }

    const page = data || [];
    records.push(...page);

    if (page.length < PAGE_SIZE) {
      break;
    }

    offset += PAGE_SIZE;
  }

  return records;
}

async function fetchAllAlumniAttendance(
  alumniIds: string[]
): Promise<AlumniAttendance[]> {
  if (alumniIds.length === 0) return [];

  const records: AlumniAttendance[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('alumni_attendance')
      .select('student_id, present_date')
      .in('student_id', alumniIds)
      .order('present_date', { ascending: false })
      .order('student_id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      // If public read policy on alumni_attendance has not been migrated yet,
      // avoid breaking permanent student entries on the public Entries page.
      console.warn('Unable to load alumni attendance on Entries page:', error.message);
      return [];
    }

    const page = data || [];
    records.push(...page);

    if (page.length < PAGE_SIZE) {
      break;
    }

    offset += PAGE_SIZE;
  }

  return records;
}

export function EntriesPage({ onBack }: EntriesPageProps) {
  const [hostels, setHostels] = useState<EntryHostel[]>([]);

  const [selectedHostelId, setSelectedHostelId] =
    useState<string | null>(null);

  const [selectedHostelName, setSelectedHostelName] =
    useState('');

  const [selectedHostelCutoff, setSelectedHostelCutoff] =
    useState<string | null>(null);

  const [students, setStudents] =
    useState<Student[]>([]);

  const [absences, setAbsences] =
    useState<Absence[]>([]);

  const [alumniAttendance, setAlumniAttendance] =
    useState<AlumniAttendance[]>([]);

  const [messLeaves, setMessLeaves] =
    useState<MessLeave[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [selectedDate, setSelectedDate] =
    useState<string | null>(null);

  const [attendanceDate, setAttendanceDate] =
    useState(() => getAttendanceDate());

  const [calendarMonth, setCalendarMonth] =
    useState(() => Number(attendanceDate.slice(5, 7)) - 1);

  const [calendarYear, setCalendarYear] =
    useState(() => Number(attendanceDate.slice(0, 4)));

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadHostels();
  }, []);

  // Automatically update when the hostel's mess cut timing passes (IST).
  useEffect(() => {
    function updateAttendanceDate() {
      setAttendanceDate(getAttendanceDate(selectedHostelCutoff));
    }

    const timer = window.setInterval(
      updateAttendanceDate,
      1000
    );

    window.addEventListener(
      'focus',
      updateAttendanceDate
    );

    document.addEventListener(
      'visibilitychange',
      updateAttendanceDate
    );

    updateAttendanceDate();

    return () => {
      window.clearInterval(timer);

      window.removeEventListener(
        'focus',
        updateAttendanceDate
      );

      document.removeEventListener(
        'visibilitychange',
        updateAttendanceDate
      );
    };
  }, [selectedHostelCutoff]);

  // Automatically switch calendar month and year on attendance date rollover.
  useEffect(() => {
    setCalendarMonth(
      Number(attendanceDate.slice(5, 7)) - 1
    );

    setCalendarYear(
      Number(attendanceDate.slice(0, 4))
    );

    setSelectedDate(null);
  }, [attendanceDate]);

  async function loadHostels() {
    setLoading(true);
    setError(null);

    try {
      const { data, error: hostelsError } =
        await supabase
          .from('hostels')
          .select('id, name, absence_cutoff_time')
          .order('name', { ascending: true });

      if (hostelsError) {
        throw hostelsError;
      }

      setHostels(data || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const loadHostelData = useCallback(
    async (hostelId: string, options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      const seq = ++requestSeqRef.current;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const [hostelRes, studentsRes, leavesRes] = await Promise.all([
          supabase
            .from('hostels')
            .select('id, name, absence_cutoff_time')
            .eq('id', hostelId)
            .maybeSingle(),
          supabase
            .from('students')
            .select('*')
            .eq('hostel_id', hostelId)
            .order('full_name', { ascending: true }),
          supabase
            .from('mess_leaves')
            .select('*')
            .eq('hostel_id', hostelId),
        ]);

        if (hostelRes.error) {
          throw hostelRes.error;
        }
        if (studentsRes.error) {
          throw studentsRes.error;
        }
        if (leavesRes.error) {
          throw leavesRes.error;
        }

        const studentRows = studentsRes.data || [];
        const studentIds = studentRows.map((student) => student.id);
        const alumniIds = studentRows
          .filter((student) => student.is_alumni)
          .map((student) => student.id);

        const [absencesData, alumniData] = await Promise.all([
          fetchAllAbsences(studentIds),
          fetchAllAlumniAttendance(alumniIds),
        ]);

        if (seq !== requestSeqRef.current) return;

        if (hostelRes.data) {
          setSelectedHostelName(hostelRes.data.name);
          setSelectedHostelCutoff(hostelRes.data.absence_cutoff_time);
        }

        setStudents(studentRows);
        setAbsences(absencesData);
        setAlumniAttendance(alumniData);
        setMessLeaves(leavesRes.data || []);
        setError(null);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;

        if (!silent) {
          setStudents([]);
          setAbsences([]);
          setAlumniAttendance([]);
          setMessLeaves([]);
        }
        setError((err as Error).message);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  // Initial load + live sync (realtime, focus/visibility, and periodic polling)
  // so Usthad edits made after mess cut timing appear on the Entries page.
  useEffect(() => {
    if (!selectedHostelId) return;

    const hostelId = selectedHostelId;
    let debounceTimer: number | null = null;

    void loadHostelData(hostelId, { silent: false });

    function triggerSilentRefresh() {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void loadHostelData(hostelId, { silent: true });
      }, 250);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void loadHostelData(hostelId, { silent: true });
      }
    }

    function handleFocus() {
      void loadHostelData(hostelId, { silent: true });
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadHostelData(hostelId, { silent: true });
      }
    }, REFRESH_INTERVAL_MS);

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const channel = supabase
      .channel(`entries-live-${hostelId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'absences' },
        triggerSilentRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alumni_attendance' },
        triggerSilentRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mess_leaves',
          filter: `hostel_id=eq.${hostelId}`,
        },
        triggerSilentRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'students',
          filter: `hostel_id=eq.${hostelId}`,
        },
        triggerSilentRefresh
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'hostels',
          filter: `id=eq.${hostelId}`,
        },
        triggerSilentRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [selectedHostelId, attendanceDate, loadHostelData]);

  function handleSelectHostel(hostel: EntryHostel) {
    const nextAttendanceDate = getAttendanceDate(hostel.absence_cutoff_time);

    setSelectedHostelId(hostel.id);
    setSelectedHostelName(hostel.name);
    setSelectedHostelCutoff(hostel.absence_cutoff_time);
    setAttendanceDate(nextAttendanceDate);
    setSelectedDate(null);
    setLoading(true);

    setCalendarMonth(
      Number(nextAttendanceDate.slice(5, 7)) - 1
    );

    setCalendarYear(
      Number(nextAttendanceDate.slice(0, 4))
    );
  }

  const daysInMonth = getDaysInMonth(
    calendarYear,
    calendarMonth
  );

  const firstDayOfWeek = new Date(
    calendarYear,
    calendarMonth,
    1
  ).getDay();

  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {
    for (const d of dateRange(
      ml.start_date,
      ml.end_date
    )) {
      messLeaveDates.add(d);
    }
  }

  function isMessLeaveDay(dateStr: string): boolean {
    return messLeaveDates.has(dateStr);
  }

  const isPresent = attendanceIndex(
    absences,
    alumniAttendance,
    messLeaveDates
  );

  function getPresentStudentsForDate(
    dateStr: string
  ): Student[] {
    return students.filter((student) =>
      isPresent(student, dateStr)
    );
  }

  function getAbsentStudentsForDate(
    dateStr: string
  ): Student[] {
    return students.filter(
      (student) => !isPresent(student, dateStr)
    );
  }

  function getPresentCountForDate(
    dateStr: string
  ): number {
    return getPresentStudentsForDate(dateStr).length;
  }

  function handlePrevMonth() {
    if (calendarMonth === 0) {
      setCalendarMonth(11);
      setCalendarYear(calendarYear - 1);
    } else {
      setCalendarMonth(calendarMonth - 1);
    }

    setSelectedDate(null);
  }

  function handleNextMonth() {
    if (calendarMonth === 11) {
      setCalendarMonth(0);
      setCalendarYear(calendarYear + 1);
    } else {
      setCalendarMonth(calendarMonth + 1);
    }

    setSelectedDate(null);
  }

  const attendancePresentCount =
    getPresentCountForDate(attendanceDate);

  const selectedPresent = selectedDate
    ? getPresentStudentsForDate(selectedDate)
    : [];

  const selectedAbsent = selectedDate
    ? getAbsentStudentsForDate(selectedDate)
    : [];

  const attendanceDateLabel = new Date(
    attendanceDate + 'T00:00:00Z'
  ).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="sticky top-0 z-40 bg-white/95 backdrop-blur-lg border-b border-slate-100">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3">
          <button
            onClick={onBack}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <ArrowLeft size={20} />
          </button>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">
              Entries
            </p>

            <p className="truncate text-[11px] text-slate-500">
              {selectedHostelId
                ? `${selectedHostelName} · Daily attendance`
                : 'Select a hostel to view attendance'}
            </p>
          </div>

          {selectedHostelId && (
            <button
              type="button"
              onClick={() => void loadHostelData(selectedHostelId, { silent: true })}
              disabled={refreshing || loading}
              aria-label="Refresh entries"
              title="Refresh entries"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                size={18}
                className={refreshing ? 'animate-spin' : ''}
              />
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-md px-4 py-4 space-y-4">
        {loading ? (
          <LoadingSpinner
            message={
              selectedHostelId
                ? 'Loading attendance...'
                : 'Loading hostels...'
            }
          />
        ) : !selectedHostelId ? (
          <>
            {error && <ErrorBanner message={error} />}

            <div className="mb-2">
              <h2 className="text-base font-bold text-slate-900">
                Select Hostel
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Choose a hostel to view its daily
                attendance overview.
              </p>
            </div>

            {hostels.length === 0 ? (
              <div className="card text-center py-8">
                <Building2 className="mx-auto h-8 w-8 text-slate-300" />

                <p className="mt-3 text-sm font-semibold text-slate-700">
                  No hostels found
                </p>
              </div>
            ) : (
              hostels.map((hostel) => (
                <button
                  key={hostel.id}
                  onClick={() => handleSelectHostel(hostel)}
                  className="card w-full flex items-center gap-3 text-left hover:border-teal-300 hover:bg-teal-50/40 transition-colors"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <Building2 size={21} />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800">
                      {hostel.name}
                    </span>

                    <span className="block text-[11px] text-slate-500">
                      View daily attendance
                    </span>
                  </span>

                  <ChevronRight
                    size={18}
                    className="text-slate-400"
                  />
                </button>
              ))
            )}
          </>
        ) : (
          <>
            <button
              onClick={() => {
                setSelectedHostelId(null);
                setSelectedHostelName('');
                setSelectedHostelCutoff(null);
                setSelectedDate(null);
                setError(null);
              }}
              className="flex items-center gap-2 text-xs font-semibold text-teal-700 hover:text-teal-900"
            >
              <ArrowLeft size={15} />
              Change hostel
            </button>

            {error && <ErrorBanner message={error} />}

            {/* Finalized attendance card */}
            <div className="rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 p-5 text-white shadow-lg shadow-teal-600/20">
              <div className="flex items-center gap-2 mb-2">
                <Users className="h-5 w-5 text-teal-100" />

                <p className="text-sm text-teal-100">
                  {attendanceDateLabel}
                </p>
              </div>

              {!error ? (
                <>
                  <p className="text-4xl font-bold">
                    {attendancePresentCount}
                  </p>

                  <p className="mt-1 text-xs text-teal-100">
                    Students present for this date out of{' '}
                    {students.length}
                  </p>

                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-200 shrink-0" />

                    <p className="text-xs text-teal-50">
                      {isMessLeaveDay(attendanceDate)
                        ? 'Mess is closed for this date.'
                        : 'The attendance cutoff for this date has passed.'}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-sm text-teal-50">
                  Unable to load attendance.
                  Please try again.
                </p>
              )}
            </div>

            {/* Calendar */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={handlePrevMonth}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                >
                  <ArrowLeft size={18} />
                </button>

                <p className="text-sm font-bold text-slate-900">
                  {getMonthName(calendarMonth)}{' '}
                  {calendarYear}
                </p>

                <button
                  onClick={handleNextMonth}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                >
                  <ArrowLeft
                    size={18}
                    className="rotate-180"
                  />
                </button>
              </div>

              {/* Day labels */}
              <div className="grid grid-cols-7 gap-1 mb-2">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(
                  (d, i) => (
                    <div
                      key={i}
                      className="text-center text-[10px] font-semibold text-slate-400 py-1"
                    >
                      {d}
                    </div>
                  )
                )}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7 gap-1">
                {Array.from({
                  length: firstDayOfWeek,
                }).map((_, i) => (
                  <div key={`empty-${i}`} />
                ))}

                {Array.from({
                  length: daysInMonth,
                }).map((_, i) => {
                  const day = i + 1;

                  const dateStr =
                    `${calendarYear}-` +
                    `${String(calendarMonth + 1).padStart(2, '0')}-` +
                    `${String(day).padStart(2, '0')}`;

                  const presentCount =
                    getPresentCountForDate(dateStr);

                  const isAttendanceDay =
                    dateStr === attendanceDate;

                  const isSelected =
                    dateStr === selectedDate;

                  const isFuture =
                    dateStr > attendanceDate;

                  const isDisabled =
                    isFuture || !!error;

                  return (
                    <button
                      key={dateStr}
                      onClick={() => {
                        if (!isDisabled) {
                          setSelectedDate(
                            isSelected ? null : dateStr
                          );
                        }
                      }}
                      disabled={isDisabled}
                      className={`relative aspect-square rounded-lg flex flex-col items-center justify-center transition-all text-xs ${
                        isSelected
                          ? 'bg-teal-600 text-white shadow-md'
                          : isAttendanceDay
                            ? 'bg-amber-50 border border-amber-200 text-amber-700'
                            : isDisabled
                              ? 'text-slate-300 cursor-not-allowed'
                              : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-semibold">
                        {day}
                      </span>

                      {!isDisabled && (
                        <span
                          className={`text-[9px] ${
                            isSelected
                              ? 'text-teal-100'
                              : 'text-slate-400'
                          }`}
                        >
                          {presentCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-xs text-slate-400 flex items-center gap-1.5">
                <CalendarDays size={12} />
                Numbers show students present.
                Tap a date to see the full list.
              </p>
            </div>

            {/* Selected date details */}
            {selectedDate && !error && (
              <div className="card animate-fade-in">
                <p className="text-sm font-bold text-slate-900 mb-1">
                  {new Date(
                    selectedDate + 'T00:00:00Z'
                  ).toLocaleDateString('en-US', {
                    timeZone: 'UTC',
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                  })}
                </p>

                <p className="text-xs text-slate-500 mb-3">
                  {isMessLeaveDay(selectedDate) ? (
                    <span className="font-medium text-rose-500">
                      Mess closed — all students marked absent
                    </span>
                  ) : (
                    <>
                      {selectedPresent.length} present,{' '}
                      {selectedAbsent.length} absent
                    </>
                  )}
                </p>

                {/* Present students */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 size={14} />
                    Present ({selectedPresent.length})
                  </p>

                  {selectedPresent.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">
                      No students present.
                    </p>
                  ) : (
                    selectedPresent.map((student) => (
                      <div
                        key={student.id}
                        className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2"
                      >
                        {student.is_alumni ? (
                          <GraduationCap className="h-4 w-4 text-violet-500 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-800">
                            {student.full_name}
                          </p>

                          {student.is_alumni ? (
                            <p className="text-[11px] text-violet-600">
                              Alumni
                            </p>
                          ) : (
                            student.room_no && (
                              <p className="text-[11px] text-slate-500">
                                Room {student.room_no}
                              </p>
                            )
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Absent students */}
                {selectedAbsent.length > 0 && (
                  <div className="space-y-2 mt-3">
                    <p className="text-xs font-semibold text-rose-500 flex items-center gap-1">
                      <XCircle size={14} />
                      Absent ({selectedAbsent.length})
                    </p>

                    {selectedAbsent.map((student) => (
                      <div
                        key={student.id}
                        className="flex items-center gap-2 rounded-lg bg-rose-50 border border-rose-100 px-3 py-2"
                      >
                        {student.is_alumni ? (
                          <GraduationCap className="h-4 w-4 text-violet-500 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-800">
                            {student.full_name}
                          </p>

                          {student.is_alumni ? (
                            <p className="text-[11px] text-violet-600">
                              Alumni
                            </p>
                          ) : (
                            student.room_no && (
                              <p className="text-[11px] text-slate-500">
                                Room {student.room_no}
                              </p>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
