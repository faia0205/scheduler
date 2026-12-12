/**
 * 店舗・シフト時間帯・許容ギャップ定義（唯一の常時編集対象）
 *
 * 注意:
 * - GitHub Pages を Public リポジトリで運用する場合、このファイルは外部から閲覧可能です。
 *   個人情報・勤務先特定を避けるため、name には通称・略称を用い、location は空文字または汎用表記を推奨します。
 * - code（店舗コード）および各スロットの index は共有URLの圧縮キーです。
 *   既存店舗の削除・変更時も過去の共有URLとの整合性のため、再利用・詰替えはしないでください。
 */

export const GLOBAL_CONFIG = {
  titlePrefix: "バイト",
  defaultMergeGapMinutes: 0, // 現在は完全一致のみ合体（将来変更可）
};

export const STORES = [
  // 店舗A：平日3名称・休日3名称（計6名称すべて別名・別時間帯）
  {
    code: 0,
    id: "store_a",
    name: "A店",
    shortName: "A",
    color: "#2563eb",
    location: "",
    mergeGapMinutes: GLOBAL_CONFIG.defaultMergeGapMinutes,
    schedules: {
      weekday: [
        { index: 0, label: "平日朝", startMin: 540, endMin: 780 },  // 09:00-13:00
        { index: 1, label: "平日昼", startMin: 780, endMin: 1020 }, // 13:00-17:00
        { index: 2, label: "平日夜", startMin: 1020, endMin: 1320 }, // 17:00-22:00
      ],
      holiday: [
        { index: 3, label: "休日A", startMin: 510, endMin: 750 },   // 08:30-12:30
        { index: 4, label: "休日B", startMin: 750, endMin: 1020 },  // 12:30-17:00
        { index: 5, label: "休日C", startMin: 1020, endMin: 1290 }, // 17:00-21:30
      ],
    },
  },
  // 店舗B：平日・休日差なし、3種類
  {
    code: 1,
    id: "store_b",
    name: "B店",
    shortName: "B",
    color: "#059669",
    location: "",
    mergeGapMinutes: GLOBAL_CONFIG.defaultMergeGapMinutes,
    schedules: {
      weekday: [
        { index: 0, label: "早番", startMin: 600, endMin: 840 },   // 10:00-14:00
        { index: 1, label: "中番", startMin: 840, endMin: 1080 },  // 14:00-18:00
        { index: 2, label: "遅番", startMin: 1080, endMin: 1320 }, // 18:00-22:00
      ],
      // holiday 省略 -> weekday と完全同一扱い
    },
  },
  // 店舗C：平日・休日差なし、1種類
  {
    code: 2,
    id: "store_c",
    name: "C店",
    shortName: "C",
    color: "#d97706",
    location: "",
    mergeGapMinutes: GLOBAL_CONFIG.defaultMergeGapMinutes,
    schedules: {
      weekday: [
        { index: 0, label: "通常", startMin: 1080, endMin: 1320 }, // 18:00-22:00
      ],
    },
  },
];
