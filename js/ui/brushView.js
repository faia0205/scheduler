import { formatMinutes } from "../domain/dayType.js";
import { mergeResolvedSlots } from "../domain/merger.js";

/**
 * ブラシトグル時の排他制御（セクション5.2準拠）
 * - weekdayOnly を ON -> holidayOnly をすべて自動 OFF（both は維持）
 * - holidayOnly を ON -> weekdayOnly をすべて自動 OFF（both は維持）
 */
export function toggleBrushSlot(activeBrushSet, slotIndex, catalog) {
  const next = new Set(activeBrushSet);
  if (next.has(slotIndex)) {
    next.delete(slotIndex);
    return next;
  }

  const target = catalog.byIndex.get(slotIndex);
  if (!target) {
    return next;
  }

  if (target.availability === "weekdayOnly") {
    for (const idx of [...next]) {
      const item = catalog.byIndex.get(idx);
      if (item && item.availability === "holidayOnly") {
        next.delete(idx);
      }
    }
  } else if (target.availability === "holidayOnly") {
    for (const idx of [...next]) {
      const item = catalog.byIndex.get(idx);
      if (item && item.availability === "weekdayOnly") {
        next.delete(idx);
      }
    }
  }

  next.add(slotIndex);
  return next;
}

/**
 * 現在のブラシ集合がどの曜日区分に適用可能かを返す
 * @returns {"eraser" | "both" | "weekdayOnly" | "holidayOnly"}
 */
export function getBrushApplicability(activeBrushSet, catalog) {
  if (!activeBrushSet || activeBrushSet.size === 0) {
    return "eraser";
  }

  for (const idx of activeBrushSet) {
    const item = catalog.byIndex.get(idx);
    if (item?.availability === "weekdayOnly") {
      return "weekdayOnly";
    }
    if (item?.availability === "holidayOnly") {
      return "holidayOnly";
    }
  }

  return "both";
}

/**
 * マージ済み時間帯配列を "09:00-17:00" 形式へ整形する
 */
function formatMergedRanges(slots, mergeGapMinutes) {
  const groups = mergeResolvedSlots(slots, mergeGapMinutes);
  return groups
    .map((g) => `${formatMinutes(g.startMin)}-${formatMinutes(g.endMin)}`)
    .join(" / ");
}

/**
 * 選択中ブラシの1行プレビュー文言を生成する
 */
export function buildBrushPreviewText(store, activeBrushSet, catalog) {
  const applicability = getBrushApplicability(activeBrushSet, catalog);
  if (applicability === "eraser") {
    return `消しゴムモード：タップした日の ${store.name} を解除`;
  }

  const selectedItems = [...activeBrushSet]
    .map((idx) => catalog.byIndex.get(idx))
    .filter(Boolean);

  if (applicability === "weekdayOnly") {
    const weekdaySlots = selectedItems.map((it) => it.weekdaySlot).filter(Boolean);
    return `適用対象：平日 ${formatMergedRanges(weekdaySlots, store.mergeGapMinutes)}`;
  }

  if (applicability === "holidayOnly") {
    const holidaySlots = selectedItems.map((it) => it.holidaySlot).filter(Boolean);
    return `適用対象：休日 ${formatMergedRanges(holidaySlots, store.mergeGapMinutes)}`;
  }

  const weekdaySlots = selectedItems.map((it) => it.weekdaySlot).filter(Boolean);
  const holidaySlots = selectedItems.map((it) => it.holidaySlot).filter(Boolean);
  const weekdayText = formatMergedRanges(weekdaySlots, store.mergeGapMinutes);
  const holidayText = formatMergedRanges(holidaySlots, store.mergeGapMinutes);

  if (weekdayText === holidayText) {
    return `適用対象：全日 ${weekdayText}`;
  }
  return `適用対象：平日 ${weekdayText} ／ 休日 ${holidayText}`;
}

/**
 * ブラシボタン上の時間帯サブラベルを生成する
 */
function formatSlotSubLabel(item) {
  if (item.availability === "weekdayOnly") {
    return `${formatMinutes(item.weekdaySlot.startMin)}-${formatMinutes(item.weekdaySlot.endMin)}`;
  }
  if (item.availability === "holidayOnly") {
    return `${formatMinutes(item.holidaySlot.startMin)}-${formatMinutes(item.holidaySlot.endMin)}`;
  }
  const w = `${formatMinutes(item.weekdaySlot.startMin)}-${formatMinutes(item.weekdaySlot.endMin)}`;
  const h = `${formatMinutes(item.holidaySlot.startMin)}-${formatMinutes(item.holidaySlot.endMin)}`;
  return w === h ? w : `平${w} / 休${h}`;
}

/**
 * ブラシグループを描画する内部ヘルパー
 */
