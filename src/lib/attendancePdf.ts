import type {
  Absence,
  AlumniAttendance,
  MessLeave,
  Student,
} from '@/lib/supabase';

import { dayKey } from '@/lib/alumniAttendance';
import { dateRange, getDaysInMonth, getMonthName } from '@/lib/utils';

export type DayAttendanceStatus = 'present' | 'absent' | 'leave';

export type StudentMonthlyAttendance = {
  student: Student;
  statuses: DayAttendanceStatus[];
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  absentDayNumbers: number[];
  presentDayNumbers: number[];
};

export type AttendancePdfParams = {
  hostelName: string;
  year: number;
  month: number; // 0-indexed (0 = Jan .. 11 = Dec)
  students: Student[];
  absences: Absence[];
  alumniAttendance: AlumniAttendance[];
  messLeaves: MessLeave[];
  generatedAt?: Date;
  singleStudentMode?: boolean;
};

type RgbColor = readonly [number, number, number];

const TEAL_PRIMARY: RgbColor = [13, 148, 136];
const SLATE_900: RgbColor = [15, 23, 42];
const SLATE_700: RgbColor = [51, 65, 85];
const SLATE_500: RgbColor = [100, 116, 139];
const SLATE_400: RgbColor = [148, 163, 184];
const SLATE_300: RgbColor = [203, 213, 225];
const SLATE_200: RgbColor = [226, 232, 240];
const SLATE_100: RgbColor = [241, 245, 249];
const SLATE_50: RgbColor = [248, 250, 252];

const VIOLET_700: RgbColor = [109, 40, 217];
const VIOLET_100: RgbColor = [237, 233, 254];
const VIOLET_50: RgbColor = [245, 243, 255];

const PRESENT_FILL: RgbColor = [236, 253, 245];
const PRESENT_BORDER: RgbColor = [110, 231, 183];
const PRESENT_NUM: RgbColor = [6, 95, 70];
const PRESENT_TEXT: RgbColor = [21, 128, 61];

const ABSENT_FILL: RgbColor = [254, 226, 226];
const ABSENT_BORDER: RgbColor = [239, 68, 68];
const ABSENT_NUM: RgbColor = [127, 29, 29];
const ABSENT_TEXT: RgbColor = [185, 28, 28];

const LEAVE_FILL: RgbColor = SLATE_100;
const LEAVE_BORDER: RgbColor = SLATE_300;
const LEAVE_TEXT: RgbColor = SLATE_500;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function sanitizeFileSegment(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Report';
}

function formatDateYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatTimestamp(date: Date): string {
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function fitText(
  doc: import('jspdf').jsPDF,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 0) return '';
  if (doc.getTextWidth(text) <= maxWidth) return text;

  const ellipsis = '...';
  let trimmed = text;
  while (trimmed.length > 0 && doc.getTextWidth(trimmed + ellipsis) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed ? trimmed + ellipsis : '';
}

export function buildStudentAttendanceRecords({
  year,
  month,
  students,
  absences,
  alumniAttendance,
  messLeaves,
}: Pick<
  AttendancePdfParams,
  'year' | 'month' | 'students' | 'absences' | 'alumniAttendance' | 'messLeaves'
>): {
  records: StudentMonthlyAttendance[];
  messLeaveDates: Set<string>;
  monthMessLeaveCount: number;
  daysInMonth: number;
} {
  const daysInMonth = getDaysInMonth(year, month);
  const messLeaveDates = new Set<string>();

  for (const ml of messLeaves) {
    for (const d of dateRange(ml.start_date, ml.end_date)) {
      messLeaveDates.add(d);
    }
  }

  const absentKeys = new Set(
    absences.map((a) => `${a.student_id}/${a.absent_date.slice(0, 10)}`)
  );

  const alumniPresentKeys = new Set(
    alumniAttendance.map((a) => `${a.student_id}/${a.present_date.slice(0, 10)}`)
  );

  const monthDatesList = Array.from({ length: daysInMonth }, (_, i) =>
    formatDateYmd(year, month, i + 1)
  );

  const monthMessLeaveCount = monthDatesList.filter((d) =>
    messLeaveDates.has(d)
  ).length;

  const sortedStudents = [...students].sort((a, b) =>
    a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' })
  );

  const records: StudentMonthlyAttendance[] = sortedStudents.map((student) => {
    const statuses: DayAttendanceStatus[] = [];
    const absentDayNumbers: number[] = [];
    const presentDayNumbers: number[] = [];
    let presentDays = 0;
    let absentDays = 0;
    let leaveDays = 0;

    monthDatesList.forEach((dateStr, idx) => {
      const dayNumber = idx + 1;
      let status: DayAttendanceStatus;

      if (messLeaveDates.has(dateStr)) {
        status = 'leave';
        leaveDays += 1;
      } else if (student.is_alumni) {
        if (alumniPresentKeys.has(`${student.id}/${dateStr}`)) {
          status = 'present';
          presentDays += 1;
          presentDayNumbers.push(dayNumber);
        } else {
          status = 'absent';
          absentDays += 1;
          absentDayNumbers.push(dayNumber);
        }
      } else {
        if (absentKeys.has(`${student.id}/${dateStr}`)) {
          status = 'absent';
          absentDays += 1;
          absentDayNumbers.push(dayNumber);
        } else {
          status = 'present';
          presentDays += 1;
          presentDayNumbers.push(dayNumber);
        }
      }

      statuses.push(status);
    });

    return {
      student,
      statuses,
      presentDays,
      absentDays,
      leaveDays,
      absentDayNumbers,
      presentDayNumbers,
    };
  });

  return {
    records,
    messLeaveDates,
    monthMessLeaveCount,
    daysInMonth,
  };
}

function drawContinuationHeader(
  doc: import('jspdf').jsPDF,
  hostelName: string,
  subtitle: string,
  timestampLabel: string,
  pageWidth: number,
  marginX: number
) {
  doc.setFillColor(...TEAL_PRIMARY);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  const rightText = `P = Present  |  A = Absent  |  L = Mess Leave  |  Updated: ${timestampLabel}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  const rightW = doc.getTextWidth(rightText);
  doc.text(rightText, pageWidth - marginX, 11.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...TEAL_PRIMARY);
  const leftText = fitText(
    doc,
    `${hostelName} - ${subtitle}`,
    pageWidth - marginX * 2 - rightW - 6
  );
  doc.text(leftText, marginX, 11.5);

  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.3);
  doc.line(marginX, 14.5, pageWidth - marginX, 14.5);
}

function drawLegendSwatch(
  doc: import('jspdf').jsPDF,
  x: number,
  y: number,
  fill: RgbColor | null,
  border: RgbColor,
  borderWidth: number,
  label: string
): number {
  if (fill) {
    doc.setFillColor(...fill);
  }
  doc.setDrawColor(...border);
  doc.setLineWidth(borderWidth);
  doc.roundedRect(x, y - 3, 3.6, 3.6, 0.7, 0.7, fill ? 'FD' : 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_700);
  doc.text(label, x + 5.2, y - 0.3);
  return x + 5.2 + doc.getTextWidth(label) + 7;
}

function drawStudentCalendarCard(
  doc: import('jspdf').jsPDF,
  record: StudentMonthlyAttendance,
  index: number,
  options: {
    x: number;
    y: number;
    width: number;
    height: number;
    year: number;
    month: number;
    daysInMonth: number;
    firstDay: number;
    weekRows: number;
    cellW: number;
    cellH: number;
    cellGapX: number;
    cellGapY: number;
    padX: number;
    headerH: number;
    weekdayH: number;
    todayStr: string;
  }
) {
  const {
    x,
    y,
    width,
    height,
    year,
    month,
    daysInMonth,
    firstDay,
    weekRows,
    cellW,
    cellH,
    cellGapX,
    cellGapY,
    padX,
    headerH,
    weekdayH,
    todayStr,
  } = options;

  const { student, statuses, presentDays, absentDays, leaveDays } = record;
  const isAlumni = student.is_alumni;

  // Card background
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...SLATE_300);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, height, 2.2, 2.2, 'FD');

  // Header tint (top rounded, flat bottom)
  const headerTint = isAlumni ? VIOLET_50 : SLATE_50;
  doc.setFillColor(...headerTint);
  doc.roundedRect(x + 0.15, y + 0.15, width - 0.3, headerH - 0.15, 2, 2, 'F');
  doc.rect(x + 0.15, y + headerH - 2, width - 0.3, 2, 'F');

  // Header bottom divider and outer border re-stroke for sharp edge
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.line(x + 0.2, y + headerH, x + width - 0.2, y + headerH);

  doc.setDrawColor(...SLATE_300);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, height, 2.2, 2.2, 'S');

  // Badge on top-right
  const badgeText = isAlumni
    ? 'Alumni'
    : student.room_no
      ? `Room ${student.room_no}`
      : 'Permanent';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  const badgeTextW = doc.getTextWidth(badgeText);
  const badgeW = badgeTextW + 4.4;
  const badgeX = x + width - padX - badgeW;
  const badgeY = y + 2.3;

  doc.setFillColor(...(isAlumni ? VIOLET_100 : SLATE_200));
  doc.roundedRect(badgeX, badgeY, badgeW, 4.4, 1.1, 1.1, 'F');
  doc.setTextColor(...(isAlumni ? VIOLET_700 : SLATE_700));
  doc.text(badgeText, badgeX + badgeW / 2, badgeY + 3.05, { align: 'center' });

  // Student index + name
  const indexLabel = `#${index + 1} `;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEAL_PRIMARY);
  const indexW = doc.getTextWidth(indexLabel);
  doc.text(indexLabel, x + padX, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...SLATE_900);
  const maxNameW = Math.max(10, badgeX - (x + padX + indexW) - 2.5);
  const displayName = fitText(doc, student.full_name.trim(), maxNameW);
  doc.text(displayName, x + padX + indexW, y + 5.5);

  // Attendance counts row
  let statsX = x + padX;
  const statsY = y + 11.1;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...PRESENT_TEXT);
  const presentText = `Present: ${presentDays}`;
  doc.text(presentText, statsX, statsY);
  statsX += doc.getTextWidth(presentText) + 5;

  doc.setTextColor(...ABSENT_TEXT);
  const absentText = `Absent: ${absentDays}`;
  doc.text(absentText, statsX, statsY);
  statsX += doc.getTextWidth(absentText) + 5;

  if (leaveDays > 0) {
    doc.setTextColor(...LEAVE_TEXT);
    doc.text(`Leave: ${leaveDays}`, statsX, statsY);
  }

  // Weekday headers
  const weekdayY = y + headerH + 3.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);

  WEEKDAYS.forEach((dayName, colIdx) => {
    const colCenterX = x + padX + colIdx * (cellW + cellGapX) + cellW / 2;
    if (colIdx === 0) {
      doc.setTextColor(...ABSENT_TEXT);
    } else {
      doc.setTextColor(...SLATE_500);
    }
    doc.text(dayName, colCenterX, weekdayY, { align: 'center' });
  });

  // Day grid cells
  const gridTopY = y + headerH + weekdayH;
  const totalSlots = weekRows * 7;

  for (let slot = 0; slot < totalSlots; slot++) {
    const dayNum = slot - firstDay + 1;
    if (dayNum < 1 || dayNum > daysInMonth) {
      continue;
    }

    const col = slot % 7;
    const row = Math.floor(slot / 7);
    const cx = x + padX + col * (cellW + cellGapX);
    const cy = gridTopY + row * (cellH + cellGapY);

    const status = statuses[dayNum - 1];
    const dateStr = formatDateYmd(year, month, dayNum);
    const isToday = dateStr === todayStr;

    let fill: RgbColor;
    let border: RgbColor;
    let numColor: RgbColor;
    let statusColor: RgbColor;
    let statusChar: string;
    let borderW: number;

    if (status === 'present') {
      fill = PRESENT_FILL;
      border = PRESENT_BORDER;
      numColor = PRESENT_NUM;
      statusColor = PRESENT_TEXT;
      statusChar = 'P';
      borderW = 0.25;
    } else if (status === 'absent') {
      fill = ABSENT_FILL;
      border = ABSENT_BORDER;
      numColor = ABSENT_NUM;
      statusColor = ABSENT_TEXT;
      statusChar = 'A';
      borderW = 0.35;
    } else {
      fill = LEAVE_FILL;
      border = LEAVE_BORDER;
      numColor = LEAVE_TEXT;
      statusColor = LEAVE_TEXT;
      statusChar = 'L';
      borderW = 0.25;
    }

    doc.setFillColor(...fill);
    doc.setDrawColor(...border);
    doc.setLineWidth(borderW);
    doc.roundedRect(cx, cy, cellW, cellH, 1, 1, 'FD');

    if (isToday) {
      doc.setDrawColor(...TEAL_PRIMARY);
      doc.setLineWidth(0.55);
      doc.roundedRect(cx, cy, cellW, cellH, 1, 1, 'S');
    }

    const centerX = cx + cellW / 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...numColor);
    doc.text(String(dayNum), centerX, cy + cellH * 0.43, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...statusColor);
    doc.text(statusChar, centerX, cy + cellH * 0.82, { align: 'center' });
  }
}

