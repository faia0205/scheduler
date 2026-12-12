import { getDayType } from "./dayType.js";
import { getSlotsForDate } from "./scheduleResolver.js";

/**
 * 同一店舗・同一曜日区分内のスロット配列を検証する
 */
function validateSlotArray(slots, storeLabel, scheduleName, errors) {
  if (!Array.isArray(slots) || slots.length < 1 || slots.length > 3) {
    errors.push(
      `${storeLabel} の ${scheduleName} は1〜3件のスロットを定義してください。`
    );
    return;
  }

  const seenIndices = new Set();
  const validTimedSlots = [];

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    const slotDesc = `${storeLabel} の ${scheduleName}[${i}]`;

    if (!slot || typeof slot !== "object") {
      errors.push(`${slotDesc} が不正なオブジェクトです。`);
      continue;
    }

    if (!Number.isInteger(slot.index) || slot.index < 0) {
      errors.push(`${slotDesc} の index は0以上の整数である必要があります。`);
    } else if (seenIndices.has(slot.index)) {
      errors.push(
        `${slotDesc} の index(${slot.index}) が ${scheduleName} 内で重複しています。`
      );
    } else {
      seenIndices.add(slot.index);
    }

    if (typeof slot.label !== "string" || slot.label.trim() === "") {
      errors.push(`${slotDesc} の label は空でない文字列である必要があります。`);
    }

    const validTimes =
      Number.isInteger(slot.startMin) &&
      Number.isInteger(slot.endMin) &&
      slot.startMin >= 0 &&
      slot.startMin < slot.endMin &&
      slot.endMin <= 1440;

    if (!validTimes) {
      errors.push(
        `${slotDesc} の時間帯は 0 <= startMin < endMin <= 1440 の整数である必要があります。`
      );
    } else {
      validTimedSlots.push(slot);
    }
  }

  // 同一店舗・同一曜日区分内での時間帯重複チェック
  const sorted = [...validTimedSlots].sort((a, b) => a.startMin - b.startMin);
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.startMin < next.endMin && next.startMin < curr.endMin) {
      errors.push(
        `${storeLabel} の ${scheduleName} 内で時間帯が重複しています（${curr.label} と ${next.label}）。`
      );
    }
  }
}

/**
 * Config全体の整合性検証（セクション3.4準拠）
 */
export function validateConfig(stores, globalConfig) {
  const errors = [];

  if (!globalConfig || typeof globalConfig.titlePrefix !== "string") {
    errors.push("GLOBAL_CONFIG.titlePrefix が正しく定義されていません。");
  }

  if (!Array.isArray(stores) || stores.length < 1) {
    errors.push("STORES には1店舗以上定義してください。");
    return { valid: false, errors };
  }

  const seenCodes = new Set();
  const seenIds = new Set();

  for (let i = 0; i < stores.length; i += 1) {
    const store = stores[i];
    const storeLabel = `STORES[${i}]${store?.name ? `(${store.name})` : ""}`;

    if (!store || typeof store !== "object") {
      errors.push(`${storeLabel} が不正なオブジェクトです。`);
      continue;
    }

    if (!Number.isInteger(store.code) || store.code < 0) {
      errors.push(`${storeLabel} の code は0以上の整数である必要があります。`);
    } else if (seenCodes.has(store.code)) {
      errors.push(`${storeLabel} の code(${store.code}) が他店舗と重複しています。`);
    } else {
      seenCodes.add(store.code);
    }

    if (typeof store.id !== "string" || store.id.trim() === "") {
      errors.push(`${storeLabel} の id は空でない文字列である必要があります。`);
    } else if (seenIds.has(store.id)) {
      errors.push(`${storeLabel} の id(${store.id}) が他店舗と重複しています。`);
    } else {
      seenIds.add(store.id);
    }

    if (typeof store.name !== "string" || store.name.trim() === "") {
      errors.push(`${storeLabel} の name は空でない文字列である必要があります。`);
    }

    if (
      store.shortName !== undefined &&
      store.shortName !== null &&
      typeof store.shortName !== "string"
    ) {
      errors.push(`${storeLabel} の shortName は文字列である必要があります（省略可）。`);
    }

    if (
      typeof store.mergeGapMinutes !== "number" ||
      !Number.isFinite(store.mergeGapMinutes) ||
      store.mergeGapMinutes < 0
    ) {
      errors.push(
        `${storeLabel} の mergeGapMinutes は0以上の数値である必要があります。`
      );
    }

    if (!store.schedules || typeof store.schedules !== "object") {
      errors.push(`${storeLabel} の schedules が定義されていません。`);
      continue;
    }

    validateSlotArray(store.schedules.weekday, storeLabel, "weekday", errors);

    const hasHoliday =
      store.schedules.holiday !== undefined && store.schedules.holiday !== null;

    if (hasHoliday) {
      validateSlotArray(store.schedules.holiday, storeLabel, "holiday", errors);

      // 同一店舗内で weekday と holiday に同一 index がある場合、label 一致を強制
      if (
        Array.isArray(store.schedules.weekday) &&
        Array.isArray(store.schedules.holiday)
      ) {
        const weekdayByIndex = new Map(
          store.schedules.weekday
            .filter((s) => s && Number.isInteger(s.index))
            .map((s) => [s.index, s])
        );
        for (const hSlot of store.schedules.holiday) {
          if (hSlot && weekdayByIndex.has(hSlot.index)) {
            const wSlot = weekdayByIndex.get(hSlot.index);
            if (wSlot.label !== hSlot.label) {
              errors.push(
                `${storeLabel} の index(${hSlot.index}) は weekday("${wSlot.label}") と holiday("${hSlot.label}") で label が一致していません。`
              );
            }
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 指定店舗・指定日付に対して選択スロット群がすべて実在するか検証する
 */
export function validateSelectionForDate(store, dateStr, slotIndices) {
  const dayType = getDayType(dateStr);
  const availableSlots = getSlotsForDate(store, dateStr);
  const availableSet = new Set(availableSlots.map((s) => s.index));

  const missingSlotIndices = [];
  for (const idx of slotIndices) {
    if (!availableSet.has(idx)) {
      missingSlotIndices.push(idx);
    }
  }

  return {
    valid: missingSlotIndices.length === 0,
    dayType,
    missingSlotIndices,
  };
}

/**
 * 1日分のマージ済みイベント群から時間重複（異店舗掛け持ち等）を検出する
 * 条件: A.startMin < B.endMin && B.startMin < A.endMin
 */
export function detectOverlapsForDate(events) {
  const overlaps = [];
  if (!Array.isArray(events) || events.length < 2) {
    return overlaps;
  }

  const sorted = [...events].sort(
    (a, b) => a.startMin - b.startMin || a.storeCode - b.storeCode
  );

  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const a = sorted[i];
      const b = sorted[j];
      if (a.startMin < b.endMin && b.startMin < a.endMin) {
        overlaps.push({
          date: a.date,
          eventA: a,
          eventB: b,
        });
      } else if (b.startMin >= a.endMin) {
        break;
      }
    }
  }

  return overlaps;
}
