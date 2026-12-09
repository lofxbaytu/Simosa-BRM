// 簡化教官模式執行中頂列右側的狀態徽章(第三十九輪;docs/design/web-layout.md 第 2.3 節):
// 頂列固定一行、高度不隨狀態改變;狀態項(擱淺、警報未確認、BNWAS、已凍結、階段、故障)改成小徽章,在頂列右側同一行的高度內最多排兩小行,
// 放不下的徽章收成一個「+N」,title 列出被收起來的每一項。「擱淺」與「警報未確認 N」永遠直接顯示(pinned),不收進「+N」。
// 這裡只放純函式(組成、順序、放不放得下);寬度由呼叫端量(instructor-app.ts 以 canvas measureText 量徽章文字)。
// 只用在教官站;學員駕駛台不顯示故障名稱(第三十三輪,使用者決定),不要用到駕駛台。
// 顏色規則與頁首原本的規則相同(第三十九輪之三;instructor-app.ts renderHeader):「警報未確認 N」跟最高的未確認等級(warning / caution 橘框,
// 其他紅底)、「階段」emergency 紅底、其他階段橘框。簡化模式執行中頁首不再列出這兩項(第三十九輪之二),顏色只看得到頂列這裡。

import type { AlertPriority } from '../types/alerts.js';
import { ALERT_PRIORITY_LABEL } from './alerts.js';
import { autoFreezeCauseLabel, autoFreezeText } from './auto-freeze.js';

/** 徽章種類(依重要性排序;也是 data-strip-badge 的值) */
export type StripBadgeKey = 'aground' | 'alerts' | 'bnwas' | 'frozen' | 'phase' | 'faults';
/** 顏色沿用既有的 alarm(紅底)/ warning / caution(字色加框);三種的字型、內距、邊框寬度相同,徽章寬度只看文字 */
export type StripBadgeTone = 'alarm' | 'warning' | 'caution';

export interface StripBadge {
  key: StripBadgeKey;
  /** 徽章文字 */
  text: string;
  /** 放不下時改用的短字(只有一個故障時「故障 1」;名稱放在 title) */
  shortText?: string;
  tone: StripBadgeTone;
  /** 說明(徽章的 title;收進「+N」時這幾行接在「+N」的 title 裡) */
  detail: string[];
  /** 永遠直接顯示(擱淺、警報未確認) */
  pinned: boolean;
}

/** 頂列要顯示的狀態(由狀態幀取出;instructor-app.ts 的 stripStatusOf) */
export interface StripStatus {
  aground: boolean;
  /** 未確認的警報筆數(alertCounts(...).unacknowledged) */
  unacknowledged: number;
  /**
   * 未確認的警報裡最高的等級(alertCounts(...).highestUnacknowledged;沒有未確認時 null)。
   * 決定「警報未確認 N」的顏色:warning / caution → warning(橘框),其他(alarm、emergencyAlarm、null)→ alarm(紅底),與頁首原本的規則相同
   */
  unacknowledgedHighest: AlertPriority | null;
  /** BNWAS 階段(0 = 未作動) */
  bnwasStage: number;
  frozen: boolean;
  /** 自動凍結的原因(state.flags.autoFreezeCause;第四十四輪):有的時候徽章寫「已凍結:擱淺」,放不下時改用短字「已凍結」 */
  autoFreezeCause?: string | null;
  /** 情境階段(normal 或沒有時不顯示) */
  phase: string | undefined;
  /** 現行故障 id(state.faults) */
  faults: readonly string[];
}

/** 重要性順序(擱淺 → 警報未確認 → BNWAS → 已凍結 → 階段 → 故障);放不下時由最後面開始收進「+N」 */
export const STRIP_BADGE_ORDER: readonly StripBadgeKey[] = ['aground', 'alerts', 'bnwas', 'frozen', 'phase', 'faults'];

/** 故障的顯示名稱:中文名稱與 id 不同時寫「名稱(id)」 */
function faultLine(id: string, label: (id: string) => string): string {
  const name = label(id).trim();
  return name && name !== id ? `${name}(${id})` : id;
}

/**
 * 狀態 → 依重要性排好的徽章。故障:多個時合成一個「故障 N」;只有一個時「故障:<中文名稱>」(放不下時改用短字「故障 1」),
 * title 列出各故障(lib/instructor-command.ts faultCatalogue 的中文名稱,沒有就用 id)。
 */
