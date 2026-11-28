import type {
  Student,
  Absence,
  AlumniAttendance,
} from '@/lib/supabase';

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export function daysBetween(
  start: string,
  end: string
): string[] {
  const dates: string[] = [];

  for (
    let d = new Date(start + 'T00:00:00');
    dayKey(d) <= end;
    d.setDate(d.getDate() + 1)
  ) {
    dates.push(dayKey(d));
  }

  return dates;
}

export function monthDates(
  year: number,
  month: number
): string[] {
  return daysBetween(
    dayKey(new Date(year, month, 1)),
    dayKey(new Date(year, month + 1, 0))
  );
}

export function billingDates(
  year: number,
  month: number
): string[] {
  const end = new Date(year, month + 1, 0);

  return daysBetween(
    dayKey(
      new Date(
        year,
        month,
        end.getDate() - 30
      )
    ),
    dayKey(end)
  );
}

export function attendanceIndex(
  absences: Absence[],
  visits: AlumniAttendance[],
  leaves: Set<string>
) {
  const absent = new Set(
    absences.map(
      a => `${a.student_id}/${a.absent_date}`
    )
  );

  const present = new Set(
    visits.map(
      a => `${a.student_id}/${a.present_date}`
    )
  );

  return (
    student: Student,
    date: string
  ): boolean => {
    if (leaves.has(date)) {
      return false;
    }

    if (student.is_alumni) {
      return present.has(
        `${student.id}/${date}`
      );
    }

    return !absent.has(
      `${student.id}/${date}`
    );
  };
}

export function presentCount(
  student: Student,
  dates: string[],
  isPresent: (
    student: Student,
    date: string
  ) => boolean
): number {
  return dates.reduce(
    (count, date) =>
      count + Number(isPresent(student, date)),
    0
  );
}