// 公司程序參數集(data/parameters/*.yaml;schema:src/Contracts/parameter-set.schema.json;情境引擎設計第 2 節)在網頁端的唯讀查詢(第三十五輪)。
// 建置時以 import.meta.glob 把參數集 YAML 以文字匯入(與 lib/scenario.ts 匯入情境相同;船上離線可用),執行時以 yaml 套件解析,
// 提供「鍵 → 數值」的查詢與該份參數集的 id / 版次。只處理數值參數:鍵不存在、值不是數值、檔案解析失敗 → 查不到(undefined / null),不丟例外。
// 目前只用來解析航線走廊半寬(route.xtdLimit_m、waypoints[].xtdLimit_m 的 ${params:…} 引用;plot-overlay 的 overlayRoute);
// 其餘參數引用(速限、UKC、CPA 門檻…)網頁端仍不解析(docs/design/ecdis-lite.md 第 9 節)。
// 用哪一份:情境 assessment.parameterSet(相對專案根目錄或 data/scenarios/),沒寫時用 data/parameters/company-procedures.yaml
// —— 與核心 ScenarioLoader.TryAutoLoadParameterSet 相同的規則;核心以 --parameters 指定別的參數集時網頁看不到,
// 版次不同時由教官站「參數集不一致」徽章提示(instructor-app.ts parameterSetWarning)。參數檔改了之後要重建網頁。

import { parse as parseYaml } from 'yaml';

/** 情境沒寫 assessment.parameterSet 時的參數集(與核心 ScenarioLoader.DefaultParameterSetPath 相同)。 */
export const DEFAULT_PARAMETER_SET_PATH = 'data/parameters/company-procedures.yaml';

/** 一份參數集的數值部分。 */
export interface ParameterSetValues {
  id: string;
  version: string;
  /** 相對專案根目錄的路徑,例如 data/parameters/company-procedures.yaml */
  path: string;
  /** 數值參數(鍵 → value);非數值的參數不收 */
  numbers: ReadonlyMap<string, number>;
}

/** 參數鍵 → 數值;查不到回傳 undefined。 */
export type ParamLookup = (key: string) => number | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 由檔案路徑或 glob 鍵取出檔名,組成相對於專案根目錄的 data/parameters/<檔名>。 */
export function parameterSetPathFromKey(key: string): string {
  const file = key.replace(/\\/g, '/').split('/').pop() ?? key;
  return `data/parameters/${file}`;
}

/**
 * 解析一份參數集 YAML 文字(不丟例外):YAML 解析失敗、不是物件、沒有 parameters 物件 → null;
 * parameters 中 value 為有限數值者收入 numbers,其餘略過。
 */
export function parseParameterSet(yamlText: string, path = ''): ParameterSetValues | null {
  let raw: unknown;
  try {
    raw = parseYaml(yamlText);
  } catch {
    return null;
  }
  if (!isRecord(raw) || !isRecord(raw['parameters'])) return null;
  const numbers = new Map<string, number>();
  for (const [key, entry] of Object.entries(raw['parameters'])) {
    const v = isRecord(entry) ? entry['value'] : undefined;
    if (typeof v === 'number' && Number.isFinite(v)) numbers.set(key, v);
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
  return { id: str(raw['id']), version: str(raw['version']), path, numbers };
}

/** 解析多份參數集(鍵為 glob 鍵或路徑,值為 YAML 文字);結果以 data/parameters/<檔名> 為鍵,解析失敗的值為 null。 */
export function parseParameterSetMap(files: Readonly<Record<string, string>>): Map<string, ParameterSetValues | null> {
  const out = new Map<string, ParameterSetValues | null>();
  for (const [key, text] of Object.entries(files)) {
    const path = parameterSetPathFromKey(key);
    out.set(path, parseParameterSet(text, path));
  }
  return out;
}

/** 去掉 . 與 ..(POSIX 路徑);跳出根目錄回傳 null。 */
function normalizePosix(p: string): string | null {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(seg);
  }
  return out.join('/');
}

/**
 * 情境宣告的參數集路徑 → 依序要找的專案相對路徑(與核心相同的順序:專案根目錄、情境目錄 data/scenarios/);
 * 未宣告(undefined/空白)時為預設參數集;絕對路徑網頁無從得知內容,回傳空陣列。
 */
export function parameterSetCandidates(declared: string | null | undefined): string[] {
  const d = (typeof declared === 'string' ? declared.trim() : '').replace(/\\/g, '/') || DEFAULT_PARAMETER_SET_PATH;
  if (d.startsWith('/') || /^[A-Za-z]:\//.test(d)) return [];
  const out: string[] = [];
  for (const c of [normalizePosix(d), normalizePosix(`data/scenarios/${d}`)]) if (c && !out.includes(c)) out.push(c);
  return out;
}

/** 由參數集清單(parseParameterSetMap 的結果)找情境宣告的參數集;找不到或解析失敗 → null。 */
export function findParameterSet(sets: ReadonlyMap<string, ParameterSetValues | null>, declared: string | null | undefined): ParameterSetValues | null {
  for (const c of parameterSetCandidates(declared)) {
    if (sets.has(c)) return sets.get(c) ?? null;
  }
  return null;
}

/** 參數集 → 查詢函數(null → null)。 */
export function lookupOf(set: ParameterSetValues | null | undefined): ParamLookup | null {
  if (!set) return null;
  return (key) => set.numbers.get(key);
}

// ------------------------------------------------------------------ 建置時匯入

/** 建置時匯入的參數集 YAML(data/parameters/*.yaml;沒有檔案時為空物件)。 */
const PARAMETER_SET_FILES = import.meta.glob('@data/parameters/*.{yaml,yml}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

let builtinCache: Map<string, ParameterSetValues | null> | null = null;

/** 建置時匯入的全部參數集(鍵 data/parameters/<檔名>;第一次呼叫時解析,之後沿用)。 */
export function builtinParameterSets(): ReadonlyMap<string, ParameterSetValues | null> {
  if (!builtinCache) builtinCache = parseParameterSetMap(PARAMETER_SET_FILES);
  return builtinCache;
}

/** 情境宣告的參數集(assessment.parameterSet;未宣告用預設)在建置時匯入的那一份;找不到或解析失敗 → null。 */
export function builtinParameterSet(declared?: string | null): ParameterSetValues | null {
  return findParameterSet(builtinParameterSets(), declared);
}

/** 情境宣告的參數集的查詢函數(建置時匯入;找不到 → null)。 */
export function builtinLookup(declared?: string | null): ParamLookup | null {
  return lookupOf(builtinParameterSet(declared));
}

/** 情境物件(YAML 解析後、ScenarioSummary 或紀錄 header.scenario)宣告的參數集路徑(assessment.parameterSet;沒寫 → undefined)。 */
export function declaredParameterSet(scenario: unknown): string | undefined {
  if (!isRecord(scenario) || !isRecord(scenario['assessment'])) return undefined;
  const p = scenario['assessment']['parameterSet'];
  return typeof p === 'string' && p.trim() ? p.trim() : undefined;
}
