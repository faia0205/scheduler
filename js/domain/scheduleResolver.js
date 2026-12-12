import { getDayType } from "./dayType.js";

/**
 * 店舗の短縮表示名を解決する（shortName 省略・未記入時は name にフォールバック）
 */
export function getStoreShortName(store) {
  if (typeof store?.shortName === "string" && store.shortName.trim() !== "") {
    return store.shortName.trim();
  }
  return store?.name ?? "?";
}

/**
 * 店舗の休日スロット配列を解決する（holiday 省略/null 時は weekday を適用）
 */
export function getEffectiveHolidaySlots(store) {
  if (store.schedules && Array.isArray(store.schedules.holiday)) {
    return store.schedules.holiday;
  }
  return store.schedules.weekday;
}

/**
 * 曜日区分（"weekday" | "holiday"）に応じた有効スロット一覧を返す
 */
export function getSlotsForDayType(store, dayType) {
  if (dayType === "holiday") {
    return getEffectiveHolidaySlots(store);
  }
  return store.schedules.weekday;
}

/**
 * 店舗 × 日付 に対する有効スロット一覧を返す
 */
export function getSlotsForDate(store, dateStr) {
  const dayType = getDayType(dateStr);
  return getSlotsForDayType(store, dayType);
}

/**
 * 店舗 × 日付 × slotIndex に一致するスロット定義を返す（存在しなければ null）
 */
export function findSlotForDate(store, dateStr, slotIndex) {
  const slots = getSlotsForDate(store, dateStr);
  return slots.find((s) => s.index === slotIndex) ?? null;
}

/**
 * 店舗タブ切替時のブラシパレット用カタログを生成する
 * - commonSlots: availability === "both"
 * - weekdayOnlySlots: availability === "weekdayOnly"
 * - holidayOnlySlots: availability === "holidayOnly"
 */
export function getBrushCatalog(store) {
  const weekdaySlots = store.schedules.weekday;
  const holidaySlots = getEffectiveHolidaySlots(store);

  const weekdayMap = new Map(weekdaySlots.map((s) => [s.index, s]));
  const holidayMap = new Map(holidaySlots.map((s) => [s.index, s]));

  // 定義順を保持しつつ全ユニーク index を収集（weekday順 -> holiday固有順）
  const orderedIndices = [];
  const seen = new Set();

  for (const s of weekdaySlots) {
    if (!seen.has(s.index)) {
      seen.add(s.index);
      orderedIndices.push(s.index);
    }
  }
  for (const s of holidaySlots) {
    if (!seen.has(s.index)) {
      seen.add(s.index);
      orderedIndices.push(s.index);
    }
  }

  const allSlots = [];
  const commonSlots = [];
  const weekdayOnlySlots = [];
  const holidayOnlySlots = [];
  const byIndex = new Map();

  for (const index of orderedIndices) {
    const weekdaySlot = weekdayMap.get(index) ?? null;
    const holidaySlot = holidayMap.get(index) ?? null;

    let availability;
    if (weekdaySlot && holidaySlot) {
      availability = "both";
    } else if (weekdaySlot) {
      availability = "weekdayOnly";
    } else {
      availability = "holidayOnly";
    }

    const item = {
      index,
      label: (weekdaySlot ?? holidaySlot).label,
      availability,
      weekdaySlot,
      holidaySlot,
    };

    allSlots.push(item);
    byIndex.set(index, item);

    if (availability === "both") {
      commonSlots.push(item);
    } else if (availability === "weekdayOnly") {
      weekdayOnlySlots.push(item);
    } else {
      holidayOnlySlots.push(item);
    }
  }

  return {
    allSlots,
    commonSlots,
    weekdayOnlySlots,
    holidayOnlySlots,
    byIndex,
  };
}
