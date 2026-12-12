import {
  HOLIDAYS_SET,
  HOLIDAY_NAME_MAP,
  isHolidayYearDefined,
} from "../config/holidays.js";

export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

/**
 * "YYYY-MM-DD" を数値要素へ分解する（UTCずれ回避）
 */
export function parseDateStr(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/**
 * "YYYY-MM" を数値要素へ分解する
 */
export function parseYearMonth(yearMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    throw new Error(`Invalid yearMonth string: ${yearMonth}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in yearMonth: ${yearMonth}`);
  }
  return { year, month };
}

/**
 * 年月日を "YYYY-MM-DD" へフォーマットする
 */
export function formatDateStr(year, month, day) {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 年月を "YYYY-MM" へフォーマットする
 */
export function formatYearMonth(year, month) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/**
 * 指定年月の日数を取得する
 */
export function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/**
 * 指定日の曜日番号（0:日 〜 6:土）を返す
 */
export function getDayOfWeek(dateStr) {
  const { year, month, day } = parseDateStr(dateStr);
  return new Date(year, month - 1, day).getDay();
}

/**
 * 日本の祝日（振替休日含む）かどうか判定する
 */
export function isJapaneseHoliday(dateStr) {
  return HOLIDAYS_SET.has(dateStr);
}

/**
 * 祝日名（短縮表記）を返す。祝日でない場合は null
 */
export function getHolidayName(dateStr) {
  return HOLIDAY_NAME_MAP[dateStr] ?? null;
}

/**
 * 平日("weekday") / 休日("holiday": 土日祝) を判定する
 */
export function getDayType(dateStr) {
  const dow = getDayOfWeek(dateStr);
  if (dow === 0 || dow === 6 || isJapaneseHoliday(dateStr)) {
    return "holiday";
  }
  return "weekday";
}

/**
 * 曜日区分ラベルを日本語で返す
 */
export function getDayTypeLabel(dayType) {
  return dayType === "holiday" ? "休日" : "平日";
}

/**
 * 指定年の祝日データが定義済みかどうか
 */
export function isHolidayDataAvailable(year) {
  return isHolidayYearDefined(year);
}

/**
 * 0:00からの経過分を "HH:MM" 形式へ変換する（1440 -> "24:00"）
 */
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * "YYYY-MM-DD" を "MM/DD(曜)" 形式へ変換する
 */
export function formatShortDateWithWeekday(dateStr) {
  const { month, day } = parseDateStr(dateStr);
  const dow = getDayOfWeek(dateStr);
  return `${month}/${day}(${WEEKDAY_LABELS[dow]})`;
}

/**
 * 指定年月の前月または翌月の "YYYY-MM" を返す
 */
export function shiftYearMonth(yearMonth, deltaMonths) {
  const { year, month } = parseYearMonth(yearMonth);
  const d = new Date(year, month - 1 + deltaMonths, 1);
  return formatYearMonth(d.getFullYear(), d.getMonth() + 1);
}
