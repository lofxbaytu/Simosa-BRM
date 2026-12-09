// 船上帶領者手冊(docs/訓練/船上帶領者手冊.md)與畫面不脫節的檢查(第四十二輪;docs/design/testing.md 3.2)。
// 手冊用【…】寫畫面上的按鈕、標題、標示。每一個【…】都要在 SCREEN_TEXT_FILES 指定的原始檔裡、以完整字面出現
// (前後不是中文字、英文字母或數字;例如【凍結】不會因為原始檔裡有「已凍結」就算找到)。所以改了指定畫面的字而沒改手冊、
// 或手冊打錯字,這裡就會失敗;改的若是別的畫面(例如完整教官站的執行控制)而手冊描述的那個畫面沒變,則不會失敗。
// 限制:只檢查「指定的原始檔裡有這個字面」,不檢查它出現在畫面的哪個位置、哪個階段;位置與順序靠實際走一遍(walkthrough)。
// 另外檢查:章節 0–11、適用軟體版本、記事本可讀(不用圖片、HTML、表格 ≤ 3 欄)、句子長度、名詞對照、引用的文件與資料夾、
// 開始功能表捷徑名稱,以及由情境檔推導的兩張清單(簡化教官模式帶不完的情境、畫面上沒有翻成中文的代碼)、起動空氣的假設值、
// 講評凍結次數的前提(載入後的凍結不計、擱淺 / 碰撞自動凍結)、【結束練習】的位置寫法、第 6 章的磁碟用量數字,
// 需求追溯表第 4 節不再把本手冊列為未製作。
// LEADER_MANUAL_ROOT 可指向另一份儲存庫複本(突變檢查只在複本做)。
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseScenario } from '../src/lib/scenario.js';
import { scenarioUsesAnchors } from '../src/lib/simple-controls.js';
import { ROLE_LABEL } from '../src/lib/sim-event.js';
import { PLAYED_BY_LABEL } from '../src/lib/timeline.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.LEADER_MANUAL_ROOT ?? path.resolve(here, '../../..'));
const webDir = path.join(root, 'src/Instruments.Web');
const manualPath = path.join(root, 'docs/訓練/船上帶領者手冊.md');
const manual = readFileSync(manualPath, 'utf8');
const lines = manual.split(/\r?\n/);

/**
 * 手冊裡每一個【…】→ 必須以完整字面出現的原始檔(相對 src/Instruments.Web/src;列出的每一個檔都要有)。
 * 指到手冊描述的那個畫面:簡化教官模式 instructor-app.ts、駕駛台教官格 instructor-controls.ts、講評報告 report/report-app.ts…
 * 新增【…】時加到這裡;沒用到的項目會讓測試失敗(清單保持跟手冊一致)。
 */
