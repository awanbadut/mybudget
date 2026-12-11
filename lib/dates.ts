import { format, parseISO, startOfMonth, endOfMonth, getDaysInMonth, getDay } from 'date-fns';
import { id } from 'date-fns/locale';

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000; // WIB = UTC+7 (no DST)

/**
 * Returns a calendar Date (local year/month/day) representing the current date in Asia/Jakarta (WIB).
 * Prevents UTC server (Vercel) vs WIB client date drift between 00:00 and 06:59 WIB.
 */
export function getJakartaNow(baseDate: Date = new Date()): Date {
  const jakarta = new Date(baseDate.getTime() + JAKARTA_OFFSET_MS);
  return new Date(jakarta.getUTCFullYear(), jakarta.getUTCMonth(), jakarta.getUTCDate());
}

/**
 * Returns today's YYYY-MM-DD string in Asia/Jakarta (WIB).
 */
export function getJakartaTodayString(baseDate: Date = new Date()): string {
  return toDateString(getJakartaNow(baseDate));
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'd MMMM yyyy', { locale: id });
}

export function formatDateShort(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return format(d, 'd MMM yyyy', { locale: id });
}

export function formatMonth(month: number, year: number): string {
  const date = new Date(year, month - 1, 1);
  return format(date, 'MMMM yyyy', { locale: id });
}

