import { formatYearMonth } from "../domain/dayType.js";

export const STORAGE_KEY = "shift_calendar_helper_v1";

/**
 * 初期状態を生成する
 */
export function createDefaultState(defaultStoreCode, now = new Date()) {
  return {
    activeYearMonth: formatYearMonth(now.getFullYear(), now.getMonth() + 1),
    activeStoreCode: defaultStoreCode,
    months: {},
  };
}

/**
 * 月別データの正規化
 */
function normalizeMonthData(raw) {
  const selections = {};
  if (raw && typeof raw.selections === "object" && raw.selections !== null) {
    for (const [dateStr, items] of Object.entries(raw.selections)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Array.isArray(items)) {
        continue;
      }
      const validItems = items.filter(
        (it) =>
          it &&
          Number.isInteger(it.storeCode) &&
          it.storeCode >= 0 &&
          Number.isInteger(it.slotIndex) &&
          it.slotIndex >= 0
      );
      if (validItems.length > 0) {
        selections[dateStr] = validItems;
      }
    }
  }

  const openedGcalUids = Array.isArray(raw?.openedGcalUids)
    ? [...new Set(raw.openedGcalUids.filter((u) => typeof u === "string"))]
    : [];

  return { selections, openedGcalUids };
}

/**
 * sessionStorage から状態を読み込む
 */
export function loadSessionState(validStoreCodes, defaultStoreCode, now = new Date()) {
  const fallback = createDefaultState(defaultStoreCode, now);
  try {
    const rawText = window.sessionStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      return fallback;
    }

    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") {
      return fallback;
    }

    const activeYearMonth =
      typeof parsed.activeYearMonth === "string" &&
      /^\d{4}-\d{2}$/.test(parsed.activeYearMonth)
        ? parsed.activeYearMonth
        : fallback.activeYearMonth;

    const activeStoreCode = validStoreCodes.includes(parsed.activeStoreCode)
      ? parsed.activeStoreCode
      : defaultStoreCode;

    const months = {};
    if (parsed.months && typeof parsed.months === "object") {
      for (const [ym, mData] of Object.entries(parsed.months)) {
        if (/^\d{4}-\d{2}$/.test(ym)) {
          months[ym] = normalizeMonthData(mData);
        }
      }
    }

    return {
      activeYearMonth,
      activeStoreCode,
      months,
    };
  } catch {
    return fallback;
  }
}

/**
 * sessionStorage へ状態を保存する
 */
export function saveSessionState(state) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * 指定年月のデータ（selections / openedGcalUids）を取得・初期化する
 */
export function ensureMonthData(state, yearMonth) {
  if (!state.months[yearMonth]) {
    state.months[yearMonth] = {
      selections: {},
      openedGcalUids: [],
    };
  }
  return state.months[yearMonth];
}

/**
 * 指定年月に選択データが存在するかを判定する
 */
export function hasMonthSelections(state, yearMonth) {
  const monthData = state.months?.[yearMonth];
  if (!monthData || !monthData.selections) {
    return false;
  }
  return Object.values(monthData.selections).some(
    (items) => Array.isArray(items) && items.length > 0
  );
}

/**
 * 表示中の単月データのみクリアする
 */
export function clearMonthData(state, yearMonth) {
  delete state.months[yearMonth];
}
