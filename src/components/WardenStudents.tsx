import { useState } from 'react';
import {
  User,
  UserPlus,
  Trash2,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Search,
  DoorOpen,
  Phone,
  Copy,
  RefreshCw,
  GraduationCap,
  Pencil,
  Clock,
} from 'lucide-react';

import type {
  Student,
  Hostel,
  Absence,
  MessLeave,
  AlumniAttendance,
  Bill,
} from '@/lib/supabase';

import {
  EmptyState,
  ErrorBanner,
} from '@/components/Feedback';

import { StudentActionsMenu } from '@/components/StudentActionsMenu';
import { EditStudentModal } from '@/components/EditStudentModal';
import { RandomAttendanceModal } from '@/components/RandomAttendanceModal';

import {
  createStudentAccount,
  deleteStudentAccount,
} from '@/lib/students';

import {
  dayKey,
  monthDates,
} from '@/lib/alumniAttendance';

import { monthFirstDate } from '@/lib/billing';

import {
  dateRange,
  getDaysInMonth,
  getMonthName,
  formatCurrency,
  todayString,
} from '@/lib/utils';


type WardenStudentsProps = {
  students: Student[];
  bills: Bill[];
  absences: Absence[];
  messLeaves: MessLeave[];
  alumniAttendance: AlumniAttendance[];
  hostel: Hostel;
  onDataChange: () => void;
};


function generatePassword(): string {
  const bytes = new Uint8Array(16);

  crypto.getRandomValues(bytes);

  return 'Al!' + Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}