export async function downloadAttendanceCalendarPdf({
  hostelName,
  year,
  month,
  students,
  absences,
  alumniAttendance,
  messLeaves,
  generatedAt = new Date(),
  singleStudentMode = false,
}: AttendancePdfParams): Promise<void> {
  if (students.length === 0) {
    throw new Error('No students available to export.');
  }

  const [jsPdfModule, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const jsPDF = jsPdfModule.jsPDF ?? jsPdfModule.default;
  const autoTable = autoTableModule.autoTable ?? autoTableModule.default;

  const { records, monthMessLeaveCount, daysInMonth } =
    buildStudentAttendanceRecords({
      year,
      month,
      students,
      absences,
      alumniAttendance,
      messLeaves,
    });

  const monthName = getMonthName(month);
  const monthLabel = `${monthName} ${year}`;
  const timestampLabel = formatTimestamp(generatedAt);
  const todayStr = dayKey(generatedAt);
  const isCurrentMonthView =
    year === generatedAt.getFullYear() && month === generatedAt.getMonth();

  const firstDay = new Date(year, month, 1).getDay();
  const weekRows = Math.ceil((firstDay + daysInMonth) / 7);

  const totalPresent = records.reduce((sum, r) => sum + r.presentDays, 0);
  const totalAbsent = records.reduce((sum, r) => sum + r.absentDays, 0);
  const permanentCount = records.filter((r) => !r.student.is_alumni).length;
  const alumniCount = records.length - permanentCount;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageWidth - marginX * 2;
  const maxContentY = pageHeight - 12;

  // =====================================================
  // PAGE 1 HEADER & SUMMARY
  // =====================================================

  doc.setFillColor(...TEAL_PRIMARY);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const updatedStr = `Updated: ${timestampLabel}`;
  const updatedW = doc.getTextWidth(updatedStr);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...TEAL_PRIMARY);
  const safeHostelTitle = fitText(doc, hostelName || 'Hostel', contentW - updatedW - 6);
  doc.text(safeHostelTitle, marginX, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_500);
  doc.text(updatedStr, pageWidth - marginX, 13.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...SLATE_900);
  doc.text(`Mess Attendance Calendar - ${monthLabel}`, marginX, 20.5);

  if (singleStudentMode) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_500);
    doc.text('Individual Student Calendar', pageWidth - marginX, 20.5, {
      align: 'right',
    });
  }

  // Summary bar
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, 24, contentW, 11, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  let summaryX = marginX + 4;
  const summaryY = 30.6;

  doc.setTextColor(...SLATE_900);
  const studentSummary =
    alumniCount > 0
      ? `Students: ${records.length} (${permanentCount} Perm, ${alumniCount} Alumni)`
      : `Students: ${records.length}`;
  doc.text(studentSummary, summaryX, summaryY);
  summaryX += doc.getTextWidth(studentSummary) + 6;

  doc.setTextColor(...PRESENT_TEXT);
  const presentSummary = `Present Days: ${totalPresent}`;
  doc.text(presentSummary, summaryX, summaryY);
  summaryX += doc.getTextWidth(presentSummary) + 6;

  doc.setTextColor(...ABSENT_TEXT);
  const absentSummary = `Absent Days: ${totalAbsent}`;
  doc.text(absentSummary, summaryX, summaryY);
  summaryX += doc.getTextWidth(absentSummary) + 6;

  if (monthMessLeaveCount > 0) {
    doc.setTextColor(...SLATE_500);
    doc.text(`Mess Leave: ${monthMessLeaveCount}d`, summaryX, summaryY);
  }

  // Color Legend
  let legendX = marginX;
  const legendY = 41.5;
  legendX = drawLegendSwatch(
    doc,
    legendX,
    legendY,
    PRESENT_FILL,
    PRESENT_BORDER,
    0.25,
    'P = Present'
  );
  legendX = drawLegendSwatch(
    doc,
    legendX,
    legendY,
    ABSENT_FILL,
    ABSENT_BORDER,
    0.35,
    'A = Absent'
  );
  legendX = drawLegendSwatch(
    doc,
    legendX,
    legendY,
    LEAVE_FILL,
    LEAVE_BORDER,
    0.25,
    'L = Mess Leave'
  );
  if (isCurrentMonthView) {
    drawLegendSwatch(
      doc,
      legendX,
      legendY,
      null,
      TEAL_PRIMARY,
      0.55,
      'Today'
    );
  }

  // =====================================================
  // INDIVIDUAL STUDENT CALENDARS
  // =====================================================

  const isSingle = singleStudentMode || records.length === 1;
  const cols = isSingle ? 1 : 2;
  const colGap = 7;
  const rowGap = 5;
  const cardW = isSingle ? 140 : (contentW - colGap) / 2;
  const cardStartX = isSingle ? (pageWidth - cardW) / 2 : marginX;
  const padX = isSingle ? 5 : 3.5;
  const cellGapX = isSingle ? 1.4 : 0.8;
  const cellGapY = isSingle ? 1.4 : 0.8;
  const cellW = (cardW - padX * 2 - cellGapX * 6) / 7;
  const cellH = isSingle ? 11.5 : 7.8;
  const headerH = isSingle ? 16 : 14;
  const weekdayH = isSingle ? 6.5 : 5.5;
  const padBottom = isSingle ? 4.5 : 3;
  const gridH = weekRows * cellH + (weekRows - 1) * cellGapY;
  const cardH = headerH + weekdayH + gridH + padBottom;

  let cursorY = 46;

  for (let i = 0; i < records.length; i += cols) {
    if (cursorY + cardH > maxContentY) {
      doc.addPage();
      drawContinuationHeader(
        doc,
        hostelName || 'Hostel',
        `${monthLabel} Attendance`,
        timestampLabel,
        pageWidth,
        marginX
      );
      cursorY = 19;
    }

    for (let col = 0; col < cols; col++) {
      const recordIdx = i + col;
      if (recordIdx >= records.length) break;

      const cardX = cardStartX + col * (cardW + colGap);
      drawStudentCalendarCard(doc, records[recordIdx], recordIdx, {
        x: cardX,
        y: cursorY,
        width: cardW,
        height: cardH,
        year,
        month,
        daysInMonth,
        firstDay,
        weekRows,
        cellW,
        cellH,
        cellGapX,
        cellGapY,
        padX,
        headerH,
        weekdayH,
        todayStr,
      });
    }

    cursorY += cardH + rowGap;
  }

  // =====================================================
  // SUMMARY TABLE PAGE (for multi-student exports)
  // =====================================================

  if (!isSingle && records.length > 1) {
    doc.addPage();
    const summaryStartPage = doc.getNumberOfPages();

    drawContinuationHeader(
      doc,
      hostelName || 'Hostel',
      `${monthLabel} Summary`,
      timestampLabel,
      pageWidth,
      marginX
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...SLATE_900);
    doc.text(`Student Attendance Summary - ${monthLabel}`, marginX, 22);

    const head = monthMessLeaveCount > 0
      ? [['#', 'Student Name', 'Type / Room', 'Present', 'Absent', 'Leave', 'Marked Dates']]
      : [['#', 'Student Name', 'Type / Room', 'Present', 'Absent', 'Marked Dates']];

    const body = records.map((rec, idx) => {
      const typeRoom = rec.student.is_alumni
        ? 'Alumni'
        : rec.student.room_no
          ? `Room ${rec.student.room_no}`
          : 'Permanent';

      const datesSummary = rec.student.is_alumni
        ? rec.presentDayNumbers.length > 0
          ? `Present: ${rec.presentDayNumbers.join(', ')}`
          : 'No present days'
        : rec.absentDayNumbers.length > 0
          ? `Absent: ${rec.absentDayNumbers.join(', ')}`
          : 'No absences';

      return monthMessLeaveCount > 0
        ? [
            String(idx + 1),
            rec.student.full_name,
            typeRoom,
            String(rec.presentDays),
            String(rec.absentDays),
            String(rec.leaveDays),
            datesSummary,
          ]
        : [
            String(idx + 1),
            rec.student.full_name,
            typeRoom,
            String(rec.presentDays),
            String(rec.absentDays),
            datesSummary,
          ];
    });

    autoTable(doc, {
      startY: 26,
      margin: { top: 20, left: marginX, right: marginX, bottom: 14 },
      head,
      body,
      theme: 'grid',
      headStyles: {
        fillColor: [...TEAL_PRIMARY],
        textColor: [255, 255, 255],
        fontSize: 8.5,
        fontStyle: 'bold',
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [...SLATE_700],
        cellPadding: 2.2,
      },
      alternateRowStyles: {
        fillColor: [...SLATE_50],
      },
      columnStyles: monthMessLeaveCount > 0
        ? {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 42 },
            2: { cellWidth: 24 },
            3: { cellWidth: 16, halign: 'center' },
            4: { cellWidth: 16, halign: 'center' },
            5: { cellWidth: 15, halign: 'center' },
            6: { cellWidth: 'auto' },
          }
        : {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 45 },
            2: { cellWidth: 26 },
            3: { cellWidth: 17, halign: 'center' },
            4: { cellWidth: 17, halign: 'center' },
            5: { cellWidth: 'auto' },
          },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        if (data.column.index === 3) {
          data.cell.styles.textColor = [...PRESENT_TEXT];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.column.index === 4) {
          const val = Number(data.cell.raw);
          if (val > 0) {
            data.cell.styles.textColor = [...ABSENT_TEXT];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      didDrawPage: (data) => {
        if (data.pageNumber > summaryStartPage) {
          drawContinuationHeader(
            doc,
            hostelName || 'Hostel',
            `${monthLabel} Summary`,
            timestampLabel,
            pageWidth,
            marginX
          );
        }
      },
    });
  }

  // =====================================================
  // PAGE FOOTERS
  // =====================================================

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_400);

    const footerY = pageHeight - 6.5;
    doc.text('Generated by Tiffora', marginX, footerY);
    doc.text(`Updated: ${timestampLabel}`, pageWidth / 2, footerY, {
      align: 'center',
    });
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footerY, {
      align: 'right',
    });
  }

  const safeHostel = sanitizeFileSegment(hostelName || 'Hostel');
  const safeMonth = sanitizeFileSegment(monthLabel);
  const filename =
    isSingle
      ? `${safeHostel}_${sanitizeFileSegment(records[0].student.full_name)}_${safeMonth}_Attendance_Calendar.pdf`
      : `${safeHostel}_${safeMonth}_Attendance_Calendar.pdf`;

  doc.save(filename);
}