export function stripBadges(st: StripStatus, faultLabel: (id: string) => string = (id) => id): StripBadge[] {
  const out: StripBadge[] = [];
  if (st.aground) out.push({ key: 'aground', text: '擱淺', tone: 'alarm', detail: ['擱淺(UKC ≤ 0)'], pinned: true });
  if (st.unacknowledged > 0) {
    // 顏色與 detail 的等級:與頁首原本的「警報未確認 N」逐字相同的條件(instructor-app.ts renderHeader);等級名稱用 ALERT_PRIORITY_LABEL
    const top = st.unacknowledgedHighest;
    const tone: StripBadgeTone = top === 'warning' || top === 'caution' ? 'warning' : 'alarm';
    const detail = `警報未確認 ${st.unacknowledged} 筆${top ? `(最高等級:${ALERT_PRIORITY_LABEL[top]})` : ''}`;
    out.push({ key: 'alerts', text: `警報未確認 ${st.unacknowledged}`, tone, detail: [detail], pinned: true });
  }
  if (st.bnwasStage >= 1) out.push({ key: 'bnwas', text: `BNWAS ${st.bnwasStage}`, tone: st.bnwasStage >= 2 ? 'alarm' : 'caution', detail: [`BNWAS 第 ${st.bnwasStage} 階段`], pinned: false });
  if (st.frozen) {
    const cause = autoFreezeCauseLabel(st.autoFreezeCause);
    if (cause) {
      out.push({ key: 'frozen', text: `已凍結:${cause}`, shortText: '已凍結', tone: 'caution', detail: ['已凍結(模擬暫停)', `${autoFreezeText(st.autoFreezeCause)}:按【恢復】繼續`], pinned: false });
    } else out.push({ key: 'frozen', text: '已凍結', tone: 'caution', detail: ['已凍結(模擬暫停)'], pinned: false });
  }
  // 階段:emergency 紅底、其他非 normal 的階段橘框(與頁首原本的規則相同)
  if (st.phase && st.phase !== 'normal') out.push({ key: 'phase', text: `階段 ${st.phase}`, tone: st.phase === 'emergency' ? 'alarm' : 'warning', detail: [`情境階段 ${st.phase}`], pinned: false });
  const faults = [...new Set(st.faults.filter((f) => typeof f === 'string' && f.trim() !== ''))];
  if (faults.length === 1) {
    const id = faults[0]!;
    const name = faultLabel(id).trim() || id;
    out.push({ key: 'faults', text: `故障:${name}`, shortText: '故障 1', tone: 'alarm', detail: [`故障 1 項:${faultLine(id, faultLabel)}`], pinned: false });
  } else if (faults.length > 1) {
    out.push({ key: 'faults', text: `故障 ${faults.length}`, tone: 'alarm', detail: [`故障 ${faults.length} 項:`, ...faults.map((f) => `  ${faultLine(f, faultLabel)}`)], pinned: false });
  }
  return out;
}

export interface StripBadgeFitOptions {
  /** 最多幾小行(預設 2) */
  rows?: number;
  /** 同一小行內徽章的間距(px,預設 4) */
  gap?: number;
}

/** 「+N」徽章(N = 收起來的徽章數) */
export interface StripMoreBadge {
  text: string;
  /** title:被收起來的每一項,一項一行 */
  title: string;
  /** 被收起來的徽章裡最高的顏色(alarm > warning > caution) */
  tone: StripBadgeTone;
}

export interface StripBadgeFit {
  /** 直接顯示的徽章(依重要性順序)與實際用的文字(可能是短字) */
  shown: Array<{ badge: StripBadge; text: string }>;
  /** 收進「+N」的徽章(依重要性順序) */
  collapsed: StripBadge[];
  /** 「+N」(沒有收起來的徽章時 null) */
  more: StripMoreBadge | null;
  /** 「+N」排在 shown 的第幾項之前(shown.length = 最後;排在最後放不下兩小行時往前移,例:「擱淺 +4 / 警報未確認 12」) */
  moreIndex: number;
  /** 連「永遠顯示」的徽章加「+N」都放不下(呼叫端縮小數值區;見 instructor-app.ts stripTight) */
  overflow: boolean;
  /**
   * 「+N」放在哪裡都排不進前 rows 小行(只在 overflow;極端數值 + 很寬的字型,徽章區窄到一小行只放得下一個徽章):
   * 不畫「+N」(畫了也落在看不到的第 rows + 1 小行,還會把固定的徽章擠下去),它的 title 接在最後一個直接顯示的徽章的 title 後面(stripBadgeItems)。
   * 第三十九輪審查 REV39-1:原本「+N」固定插在第一個固定徽章之後,一小行只放得下一個時「警報未確認 N」被擠到第三小行、整個看不見
   */
  moreHidden: boolean;
}

