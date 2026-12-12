import {
  formatDateStr,
  formatYearMonth,
  getDaysInMonth,
  parseDateStr,
  parseYearMonth,
} from "../domain/dayType.js";
import { findSlotForDate } from "../domain/scheduleResolver.js";

const PAYLOAD_VERSION = "1";

/**
 * UTF-8 文字列を Base64URL（+ -> -, / -> _, = 除去）へエンコード
 */
export function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Base64URL 文字列を UTF-8 文字列へデコード
 */
export function fromBase64Url(base64Url) {
  if (typeof base64Url !== "string" || !/^[A-Za-z0-9\-_]+$/.test(base64Url)) {
    throw new Error("Invalid Base64URL characters");
  }
  let base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  if (pad === 1) {
    throw new Error("Invalid Base64URL length");
  }
  if (pad > 0) {
    base64 += "=".repeat(4 - pad);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/**
 * 単月選択状態を共有URL平文ペイロードへシリアライズする
 * 形式: 1|{YYYYMM}|{DD}:{code}.{idx},{code}.{idx};{DD}:{code}.{idx}
 */
export function encodeSharePlaintext(yearMonth, selectionMap) {
  const { year, month } = parseYearMonth(yearMonth);
  const yyyymm = `${String(year).padStart(4, "0")}${String(month).padStart(2, "0")}`;
  const prefix = `${yearMonth}-`;

  const dayEntries = [];
  const sortedDates = Object.keys(selectionMap ?? {})
    .filter((d) => d.startsWith(prefix))
    .sort();

  for (const dateStr of sortedDates) {
    const items = selectionMap[dateStr];
    if (!Array.isArray(items) || items.length === 0) {
      continue;
    }

    // 重複排除し、storeCode 昇順・slotIndex 昇順で正規化
    const uniqueMap = new Map();
    for (const item of items) {
      if (
        item &&
        Number.isInteger(item.storeCode) &&
        item.storeCode >= 0 &&
        Number.isInteger(item.slotIndex) &&
        item.slotIndex >= 0
      ) {
        uniqueMap.set(`${item.storeCode}.${item.slotIndex}`, item);
      }
    }

    if (uniqueMap.size === 0) {
      continue;
    }

    const sortedItems = [...uniqueMap.values()].sort(
      (a, b) => a.storeCode - b.storeCode || a.slotIndex - b.slotIndex
    );

    const { day } = parseDateStr(dateStr);
    const dd = String(day).padStart(2, "0");
    const pairs = sortedItems.map((it) => `${it.storeCode}.${it.slotIndex}`).join(",");
    dayEntries.push(`${dd}:${pairs}`);
  }

  return `${PAYLOAD_VERSION}|${yyyymm}|${dayEntries.join(";")}`;
}

/**
 * 単月選択状態を Base64URL エンコード済みペイロード文字列へ変換する
 */
export function encodeSharePayload(yearMonth, selectionMap) {
  const plaintext = encodeSharePlaintext(yearMonth, selectionMap);
  return toBase64Url(plaintext);
}

/**
 * 共有URL全体を生成する（GitHub Pages サブパス対応・LINE外部ブラウザ遷移対応）
 */
export function buildShareUrl(yearMonth, selectionMap, baseUrl) {
  const resolvedBase =
    baseUrl ?? `${window.location.origin}${window.location.pathname}`;
  const encoded = encodeSharePayload(yearMonth, selectionMap);
  return `${resolvedBase}?s=${encoded}&openExternalBrowser=1`;
}

/**
 * 共有URLの `s` クエリ値をデコード・検証し、選択状態へ復元する
 * - フォーマット破損時: { ok: false, error }
 * - 不正な店舗コード / 該当曜日区分に存在しない slotIndex: 該当エントリのみ除外し warnings を返却
 */
export function decodeSharePayload(encoded, stores) {
  let plaintext;
  try {
    plaintext = fromBase64Url(encoded);
  } catch {
    return {
      ok: false,
      error: "共有URLのデコードに失敗しました（URLが破損しています）。",
    };
  }

  const parts = plaintext.split("|");
  if (parts.length !== 3) {
    return {
      ok: false,
      error: "共有データの形式が不正です。",
    };
  }

  const [version, yyyymm, body] = parts;
  if (version !== PAYLOAD_VERSION) {
    return {
      ok: false,
      error: `未対応の共有データバージョンです（v${version}）。`,
    };
  }

  if (!/^\d{6}$/.test(yyyymm)) {
    return {
      ok: false,
      error: "共有データの年月が不正です。",
    };
  }

  const year = Number(yyyymm.slice(0, 4));
  const month = Number(yyyymm.slice(4, 6));
  if (month < 1 || month > 12) {
    return {
      ok: false,
      error: "共有データの月が範囲外です。",
    };
  }

  const yearMonth = formatYearMonth(year, month);
  const maxDay = getDaysInMonth(year, month);
  const storeByCode = new Map(stores.map((s) => [s.code, s]));

  const selections = {};
  const warnings = [];
  let skippedCount = 0;

  if (body === "") {
    return {
      ok: true,
      yearMonth,
      selections,
      skippedCount: 0,
      warnings: [],
    };
  }

  const dayTokens = body.split(";");
  for (const token of dayTokens) {
    const colonIdx = token.indexOf(":");
    if (colonIdx <= 0 || colonIdx === token.length - 1) {
      return {
        ok: false,
        error: "共有データの日付エントリ形式が破損しています。",
      };
    }

    const ddStr = token.slice(0, colonIdx);
    const pairsStr = token.slice(colonIdx + 1);

    if (!/^\d{1,2}$/.test(ddStr)) {
      return {
        ok: false,
        error: `共有データに不正な日付（${ddStr}）が含まれています。`,
      };
    }

    const day = Number(ddStr);
    if (day < 1 || day > maxDay) {
      return {
        ok: false,
        error: `共有データに存在しない日付（${yearMonth}-${ddStr}）が含まれています。`,
      };
    }

    const dateStr = formatDateStr(year, month, day);
    const pairTokens = pairsStr.split(",");
    const validItems = [];
    const seenKeys = new Set();

    for (const pair of pairTokens) {
      const match = /^(\d+)\.(\d+)$/.exec(pair);
      if (!match) {
        return {
          ok: false,
          error: `共有データに不正なシフト指定（${pair}）が含まれています。`,
        };
      }

      const storeCode = Number(match[1]);
      const slotIndex = Number(match[2]);
      const store = storeByCode.get(storeCode);

      if (!store) {
        skippedCount += 1;
        warnings.push(`${dateStr}: 未知の店舗コード(${storeCode})を除外しました。`);
        continue;
      }

      const slot = findSlotForDate(store, dateStr, slotIndex);
      if (!slot) {
        skippedCount += 1;
        warnings.push(
          `${dateStr}: ${store.name} の無効なスロット(${slotIndex})を除外しました。`
        );
        continue;
      }

      const key = `${storeCode}.${slotIndex}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        validItems.push({ storeCode, slotIndex });
      }
    }

    if (validItems.length > 0) {
      if (!selections[dateStr]) {
        selections[dateStr] = [];
      }
      // 同一日付が万一複数回現れた場合も重複排除して結合
      const existingKeys = new Set(
        selections[dateStr].map((it) => `${it.storeCode}.${it.slotIndex}`)
      );
      for (const item of validItems) {
        const key = `${item.storeCode}.${item.slotIndex}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          selections[dateStr].push(item);
        }
      }
      selections[dateStr].sort(
        (a, b) => a.storeCode - b.storeCode || a.slotIndex - b.slotIndex
      );
    }
  }

  return {
    ok: true,
    yearMonth,
    selections,
    skippedCount,
    warnings,
  };
}