const SCREEN_TEXT_FILES: ReadonlyMap<string, readonly string[]> = new Map<string, readonly string[]>([
  // 簡化教官模式(instructor.html?mode=simple)的頁首與四個階段
  ['開始練習', ['instructor-app.ts']],
  ['已連線', ['instructor-app.ts']],
  ['未連線', ['instructor-app.ts']],
  ['資料逾時', ['instructor-app.ts']],
  ['選擇練習', ['instructor-app.ts']],
  ['情境清單', ['instructor-app.ts']],
  ['靠離泊預演', ['instructor-app.ts']],
  ['已凍結', ['instructor-app.ts']],
  ['返回', ['instructor-app.ts']],
  ['凍結', ['instructor-app.ts', 'components/instructor-controls.ts']],
  ['恢復', ['instructor-app.ts', 'components/instructor-controls.ts']],
  ['結束練習', ['instructor-app.ts']],
  ['再按一次確認結束', ['instructor-app.ts']],
  ['練習已結束', ['instructor-app.ts']],
  ['硬性失敗', ['instructor-app.ts']],
  ['自動講評摘要', ['instructor-app.ts']],
  ['下載紀錄 JSON', ['instructor-app.ts']],
  ['講評報告', ['instructor-app.ts', 'report/report-app.ts']],
  ['新練習', ['instructor-app.ts']],
  ['擱淺', ['lib/strip-badges.ts']],
  ['警報未確認', ['lib/strip-badges.ts']],
  ['日', ['lib/theme.ts']],
  ['黃昏', ['lib/theme.ts']],
  ['夜', ['lib/theme.ts']],
  ['發行版', ['lib/release-status.ts']],
  ['載入', ['components/instructor/scenario-panel.ts']],
  // 簡報:參與者與休息時間確認、規劃時間、講評引導
  ['參與者與休息時間確認', ['components/instructor/session-info-panel.ts']],
  ['新增參與者', ['components/instructor/session-info-panel.ts']],
  ['確認並送出', ['components/instructor/session-info-panel.ts']],
  ['清除', ['components/instructor/session-info-panel.ts']],
  ['船長', ['lib/session-info.ts']],
  ['當值船副', ['lib/session-info.ts']],
  ['引水人(扮演)', ['lib/session-info.ts']],
  ['舵工', ['lib/session-info.ts']],
  ['瞭望', ['lib/session-info.ts']],
  ['觀察員', ['lib/session-info.ts']],
  ['教官/帶領者', ['lib/session-info.ts']],
  ['開始規劃時間', ['components/instructor/briefing-block.ts']],
  ['暫停', ['components/instructor/briefing-block.ts']],
  ['重設', ['components/instructor/briefing-block.ts', 'components/bnwas-indicator.ts', 'components/instructor-controls.ts']],
  ['講評引導問題', ['components/instructor/briefing-block.ts']],
  ['同儕評估提示', ['components/instructor/briefing-block.ts']],
  // 執行中右側
  ['BRM 標記', ['components/instructor/brm-marker-bar.ts']],
  ['領導', ['lib/brm-markers.ts']],
  ['狀況覺知', ['lib/brm-markers.ts']],
  ['溝通', ['lib/brm-markers.ts']],
  ['團隊合作', ['lib/brm-markers.ts']],
  ['決策', ['lib/brm-markers.ts']],
  ['＋', ['components/instructor/brm-marker-bar.ts']],
  ['Δ', ['components/instructor/brm-marker-bar.ts']],
  ['匯出 JSON', ['components/instructor/brm-marker-bar.ts']],
  ['匯出 CSV', ['components/instructor/brm-marker-bar.ts']],
  ['PTT', ['components/vhf-panel.ts']],
  ['無麥克風 · 只能用文字 / DSC', ['components/vhf-panel.ts']],
  ['送出', ['components/vhf-panel.ts']],
  ['DISTRESS', ['components/vhf-panel.ts']],
  ['URGENCY', ['components/vhf-panel.ts']],
  ['時間表', ['components/instructor/timeline-panel.ts']],
  ['報告(VTS/港口)', ['lib/sim-event.ts']],
  ['通知機控室', ['lib/sim-event.ts']],
  ['呼叫船長', ['lib/sim-event.ts']],
  ['口頭辨識', ['lib/sim-event.ts']],
  ['警報 / BNWAS', ['components/instructor/alert-monitor.ts']],
  ['代為確認', ['components/instructor/alert-monitor.ts']],
  ['拖船 TUGS', ['components/instructor/tug-panel.ts']],
  // 簡化教官模式執行中(第四十三輪):帶領者要按的項目、精簡纜繩與錨面板
  ['帶領者要按的項目', ['components/instructor/timeline-panel.ts']],
  ['觸發', ['components/instructor/timeline-panel.ts']],
  ['繫纜 MOORING', ['components/instructor/mooring-panel.ts']],
  ['帶纜', ['lib/external-forces.ts']],
  ['解纜', ['lib/external-forces.ts']],
  ['全部帶纜', ['components/instructor/mooring-panel.ts']],
  ['全部解纜', ['components/instructor/mooring-panel.ts']],
  ['錨 ANCHORS', ['components/instructor/anchor-panel.ts']],
  ['拋錨', ['lib/external-forces.ts']],
  ['鬆鏈', ['lib/external-forces.ts']],
  ['剎車', ['lib/external-forces.ts']],
  ['起錨', ['lib/external-forces.ts']],
  // 駕駛台
  ['無效', ['components/heading-display.ts']],
  // 講評報告頁(report.html)
  ['行為標記評估表', ['report/report-app.ts']],
  ['個人訓練紀錄', ['report/report-app.ts']],
  ['課程班次紀錄', ['report/report-app.ts']],
  ['教官與證書', ['report/report-app.ts']],
  ['列印 / 另存 PDF', ['report/report-app.ts']],
  ['加入課程班次紀錄', ['report/report-app.ts']],
  ['講評引導問題(情境簡報)', ['report/report-views.ts']],
  ['同儕評估提示(情境簡報)', ['report/report-views.ts']],
  // 重播檢視(instructor.html?mode=replay)
  ['紀錄檔', ['components/instructor/replay-view.ts']],
  ['播放', ['components/instructor/replay-view.ts']],
]);