function createBrushGroupElement({
  heading,
  groupClass,
  slots,
  activeBrushSet,
  storeColor,
  onToggleSlot,
}) {
  const group = document.createElement("div");
  group.className = `brush-group ${groupClass}`;

  if (heading) {
    const title = document.createElement("div");
    title.className = "brush-group__heading";
    title.textContent = heading;
    group.appendChild(title);
  }

  const row = document.createElement("div");
  row.className = "brush-group__buttons";

  for (const item of slots) {
    const isActive = activeBrushSet.has(item.index);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `brush-btn${isActive ? " is-active" : ""}`;
    btn.dataset.slotIndex = String(item.index);
    btn.setAttribute("aria-pressed", String(isActive));

    if (isActive) {
      btn.style.setProperty("--active-store-color", storeColor);
    }

    const labelEl = document.createElement("span");
    labelEl.className = "brush-btn__label";
    labelEl.textContent = item.label;
    btn.appendChild(labelEl);

    const timeEl = document.createElement("span");
    timeEl.className = "brush-btn__time";
    timeEl.textContent = formatSlotSubLabel(item);
    btn.appendChild(timeEl);

    btn.addEventListener("click", () => onToggleSlot(item.index));
    row.appendChild(btn);
  }

  group.appendChild(row);
  return group;
}

/**
 * 店舗タブ＆ブラシコントロールエリア全体を描画する
 */
export function renderBrushView(
  container,
  {
    stores,
    activeStore,
    activeBrushSet,
    catalog,
    onSelectStore,
    onToggleSlot,
    onSelectEraser,
  }
) {
  container.innerHTML = "";

  // 1. 店舗タブ（横スクロール対応で4店舗以上も自動対応）
  const tabsWrap = document.createElement("div");
  tabsWrap.className = "store-tabs";
  tabsWrap.setAttribute("role", "tablist");
  tabsWrap.setAttribute("aria-label", "店舗切替");

  for (const store of stores) {
    const isSelected = store.code === activeStore.code;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = `store-tab${isSelected ? " is-active" : ""}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(isSelected));
    tab.dataset.storeCode = String(store.code);
    tab.style.setProperty("--store-color", store.color);

    const dot = document.createElement("span");
    dot.className = "store-dot";
    dot.style.backgroundColor = store.color;
    tab.appendChild(dot);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = store.name;
    tab.appendChild(nameSpan);

    tab.addEventListener("click", () => onSelectStore(store.code));
    tabsWrap.appendChild(tab);
  }
  container.appendChild(tabsWrap);

  // 2. ブラシパレット
  const palette = document.createElement("div");
  palette.className = "brush-palette";
  palette.style.setProperty("--store-color", activeStore.color);

  const hasAsymmetricGroups =
    catalog.weekdayOnlySlots.length > 0 || catalog.holidayOnlySlots.length > 0;

  if (catalog.commonSlots.length > 0) {
    palette.appendChild(
      createBrushGroupElement({
        heading: hasAsymmetricGroups ? "共通" : null,
        groupClass: "brush-group--common",
        slots: catalog.commonSlots,
        activeBrushSet,
        storeColor: activeStore.color,
        onToggleSlot,
      })
    );
  }

  if (catalog.weekdayOnlySlots.length > 0) {
    palette.appendChild(
      createBrushGroupElement({
        heading: "平日のみ",
        groupClass: "brush-group--weekday",
        slots: catalog.weekdayOnlySlots,
        activeBrushSet,
        storeColor: activeStore.color,
        onToggleSlot,
      })
    );
  }

  if (catalog.holidayOnlySlots.length > 0) {
    palette.appendChild(
      createBrushGroupElement({
        heading: "休日のみ",
        groupClass: "brush-group--holiday",
        slots: catalog.holidayOnlySlots,
        activeBrushSet,
        storeColor: activeStore.color,
        onToggleSlot,
      })
    );
  }

  // 消しゴムボタン＋プレビュー行
  const footer = document.createElement("div");
  footer.className = "brush-footer";

  const isEraserActive = activeBrushSet.size === 0;
  const eraserBtn = document.createElement("button");
  eraserBtn.type = "button";
  eraserBtn.className = `eraser-btn${isEraserActive ? " is-active" : ""}`;
  eraserBtn.setAttribute("aria-pressed", String(isEraserActive));
  eraserBtn.textContent = "消しゴム（解除）";
  eraserBtn.addEventListener("click", onSelectEraser);
  footer.appendChild(eraserBtn);

  const preview = document.createElement("div");
  preview.className = `brush-preview brush-preview--${getBrushApplicability(activeBrushSet, catalog)}`;
  preview.textContent = buildBrushPreviewText(activeStore, activeBrushSet, catalog);
  footer.appendChild(preview);

  palette.appendChild(footer);
  container.appendChild(palette);
}