export function getCurrentMonth(refDate?: Date): { month: number; year: number } {
  const now = refDate ?? getJakartaNow();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

export function getMonthDateRange(month: number, year: number): { startDate: string; endDate: string } {
  const d = new Date(year, month - 1, 1);
  const days = getDaysInMonth(d);
  const m = String(month).padStart(2, '0');
  return {
    startDate: `${year}-${m}-01`,
    endDate: `${year}-${m}-${String(days).padStart(2, '0')}`,
  };
}

function createClampedDate(year: number, monthIndex: number, desiredDay: number): Date {
  const norm = new Date(year, monthIndex, 1);
  const y = norm.getFullYear();
  const m = norm.getMonth();
  const maxDays = new Date(y, m + 1, 0).getDate();
  const d = Math.min(Math.max(1, desiredDay), maxDays);
  return new Date(y, m, d);
}

/**
 * Deterministically maps a cycle to its canonical budget (month, year) so budgets never flip mid-cycle.
 * - Calendar month or salaryDate <= 15: anchored to startDate's month/year.
 * - salaryDate > 15 (e.g. 25 Nov - 24 Dec): anchored to endDate's month/year (Dec).
 */
function resolveBudgetPeriod(
  startDate: Date,
  endDate: Date,
  salaryDate: number,
  isCalendarMonth: boolean
): { budgetMonth: number; budgetYear: number } {
  const anchor = isCalendarMonth || salaryDate <= 15 ? startDate : endDate;
  return {
    budgetMonth: anchor.getMonth() + 1,
    budgetYear: anchor.getFullYear(),
  };
}

export interface PayrollCycle {
  startDate: Date;
  endDate: Date;
  nextPayDate: Date;
  startDateStr: string;
  endDateStr: string;
  nextPayDateStr: string;
  totalDays: number;
  elapsedDays: number;
  daysRemaining: number;
  label: string;
  isCalendarMonth: boolean; // true = mode mahasiswa/kiriman (1 s/d akhir bulan)
  offset?: number;          // 0 = siklus saat ini, -1 = 1 siklus lalu, dst.
  isHistorical?: boolean;   // true jika offset < 0
  budgetMonth?: number;     // 1-12 (bulan referensi untuk tabel budgets)
  budgetYear?: number;      // tahun referensi untuk tabel budgets
}

/**
 * Mode mahasiswa / kiriman tidak tentu:
 * Siklus = bulan kalender biasa (1 s/d akhir bulan).
 * Tidak bergantung pada tanggal gajian.
 */
export function getCalendarMonthCycle(refDate?: Date): PayrollCycle {
  const ref = refDate ?? getJakartaNow();
  const y = ref.getFullYear();
  const m = ref.getMonth();

  const startDate = new Date(y, m, 1);
  const endDate = new Date(y, m + 1, 0); // hari terakhir bulan ini
  const nextPayDate = new Date(y, m + 1, 1); // hari pertama bulan depan

  const refMid = new Date(y, m, ref.getDate());
  const startMid = new Date(y, m, 1);
  const nextMid = new Date(y, m + 1, 1);

  const totalDays = Math.max(1, Math.round((nextMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)));
  const elapsedDays = Math.max(1, Math.min(totalDays, Math.round((refMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)) + 1));
  // Inclusive remaining days (including today): >= 1 on the last day of the month
  const daysRemaining = Math.max(1, totalDays - elapsedDays + 1);

  const label = `${formatDateShort(startDate)} - ${formatDateShort(endDate)}`;

  return {
    startDate,
    endDate,
    nextPayDate,
    startDateStr: toDateString(startDate),
    endDateStr: toDateString(endDate),
    nextPayDateStr: toDateString(nextPayDate),
    totalDays,
    elapsedDays,
    daysRemaining,
    label,
    isCalendarMonth: true,
    offset: 0,
    isHistorical: false,
    budgetMonth: m + 1,
    budgetYear: y,
  };
}

export function getPayrollCycle(salaryDate: number = 25, refDate?: Date): PayrollCycle {
  const ref = refDate ?? getJakartaNow();
  const safeSalaryDate = Math.min(Math.max(1, salaryDate), 31);
  const currentDay = ref.getDate();
  const currentMonth = ref.getMonth();
  const currentYear = ref.getFullYear();

  // Compare against clamped payday of the current month so salaryDate=29/30/31 in Feb/Apr works accurately
  const clampedCurrentPayDay = createClampedDate(currentYear, currentMonth, safeSalaryDate).getDate();

  let startYear = currentYear;
  let startMonth = currentMonth;
  let nextYear = currentYear;
  let nextMonth = currentMonth + 1;

  if (safeSalaryDate <= 1 || currentDay >= clampedCurrentPayDay) {
    // Current cycle started on (clamped) salaryDate this month, ends on day before next month's salaryDate
    startYear = currentYear;
    startMonth = currentMonth;
    nextYear = currentYear;
    nextMonth = currentMonth + 1;
  } else {
    // Current cycle started on salaryDate of previous month, ends on day before this month's salaryDate
    startYear = currentYear;
    startMonth = currentMonth - 1;
    nextYear = currentYear;
    nextMonth = currentMonth;
  }

  const startDate = createClampedDate(startYear, startMonth, safeSalaryDate);
  const nextPayDate = createClampedDate(nextYear, nextMonth, safeSalaryDate);
  const endDate = new Date(nextPayDate.getFullYear(), nextPayDate.getMonth(), nextPayDate.getDate() - 1);

  const startMid = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const nextMid = new Date(nextPayDate.getFullYear(), nextPayDate.getMonth(), nextPayDate.getDate());
  const refMid = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());

  const totalDays = Math.max(1, Math.round((nextMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)));
  const elapsedDays = Math.max(1, Math.min(totalDays, Math.round((refMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)) + 1));
  // Inclusive remaining days (including today): equals totalDays on Day 1, 1 on the final day
  const daysRemaining = Math.max(1, totalDays - elapsedDays + 1);

  const label = `${formatDateShort(startDate)} - ${formatDateShort(endDate)}`;
  const { budgetMonth, budgetYear } = resolveBudgetPeriod(startDate, endDate, safeSalaryDate, false);

  return {
    startDate,
    endDate,
    nextPayDate,
    startDateStr: toDateString(startDate),
    endDateStr: toDateString(endDate),
    nextPayDateStr: toDateString(nextPayDate),
    totalDays,
    elapsedDays,
    daysRemaining,
    label,
    isCalendarMonth: false,
    offset: 0,
    isHistorical: false,
    budgetMonth,
    budgetYear,
  };
}

/**
 * Menghitung siklus berdasarkan offset relatif terhadap siklus saat ini:
 * - offset = 0  -> siklus berjalan saat ini
 * - offset = -1 -> 1 siklus sebelumnya (misal 25 Sep - 24 Okt)
 * - offset = -2 -> 2 siklus sebelumnya (misal 25 Agu - 24 Sep), dst.
 */