/**
 * 依序把各寬度排進最多 rows 小行(flex-wrap 的排法:一項接一項,放不下就換行),回傳是否放得下。
 * 單一項比整個寬度寬時放不下。
 */
export function packsInRows(widths: readonly number[], available: number, rows = 2, gap = 4): boolean {
  if (widths.length === 0) return true;
  if (!(available > 0)) return false;
  let row = 1;
  let used = 0;
  for (const w of widths) {
    if (w > available) return false;
    if (used === 0) used = w;
    else if (used + gap + w <= available) used += gap + w;
    else {
      row++;
      if (row > rows) return false;
      used = w;
    }
  }
  return true;
}

/**
 * 依序把各寬度排成 flex-wrap 的小行,回傳每一項落在第幾小行(0 起算)。與瀏覽器的 flex-wrap 相同:一小行的第一項一定放進去
 * (比整個寬度寬時獨佔一小行、超出的部分被裁),之後的項目放不下就換到下一小行。packsInRows 把「單項比寬度寬」當放不下;
 * 這個函式用在連固定徽章都放不下(overflow)時,判斷每一項實際落在哪一小行(看不看得到)。
 */
export function stripBadgeRows(widths: readonly number[], available: number, gap = 4): number[] {
  const out: number[] = [];
  let row = 0;
  let used = 0;
  for (const w of widths) {
    if (used === 0) used = w;
    else if (used + gap + w <= available) used += gap + w;
    else {
      row++;
      used = w;
    }
    out.push(row);
  }
  return out;
}

/** 「+N」徽章:title 逐項列出收起來的徽章(故障列出每一個故障) */
export function stripMoreBadge(collapsed: readonly StripBadge[]): StripMoreBadge | null {
  if (collapsed.length === 0) return null;
  const rank: Record<StripBadgeTone, number> = { alarm: 3, warning: 2, caution: 1 };
  const tone = collapsed.reduce<StripBadgeTone>((t, b) => (rank[b.tone] > rank[t] ? b.tone : t), 'caution');
  return { text: `+${collapsed.length}`, title: collapsed.flatMap((b) => b.detail).join('\n'), tone };
}

/**
 * 決定哪些徽章直接顯示、哪些收進「+N」:依重要性保留最多的非固定徽章(放不下時由最不重要的開始收),
 * 固定的(擱淺、警報未確認)永遠顯示。只有一個故障時先試名稱、再試短字;「+N」先排最後,放不下再往前移。
 * width(text) 是徽章的外框寬(含內距與邊框)。
 */
