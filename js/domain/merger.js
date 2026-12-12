import { getSlotsForDate } from "./scheduleResolver.js";
import { detectOverlapsForDate } from "./validator.js";

/**
 * 許容ギャップによる合計休憩時間の表記を生成する
 * - 15分刻み（totalGapMin % 15 === 0）: 時間表記（末尾0除去、例: 30 -> 休憩0.5h, 60 -> 休憩1h, 45 -> 休憩0.75h）
 * - それ以外: 分表記（例: 20 -> 休憩20m）
 */
export function formatGapDuration(totalGapMin) {
  if (totalGapMin % 15 === 0) {
    const hours = totalGapMin / 60;
    const formatted = String(Number(hours.toFixed(2)));
    return `休憩${formatted}h`;
  }
  return `休憩${totalGapMin}m`;
}

/**
 * 決定的UIDを生成する
 * 形式: shift-{YYYYMMDD}-{storeId}-{startMin}@shift-helper.local
 */
export function buildEventUid(dateStr, storeId, startMin) {
  const yyyymmdd = dateStr.replace(/-/g, "");
  return `shift-${yyyymmdd}-${storeId}-${startMin}@shift-helper.local`;
}

/**
 * 解決済みスロット配列を同店舗内連続シフト合体アルゴリズムで結合する
 * （ブラシ時間プレビューとイベント生成の双方で共有）
 */
export function mergeResolvedSlots(slots, mergeGapMinutes) {
  if (!Array.isArray(slots) || slots.length === 0) {
    return [];
  }

  const sorted = [...slots].sort((a, b) => a.startMin - b.startMin);
  const groups = [];

  let current = {
    startMin: sorted[0].startMin,
    endMin: sorted[0].endMin,
    labels: [sorted[0].label],
    totalGapMin: 0,
  };

  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i];
    const gap = next.startMin - current.endMin;

    if (gap >= 0 && gap <= mergeGapMinutes) {
      current.endMin = next.endMin;
      current.labels.push(next.label);
      current.totalGapMin += gap;
    } else {
      groups.push(current);
      current = {
        startMin: next.startMin,
        endMin: next.endMin,
        labels: [next.label],
        totalGapMin: 0,
      };
    }
  }
  groups.push(current);

  return groups;
}

/**
 * 1日分の選択状態から店舗別マージ済み CalendarEvent 配列を生成する
 */
export function mergeSelectionsForDate(
  dateStr,
  selectionItems,
  stores,
  globalConfig
) {
  if (!Array.isArray(selectionItems) || selectionItems.length === 0) {
    return [];
  }

  const storeByCode = new Map(stores.map((s) => [s.code, s]));

  // 店舗ごとにグルーピング（異店舗は絶対にマージしない）
  const slotIndicesByStore = new Map();
  for (const item of selectionItems) {
    if (!storeByCode.has(item.storeCode)) {
      continue;
    }
    if (!slotIndicesByStore.has(item.storeCode)) {
      slotIndicesByStore.set(item.storeCode, new Set());
    }
    slotIndicesByStore.get(item.storeCode).add(item.slotIndex);
  }

  const events = [];

  for (const [storeCode, indexSet] of slotIndicesByStore.entries()) {
    const store = storeByCode.get(storeCode);
    const availableSlots = getSlotsForDate(store, dateStr);
    const slotByIndex = new Map(availableSlots.map((s) => [s.index, s]));

    const resolvedSlots = [];
    for (const idx of indexSet) {
      const slot = slotByIndex.get(idx);
      if (slot) {
        resolvedSlots.push(slot);
      }
    }

    if (resolvedSlots.length === 0) {
      continue;
    }

    const mergedGroups = mergeResolvedSlots(resolvedSlots, store.mergeGapMinutes);

    for (const group of mergedGroups) {
      const joinedLabels = group.labels.join("+");
      const description =
        group.totalGapMin > 0
          ? `${joinedLabels}(${formatGapDuration(group.totalGapMin)})`
          : joinedLabels;

      events.push({
        uid: buildEventUid(dateStr, store.id, group.startMin),
        date: dateStr,
        storeCode: store.code,
        storeId: store.id,
        startMin: group.startMin,
        endMin: group.endMin,
        title: `${globalConfig.titlePrefix}${store.name}`,
        location: store.location ?? "",
        description,
      });
    }
  }

  // 全店舗分を startMin 昇順（同時刻時は storeCode 昇順）で並べ替え
  events.sort((a, b) => a.startMin - b.startMin || a.storeCode - b.storeCode);

  return events;
}

/**
 * 表示中の単月（"YYYY-MM"）の全確定イベント・日別マップ・重複一覧・店舗別件数を算出する
 */
export function buildMonthlyEvents(yearMonth, selectionMap, stores, globalConfig) {
  const prefix = `${yearMonth}-`;
  const matchingDates = Object.keys(selectionMap ?? {})
    .filter((dateStr) => dateStr.startsWith(prefix))
    .sort();

  const events = [];
  const eventsByDate = {};
  const overlaps = [];
  const overlapsByDate = {};
  const storeCounts = new Map(stores.map((s) => [s.code, 0]));

  for (const dateStr of matchingDates) {
    const items = selectionMap[dateStr];
    if (!Array.isArray(items) || items.length === 0) {
      continue;
    }

    const dayEvents = mergeSelectionsForDate(dateStr, items, stores, globalConfig);
    if (dayEvents.length === 0) {
      continue;
    }

    eventsByDate[dateStr] = dayEvents;
    for (const ev of dayEvents) {
      events.push(ev);
      storeCounts.set(ev.storeCode, (storeCounts.get(ev.storeCode) ?? 0) + 1);
    }

    const dayOverlaps = detectOverlapsForDate(dayEvents);
    if (dayOverlaps.length > 0) {
      overlapsByDate[dateStr] = dayOverlaps;
      overlaps.push(...dayOverlaps);
    }
  }

  return {
    events,
    eventsByDate,
    overlaps,
    overlapsByDate,
    storeCounts,
  };
}