export function WardenStudents({
  students,
  bills,
  absences,
  messLeaves,
  alumniAttendance,
  hostel,
  onDataChange,
}: WardenStudentsProps) {

  const [selectedStudent, setSelectedStudent] =
    useState<Student | null>(null);

  const [editingStudent, setEditingStudent] =
    useState<Student | null>(null);

  const [randomStudent, setRandomStudent] =
    useState<Student | null>(null);

  const [removingId, setRemovingId] =
    useState<string | null>(null);

  const [actionError, setActionError] =
    useState<string | null>(null);

  const [searchQuery, setSearchQuery] =
    useState('');

  const [showAddAlumni, setShowAddAlumni] =
    useState(false);

  const [studentFilter, setStudentFilter] =
    useState<'all' | 'permanent' | 'alumni'>('all');


  const permanentCount = students.filter(
    (s) => !s.is_alumni
  ).length;

  const alumniCount = students.filter(
    (s) => s.is_alumni
  ).length;


  const q = searchQuery.trim().toLowerCase();

  const filteredStudents = students.filter((s) => {

    const matchesSearch =
      !q ||
      s.full_name.toLowerCase().includes(q) ||
      (s.room_no || '').toLowerCase().includes(q);

    const matchesType =
      studentFilter === 'all' ||
      (
        studentFilter === 'permanent' &&
        !s.is_alumni
      ) ||
      (
        studentFilter === 'alumni' &&
        s.is_alumni
      );

    return matchesSearch && matchesType;

  });


  async function removeStudent(
    student: Student
  ): Promise<boolean> {

    if (!confirm(
      `Remove ${student.full_name}? This will delete their account.`
    )) {
      return false;
    }

    setRemovingId(student.id);
    setActionError(null);

    try {

      await deleteStudentAccount(student.id);

      onDataChange();

      return true;

    } catch (err) {

      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to remove student'
      );

      return false;

    } finally {

      setRemovingId(null);

    }
  }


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


  const now = new Date();

  const [viewMonth, setViewMonth] =
    useState(now.getMonth());

  const [viewYear, setViewYear] =
    useState(now.getFullYear());


  const monthPrefix =
    `${viewYear}-${String(
      viewMonth + 1
    ).padStart(2, '0')}-`;

  const viewMonthFirstStr = monthFirstDate(viewYear, viewMonth);

  const billsByStudentId = new Map<string, Bill>();
  for (const bill of bills) {
    if (bill.student_id && bill.month.slice(0, 10) === viewMonthFirstStr) {
      billsByStudentId.set(bill.student_id, bill);
    }
  }


  const monthMessLeaveDays =
    Array.from(messLeaveDates)
      .filter((d) =>
        d.startsWith(monthPrefix)
      ).length;


  const daysInViewMonth =
    getDaysInMonth(
      viewYear,
      viewMonth
    );


  const isViewingCurrentMonth =
    viewMonth === now.getMonth() &&
    viewYear === now.getFullYear();


  function shiftMonth(delta: number) {

    const d = new Date(
      viewYear,
      viewMonth + delta,
      1
    );

    setViewMonth(d.getMonth());
    setViewYear(d.getFullYear());

  }


  return (

    <div className="space-y-4 animate-fade-in">

      {/* Header */}

      <div className="flex items-center justify-between">

        <h2 className="text-lg font-bold text-slate-900">
          Students
        </h2>

        <button
          type="button"
          onClick={() => setShowAddAlumni(true)}
          className="flex items-center gap-2 rounded-xl bg-teal-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
        >

          <UserPlus size={17} />

          Add Alumni

        </button>

      </div>


      {actionError && (
        <ErrorBanner message={actionError} />
      )}


      {/* Student counts */}

      <div className="grid grid-cols-3 gap-2">

        <div className="card p-3">

          <p className="text-xs text-slate-500">
            Permanent
          </p>

          <p className="mt-1 text-2xl font-bold text-slate-900">
            {permanentCount}
          </p>

        </div>


        <div className="card p-3">

          <p className="text-xs text-slate-500">
            Alumni
          </p>

          <p className="mt-1 text-2xl font-bold text-teal-600">
            {alumniCount}
          </p>

        </div>


        <div className="card p-3">

          <p className="text-xs text-slate-500">
            Total
          </p>

          <p className="mt-1 text-2xl font-bold text-slate-900">
            {students.length}
          </p>

        </div>

      </div>


      {/* Filter */}

      <div className="flex gap-2">

        {(
          [
            ['all', 'All'],
            ['permanent', 'Permanent'],
            ['alumni', 'Alumni'],
          ] as const
        ).map(([value, label]) => (

          <button
            key={value}
            type="button"
            onClick={() => setStudentFilter(value)}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold ${
              studentFilter === value
                ? 'border-teal-500 bg-teal-50 text-teal-700'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >

            {label}

          </button>

        ))}

      </div>


      {/* Month selector */}

      {students.length > 0 && (

        <div className="flex items-center justify-between rounded-2xl bg-white border border-slate-100 shadow-sm px-4 py-3">

          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
          >

            <ChevronLeft size={20} />

          </button>


          <div className="text-center">

            <p className="text-sm font-bold text-slate-900">

              {getMonthName(viewMonth)} {viewYear}

            </p>

            {isViewingCurrentMonth && (

              <p className="text-[11px] text-teal-600 font-medium">
                Current Month
              </p>

            )}

          </div>


          <button
            type="button"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
          >

            <ChevronRight size={20} />

          </button>

        </div>

      )}


      {/* Search */}

      {students.length > 0 && (

        <div className="relative">

          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />

          <input
            type="text"
            value={searchQuery}
            onChange={(e) =>
              setSearchQuery(e.target.value)
            }
            placeholder="Search students by name or room..."
            className="input-field pl-9"
          />

          {searchQuery && (

            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
            >

              <X size={16} />

            </button>

          )}

        </div>

      )}


      {/* Student list */}

      {students.length === 0 ? (

        <EmptyState
          icon={User}
          title="No students yet"
          description="Permanent students can be registered from the Admin panel. Alumni can be added here."
        />

      ) : (

        <div className="space-y-3">

          {filteredStudents.length === 0 && (

            <p className="py-8 text-center text-sm text-slate-500">
              No matching students.
            </p>

          )}


          {filteredStudents.map((student) => {

            const studentAbsences =
              absences.filter(
                (a) =>
                  a.student_id === student.id &&
                  a.absent_date.startsWith(monthPrefix) &&
                  !messLeaveDates.has(a.absent_date)
              );


            const alumniPresentDays =
              new Set(
                alumniAttendance
                  .filter(
                    (a) =>
                      a.student_id === student.id &&
                      a.present_date.startsWith(monthPrefix) &&
                      !messLeaveDates.has(a.present_date)
                  )
                  .map((a) => a.present_date)
              ).size;


            const presentDays = student.is_alumni

              ? alumniPresentDays

              : Math.max(
                  0,
                  daysInViewMonth
                    - studentAbsences.length
                    - monthMessLeaveDays
                );


            const absentDays = student.is_alumni

              ? daysInViewMonth - alumniPresentDays

              : studentAbsences.length
                + monthMessLeaveDays;

            const studentBill = billsByStudentId.get(student.id);


            return (

              <div
                key={student.id}
                className="card flex items-center gap-2 p-4"
              >

                <button
                  type="button"
                  onClick={() =>
                    setSelectedStudent(student)
                  }
                  className="flex flex-1 min-w-0 items-center gap-3 text-left"
                >

                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                    student.is_alumni
                      ? 'bg-violet-50'
                      : 'bg-teal-50'
                  }`}>

                    {student.is_alumni ? (

                      <GraduationCap className="h-6 w-6 text-violet-600" />

                    ) : (

                      <User className="h-6 w-6 text-teal-600" />

                    )}

                  </div>


                  <div className="flex-1 min-w-0">

                    <p className="truncate text-sm font-bold text-slate-900">

                      {student.full_name}

                    </p>


                    {student.is_alumni && (

                      <p className="text-[10px] font-semibold text-violet-600 mt-0.5">

                        Alumni · Mess fees only

                      </p>

                    )}


                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">

                      {student.room_no &&
                        !student.is_alumni && (

                        <span>
                          Room {student.room_no}
                        </span>

                      )}


                      <span className="flex items-center gap-1">

                        <CheckCircle2
                          size={12}
                          className="text-emerald-500"
                        />

                        {presentDays} present

                      </span>


                      <span className="flex items-center gap-1">

                        <XCircle
                          size={12}
                          className="text-rose-400"
                        />

                        {absentDays} absent

                      </span>

                    </div>

                    <div className="mt-1.5 flex items-center gap-2 text-xs">
                      {studentBill ? (
                        <>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(studentBill.amount)}
                          </span>
                          <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            studentBill.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}>
                            {studentBill.status === 'paid'
                              ? <CheckCircle2 size={10} />
                              : <Clock size={10} />
                            }
                            {studentBill.status === 'paid' ? 'Paid' : 'Unpaid'}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Bill not generated
                        </span>
                      )}
                    </div>

                  </div>

                </button>


                {student.is_alumni ? (

                  <div className="flex items-center gap-1">

                    <button
                      type="button"
                      aria-label="Edit alumni"
                      onClick={() =>
                        setEditingStudent(student)
                      }
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    >

                      <Pencil size={16} />

                    </button>


                    <button
                      type="button"
                      aria-label="Remove alumni"
                      disabled={removingId === student.id}
                      onClick={() => removeStudent(student)}
                      className="rounded-lg p-2 text-rose-500 hover:bg-rose-50"
                    >

                      {removingId === student.id ? (

                        <Loader2
                          size={16}
                          className="animate-spin"
                        />

                      ) : (

                        <Trash2 size={16} />

                      )}

                    </button>

                  </div>

                ) : (

                  <StudentActionsMenu

                    onEdit={() =>
                      setEditingStudent(student)
                    }

                    onRandomAttendance={() =>
                      setRandomStudent(student)
                    }

                    onRemove={() =>
                      removeStudent(student)
                    }

                    removing={
                      removingId === student.id
                    }

                  />

                )}

              </div>

            );

          })}

        </div>

      )}


      {/* Add Alumni modal */}

      {showAddAlumni && (

        <AddAlumniModal
          hostel={hostel}
          messLeaveDates={messLeaveDates}
          onClose={() =>
            setShowAddAlumni(false)
          }
          onSuccess={onDataChange}
        />

      )}


      {/* Existing edit student modal */}

      {editingStudent && (

        <EditStudentModal
          student={editingStudent}
          onClose={() =>
            setEditingStudent(null)
          }
          onSuccess={() => {

            setEditingStudent(null);

            onDataChange();

          }}
        />

      )}


      {/* Existing permanent student random attendance */}

      {randomStudent && !randomStudent.is_alumni && (

        <RandomAttendanceModal

          student={randomStudent}

          absences={absences.filter(
            (a) =>
              a.student_id === randomStudent.id
          )}

          messLeaveDates={messLeaveDates}

          onClose={() =>
            setRandomStudent(null)
          }

          onSuccess={() => {

            setRandomStudent(null);

            onDataChange();

          }}

        />

      )}


      {/* Student details */}

      {selectedStudent && (

        <StudentDetailModal

          student={selectedStudent}

          bills={bills.filter(
            (b) =>
              b.student_id === selectedStudent.id
          )}

          absences={absences.filter(
            (a) =>
              a.student_id === selectedStudent.id
          )}

          alumniAttendance={alumniAttendance.filter(
            (a) =>
              a.student_id === selectedStudent.id
          )}

          messLeaveDates={messLeaveDates}

          hostel={hostel}

          removing={
            removingId === selectedStudent.id
          }

          onClose={() =>
            setSelectedStudent(null)
          }

          onRemove={async () => {

            if (
              await removeStudent(selectedStudent)
            ) {

              setSelectedStudent(null);

            }

          }}

        />

      )}

    </div>

  );

}



// =====================================================
// ADD ALUMNI MODAL
// =====================================================

function AddAlumniModal({
  hostel,
  messLeaveDates,
  onClose,
  onSuccess,
}: {
  hostel: Hostel;
  messLeaveDates: Set<string>;
  onClose: () => void;
  onSuccess: () => void;
}) {

  const [fullName, setFullName] =
    useState('');

  const [email, setEmail] =
    useState('');

  const [phone, setPhone] =
    useState('');

  const [password, setPassword] =
    useState(generatePassword);

  const [selectedDates, setSelectedDates] =
    useState<string[]>([]);

  const [calendarDate, setCalendarDate] =
    useState(new Date());

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [created, setCreated] =
    useState(false);

  const [copied, setCopied] =
    useState(false);


  const year = calendarDate.getFullYear();

  const month = calendarDate.getMonth();

  const days = monthDates(year, month);

  const firstDay =
    new Date(year, month, 1).getDay();


  function shiftCalendar(delta: number) {

    setCalendarDate(
      new Date(year, month + delta, 1)
    );

  }


  function toggleDate(date: string) {

    if (
      saving ||
      created ||
      messLeaveDates.has(date)
    ) {

      return;

    }

    setSelectedDates((previous) =>

      previous.includes(date)

        ? previous.filter((d) => d !== date)

        : [...previous, date].sort()

    );

  }


  async function handleCreate() {

    if (saving || created) return;

    setError(null);


    if (!fullName.trim()) {

      setError('Please enter the alumni name.');

      return;

    }


    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/
        .test(email.trim())
    ) {

      setError('Please enter a valid email address.');

      return;

    }


    if (password.length < 8) {

      setError(
        'Password must contain at least 8 characters.'
      );

      return;

    }


    if (selectedDates.length > 366) {

      setError(
        'Please select no more than 366 dates.'
      );

      return;

    }


    if (
      selectedDates.some(
        (d) => messLeaveDates.has(d)
      )
    ) {

      setError(
        'A selected attendance date is a mess leave.'
      );

      return;

    }


    setSaving(true);


    try {

      await createStudentAccount({

        fullName: fullName.trim(),

        email: email.trim().toLowerCase(),

        password,

        phone: phone.trim(),

        hostelId: hostel.id,

        isAlumni: true,

        attendanceDates: selectedDates,

      });


      setCreated(true);

      onSuccess();


    } catch (err) {

      setError(

        err instanceof Error

          ? err.message

          : 'Unable to create alumni account.'

      );

    } finally {

      setSaving(false);

    }

  }


  async function copyCredentials() {

    try {

      await navigator.clipboard.writeText(

        `Name: ${fullName}\n` +

        `Email: ${email.trim().toLowerCase()}\n` +

        `Password: ${password}`

      );

      setCopied(true);

    } catch {

      setError(
        'Unable to copy. Please copy the credentials manually.'
      );

    }

  }


  return (

    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm">

      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 max-h-[92vh] overflow-y-auto">


        <div className="flex items-center justify-between mb-5">

          <div>

            <h3 className="text-lg font-bold text-slate-900">

              {created
                ? 'Alumni Registered'
                : 'Add Alumni'}

            </h3>

            <p className="text-xs text-slate-500">

              Mess fees only

            </p>

          </div>


          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl p-2 hover:bg-slate-100"
          >

            <X size={20} />

          </button>

        </div>


        {error && (

          <div className="mb-3">

            <ErrorBanner message={error} />

          </div>

        )}


        {created ? (

          <div className="space-y-4">

            <div className="rounded-xl bg-emerald-50 p-4 text-center">

              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />

              <p className="mt-2 font-bold text-emerald-700">

                Account created successfully

              </p>

              <p className="mt-1 text-sm text-emerald-600">

                {selectedDates.length} attendance dates saved

              </p>

            </div>


            <div className="rounded-xl border border-slate-200 p-4 space-y-3">

              <div>

                <p className="text-xs text-slate-500">
                  Name
                </p>

                <p className="font-semibold">
                  {fullName}
                </p>

              </div>


              <div>

                <p className="text-xs text-slate-500">
                  Login email
                </p>

                <p className="font-semibold break-all">
                  {email.trim().toLowerCase()}
                </p>

              </div>


              <div>

                <p className="text-xs text-slate-500">
                  Initial password
                </p>

                <p className="font-mono font-semibold break-all">
                  {password}
                </p>

              </div>

            </div>


            <button
              type="button"
              onClick={copyCredentials}
              className="w-full rounded-xl border border-teal-200 bg-teal-50 py-3 text-sm font-semibold text-teal-700"
            >

              <span className="flex justify-center items-center gap-2">

                <Copy size={16} />

                {copied
                  ? 'Copied'
                  : 'Copy Login Credentials'}

              </span>

            </button>


            <p className="text-xs text-slate-500">

              Share these login credentials privately
              with the alumni. Ask them to change
              their initial password after signing in.

            </p>


            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-teal-600 py-3 font-semibold text-white"
            >

              Done

            </button>

          </div>

        ) : (

          <div className="space-y-4">


            {/* Full name */}

            <div>

              <label className="mb-1 block text-sm font-medium text-slate-700">

                Full name

              </label>

              <input
                type="text"
                disabled={saving}
                value={fullName}
                onChange={(e) =>
                  setFullName(e.target.value)
                }
                placeholder="Enter full name"
                className="input-field"
              />

            </div>


            {/* Email */}

            <div>

              <label className="mb-1 block text-sm font-medium text-slate-700">

                Email address

              </label>

              <input
                type="email"
                disabled={saving}
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value)
                }
                placeholder="Enter alumni email"
                className="input-field"
              />

            </div>


            {/* Password */}

            <div>

              <label className="mb-1 block text-sm font-medium text-slate-700">

                Generated password

              </label>

              <div className="flex items-center gap-2">

                <input
                  type="text"
                  disabled={saving}
                  value={password}
                  onChange={(e) =>
                    setPassword(e.target.value)
                  }
                  autoComplete="new-password"
                  className="input-field flex-1 min-w-0 font-mono"
                />


                <button
                  type="button"
                  disabled={saving}
                  aria-label="Generate new password"
                  onClick={() =>
                    setPassword(generatePassword())
                  }
                  className="rounded-xl border border-slate-200 p-3 text-teal-600"
                >

                  <RefreshCw size={18} />

                </button>

              </div>

            </div>


            {/* Phone */}

            <div>

              <label className="mb-1 block text-sm font-medium text-slate-700">

                Phone number (optional)

              </label>

              <input
                type="tel"
                disabled={saving}
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value)
                }
                placeholder="Enter phone number"
                className="input-field"
              />

            </div>


            {/* Attendance calendar */}

            <div className="rounded-xl border border-slate-200 p-3">

              <p className="text-sm font-bold text-slate-900">

                Select present dates

              </p>

              <p className="mt-1 text-xs text-slate-500">

                Select all dates the alumni will attend
                the mess. Unselected dates are absent
                by default.

              </p>


              <div className="my-4 flex items-center justify-between">

                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    shiftCalendar(-1)
                  }
                  className="rounded-lg p-2 hover:bg-slate-100"
                >

                  <ChevronLeft size={20} />

                </button>


                <p className="text-sm font-bold text-slate-900">

                  {getMonthName(month)} {year}

                </p>


                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    shiftCalendar(1)
                  }
                  className="rounded-lg p-2 hover:bg-slate-100"
                >

                  <ChevronRight size={20} />

                </button>

              </div>


              <div className="grid grid-cols-7 gap-1 mb-2">

                {[
                  'Su',
                  'Mo',
                  'Tu',
                  'We',
                  'Th',
                  'Fr',
                  'Sa',
                ].map((day) => (

                  <div
                    key={day}
                    className="text-center text-xs text-slate-400"
                  >

                    {day}

                  </div>

                ))}

              </div>


              <div className="grid grid-cols-7 gap-1">

                {Array.from({
                  length: firstDay,
                }).map((_, i) => (

                  <div key={`blank-${i}`} />

                ))}


                {days.map((date) => {

                  const selected =
                    selectedDates.includes(date);

                  const isLeave =
                    messLeaveDates.has(date);

                  const isToday =
                    date === dayKey(new Date());


                  return (

                    <button
                      key={date}
                      type="button"
                      disabled={saving || isLeave}
                      aria-pressed={selected}
                      aria-label={date}
                      onClick={() =>
                        toggleDate(date)
                      }
                      className={`flex aspect-square items-center justify-center rounded-lg text-sm font-medium transition-colors ${
                        isLeave

                          ? 'bg-slate-100 text-slate-300 line-through'

                          : selected

                            ? 'bg-teal-600 text-white'

                            : 'bg-white text-slate-700 hover:bg-teal-50'

                      } ${
                        isToday
                          ? 'ring-1 ring-teal-400'
                          : ''
                      }`}
                    >

                      {Number(date.slice(-2))}

                    </button>

                  );

                })}

              </div>


              <div className="mt-4 flex items-center justify-between">

                <p className="text-sm font-semibold text-teal-700">

                  {selectedDates.length} dates selected

                </p>


                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    setSelectedDates([])
                  }
                  className="text-xs text-slate-500"
                >

                  Clear all

                </button>

              </div>


              {selectedDates.length > 0 && (

                <div className="mt-3 flex flex-wrap gap-1.5">

                  {selectedDates.map((date) => (

                    <button
                      key={date}
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        toggleDate(date)
                      }
                      className="flex items-center gap-1 rounded-lg bg-teal-50 px-2 py-1 text-xs text-teal-700"
                    >

                      {new Date(
                        date + 'T00:00:00'
                      ).toLocaleDateString(
                        'en-GB',
                        {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        }
                      )}

                      <X size={12} />

                    </button>

                  ))}

                </div>

              )}

            </div>


            {/* Billing information */}

            <div className="rounded-xl bg-slate-50 p-3 space-y-2">

              <p className="text-sm font-bold text-slate-800">

                Alumni billing

              </p>

              <div className="flex justify-between text-xs">

                <span>Mess fees</span>

                <span className="font-semibold text-teal-600">

                  Based on attendance

                </span>

              </div>


              <div className="flex justify-between text-xs">

                <span>Common bill</span>

                <span>₹0</span>

              </div>


              <div className="flex justify-between text-xs">

                <span>Allowance</span>

                <span>₹0</span>

              </div>


              <div className="flex justify-between text-xs">

                <span>Room rent</span>

                <span>₹0</span>

              </div>

            </div>


            <button
              type="button"
              disabled={saving}
              onClick={handleCreate}
              className="w-full rounded-xl bg-teal-600 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >

              <span className="flex items-center justify-center gap-2">

                {saving ? (

                  <Loader2
                    size={18}
                    className="animate-spin"
                  />

                ) : (

                  <UserPlus size={18} />

                )}

                {saving

                  ? 'Creating account...'

                  : 'Create Alumni & Save Attendance'

                }

              </span>

            </button>

          </div>

        )}

      </div>

    </div>

  );

}



// =====================================================
// STUDENT DETAIL MODAL
// =====================================================

function StudentDetailModal({
  student,
  bills,
  absences,
  alumniAttendance,
  messLeaveDates,
  hostel,
  removing,
  onClose,
  onRemove,
}: {
  student: Student;
  bills: Bill[];
  absences: Absence[];
  alumniAttendance: AlumniAttendance[];
  messLeaveDates: Set<string>;
  hostel: Hostel;
  removing: boolean;
  onClose: () => void;
  onRemove: () => void;
}) {

  const now = new Date();

  const [calMonth, setCalMonth] =
    useState(now.getMonth());

  const [calYear, setCalYear] =
    useState(now.getFullYear());


  const prefix =
    `${calYear}-${String(
      calMonth + 1
    ).padStart(2, '0')}-`;


  const monthAbsences =
    absences.filter(
      (a) =>
        a.absent_date.startsWith(prefix) &&
        !messLeaveDates.has(a.absent_date)
    );


  const monthMessLeaveDays =
    Array.from(messLeaveDates)
      .filter((d) =>
        d.startsWith(prefix)
      ).length;


  const absenceDates = new Set(

    monthAbsences.map(
      (a) => a.absent_date
    )

  );


  const alumniPresentDates = new Set(

    alumniAttendance

      .filter(
        (a) =>
          a.present_date.startsWith(prefix) &&
          !messLeaveDates.has(a.present_date)
      )

      .map((a) => a.present_date)

  );


  const daysInMonth =
    getDaysInMonth(calYear, calMonth);


  const presentDays = student.is_alumni

    ? alumniPresentDates.size

    : Math.max(
        0,
        daysInMonth
          - monthAbsences.length
          - monthMessLeaveDays
      );


  const absentDays = student.is_alumni

    ? daysInMonth - alumniPresentDates.size

    : monthAbsences.length
      + monthMessLeaveDays;

  const monthBill = bills.find(
    (b) => b.month.slice(0, 10) === monthFirstDate(calYear, calMonth)
  );


  const today = todayString();

  const firstDay =
    new Date(calYear, calMonth, 1).getDay();

  const days: (number | null)[] = [];


  for (let i = 0; i < firstDay; i++) {

    days.push(null);

  }


  for (let d = 1; d <= daysInMonth; d++) {

    days.push(d);

  }


  function shiftMonth(delta: number) {

    const date = new Date(
      calYear,
      calMonth + delta,
      1
    );

    setCalMonth(date.getMonth());

    setCalYear(date.getFullYear());

  }


  return (

    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm">

      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 max-h-[90vh] overflow-y-auto">


        <div className="flex items-center justify-between mb-4">

          <h3 className="text-lg font-bold text-slate-900">

            {student.is_alumni

              ? 'Alumni Details'

              : 'Student Details'

            }

          </h3>


          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 hover:bg-slate-100"
          >

            <X
              size={20}
              className="text-slate-500"
            />

          </button>

        </div>


        <div className="flex items-center gap-3 mb-4">

          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50">

            {student.is_alumni ? (

              <GraduationCap className="h-8 w-8 text-teal-600" />

            ) : (

              <User className="h-8 w-8 text-teal-600" />

            )}

          </div>


          <div>

            <p className="text-base font-bold text-slate-900">

              {student.full_name}

            </p>


            <p className="text-xs text-slate-500">

              {hostel.name}

            </p>


            {student.is_alumni && (

              <p className="text-xs text-violet-600 font-medium">

                Alumni · Mess fees only

              </p>

            )}

          </div>

        </div>


        <div className="space-y-3">

          {student.room_no &&
            !student.is_alumni && (

            <DetailRow

              icon={DoorOpen}

              label="Room"

              value={`Room ${student.room_no}`}

            />

          )}


          {student.phone && (

            <DetailRow

              icon={Phone}

              label="Phone"

              value={student.phone}

            />

          )}

        </div>


        {/* Attendance calendar */}

        <div className="mt-4 rounded-2xl border border-slate-100 bg-white p-4">

          <div className="flex items-center justify-between mb-3">

            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded-lg p-2 hover:bg-slate-100"
            >

              <ChevronLeft size={18} />

            </button>


            <p className="text-sm font-bold text-slate-900">

              {getMonthName(calMonth)} {calYear}

            </p>


            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded-lg p-2 hover:bg-slate-100"
            >

              <ChevronRight size={18} />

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
                `${prefix}${String(day).padStart(2, '0')}`;


              const isLeave =
                messLeaveDates.has(dateStr);


              const isAbsent =
                isLeave ||

                (
                  student.is_alumni

                    ? !alumniPresentDates.has(dateStr)

                    : absenceDates.has(dateStr)
                );


              const isFuture =
                dateStr > today;

              const isToday =
                dateStr === today;


              const isPending =
                isFuture &&
                !isLeave &&
                (
                  student.is_alumni

                    ? !alumniPresentDates.has(dateStr)

                    : !isAbsent
                );


              return (

                <div
                  key={i}
                  className={`flex aspect-square items-center justify-center rounded-lg text-sm relative ${
                    isPending

                      ? 'bg-slate-50 text-slate-300'

                      : isAbsent

                        ? 'bg-rose-50 text-rose-500'

                        : 'bg-emerald-50 text-emerald-700'

                  } ${
                    isToday
                      ? 'ring-2 ring-teal-500 ring-offset-1'
                      : ''
                  }`}
                >

                  {day}


                  {isAbsent && !isPending && (

                    <XCircle className="absolute top-0.5 right-0.5 h-3 w-3 text-rose-400" />

                  )}


                  {!isAbsent && !isPending && (

                    <CheckCircle2 className="absolute top-0.5 right-0.5 h-3 w-3 text-emerald-400" />

                  )}

                </div>

              );

            })}

          </div>


          <div className="mt-3 flex items-center justify-center gap-4 text-xs text-slate-500">

            <span className="flex items-center gap-1.5">

              <span className="h-3 w-3 rounded bg-emerald-50 border border-emerald-200" />

              Present

            </span>


            <span className="flex items-center gap-1.5">

              <span className="h-3 w-3 rounded bg-rose-50 border border-rose-200" />

              Absent

            </span>


            <span className="flex items-center gap-1.5">

              <span className="h-3 w-3 rounded bg-slate-50 border border-slate-200" />

              Future

            </span>

          </div>

        </div>


        {/* Summary */}

        <div className="mt-4 rounded-xl bg-slate-50 p-4">

          <p className="text-xs font-medium text-slate-500 mb-2">

            {getMonthName(calMonth)} {calYear} Summary

          </p>


          <div className="space-y-2">

            <div className="flex justify-between text-sm">

              <span className="text-slate-500">

                Days present

              </span>

              <span className="font-semibold text-slate-900">

                {presentDays} / {daysInMonth}

              </span>

            </div>


            <div className="flex justify-between text-sm">

              <span className="text-slate-500">

                Days absent

              </span>

              <span className="font-semibold text-rose-500">

                {absentDays}

              </span>

            </div>


            {monthBill ? (

              <div className="border-t border-slate-200 pt-2 space-y-1.5">

                <div className="flex items-center justify-between text-sm">

                  <span className="font-medium text-slate-700">
                    Generated bill
                  </span>

                  <div className="flex items-center gap-2">

                    <span className="font-bold text-teal-600">
                      {formatCurrency(monthBill.amount)}
                    </span>

                    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      monthBill.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}>
                      {monthBill.status === 'paid' ? 'Paid' : 'Unpaid'}
                    </span>

                  </div>

                </div>

                {monthBill.mess_amount != null && (
                  <div className="space-y-1 text-xs text-slate-500">
                    <div className="flex justify-between">
                      <span>Mess ({monthBill.present_days} days)</span>
                      <span>{formatCurrency(monthBill.mess_amount)}</span>
                    </div>
                    {!student.is_alumni && monthBill.common_amount != null && (
                      <div className="flex justify-between">
                        <span>Common</span>
                        <span>{formatCurrency(monthBill.common_amount)}</span>
                      </div>
                    )}
                    {!student.is_alumni && monthBill.allowance_amount != null && (
                      <div className="flex justify-between text-amber-600">
                        <span>Allowance</span>
                        <span>{formatCurrency(monthBill.allowance_amount)}</span>
                      </div>
                    )}
                    {!student.is_alumni && monthBill.room_rent_amount != null && (
                      <div className="flex justify-between">
                        <span>Room Rent (separate)</span>
                        <span>{formatCurrency(monthBill.room_rent_amount)}</span>
                      </div>
                    )}
                  </div>
                )}

              </div>

            ) : (

              <div className="border-t border-slate-200 pt-2 flex justify-between text-sm">

                <span className="font-medium text-slate-700">
                  Mess bill
                </span>

                <span className="text-xs font-medium text-slate-400">
                  Not generated yet
                </span>

              </div>

            )}

          </div>

        </div>


        <button
          type="button"
          onClick={onRemove}
          disabled={removing}
          className="btn-secondary mt-4 w-full text-rose-600 hover:bg-rose-50 border-rose-200 disabled:opacity-50"
        >

          {removing ? (

            <Loader2
              size={16}
              className="animate-spin"
            />

          ) : (

            <Trash2 size={16} />

          )}


          {removing

            ? 'Removing...'

            : student.is_alumni

              ? 'Remove Alumni'

              : 'Remove Student'

          }

        </button>

      </div>

    </div>

  );

}



// =====================================================
// DETAIL ROW
// =====================================================

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof User;
  label: string;
  value: string;
}) {

  return (

    <div className="flex items-center justify-between">

      <div className="flex items-center gap-2">

        <Icon className="h-4 w-4 text-slate-400" />

        <span className="text-sm text-slate-500">

          {label}

        </span>

      </div>


      <span className="text-sm font-semibold text-slate-900 truncate max-w-[200px]">

        {value}

      </span>

    </div>

  );

}