export function getCycleByOffset(
  salaryDate: number = 25,
  isStudentMode: boolean = false,
  offset: number = 0,
  refDate?: Date
): PayrollCycle {
  const ref = refDate ?? getJakartaNow();
  const safeOffset = Math.min(0, Math.trunc(offset || 0));
  const safeSalaryDate = Math.min(Math.max(1, salaryDate), 31);

  if (safeOffset === 0) {
    const active = isStudentMode
      ? getCalendarMonthCycle(ref)
      : getPayrollCycle(safeSalaryDate, ref);
    return {
      ...active,
      offset: 0,
      isHistorical: false,
    };
  }

  // Untuk siklus historis (safeOffset < 0)
  if (isStudentMode || safeSalaryDate <= 1) {
    const base = getCalendarMonthCycle(ref);
    const startDate = new Date(base.startDate.getFullYear(), base.startDate.getMonth() + safeOffset, 1);
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0);
    const nextPayDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1);

    const startMid = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const nextMid = new Date(nextPayDate.getFullYear(), nextPayDate.getMonth(), 1);
    const totalDays = Math.max(1, Math.round((nextMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)));
    const label = `${formatDateShort(startDate)} - ${formatDateShort(endDate)}`;

    return {
      startDate,
      endDate,
      nextPayDate,
      startDateStr: toDateString(startDate),
      endDateStr: toDateString(endDate),
      nextPayDateStr: toDateString(nextPayDate),
      totalDays,
      elapsedDays: totalDays,
      daysRemaining: 0,
      label,
      isCalendarMonth: isStudentMode,
      offset: safeOffset,
      isHistorical: true,
      budgetMonth: startDate.getMonth() + 1,
      budgetYear: startDate.getFullYear(),
    };
  }

  const base = getPayrollCycle(safeSalaryDate, ref);
  const startDate = createClampedDate(
    base.startDate.getFullYear(),
    base.startDate.getMonth() + safeOffset,
    safeSalaryDate
  );
  const nextPayDate = createClampedDate(
    base.startDate.getFullYear(),
    base.startDate.getMonth() + safeOffset + 1,
    safeSalaryDate
  );
  const endDate = new Date(nextPayDate.getFullYear(), nextPayDate.getMonth(), nextPayDate.getDate() - 1);

  const startMid = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const nextMid = new Date(nextPayDate.getFullYear(), nextPayDate.getMonth(), nextPayDate.getDate());
  const totalDays = Math.max(1, Math.round((nextMid.getTime() - startMid.getTime()) / (1000 * 60 * 60 * 24)));
  const label = `${formatDateShort(startDate)} - ${formatDateShort(endDate)}`;
  const { budgetMonth, budgetYear } = resolveBudgetPeriod(startDate, endDate, safeSalaryDate, false);

  return {
    startDate,
    endDate,
    nextPayDate,
    startDateStr: toDateString(startDate),
    endDateStr: toDateString(endDate),
    nextPayDateStr: toDateString(nextPayDate),
    totalDays,
    elapsedDays: totalDays,
    daysRemaining: 0,
    label,
    isCalendarMonth: false,
    offset: safeOffset,
    isHistorical: true,
    budgetMonth,
    budgetYear,
  };
}

/**
 * Menghasilkan daftar N siklus terakhir (dari offset 0 hingga -(count - 1))
 */
export function getRecentCycles(
  salaryDate: number = 25,
  isStudentMode: boolean = false,
  count: number = 12,
  refDate?: Date
): PayrollCycle[] {
  const ref = refDate ?? getJakartaNow();
  const list: PayrollCycle[] = [];
  for (let i = 0; i < count; i++) {
    list.push(getCycleByOffset(salaryDate, isStudentMode, -i, ref));
  }
  return list;
}

export function toJakartaDate(dateString: string): Date {
  // Parse date string as local date (Jakarta timezone context)
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateProratedSalary(
  salary: number,
  startDate: string,
  method: 'calendar_days' | 'working_days'
): number {
  const start = parseISO(startDate);
  const year = start.getFullYear();
  const month = start.getMonth();
  const monthStart = startOfMonth(start);
  const monthEnd = endOfMonth(start);
  const daysInMonth = getDaysInMonth(start);

  if (method === 'calendar_days') {
    const startDay = start.getDate();
    const workedDays = daysInMonth - startDay + 1;
    return Math.round((salary / daysInMonth) * workedDays);
  } else {
    // Working days (Mon-Fri)
    let totalWorkingDays = 0;
    let workedWorkingDays = 0;
    const current = new Date(monthStart);
    while (current <= monthEnd) {
      const dayOfWeek = getDay(current);
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        totalWorkingDays++;
        if (current >= start) {
          workedWorkingDays++;
        }
      }
      current.setDate(current.getDate() + 1);
    }
    if (totalWorkingDays === 0) return 0;
    return Math.round((salary / totalWorkingDays) * workedWorkingDays);
  }
}
