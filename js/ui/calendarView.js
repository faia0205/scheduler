import {
  WEEKDAY_LABELS,
  formatDateStr,
  getDayOfWeek,
  getDayType,
  getDaysInMonth,
  getHolidayName,
  isJapaneseHoliday,
  parseYearMonth,
} from "../domain/dayType.js";
import { getStoreShortName } from "../domain/scheduleResolver.js";
import { getBrushApplicability } from "./brushView.js";

/**
 * 月間カレンダーを描画する
 */
export function renderCalendarView(
  container,
  {
    yearMonth,
    activeStore,
    activeBrushSet,
    catalog,
    eventsByDate,
    overlapsByDate,
    storeByCode,
    todayStr,
    onDateTap,
  }
) {
  container.innerHTML = "";

  const { year, month } = parseYearMonth(yearMonth);
  const daysInMonth = getDaysInMonth(year, month);
  const firstDateStr = formatDateStr(year, month, 1);
  const firstDow = getDayOfWeek(firstDateStr);
  const brushApplicability = getBrushApplicability(activeBrushSet, catalog);

  // 曜日ヘッダー
  const headerGrid = document.createElement("div");
  headerGrid.className = "cal-weekdays";
  WEEKDAY_LABELS.forEach((label, dow) => {
    const el = document.createElement("div");
    el.className = "cal-weekday";
    if (dow === 0) el.classList.add("is-sunday");
    if (dow === 6) el.classList.add("is-saturday");
    el.textContent = label;
    headerGrid.appendChild(el);
  });
  container.appendChild(headerGrid);

  // 日付グリッド
  const grid = document.createElement("div");
  grid.className = "cal-grid";

  // 先頭空白セル
  for (let i = 0; i < firstDow; i += 1) {
    const empty = document.createElement("div");
    empty.className = "cal-cell cal-cell--empty";
    empty.setAttribute("aria-hidden", "true");
    grid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = formatDateStr(year, month, day);
    const dow = (firstDow + day - 1) % 7;
    const isHoliday = isJapaneseHoliday(dateStr);
    const holidayName = getHolidayName(dateStr);
    const dayType = getDayType(dateStr);
    const dayEvents = eventsByDate[dateStr] ?? [];
    const hasOverlap = Boolean(overlapsByDate[dateStr]?.length);

    const isDimmed =
      (brushApplicability === "weekdayOnly" && dayType === "holiday") ||
      (brushApplicability === "holidayOnly" && dayType === "weekday");

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cal-cell";
    cell.dataset.date = dateStr;

    if (dow === 0) cell.classList.add("is-sunday");
    if (dow === 6) cell.classList.add("is-saturday");
    if (isHoliday) cell.classList.add("is-holiday");
    if (dateStr === todayStr) cell.classList.add("is-today");
    if (hasOverlap) cell.classList.add("is-overlap");
    if (isDimmed) cell.classList.add("is-dimmed");

    // セル上部（日付・祝日名・重複警告）
    const topRow = document.createElement("div");
    topRow.className = "cal-cell__top";

    const dayNum = document.createElement("span");
    dayNum.className = "cal-cell__day";
    dayNum.textContent = String(day);
    topRow.appendChild(dayNum);

    if (hasOverlap) {
      const warn = document.createElement("span");
      warn.className = "cal-cell__warn";
      warn.title = "掛け持ちシフトの時間が重複しています";
      warn.textContent = "⚠";
      topRow.appendChild(warn);
    }

    cell.appendChild(topRow);

    if (holidayName) {
      const holidayEl = document.createElement("div");
      holidayEl.className = "cal-cell__holiday";
      holidayEl.textContent = holidayName;
      cell.appendChild(holidayEl);
    }

    // 店舗別ミニバッジ（縦積み表示）
    if (dayEvents.length > 0) {
      const badges = document.createElement("div");
      badges.className = "cal-badges";

      for (const ev of dayEvents) {
        const store = storeByCode.get(ev.storeCode);
        const badge = document.createElement("div");
        badge.className = "cal-badge";
        if (store && store.code === activeStore.code) {
          badge.classList.add("is-active-store");
        }
        badge.style.backgroundColor = store?.color ?? "#475569";
        badge.textContent = `${getStoreShortName(store)}:${ev.description}`;
        badge.title = `${ev.title} (${ev.description})`;
        badges.appendChild(badge);
      }

      cell.appendChild(badges);
    }

    const ariaParts = [`${month}月${day}日(${WEEKDAY_LABELS[dow]})`];
    if (holidayName) ariaParts.push(holidayName);
    if (dayEvents.length > 0) {
      ariaParts.push(
        dayEvents.map((e) => `${e.title} ${e.description}`).join("、")
      );
    }
    if (hasOverlap) ariaParts.push("時間重複あり");
    cell.setAttribute("aria-label", ariaParts.join(" "));

    cell.addEventListener("click", () => onDateTap(dateStr));
    grid.appendChild(cell);
  }

  // 末尾空白セル（行を7列に揃える）
  const remainder = (firstDow + daysInMonth) % 7;
  if (remainder > 0) {
    for (let i = 0; i < 7 - remainder; i += 1) {
      const empty = document.createElement("div");
      empty.className = "cal-cell cal-cell--empty";
      empty.setAttribute("aria-hidden", "true");
      grid.appendChild(empty);
    }
  }

  container.appendChild(grid);
}