export function fitStripBadges(badges: readonly StripBadge[], width: (text: string) => number, available: number, opts: StripBadgeFitOptions = {}): StripBadgeFit {
  const rows = opts.rows ?? 2;
  const gap = opts.gap ?? 4;
  const optional = badges.filter((b) => !b.pinned);
  const tryLayout = (keep: number): StripBadgeFit | null => {
    const kept = new Set(optional.slice(0, keep));
    const collapsed = optional.slice(keep);
    const more = stripMoreBadge(collapsed);
    const shownBadges = badges.filter((b) => b.pinned || kept.has(b));
    // 每個徽章的文字選擇:有短字的(單一故障)先試長字、再試短字
    const variants: Array<Array<{ badge: StripBadge; text: string }>> = [shownBadges.map((b) => ({ badge: b, text: b.text }))];
    if (shownBadges.some((b) => b.shortText)) variants.push(shownBadges.map((b) => ({ badge: b, text: b.shortText ?? b.text })));
    for (const shown of variants) {
      const widths = shown.map((s) => width(s.text));
      if (!more) {
        if (packsInRows(widths, available, rows, gap)) return { shown, collapsed, more, moreIndex: shown.length, overflow: false, moreHidden: false };
        continue;
      }
      const moreW = width(more.text);
      for (let at = shown.length; at >= 0; at--) {
        if (packsInRows([...widths.slice(0, at), moreW, ...widths.slice(at)], available, rows, gap)) return { shown, collapsed, more, moreIndex: at, overflow: false, moreHidden: false };
      }
    }
    return null;
  };
  for (let keep = optional.length; keep >= 0; keep--) {
    const fit = tryLayout(keep);
    if (fit) return fit;
  }
  // 連固定的徽章加「+N」都放不下:仍然全部固定的直接顯示(資訊不丟),由呼叫端縮小數值區;還是放不下時(極端數值 + 很寬的字型)
  // 呼叫端把各小行靠上排(.sblist.overflow),第 rows + 1 小行起看不到。依 flex-wrap 的實際排法(stripBadgeRows;比寬度寬的徽章獨佔一小行、
  // 左邊被裁)找「+N」的位置:由最後往前,取第一個讓每一項(固定的與「+N」)都落在前 rows 小行的位置(例:第一小行「擱淺 +4」、第二小行
  // 「警報未確認 12」)。哪裡都放不下(一小行只放得下一個徽章)時固定的優先:不畫「+N」,固定的徽章各佔一小行,「+N」的 title 接在
  // 最後一個固定徽章的 title 後面(moreHidden;審查 REV39-1:原本「+N」固定插在第一個固定徽章之後,「警報未確認 N」被擠到第三小行、整個看不見)
  const collapsed = [...optional];
  const shown = badges.filter((b) => b.pinned).map((b) => ({ badge: b, text: b.shortText ?? b.text }));
  const more = stripMoreBadge(collapsed);
  if (!more) return { shown, collapsed, more, moreIndex: shown.length, overflow: true, moreHidden: false };
  const widths = shown.map((s) => width(s.text));
  const moreW = width(more.text);
  for (let at = shown.length; at >= 0; at--) {
    const rowOf = stripBadgeRows([...widths.slice(0, at), moreW, ...widths.slice(at)], available, gap);
    if (rowOf.every((r) => r < rows)) return { shown, collapsed, more, moreIndex: at, overflow: true, moreHidden: false };
  }
  return { shown, collapsed, more, moreIndex: shown.length, overflow: true, moreHidden: true };
}

/**
 * 「永遠顯示」的徽章加上「+N」(其他全部收起來)最少要多寬才排得進 rows 小行(整數 px;沒有徽章時 0)。
 * 呼叫端用來判斷數值區要不要縮小(見 fitStripBadges 的 overflow)。
 */
export function stripBadgesMinWidth(badges: readonly StripBadge[], width: (text: string) => number, opts: StripBadgeFitOptions = {}): number {
  if (badges.length === 0) return 0;
  let lo = 0;
  let hi = 1;
  while (fitStripBadges(badges, width, hi, opts).overflow) {
    hi *= 2;
    if (hi > 1 << 16) return hi;
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fitStripBadges(badges, width, mid, opts).overflow) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** 畫面上一項:徽章或「+N」;title 是滑鼠停留時的說明(徽章的 detail;「+N」列出收起來的每一項) */
export type StripBadgeItem = { badge: StripBadge; more: null; text: string; title: string } | { badge: null; more: StripMoreBadge; text: string; title: string };

/**
 * 排法 → 畫面上的順序(「+N」插在 moreIndex)。moreHidden(「+N」放在哪裡都看不到)時不畫「+N」,
 * 它的 title(收起來的每一項)接在最後一個徽章的 title 後面,資訊不丟。
 */
export function stripBadgeItems(fit: StripBadgeFit): StripBadgeItem[] {
  const items: StripBadgeItem[] = fit.shown.map((s) => ({ badge: s.badge, more: null, text: s.text, title: s.badge.detail.join('\n') }));
  if (!fit.more) return items;
  if (fit.moreHidden && items.length > 0) {
    const last = items[items.length - 1]!;
    last.title = `${last.title}\n另有 ${fit.collapsed.length} 項頂列放不下:\n${fit.more.title}`;
    return items;
  }
  items.splice(Math.min(Math.max(fit.moreIndex, 0), items.length), 0, { badge: null, more: fit.more, text: fit.more.text, title: fit.more.title });
  return items;
}