/** 手冊提到的文件名稱 → 儲存庫裡的檔案 */
const DOC_REFERENCES: ReadonlyArray<readonly [string, string]> = [
  ['課程大綱', 'docs/訓練/BRM-課程大綱.md'],
  ['評估者指引', 'docs/訓練/評估者指引.md'],
  ['安裝與啟動', 'docs/ops/安裝與啟動.md'],
  ['確定性自我檢查', 'docs/ops/確定性自我檢查.md'],
];

/**
 * 手冊裡的 Windows 路徑(安裝資料夾內)→ 儲存庫的對應位置;null = 執行時才產生的資料夾(不在儲存庫裡)。
 * 安裝版的 app\launch\… 在儲存庫是 tools/launch/…(tools/build-release.sh)。
 */
const PATH_MAP: ReadonlyMap<string, string | null> = new Map([
  ['build\\records', null], // 核心紀錄(執行時產生;src/SimCore/Recording/RecordWriter.cs)
  ['build\\downloads', null], // 外殼與專屬 Edge 的下載位置(執行時產生;tools/launch/launch-common.ps1)
  ['app\\launch', 'tools/launch'],
  ['config', 'config'],
]);

/** 名詞對照(第 10 章)至少要有的詞(工作說明列的,加上手冊內文用到的) */
const REQUIRED_GLOSSARY = ['簡化教官模式', '教官站', '操船台', '核心', '紀錄包', '凍結', '時間表', 'BRM 標記', '硬性失敗', '參數集', '視景'];

/** 句子長度上限(全形字;半形字算半個)。內部訓練聲明照課程大綱第 8 節原文,不拆。 */
const MAX_SENTENCE = 60;
const SENTENCE_EXEMPT = [/^內部訓練聲明/];

/** 去掉整行是註解的行(// …、/* …、* …、*\/);行尾註解不動(避免誤刪字串裡的 http://)。 */
export function stripLineComments(src: string): string {
  return src
    .split(/\r?\n/)
    .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .join('\n');
}

export function bracketTexts(md: string): string[] {
  return [...md.matchAll(/【([^】]*)】/g)].map((m) => m[1] ?? '');
}

/** 【…】的內容本身不合格的原因(空白、前後有空白);合格回 null。 */
export function bracketProblem(t: string): string | null {
  if (t.trim() === '') return '只有空白';
  if (t !== t.trim()) return '前後有空白';
  return null;
}

/** text 在 src 裡以完整字面出現:前一個字與後一個字都不是中文字、字母或數字。 */
export function hasLiteral(src: string, text: string): boolean {
  const esc = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'u').test(src);
}

/** 表格欄數:以表頭列(下一列是 |---|)計算。 */
export function tableColumnCounts(mdLines: readonly string[]): { line: number; cols: number }[] {
  const out: { line: number; cols: number }[] = [];
  for (let i = 0; i + 1 < mdLines.length; i++) {
    const head = mdLines[i] ?? '';
    if (/^\s*\|/.test(head) && /^\s*\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(mdLines[i + 1] ?? '')) {
      const cols = head.trim().replace(/^\||\|$/g, '').split('|').length;
      out.push({ line: i + 1, cols });
    }
  }
  return out;
}

/** 寬度(全形字 = 1、半形字 = 0.5)。 */
export function cellWidth(cell: string): number {
  let w = 0;
  for (const ch of cell.trim()) w += /[\u0000-ÿ]/.test(ch) ? 0.5 : 1;
  return w;
}

