import { GLOBAL_CONFIG, STORES } from "./config/shifts.js";
import {
  formatDateStr,
  formatShortDateWithWeekday,
  getDayTypeLabel,
  isHolidayDataAvailable,
  parseYearMonth,
  shiftYearMonth,
} from "./domain/dayType.js";
import { buildMonthlyEvents, mergeSelectionsForDate } from "./domain/merger.js";
import { getBrushCatalog } from "./domain/scheduleResolver.js";
import {
  detectOverlapsForDate,
  validateConfig,
  validateSelectionForDate,
} from "./domain/validator.js";
import {
  buildShareUrl,
  decodeSharePayload,
  encodeSharePlaintext,
} from "./codec/shareUrl.js";
import { downloadIcsFile } from "./exporter/icsExporter.js";
import {
  clearMonthData,
  ensureMonthData,
  hasMonthSelections,
  loadSessionState,
  saveSessionState,
} from "./storage/sessionStore.js";
import { renderBrushView, toggleBrushSlot } from "./ui/brushView.js";
import { renderCalendarView } from "./ui/calendarView.js";
import {
  copyTextToClipboard,
  createToastController,
  isIosNonSafari,
  renderTopBanners,
} from "./ui/envNotice.js";
import { renderExportView } from "./ui/exportView.js";

/**
 * 店舗切替時の初期ブラシ集合を決定する
 * 1種類のみの店舗は自動的にその唯一のスロットをブラシONにする（セクション5.1.2）
 */
function getInitialBrushForStore(catalog) {
  if (catalog.allSlots.length === 1) {
    return new Set([catalog.allSlots[0].index]);
  }
  return new Set();
}

/**
 * URLから共有用クエリ（s, openExternalBrowser）を除去してリロード時の再読込ループを防止する
 */
