import type {
  Student,
  Bill,
  Absence,
  AlumniAttendance,
  MessLeave,
  ExpenseItem,
  ExpenseItemType,
} from '@/lib/supabase';
import { dateRange, getDaysInMonth } from '@/lib/utils';

export type BillingSnapshot = {
  students: Student[];
  bills: Bill[];
  absences: Absence[];
  alumniAttendance: AlumniAttendance[];
  messLeaves: MessLeave[];
  expenseItems: ExpenseItem[];
};

export type StudentFeeEntry = {
  key: string;
  student: Student | null;
  displayName: string;
  isAlumni: boolean;
  isDeleted: boolean;
  roomNo: string | null;
  bill: Bill | undefined;
  presentDays: number;
  messPortion: number;
  commonPortion: number;
  allowancePortion: number;
  roomPortion: number;
  amount: number;
  needsReview: boolean;
  status: string;
};

/** Format local calendar dates without converting midnight to UTC. */
export function localBillingDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Return the YYYY-MM-01 key for a 0-indexed month and year. */
export function monthFirstDate(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

export function billingPeriod(year: number, month: number) {
  const monthFirstStr = monthFirstDate(year, month);
  const monthEndStr = localBillingDate(new Date(year, month + 1, 0));
  const billingStart = monthFirstStr;
  const daysInMonth = getDaysInMonth(year, month);
  return { monthFirstStr, monthEndStr, billingStart, daysInMonth };
}

function getExpectedPortions(
  isAlumni: boolean,
  days: number,
  messPerDayCost: number,
  commonBillPerStudent: number,
  allowancePerStudent: number,
  roomRentPerStudent: number
) {
  return {
    expectedMess: Math.ceil(messPerDayCost * days),
    expectedCommon: isAlumni ? 0 : commonBillPerStudent,
    expectedAllowance: isAlumni ? 0 : allowancePerStudent,
    expectedRoom: isAlumni ? 0 : roomRentPerStudent,
  };
}

function evaluateBillReview(
  bill: Bill | undefined,
  isAlumni: boolean,
  liveDays: number,
  isCurrentMonth: boolean,
  messPortion: number,
  commonPortion: number,
  allowancePortion: number,
  roomPortion: number,
  amount: number,
  calculatedAmount: number,
  expected: ReturnType<typeof getExpectedPortions>
): boolean {
  if (!bill) return false;

  if (
    amount !== calculatedAmount ||
    bill.mess_amount == null ||
    bill.common_amount == null ||
    bill.allowance_amount == null ||
    bill.room_rent_amount == null
  ) {
    return true;
  }

  if (
    isAlumni &&
    (commonPortion !== 0 || allowancePortion !== 0 || roomPortion !== 0)
  ) {
    return true;
  }

  return (
    isCurrentMonth &&
    bill.status === 'unpaid' &&
    (bill.present_days !== liveDays ||
      messPortion !== expected.expectedMess ||
      commonPortion !== expected.expectedCommon ||
      allowancePortion !== expected.expectedAllowance ||
      roomPortion !== expected.expectedRoom)
  );
}

/** Shared monthly billing calculation used by Fee Status, Home preview, and PDF export. */
export function calculateBilling(
  { students, bills, absences, alumniAttendance, messLeaves, expenseItems }: BillingSnapshot,
  year: number,
  month: number
) {
  const { monthFirstStr, monthEndStr, billingStart, daysInMonth } = billingPeriod(year, month);
  const now = new Date();
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  const currentMonthBills = bills.filter(
    (b) => b.month.slice(0, 10) === monthFirstStr
  );

  const activeStudentIds = new Set(students.map((s) => s.id));
  const permanentStudents = students.filter((s) => !s.is_alumni);
  const alumniStudents = students.filter((s) => s.is_alumni);

  // Preserve students deleted after bills were already generated for this month.
  const deletedMonthBills = currentMonthBills.filter(
    (b) => !b.student_id || !activeStudentIds.has(b.student_id)
  );
  const deletedPermanentBills = deletedMonthBills.filter((b) => !b.student_is_alumni);
  const deletedAlumniBills = deletedMonthBills.filter((b) => Boolean(b.student_is_alumni));

  const permanentCount = permanentStudents.length + deletedPermanentBills.length;
  const alumniCount = alumniStudents.length + deletedAlumniBills.length;

  const permanentIds = new Set(permanentStudents.map((s) => s.id));
  const alumniIds = new Set(alumniStudents.map((s) => s.id));

  const messLeaveDates = new Set<string>();
  for (const ml of messLeaves) {
    for (const date of dateRange(ml.start_date, ml.end_date)) {
      if (date >= billingStart && date <= monthEndStr) {
        messLeaveDates.add(date);
      }
    }
  }
  const messLeaveDayCount = messLeaveDates.size;

  // Exclude absences on mess leave days so students are not double-deducted.
  const monthAbsences = absences.filter((a) => {
    const d = a.absent_date.slice(0, 10);
    return (
      permanentIds.has(a.student_id) &&
      d >= billingStart &&
      d <= monthEndStr &&
      !messLeaveDates.has(d)
    );
  });

  const absencesByStudent = new Map<string, number>();
  for (const a of monthAbsences) {
    absencesByStudent.set(a.student_id, (absencesByStudent.get(a.student_id) || 0) + 1);
  }

  const validAlumniAttendance = alumniAttendance.filter((a) => {
    const d = a.present_date.slice(0, 10);
    return (
      alumniIds.has(a.student_id) &&
      d >= monthFirstStr &&
      d <= monthEndStr &&
      !messLeaveDates.has(d)
    );
  });

  const daysByStudent = new Map<string, number>();
  let activePermanentPresentDays = 0;
  let activeAlumniPresentDays = 0;

  for (const student of students) {
    if (student.is_alumni) {
      const presentCount = new Set(
        validAlumniAttendance
          .filter((a) => a.student_id === student.id)
          .map((a) => a.present_date.slice(0, 10))
      ).size;
      daysByStudent.set(student.id, presentCount);
      activeAlumniPresentDays += presentCount;
    } else {
      const studentAbsences = absencesByStudent.get(student.id) || 0;
      const presentCount = Math.max(0, daysInMonth - studentAbsences - messLeaveDayCount);
      daysByStudent.set(student.id, presentCount);
      activePermanentPresentDays += presentCount;
    }
  }

  const deletedPermanentPresentDays = deletedPermanentBills.reduce(
    (sum, b) => sum + Math.max(0, Number(b.present_days) || 0),
    0
  );
  const deletedAlumniPresentDays = deletedAlumniBills.reduce(
    (sum, b) => sum + Math.max(0, Number(b.present_days) || 0),
    0
  );

  const permanentPresentDays = activePermanentPresentDays + deletedPermanentPresentDays;
  const alumniPresentDays = activeAlumniPresentDays + deletedAlumniPresentDays;
  const totalPresentDays = permanentPresentDays + alumniPresentDays;

  const deletedPermanentAbsences = deletedPermanentBills.reduce(
    (sum, b) => sum + Math.max(0, daysInMonth - messLeaveDayCount - Math.max(0, Number(b.present_days) || 0)),
    0
  );

  const monthExpenseItems = expenseItems.filter(
    (item) => item.month.slice(0, 10) === monthFirstStr
  );

  const expenseByType = monthExpenseItems.reduce(
    (acc, item) => {
      acc[item.type] = (acc[item.type] || 0) + Number(item.amount);
      return acc;
    },
    {} as Record<ExpenseItemType, number>
  );

  const messBillTotal = expenseByType.mess_bill || 0;
  const commonBillTotal = expenseByType.common_bill || 0;
  const allowanceTotal = expenseByType.allowance || 0;
  const roomRentTotal = expenseByType.room_rent || 0;
  const totalExpense = messBillTotal + commonBillTotal + allowanceTotal + roomRentTotal;

  const messPerDayCost =
    totalPresentDays > 0 ? Math.ceil(messBillTotal / totalPresentDays) : 0;
  const commonBillPerStudent =
    permanentCount > 0 ? Math.ceil(commonBillTotal / permanentCount) : 0;
  const allowancePerStudent = Math.ceil(allowanceTotal);
  const roomRentPerStudent = Math.ceil(roomRentTotal);

  const activeEntries: StudentFeeEntry[] = students.map((student) => {
    const bill = currentMonthBills.find((b) => b.student_id === student.id);
    const liveDays = daysByStudent.get(student.id) ?? 0;
    const expected = getExpectedPortions(
      student.is_alumni,
      liveDays,
      messPerDayCost,
      commonBillPerStudent,
      allowancePerStudent,
      roomRentPerStudent
    );

    const presentDays = bill?.present_days ?? liveDays;
    const messPortion = bill?.mess_amount ?? expected.expectedMess;
    const commonPortion = bill?.common_amount ?? expected.expectedCommon;
    const allowancePortion = bill?.allowance_amount ?? expected.expectedAllowance;
    const roomPortion = bill?.room_rent_amount ?? expected.expectedRoom;

    const calculatedAmount = Math.max(
      0,
      Math.ceil(messPortion) + Math.ceil(commonPortion) + Math.ceil(allowancePortion)
    );
    const amount = bill ? Math.ceil(bill.amount) : calculatedAmount;
    const needsReview = evaluateBillReview(
      bill,
      student.is_alumni,
      liveDays,
      isCurrentMonth,
      messPortion,
      commonPortion,
      allowancePortion,
      roomPortion,
      amount,
      calculatedAmount,
      expected
    );

    return {
      key: student.id,
      student,
      displayName: student.full_name,
      isAlumni: student.is_alumni,
      isDeleted: false,
      roomNo: student.room_no,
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

  const deletedEntries: StudentFeeEntry[] = deletedMonthBills.map((bill) => {
    const isAlumni = Boolean(bill.student_is_alumni);
    const savedDays = Math.max(0, Number(bill.present_days) || 0);
    const expected = getExpectedPortions(
      isAlumni,
      savedDays,
      messPerDayCost,
      commonBillPerStudent,
      allowancePerStudent,
      roomRentPerStudent
    );

    const messPortion = bill.mess_amount ?? expected.expectedMess;
    const commonPortion = bill.common_amount ?? expected.expectedCommon;
    const allowancePortion = bill.allowance_amount ?? expected.expectedAllowance;
    const roomPortion = bill.room_rent_amount ?? expected.expectedRoom;

    const calculatedAmount = Math.max(
      0,
      Math.ceil(messPortion) + Math.ceil(commonPortion) + Math.ceil(allowancePortion)
    );
    const amount = Math.ceil(bill.amount);
    const needsReview = evaluateBillReview(
      bill,
      isAlumni,
      savedDays,
      isCurrentMonth,
      messPortion,
      commonPortion,
      allowancePortion,
      roomPortion,
      amount,
      calculatedAmount,
      expected
    );

    return {
      key: `deleted-${bill.id}`,
      student: null,
      displayName: bill.student_name?.trim() || 'Removed Student',
      isAlumni,
      isDeleted: true,
      roomNo: bill.student_room_no ?? null,
      bill,
      presentDays: savedDays,
      messPortion,
      commonPortion,
      allowancePortion,
      roomPortion,
      amount,
      needsReview,
      status: bill.status || 'unpaid',
    };
  });

  const studentFeeStatus = [...activeEntries, ...deletedEntries].sort((a, b) =>
    a.displayName.localeCompare(b.displayName)
  );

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
    deletedMonthBills,
    studentFeeStatus,
    recordedAbsences: monthAbsences.length + deletedPermanentAbsences,
  };
}