/** 內文(不含標題與表格)各句的寬度超過上限者:{ 行號, 寬度, 句子 }。句子以 。;!? 切開,條列與編號的開頭不算。 */
export function longSentences(mdLines: readonly string[], max: number, exempt: readonly RegExp[] = []): { line: number; width: number; text: string }[] {
  const out: { line: number; width: number; text: string }[] = [];
  mdLines.forEach((l, i) => {
    if (/^\s*(#|\|)/.test(l)) return;
    const body = l.replace(/^\s*(\d+\.|-)\s*/, '');
    if (exempt.some((re) => re.test(body))) return;
    for (const s of body.split(/(?<=[。;!?])/)) {
      const w = cellWidth(s);
      if (w > max) out.push({ line: i + 1, width: w, text: s });
    }
  });
  return out;
}

/** 某個標題(## 或 ###,以「編號 + 空白」開頭)到下一個同級或更高一級標題之間的文字。 */
export function section(mdLines: readonly string[], number: string): string {
  const start = mdLines.findIndex((l) => new RegExp(`^#{2,3} ${number.replace(/\./g, '\\.')} `).test(l));
  if (start < 0) return '';
  const level = /^#+/.exec(mdLines[start] ?? '')?.[0].length ?? 2;
  let end = mdLines.length;
  for (let i = start + 1; i < mdLines.length; i++) {
    const m = /^(#+) /.exec(mdLines[i] ?? '');
    if (m && (m[1]?.length ?? 9) <= level) {
      end = i;
      break;
    }
  }
  return mdLines.slice(start, end).join('\n');
}

const VERSION_RE = /^(\d{4})\.(\d{1,2})\.(\d+)$/;

function versionKey(v: string): [number, number, number] {
  const m = VERSION_RE.exec(v);
  if (!m) throw new Error(`版本格式不符:${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** 情境檔(data/scenarios/*.yaml,不含 templates/)解析結果 */
function scenarios() {
  const dir = path.join(root, 'data/scenarios');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => parseScenario(readFileSync(path.join(dir, f), 'utf8'), `data/scenarios/${f}`));
}

/** 情境代號(E04_pilot_boarding_kaohsiung → E04;E17b_… → E17b) */
function scenarioCode(id: string): string {
  return /^([A-Z]\d+[a-z]?)/.exec(id)?.[1] ?? id;
}

describe('船上帶領者手冊', () => {
  const srcCache = new Map<string, string>();
  const srcOf = (rel: string): string => {
    let s = srcCache.get(rel);
    if (s === undefined) {
      const p = path.join(webDir, 'src', rel);
      s = existsSync(p) ? stripLineComments(readFileSync(p, 'utf8')) : '';
      srcCache.set(rel, s);
    }
    return s;
  };

  it('【…】裡的字都在指定畫面的原始檔裡以完整字面出現', () => {
    const texts = [...new Set(bracketTexts(manual))];
    expect(texts.length).toBeGreaterThan(40);
    const bad = texts.map((t) => [t, bracketProblem(t)] as const).filter(([, p]) => p !== null);
    expect(bad, `不合格的【…】:${bad.map(([t, p]) => `「${t}」${p}`).join('、')}`).toEqual([]);
    const unmapped = texts.filter((t) => !SCREEN_TEXT_FILES.has(t));
    expect(unmapped, `手冊新增的【…】要加到 SCREEN_TEXT_FILES(指定在哪個畫面的原始檔):${unmapped.join('、')}`).toEqual([]);
    const missing: string[] = [];
    for (const t of texts) for (const f of SCREEN_TEXT_FILES.get(t) ?? []) if (!hasLiteral(srcOf(f), t)) missing.push(`【${t}】不在 ${f}`);
    expect(missing, `手冊與畫面脫節:${missing.join('、')}`).toEqual([]);
  });

  it('SCREEN_TEXT_FILES 沒有手冊已不用的項目、指定的檔都存在', () => {
    const used = new Set(bracketTexts(manual));
    expect([...SCREEN_TEXT_FILES.keys()].filter((t) => !used.has(t))).toEqual([]);
    for (const files of SCREEN_TEXT_FILES.values()) for (const f of files) expect(existsSync(path.join(webDir, 'src', f)), f).toBe(true);
  });

  it('章節 0–11 依序都在', () => {
    const nums = lines.map((l) => /^## (\d+)\. /.exec(l)).filter((m): m is RegExpExecArray => m !== null).map((m) => Number(m[1]));
    expect(nums).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(lines[0]).toMatch(/^# .*船上帶領者手冊/);
  });

  it('適用軟體版本格式與 VERSION 相同,且不晚於目前版本', () => {
    const line = lines.find((l) => l.includes('適用軟體版本'));
    expect(line, '缺「適用軟體版本」').toBeDefined();
    const m = /適用軟體版本\s*\|?\s*(\d{4}\.\d{1,2}\.\d+)\s*起/.exec(line ?? '');
    expect(m, `「適用軟體版本」那一行沒有版本號:${line}`).not.toBeNull();
    const current = readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
    expect(current).toMatch(VERSION_RE);
    const a = versionKey(m?.[1] ?? '');
    const b = versionKey(current);
    const cmp = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    expect(cmp, `手冊適用版本 ${m?.[1]} 晚於 VERSION ${current}`).toBeLessThanOrEqual(0);
  });

  it('記事本可讀:沒有圖片語法、沒有 HTML 標籤', () => {
    const images = lines.filter((l) => /!\[[^\]]*\]\(/.test(l));
    expect(images, '手冊不可用圖片').toEqual([]);
    const tags = lines.filter((l) => /<\/?[A-Za-z!][^>]*>/.test(l));
    expect(tags, '手冊不可用 HTML 標籤').toEqual([]);
  });

  it('表格最多 3 欄,儲存格約 20 個全形字以內', () => {
    const tables = tableColumnCounts(lines);
    expect(tables.length).toBeGreaterThan(0);
    const wide = tables.filter((t) => t.cols > 3);
    expect(wide, `超過 3 欄的表格(行號):${wide.map((t) => t.line).join('、')}`).toEqual([]);
    const longCells = lines
      .filter((l) => /^\s*\|/.test(l) && !/^\s*\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(l))
      .flatMap((l) => l.trim().replace(/^\||\|$/g, '').split('|'))
      .filter((c) => cellWidth(c) > 22);
    expect(longCells).toEqual([]);
  });

  it(`白話:每一句不超過 ${MAX_SENTENCE} 個全形字;名詞對照有必要的詞`, () => {
    const long = longSentences(lines, MAX_SENTENCE, SENTENCE_EXEMPT);
    expect(long, long.map((s) => `第 ${s.line} 行(${s.width} 字):${s.text}`).join('\n')).toEqual([]);
    const glossary = section(lines, '10.');
    const terms = new Set([...glossary.matchAll(/^\| ([^|]+?) \|/gm)].map((m) => m[1] ?? ''));
    expect(REQUIRED_GLOSSARY.filter((t) => !terms.has(t)), '第 10 章名詞對照缺').toEqual([]);
  });

  it('提到的文件都存在', () => {
    for (const [name, file] of DOC_REFERENCES) {
      if (manual.includes(name)) expect(existsSync(path.join(root, file)), `${name} → ${file}`).toBe(true);
    }
    for (const page of new Set([...manual.matchAll(/([a-z]+)\.html/g)].map((m) => m[1] ?? ''))) {
      expect(existsSync(path.join(webDir, `${page}.html`)), `${page}.html`).toBe(true);
    }
  });

  it('手冊裡的 Windows 路徑都在對照表裡,對照的儲存庫位置存在', () => {
    const found = new Set([...manual.matchAll(/(?<![\w\\])([A-Za-z][\w.-]*(?:\\[\w.-]+)+)/g)].map((m) => m[1] ?? ''));
    expect(found.size).toBeGreaterThan(0);
    for (const p of found) {
      const key = [...PATH_MAP.keys()].find((k) => p === k || p.startsWith(`${k}\\`));
      expect(key, `路徑 ${p} 不在對照表`).toBeDefined();
      const repo = PATH_MAP.get(key!);
      if (repo !== null && repo !== undefined) {
        const rest = p.slice(key!.length).split('\\').filter(Boolean);
        expect(existsSync(path.join(root, repo, ...rest)), `${p} → ${repo}`).toBe(true);
      }
    }
    expect(existsSync(path.join(root, 'config'))).toBe(true);
  });

  it('「…Simosa BRM…」是安裝程式的捷徑名稱、開始功能表資料夾或畫面文字', () => {
    const iss = readFileSync(path.join(root, 'tools/installer/SimosaBRM.iss'), 'utf8');
    const shortcuts = new Set([...iss.matchAll(/^Name: "\{(?:group|autodesktop)\}\\([^"]+)"/gm)].map((m) => m[1] ?? ''));
    expect(shortcuts.has('船上帶領者手冊')).toBe(true);
    const quoted = [...manual.matchAll(/「([^」]*Simosa BRM[^」]*)」/g)].map((m) => m[1] ?? '');
    expect(quoted.length).toBeGreaterThan(0);
    const ui = [...SCREEN_TEXT_FILES.values()].flat().map(srcOf).join('\n') + srcOf('instructor-app.ts');
    const unknown = quoted.filter((q) => !shortcuts.has(q) && q !== 'Simosa BRM' && !ui.includes(q));
    expect(unknown, `不是捷徑也不是畫面文字:${unknown.join('、')}`).toEqual([]);
    for (const s of ['確定性自我檢查']) if (manual.includes(`「${s}」`)) expect(shortcuts.has(s)).toBe(true);
  });

  it('第 4.9 節:有帶領者要按的項目、泊位纜繩或用得到錨的情境各有一小節,項目名稱一字不差', () => {
    // 簡化教官模式執行中:manual 項目列在時間表的「帶領者要按的項目」(timeline-panel.ts compact)、有泊位纜繩時出現精簡纜繩面板、
    // 用得到錨時出現精簡錨面板(lib/simple-controls.ts 的 scenarioUsesAnchors,與畫面同一個判斷)。
    // 情境檔新增手動項目、泊位或錨的評估時,這裡會要求手冊一起更新。
    const all = scenarios();
    const needs = all.filter((s) => s.timeline.some((t) => t.manual) || s.berth !== undefined || scenarioUsesAnchors(s));
    const expected = new Set(needs.map((s) => scenarioCode(s.id)));
    expect(expected.size).toBeGreaterThan(0);
    const sec = section(lines, '4.9');
    expect(sec, '缺第 4.9 節').not.toBe('');
    // 小節標題「#### E14、E17、E17b 離泊」:標題裡的情境代號
    const headed = new Set(sec.split('\n').filter((l) => /^#### /.test(l)).flatMap((l) => [...l.matchAll(/\b([A-Z]\d+[a-z]?)\b/g)].map((m) => m[1] ?? '')));
    expect([...expected].filter((c) => !headed.has(c)).sort(), '第 4.9 節漏列').toEqual([]);
    expect([...headed].filter((c) => !expected.has(c)).sort(), '第 4.9 節多列(情境已沒有要帶領者按的東西)').toEqual([]);
    // 每個 manual 項目的名稱(畫面上顯示的字)以「…」一字不差出現在該情境的小節裡
    const sub = (code: string): string => {
      const ls = sec.split('\n');
      const i = ls.findIndex((l) => /^#### /.test(l) && new RegExp(`\\b${code}\\b`).test(l));
      if (i < 0) return '';
      const j = ls.findIndex((l, k) => k > i && /^#{2,4} /.test(l));
      return ls.slice(i, j < 0 ? undefined : j).join('\n');
    };
    const missing: string[] = [];
    for (const s of all) for (const t of s.timeline.filter((x) => x.manual)) if (!sub(scenarioCode(s.id)).includes(`「${t.name}」`)) missing.push(`${s.id}:「${t.name}」`);
    expect(missing, '第 4.9 節的小節沒有寫出這些項目名稱(要和畫面一字不差)').toEqual([]);
    // 有泊位的情境寫到纜繩鈕、用得到錨的情境寫到錨(小節本身或指回上面的「錨」做法)
    for (const s of needs) {
      const t = sub(scenarioCode(s.id));
      if (s.berth !== undefined) expect(/【(全部)?(帶纜|解纜)】|纜/.test(t), `${s.id} 的小節沒寫纜繩`).toBe(true);
      if (scenarioUsesAnchors(s)) expect(t.includes('錨'), `${s.id} 的小節沒寫錨`).toBe(true);
    }
  });

  it('第 4.9 節與第 2.3、4.4、11 章不再說「簡化教官模式帶不完 / 按不到」', () => {
    for (const bad of ['帶不完', '按不到', '只能帶前半段', '疊字']) expect(manual.includes(bad), `手冊仍有「${bad}」`).toBe(false);
  });

  it('第 10.1 節解釋畫面上沒有翻成中文的代碼(簡報角色、階段)', () => {
    const codes = new Set<string>();
    for (const s of scenarios()) {
      for (const r of s.briefingDoc.roles) {
        if (ROLE_LABEL[r.role] === undefined) codes.add(r.role);
        if (r.playedBy && PLAYED_BY_LABEL[r.playedBy] === undefined) codes.add(r.playedBy);
      }
    }
    // 階段:頂列徽章「階段 <代碼>」直接顯示情境檔的字(lib/strip-badges.ts)
    const dir = path.join(root, 'data/scenarios');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.yaml')))
      for (const m of readFileSync(path.join(dir, f), 'utf8').matchAll(/\bphase: ([A-Za-z]+)/g)) codes.add(m[1] ?? '');
    expect(codes.size).toBeGreaterThan(5);
    const sec = section(lines, '10.1');
    expect(sec, '缺第 10.1 節').not.toBe('');
    const explained = new Set([...sec.matchAll(/^\| ([A-Za-z]+) \|/gm)].map((m) => m[1] ?? ''));
    expect([...codes].filter((c) => !explained.has(c)).sort(), '第 10.1 節缺代碼').toEqual([]);
  });

  it('起動空氣:船舶資料沒有上限的船,手冊寫明是假設值', () => {
    const sec = section(lines, '5.1');
    for (const ship of ['FSB1', 'FSB2']) {
      const p = JSON.parse(readFileSync(path.join(root, 'data/ships', ship, 'particulars.json'), 'utf8')) as { engine?: { maxConsecutiveStarts?: number | null } };
      const max = p.engine?.maxConsecutiveStarts;
      const label = ship === 'FSB1' ? 'No.1' : 'No.2';
      const line = sec.split('\n').find((l) => l.includes('上限') && l.includes(label)) ?? '';
      expect(line, `第 5.1 節沒有寫 ${label} 的上限`).not.toBe('');
      const part = line.slice(line.indexOf(label)).split(/[;。]/)[0] ?? '';
      if (max === null || max === undefined) expect(part, `${label} 沒有交船文件數字,要寫「假設值」`).toContain('假設值');
      else expect(part, `${label} 的上限要與 particulars.json 相同`).toContain(`${max} 次`);
    }
    expect(section(lines, '11.1'), '第 11.1 節要列起動空氣的假設值(上限、門檻、補氣)').toMatch(/起動空氣[^\n]*門檻[^\n]*補氣/);
  });

  it('凍結次數、結束鈕位置、磁碟用量的說法與程式 / 量測一致', () => {
    // 講評的「凍結 n 次」只算帶領者按的凍結(第四十四輪):簡化模式載入後自動送的凍結帶 reason 'scenarioLoad',
    // 核心 MetricsCollector 不計數。載入凍結不再帶這個 reason(或核心改回每次都計數)時,第 4.4 節「按過一次寫凍結 1 次」就錯了,這裡會失敗。
    const app = srcOf('instructor-app.ts');
    expect(app, '簡化模式載入後的凍結帶 scenarioLoad(手冊第 4.4 節「按過一次寫凍結 1 次」的前提)').toMatch(
      /pageMode === 'simple'\)\s*\{[^}]*freezeCommand\(SCENARIO_LOAD_FREEZE_REASON\)/,
    );
    const metrics = readFileSync(path.join(root, 'src/SimCore/Assessment/MetricsCollector.cs'), 'utf8');
    expect(metrics, '核心不把載入凍結算進凍結次數').toMatch(/ScenarioLoadFreezeReason\s*=\s*"scenarioLoad"/);
    expect(srcOf('lib/auto-freeze.ts')).toMatch(/SCENARIO_LOAD_FREEZE_REASON\s*=\s*'scenarioLoad'/);
    expect(section(lines, '4.4'), '第 4.4 節要說明按過一次才是「凍結 1 次」').toContain('按過一次寫「凍結 1 次」');
    expect(section(lines, '4.4'), '第 4.4 節不能再說載入的凍結算在內').not.toMatch(/也算在內/);
    expect(section(lines, '4.4'), '第 4.4 節要說明擱淺 / 碰撞自動凍結').toMatch(/擱淺[^\n]*自動凍結/);
    // 「結束練習」在左下角、凍結鈕旁邊(位置由 tests/e2e/specs/02-instructor.spec.ts「主機起動空氣」案量測)
    for (const n of ['1.', '4.5']) {
      const endLines = section(lines, n).split('\n').filter((l) => /按[^。]*【結束練習】/.test(l) && /[左右]下角/.test(l));
      expect(endLines.length, `第 ${n} 節要寫【結束練習】在哪裡`).toBeGreaterThan(0);
      expect(endLines.filter((l) => !l.includes('左下角')), `第 ${n} 節【結束練習】的位置`).toEqual([]);
    }
    // 磁碟:E01 量測(Linux,第四十二輪審查後修正)執行中約 350 MB/h、凍結或結束後約 60 MB/h;20 GB 是建議值
    const ch6 = section(lines, '6.');
    for (const s of ['20 GB(建議值', '350 MB', '60 MB']) expect(ch6, `第 6 章:${s}`).toContain(s);
  });

  it('需求追溯表第 4 節(未實作/未製作)不再列船上帶領者手冊', () => {
    const t = readFileSync(path.join(root, 'docs/驗收/需求追溯表.md'), 'utf8').split(/\r?\n/);
    const s4 = section(t, '4.');
    const pending = s4.split('\n').find((l) => l.startsWith('多駕駛台')) ?? '';
    expect(pending, '找不到第 4 節的未製作清單').not.toBe('');
    // 手冊已製作;只剩 Windows 實機確認可以列在這裡
    expect(pending).not.toMatch(/船上帶領者手冊(?!的 Windows 實機確認)/);
  });

  it('判斷函式本身(負面案例)', () => {
    expect(bracketTexts('按【開始練習】再按【結束練習】')).toEqual(['開始練習', '結束練習']);
    expect(bracketTexts('【 】與【】')).toEqual([' ', '']);
    expect(bracketProblem(' ')).toBe('只有空白');
    expect(bracketProblem('')).toBe('只有空白');
    expect(bracketProblem(' 凍結')).toBe('前後有空白');
    expect(bracketProblem('凍結')).toBeNull();
    // 完整字面:「已凍結」「凍結 1 次」裡的凍結不算按鈕【凍結】;引號、標籤、空白、$ 為界算
    expect(hasLiteral("<span>已凍結</span>", '凍結')).toBe(false);
    expect(hasLiteral("`凍結${n}`", '凍結')).toBe(true);
    expect(hasLiteral("frozen ? '恢復' : '凍結'", '凍結')).toBe(true);
    expect(hasLiteral("'再按一次結束'", '再按一次確認結束')).toBe(false);
    expect(hasLiteral('<button>匯出 JSON</button>', '匯出 JSON')).toBe(true);
    expect(hasLiteral('<button>匯出 JSONL</button>', '匯出 JSON')).toBe(false);
    expect(tableColumnCounts(['| a | b | c | d |', '|---|---|---|---|'])[0]?.cols).toBe(4);
    expect(tableColumnCounts(['| a | b |', '|---|---|'])[0]?.cols).toBe(2);
    expect(cellWidth('一二三四五六七八九十')).toBe(10);
    expect(cellWidth('abcd')).toBe(2);
    expect(longSentences(['- 短句。另一句。', `- ${'長'.repeat(61)}。`, '| 表格不算 |'], 60).map((s) => s.line)).toEqual([2]);
    expect(longSentences([`內部訓練聲明:${'長'.repeat(70)}`], 60, SENTENCE_EXEMPT)).toEqual([]);
    expect(section(['## 4. A', 'x', '### 4.9 B', 'y', '## 5. C'], '4.9')).toBe('### 4.9 B\ny');
    expect(section(['## 4. A', 'x', '### 4.9 B', 'y', '## 5. C'], '4.')).toBe('## 4. A\nx\n### 4.9 B\ny');
    expect(scenarioCode('E17b_typhoon_seakeeping')).toBe('E17b');
    expect(stripLineComments('// 【只在註解】\nconst a = "http://x"; // tail')).toBe('const a = "http://x"; // tail');
  });
});