function stripShareParamsFromUrl() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("s");
    url.searchParams.delete("openExternalBrowser");
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash}`;
    window.history.replaceState(null, "", nextUrl);
  } catch {
    // file:// 等で history.replaceState が制限される場合は無視
  }
}

/**
 * 2つの整数の Set が完全一致するか判定する
 */
function setsEqual(setA, setB) {
  if (setA.size !== setB.size) {
    return false;
  }
  for (const val of setA) {
    if (!setB.has(val)) {
      return false;
    }
  }
  return true;
}

function initApp() {
  const topBannersEl = document.getElementById("top-banners");
  const monthLabelEl = document.getElementById("month-label");
  const prevMonthBtn = document.getElementById("prev-month-btn");
  const nextMonthBtn = document.getElementById("next-month-btn");
  const clearMonthBtn = document.getElementById("clear-month-btn");
  const brushSectionEl = document.getElementById("brush-section");
  const calendarSectionEl = document.getElementById("calendar-section");
  const exportSectionEl = document.getElementById("export-section");
  const toastEl = document.getElementById("toast");

  const toast = createToastController(toastEl);

  // 1. Config 整合性検証
  const configValidation = validateConfig(STORES, GLOBAL_CONFIG);
  const isLocked = !configValidation.valid;

  if (isLocked && (!Array.isArray(STORES) || STORES.length === 0)) {
    renderTopBanners(topBannersEl, {
      configErrors: configValidation.errors,
      missingHolidayYear: null,
    });
    return;
  }

  const storeByCode = new Map(STORES.map((s) => [s.code, s]));
  const validStoreCodes = STORES.map((s) => s.code);
  const defaultStoreCode = STORES[0].code;
  const catalogByStoreCode = new Map(
    STORES.map((s) => [s.code, getBrushCatalog(s)])
  );

  const now = new Date();
  const todayStr = formatDateStr(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  );
  const isIosNonSafariEnv = isIosNonSafari();

  // 2. sessionStorage から状態復元
  const state = loadSessionState(validStoreCodes, defaultStoreCode, now);
  let activeExportTab = "ics";

  // 3. 共有URLクエリ ?s=... のデコードと読み込み
  const queryParams = new URLSearchParams(window.location.search);
  const sharedToken = queryParams.get("s");
  if (sharedToken !== null && !isLocked) {
    const decoded = decodeSharePayload(sharedToken, STORES);
    stripShareParamsFromUrl();

    if (!decoded.ok) {
      toast.show(decoded.error, "error", 5000);
    } else {
      let shouldApply = true;
      if (hasMonthSelections(state, decoded.yearMonth)) {
        const existingPlain = encodeSharePlaintext(
          decoded.yearMonth,
          state.months[decoded.yearMonth].selections
        );
        const incomingPlain = encodeSharePlaintext(
          decoded.yearMonth,
          decoded.selections
        );
        if (existingPlain !== incomingPlain) {
          shouldApply = window.confirm(
            "共有リンクの内容を読み込みますか？（現在の入力は上書きされます）"
          );
        }
      }

      if (shouldApply) {
        state.activeYearMonth = decoded.yearMonth;
        state.months[decoded.yearMonth] = {
          selections: decoded.selections,
          openedGcalUids: [],
        };
        saveSessionState(state);

        if (decoded.skippedCount > 0) {
          toast.show(
            `共有リンクを読み込みました（設定に一致しない ${decoded.skippedCount} 件を除外しました）`,
            "warning",
            5000
          );
        } else {
          const { year, month } = parseYearMonth(decoded.yearMonth);
          toast.show(`${year}年${month}月の共有データを読み込みました`, "success");
        }
      }
    }
  }

  // 4. 初期ブラシ設定
  let activeBrushSet = getInitialBrushForStore(
    catalogByStoreCode.get(state.activeStoreCode)
  );

  // 5. ハンドラ定義
  function getActiveStore() {
    return storeByCode.get(state.activeStoreCode) ?? STORES[0];
  }

  function handleSelectStore(storeCode) {
    if (!storeByCode.has(storeCode) || state.activeStoreCode === storeCode) {
      return;
    }
    state.activeStoreCode = storeCode;
    activeBrushSet = getInitialBrushForStore(catalogByStoreCode.get(storeCode));
    saveSessionState(state);
    render();
  }

  function handleToggleSlot(slotIndex) {
    const catalog = catalogByStoreCode.get(state.activeStoreCode);
    activeBrushSet = toggleBrushSlot(activeBrushSet, slotIndex, catalog);
    render();
  }

  function handleSelectEraser() {
    activeBrushSet = new Set();
    render();
  }

  function handleDateTap(dateStr) {
    const activeStore = getActiveStore();
    const catalog = catalogByStoreCode.get(activeStore.code);
    const monthData = ensureMonthData(state, state.activeYearMonth);
    const existingItems = monthData.selections[dateStr] ?? [];

    // 状態遷移 1: 消しゴムモード（選択中店舗のエントリのみ削除）
    if (activeBrushSet.size === 0) {
      const remaining = existingItems.filter(
        (it) => it.storeCode !== activeStore.code
      );
      if (remaining.length === existingItems.length) {
        return;
      }
      if (remaining.length > 0) {
        monthData.selections[dateStr] = remaining;
      } else {
        delete monthData.selections[dateStr];
      }
      saveSessionState(state);
      render();
      return;
    }

    // 状態遷移 2: 該当日の DayType に存在しないスロットが含まれる場合はブロック
    const brushList = [...activeBrushSet].sort((a, b) => a - b);
    const validation = validateSelectionForDate(activeStore, dateStr, brushList);
    if (!validation.valid) {
      const missingLabels = validation.missingSlotIndices.map(
        (idx) => catalog.byIndex.get(idx)?.label ?? `スロット${idx}`
      );
      const dayLabel = getDayTypeLabel(validation.dayType);
      toast.show(
        `${formatShortDateWithWeekday(dateStr)}（${dayLabel}）には『${missingLabels.join("・")}』の設定がないため登録できません`,
        "warning",
        4200
      );
      return;
    }

    // 他店舗エントリを完全保護しつつ、選択中店舗の既存集合と比較
    const otherStoreItems = existingItems.filter(
      (it) => it.storeCode !== activeStore.code
    );
    const currentStoreIndices = new Set(
      existingItems
        .filter((it) => it.storeCode === activeStore.code)
        .map((it) => it.slotIndex)
    );

    if (setsEqual(currentStoreIndices, activeBrushSet)) {
      // 状態遷移 3: 完全一致 -> トグル解除（選択中店舗のみ削除）
      if (otherStoreItems.length > 0) {
        monthData.selections[dateStr] = otherStoreItems;
      } else {
        delete monthData.selections[dateStr];
      }
      saveSessionState(state);
      render();
      return;
    }

    // 状態遷移 4: 不一致 -> 選択中店舗のエントリを B で上書き
    const nextStoreItems = brushList.map((slotIndex) => ({
      storeCode: activeStore.code,
      slotIndex,
    }));
    const mergedItems = [...otherStoreItems, ...nextStoreItems].sort(
      (a, b) => a.storeCode - b.storeCode || a.slotIndex - b.slotIndex
    );
    monthData.selections[dateStr] = mergedItems;

    saveSessionState(state);

    // 他店舗と時間重複した場合は即時フィードバック
    const dayEvents = mergeSelectionsForDate(
      dateStr,
      mergedItems,
      STORES,
      GLOBAL_CONFIG
    );
    const dayOverlaps = detectOverlapsForDate(dayEvents);
    if (dayOverlaps.length > 0) {
      toast.show(
        `⚠ ${formatShortDateWithWeekday(dateStr)} に他店舗との時間重複があります`,
        "warning",
        4000
      );
    }

    render();
  }

  function handleChangeMonth(delta) {
    state.activeYearMonth = shiftYearMonth(state.activeYearMonth, delta);
    saveSessionState(state);
    render();
  }

  function handleClearCurrentMonth() {
    if (!hasMonthSelections(state, state.activeYearMonth)) {
      toast.show("表示中の月にクリア対象のシフトはありません", "info");
      return;
    }
    const { year, month } = parseYearMonth(state.activeYearMonth);
    const confirmed = window.confirm(
      `${year}年${month}月の入力データをすべてクリアしますか？`
    );
    if (!confirmed) {
      return;
    }
    clearMonthData(state, state.activeYearMonth);
    saveSessionState(state);
    toast.show(`${year}年${month}月のシフトをクリアしました`, "info");
    render();
  }

  function handleDownloadIcs() {
    if (isLocked) return;
    const monthData = ensureMonthData(state, state.activeYearMonth);
    const { events } = buildMonthlyEvents(
      state.activeYearMonth,
      monthData.selections,
      STORES,
      GLOBAL_CONFIG
    );
    if (events.length === 0) {
      toast.show("出力するシフトがありません", "warning");
      return;
    }
    const { filename } = downloadIcsFile(events, state.activeYearMonth);
    toast.show(`${filename} をダウンロードしました`, "success");
  }

  function handleOpenGcal(uid) {
    const monthData = ensureMonthData(state, state.activeYearMonth);
    if (!monthData.openedGcalUids.includes(uid)) {
      monthData.openedGcalUids.push(uid);
      saveSessionState(state);
      render();
    }
  }

  async function handleCopyShareUrl() {
    if (isLocked) return;
    const monthData = ensureMonthData(state, state.activeYearMonth);
    const url = buildShareUrl(state.activeYearMonth, monthData.selections);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      toast.show("共有URLをクリップボードにコピーしました", "success");
    } else {
      toast.show(
        "自動コピーに失敗しました。URL欄を選択して手動でコピーしてください",
        "warning",
        4500
      );
    }
  }

  prevMonthBtn.addEventListener("click", () => handleChangeMonth(-1));
  nextMonthBtn.addEventListener("click", () => handleChangeMonth(1));
  clearMonthBtn.addEventListener("click", handleClearCurrentMonth);

  // 6. 全体描画関数
  function render() {
    const { year, month } = parseYearMonth(state.activeYearMonth);
    monthLabelEl.textContent = `${year}年${String(month).padStart(2, "0")}月`;

    const missingHolidayYear = isHolidayDataAvailable(year) ? null : year;
    renderTopBanners(topBannersEl, {
      configErrors: configValidation.errors,
      missingHolidayYear,
    });

    const activeStore = getActiveStore();
    const catalog = catalogByStoreCode.get(activeStore.code);
    const monthData = state.months[state.activeYearMonth] ?? {
      selections: {},
      openedGcalUids: [],
    };

    const { events, eventsByDate, overlaps, overlapsByDate, storeCounts } =
      buildMonthlyEvents(
        state.activeYearMonth,
        monthData.selections,
        STORES,
        GLOBAL_CONFIG
      );

    renderBrushView(brushSectionEl, {
      stores: STORES,
      activeStore,
      activeBrushSet,
      catalog,
      onSelectStore: handleSelectStore,
      onToggleSlot: handleToggleSlot,
      onSelectEraser: handleSelectEraser,
    });

    renderCalendarView(calendarSectionEl, {
      yearMonth: state.activeYearMonth,
      activeStore,
      activeBrushSet,
      catalog,
      eventsByDate,
      overlapsByDate,
      storeByCode,
      todayStr,
      onDateTap: handleDateTap,
    });

    const shareUrl = isLocked
      ? ""
      : buildShareUrl(state.activeYearMonth, monthData.selections);

    renderExportView(exportSectionEl, {
      yearMonth: state.activeYearMonth,
      stores: STORES,
      events,
      overlaps,
      storeCounts,
      storeByCode,
      activeTab: activeExportTab,
      openedGcalUids: monthData.openedGcalUids,
      shareUrl,
      isLocked,
      isIosNonSafariEnv,
      onSelectTab: (tabId) => {
        activeExportTab = tabId;
        render();
      },
      onDownloadIcs: handleDownloadIcs,
      onOpenGcal: handleOpenGcal,
      onCopyShareUrl: handleCopyShareUrl,
    });
  }

  render();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
