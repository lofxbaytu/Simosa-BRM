// 狀態色的對比(第四十一輪;docs/design/web-layout.md「狀態色的用法」、docs/design/testing.md)。
// 純計算:讀 src/styles/theme.css 的三種主題色票,以 WCAG 2.x 相對亮度算對比,不開瀏覽器。
//  - 墨色(--ob-<狀態>-ink)對每一種一般底色與原始碼中同一種狀態色調出來的淡底 ≥ 4.5:1
//  - 底上字色(--ob-<狀態>-text)對自己的原色 ≥ 4.5:1
//  - 原色不變;墨色色相與原色相差 ≤ 15°;警告 / 注意 / 警報墨色與 --ob-text 彼此分得出來
//  - 黃昏 / 夜:原色已過門檻的,墨色等於原色;夜間的墨色不比門檻需要的亮太多
// 另以原始碼掃描擋住「狀態原色當字色」與新的寫死顏色(白名單列出原因)。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const THEME_CSS = readFileSync(path.join(SRC, 'styles/theme.css'), 'utf8');

type RGB = [number, number, number];
const THEMES = ['day', 'dusk', 'night'] as const;
type Theme = (typeof THEMES)[number];
const FAMILIES = ['alarm', 'warning', 'caution', 'ok'] as const;
const GENERAL_BGS = ['--ob-bg-app', '--ob-bg-container', '--ob-bg-surface', '--ob-bg-surface-raised', '--ob-bg-input', '--ob-plot-bg'];

/** 每個主題區塊的自訂屬性(day 是 `:root, :root[data-theme='day']`) */
function themeVars(theme: Theme): Map<string, string> {
  const re = theme === 'day' ? /:root,\s*:root\[data-theme='day'\]\s*\{([^}]*)\}/ : new RegExp(`:root\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`);
  const m = re.exec(THEME_CSS);
  if (!m) throw new Error(`theme.css 找不到 ${theme} 區塊`);
  const out = new Map<string, string>();
  for (const d of m[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(d[1]!, d[2]!.trim());
  return out;
}
const VARS = Object.fromEntries(THEMES.map((t) => [t, themeVars(t)])) as Record<Theme, Map<string, string>>;

function hex(s: string): RGB {
  const m = /^#([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new Error(`不是 #rrggbb:${s}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function color(theme: Theme, name: string): RGB {
  const v = VARS[theme].get(name);
  if (!v) throw new Error(`${theme} 沒有 ${name}`);
  return hex(v);
}
const lin = (v: number): number => {
  const x = v / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const lum = (c: RGB): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
function contrast(a: RGB, b: RGB): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
/** sRGB 混色(color-mix(in srgb, a p%, b)) */
const mix = (a: RGB, p: number, b: RGB): RGB => [a[0] * p + b[0] * (1 - p), a[1] * p + b[1] * (1 - p), a[2] * p + b[2] * (1 - p)];
function hue(c: RGB): number {
  const [r, g, b] = c.map((v) => v / 255) as RGB;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueDiff = (a: RGB, b: RGB): number => {
  const d = Math.abs(hue(a) - hue(b)) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * 色覺差異模擬(Machado、Oliveira、Fernandes 2009,嚴重度 1.0;線性 sRGB 上的 3×3 矩陣)與 CIE76 色差(D65)。
 * 第四十一輪審查 F2:日間警報墨色 #be2424 與警告墨色 #9f4f09 在第二型色覺下 ΔE76 只有 5.6、亮度對比 1.04,幾乎分不出來。
 * 下限 23:1a00a74 日間把原色(#d62828 / #e0850c)當字色時,第二型色覺下的值是 23.3(不比修改前差)。
 * 只對警報 / 警告這一對設下限;其他狀態兩兩之間在模擬下的數值列在 docs/design/web-layout.md 第 7 節(要靠文字與圖示分辨)。
 */
const CVD: Record<string, number[][]> = {
  第二型: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  第一型: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
};
const CVD_MIN_DE = 23;
const simulate = (c: RGB, m: number[][]): RGB => {
  const l = c.map(lin) as RGB;
  return m.map((row) => Math.min(1, Math.max(0, row[0]! * l[0] + row[1]! * l[1] + row[2]! * l[2]))) as RGB;
};
/** 線性 sRGB(0–1)→ CIE Lab(D65) */
function labOf(l: RGB): RGB {
  const x = (0.4124 * l[0] + 0.3576 * l[1] + 0.1805 * l[2]) / 0.95047;
  const y = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  const z = (0.0193 * l[0] + 0.1192 * l[1] + 0.9505 * l[2]) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: RGB, b: RGB): number => {
  const [p, q] = [labOf(a), labOf(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

// ------------------------------------------------------------------ 原始碼掃描
function sourceFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|css)$/.test(f) && !/\.d\.ts$/.test(f)) out.push(p);
  }
  return out;
}
const FILES = sourceFiles().map((p) => ({ rel: path.relative(SRC, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));

/** 原始碼中狀態原色調出來的淡底:color-mix(in srgb, var(--ob-<狀態>) p%, var(--ob-bg-…) | transparent),p ≤ 30%。
 *  p 較大的只出現在閃爍的一格(BNWAS 第 3 階段 45%),不是常駐的底,不在此列。 */
interface Tint {
  file: string;
  family: string;
  p: number;
  bg: string;
}
const TINTS: Tint[] = FILES.flatMap((f) =>
  [...f.text.matchAll(/color-mix\(in srgb,\s*var\(--ob-(alarm|warning|caution|ok)\)\s*(\d+)%,\s*(var\((--ob-bg-[\w-]+)\)|transparent)\s*\)/g)]
    .map((m) => ({ file: f.rel, family: m[1]!, p: Number(m[2]) / 100, bg: m[4] ?? 'transparent' }))
    .filter((t) => t.p <= 0.3),
);
const tintKey = (t: Tint): string => `${t.file} ${t.family} ${Math.round(t.p * 100)}% ${t.bg}`;
/**
 * 每一個淡底都要歸類:上面有墨色字的(INK:墨色對這個淡底也要 ≥ 4.5:1),或上面只有一般字色 / 標記的(NO_INK:寫明原因)。
 * 透明的淡底(transparent)疊在面板的 --ob-bg-surface 上(端對端的 tools/contrast-audit.spec.ts 量的是實際合成的底)。
 */
const TINT_INK = new Set([
  'components/alert-panel.ts alarm 18% --ob-bg-surface', // 未確認警報列:狀態字(未確認)
  'components/alert-panel.ts warning 16% --ob-bg-surface', // 未確認警告列:狀態字、「已轉機控室」標籤
  'components/instructor/sensor-truth-panel.ts alarm 18% transparent', // 感測器真值表故障列的誤差欄
  'components/instructor/event-stream.ts alarm 12% transparent', // 事件流的警報列
  'components/vhf-panel.ts alarm 14% transparent', // VHF 紀錄的遇險列
]);
/** 上面只有一般字色的淡底:why 寫原因,texts 是淡底上實際有的字色(每一種對淡底都要 ≥ 4.5:1;第四十一輪審查 F5 ——
 *  BNWAS 的倒數 / 次數 / 標題原本是 --ob-text-secondary,夜間警報階段只有 3.68:1,改成 --ob-text)。
 *  opacity 是字另外的不透明度(車鐘倒俥鈕的轉速小字 0.8)。 */
const TINT_NO_INK: Record<string, { why: string; texts: Array<{ v: string; opacity?: number }> }> = {
  'components/telegraph-control.ts warning 12% --ob-bg-surface-raised': { why: '車鐘倒俥鈕的底;字是一般字色(轉速小字 0.8 不透明)', texts: [{ v: '--ob-text' }, { v: '--ob-text', opacity: 0.8 }] },
  'components/instructor/alert-monitor.ts caution 20% --ob-bg-surface': { why: '教官站 BNWAS 注意階段的底;階段、倒數與次數是一般字色', texts: [{ v: '--ob-text' }] },
  'components/instructor/alert-monitor.ts alarm 28% --ob-bg-surface': { why: '教官站 BNWAS 警報階段的底;階段、倒數與次數是一般字色', texts: [{ v: '--ob-text' }] },
  'components/bnwas-indicator.ts caution 22% --ob-bg-surface': { why: 'BNWAS 第 1 階段方塊的底;標題、模式、階段、倒數是一般字色,進度條是墨色標記(3:1)', texts: [{ v: '--ob-text' }] },
};
const tintBgs = (t: Tint): string[] => [t.bg === 'transparent' ? '--ob-bg-surface' : t.bg];
const INK_TINTS = TINTS.filter((t) => TINT_INK.has(tintKey(t)));

/** 警告 / 注意 / 警報墨色與 --ob-text 兩兩比較,分不出來的組合(override:以某個顏色代替某個變數,用來問「墨色若等於原色」) */
function indistinct(theme: Theme, override: Record<string, RGB> = {}): string[] {
  const names = ['--ob-warning-ink', '--ob-caution-ink', '--ob-alarm-ink', '--ob-text'];
  const get = (n: string): RGB => override[n] ?? color(theme, n);
  const bad: string[] = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = get(names[i]!);
      const b = get(names[j]!);
      const h = hueDiff(a, b);
      const c = contrast(a, b);
      if (!(h >= 15 || (c >= 1.3 && h >= 10))) bad.push(`${names[i]} / ${names[j]}:色相差 ${h.toFixed(1)}°、對比 ${c.toFixed(2)}`);
    }
  return bad;
}

describe('狀態色:theme.css 的三組變數', () => {
  it('原色沒有改(第四十一輪只新增墨色與底上字色;--ob-alarm-text 沿用)', () => {
    const expected: Record<Theme, Record<string, string>> = {
      day: { '--ob-alarm': '#d62828', '--ob-warning': '#e0850c', '--ob-caution': '#d4b106', '--ob-ok': '#2e7d32', '--ob-alarm-text': '#ffffff' },
      dusk: { '--ob-alarm': '#ff4d4d', '--ob-warning': '#f59e0b', '--ob-caution': '#e8cc2f', '--ob-ok': '#4cc26a', '--ob-alarm-text': '#140000' },
      night: { '--ob-alarm': '#e03c3c', '--ob-warning': '#c47f12', '--ob-caution': '#b8a21f', '--ob-ok': '#3a9a56', '--ob-alarm-text': '#0b0000' },
    };
    for (const t of THEMES) for (const [k, v] of Object.entries(expected[t])) expect(VARS[t].get(k)?.toLowerCase(), `${t} ${k}`).toBe(v);
  });

  it('原始碼中的每一個狀態色淡底都已歸類(上面有沒有墨色字);清單上的都還在原始碼裡', () => {
    const keys = TINTS.map(tintKey);
    expect(keys.filter((k) => !TINT_INK.has(k) && !(k in TINT_NO_INK))).toEqual([]);
    expect([...TINT_INK, ...Object.keys(TINT_NO_INK)].filter((k) => !keys.includes(k))).toEqual([]);
  });

  it('上面只有一般字色的淡底:淡底上的每一種字色對淡底 ≥ 4.5:1(三種主題;字色寫在 TINT_NO_INK 的 texts)', () => {
    const low: string[] = [];
    for (const theme of THEMES)
      for (const t of TINTS.filter((x) => tintKey(x) in TINT_NO_INK))
        for (const b of tintBgs(t)) {
          const bg = mix(color(theme, `--ob-${t.family}`), t.p, color(theme, b));
          for (const x of TINT_NO_INK[tintKey(t)]!.texts) {
            const r = contrast(mix(color(theme, x.v), x.opacity ?? 1, bg), bg);
            if (r < 4.5) low.push(`${theme} ${tintKey(t)} ${x.v}${x.opacity ? ` ×${x.opacity}` : ''} ${r.toFixed(2)}`);
          }
        }
    expect(low).toEqual([]);
  });

  it('上面只有一般字色的淡底:元件裡淡底那一條規則之後,淡底上的次要字色(--ob-text-secondary / -muted)都已改成 --ob-text', () => {
    // BNWAS 兩個元件:淡底的階段類別底下,原本是次要字色的元素要有 --ob-text 的覆寫(拿掉覆寫就會回到 3.4–4.4:1)
    const need: Array<{ file: string; selectors: string[] }> = [
      { file: 'components/instructor/alert-monitor.ts', selectors: ['.bnwas.level-caution .cd', '.bnwas.level-alarm .cd'] },
      { file: 'components/bnwas-indicator.ts', selectors: ['.level-caution .title', '.level-caution .mode', '.level-caution .countdown'] },
    ];
    const missing: string[] = [];
    for (const n of need) {
      const text = FILES.find((f) => f.rel === n.file)!.text;
      for (const sel of n.selectors) {
        const ok = [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((m) => m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').split(',').some((p) => p.trim() === sel) && /(?:^|[\s;])color\s*:\s*var\(--ob-text\)/.test(m[2]!));
        if (!ok) missing.push(`${n.file} ${sel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  for (const theme of THEMES) {
    for (const f of FAMILIES) {
      it(`${theme} ${f}:墨色對一般底色與淡底 ≥ 4.5:1`, () => {
        const ink = color(theme, `--ob-${f}-ink`);
        const low: string[] = [];
        for (const b of GENERAL_BGS) {
          const r = contrast(ink, color(theme, b));
          if (r < 4.5) low.push(`${b} ${r.toFixed(2)}`);
        }
        for (const t of INK_TINTS.filter((x) => x.family === f)) {
          for (const b of tintBgs(t)) {
            const r = contrast(ink, mix(color(theme, `--ob-${f}`), t.p, color(theme, b)));
            if (r < 4.5) low.push(`${t.file} ${Math.round(t.p * 100)}% 於 ${b} ${r.toFixed(2)}`);
          }
        }
        expect(low).toEqual([]);
      });

      it(`${theme} ${f}:底上字色對原色 ≥ 4.5:1`, () => {
        expect(contrast(color(theme, `--ob-${f}-text`), color(theme, `--ob-${f}`))).toBeGreaterThanOrEqual(4.5);
      });

      it(`${theme} ${f}:墨色色相與原色相差 ≤ 15°`, () => {
        expect(hueDiff(color(theme, `--ob-${f}-ink`), color(theme, `--ob-${f}`))).toBeLessThanOrEqual(15);
      });
    }

    it(`${theme}:警告 / 注意 / 警報墨色與 --ob-text 彼此分得出來(色相差 ≥ 15°,或對比 ≥ 1.3:1 且色相差 ≥ 10°)`, () => {
      expect(indistinct(theme)).toEqual([]);
    });

    it(`${theme}:警報墨色與警告墨色在第二型 / 第一型色覺模擬下分得出來(ΔE76 ≥ ${CVD_MIN_DE})`, () => {
      const low: string[] = [];
      for (const [name, m] of Object.entries(CVD)) {
        const d = deltaE(simulate(color(theme, '--ob-alarm-ink'), m), simulate(color(theme, '--ob-warning-ink'), m));
        if (d < CVD_MIN_DE) low.push(`${name} ΔE76 ${d.toFixed(1)}`);
      }
      expect(low).toEqual([]);
    });
  }

  for (const theme of ['dusk', 'night'] as const) {
    it(`${theme}:原色對一般底色與淡底都已 ≥ 4.5:1 的,墨色等於原色(外觀不變);例外只有「墨色等於原色時分不出警告與注意」,且只差一階`, () => {
      for (const f of FAMILIES) {
        const base = color(theme, `--ob-${f}`);
        const passes =
          GENERAL_BGS.every((b) => contrast(base, color(theme, b)) >= 4.5) &&
          INK_TINTS.filter((t) => t.family === f).every((t) => tintBgs(t).every((b) => contrast(base, mix(base, t.p, color(theme, b))) >= 4.5));
        if (!passes) continue;
        const ink = color(theme, `--ob-${f}-ink`);
        if (indistinct(theme, { [`--ob-${f}-ink`]: base }).length === 0) expect(ink, `${theme} ${f}`).toEqual(base);
        else for (let i = 0; i < 3; i++) expect(Math.abs(ink[i]! - base[i]!), `${theme} ${f} 第 ${i} 分量`).toBeLessThanOrEqual(1);
      }
    });
  }

  it('警報與正常的原色對一般底色 ≥ 3:1(粗色條、圓點、填色徽章的輪廓沿用原色;警告 / 注意在日間不到 3:1,這些地方改用墨色)', () => {
    const low: string[] = [];
    for (const t of THEMES)
      for (const f of ['alarm', 'ok'])
        for (const b of GENERAL_BGS) {
          const r = contrast(color(t, `--ob-${f}`), color(t, b));
          if (r < 3) low.push(`${t} ${f} 於 ${b} ${r.toFixed(2)}`);
        }
    expect(low).toEqual([]);
  });

  it('night:跟原色不同的墨色只提亮到門檻附近(最不利的底上 < 5.0:1,夜間不刺眼)', () => {
    for (const f of FAMILIES) {
      if (VARS.night.get(`--ob-${f}-ink`) === VARS.night.get(`--ob-${f}`)) continue;
      const ink = color('night', `--ob-${f}-ink`);
      const worst = Math.min(
        ...GENERAL_BGS.map((b) => contrast(ink, color('night', b))),
        ...INK_TINTS.filter((t) => t.family === f).flatMap((t) => tintBgs(t).map((b) => contrast(ink, mix(color('night', `--ob-${f}`), t.p, color('night', b))))),
      );
      expect(worst, f).toBeLessThan(5.0);
    }
  });
});

describe('狀態色:原始碼掃描', () => {
  const nonTheme = FILES.filter((f) => f.rel !== 'styles/theme.css');

  it('狀態原色(--ob-alarm / -warning / -caution / -ok)不當字色;字用 -ink(一般底上)或 -text(原色底上)', () => {
    const hits: string[] = [];
    for (const f of nonTheme)
      f.text.split('\n').forEach((line, i) => {
        // 直接用原色,或包在 color-mix() 等函式裡(第四十一輪審查 F3 的突變 M8:color-mix 包住原色就繞過了只認 var( 開頭的寫法)
        if (/(^|[^\w-])color\s*:[^;]*var\(--ob-(alarm|warning|caution|ok)\s*[,)]/.test(line)) hits.push(`${f.rel}:${i + 1} ${line.trim()}`);
      });
    expect(hits).toEqual([]);
  });

  it('警告 / 注意的原色當框線或外框時,同一條規則的底色也是同一個原色(填色的輪廓);一般底色上的細框線用墨色', () => {
    const hits: string[] = [];
    for (const f of nonTheme)
      for (const m of f.text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const body = m[2]!;
        for (const d of body.matchAll(/(?:^|[\s;])((?:border[a-z-]*|outline[a-z-]*|stroke)\s*:[^;]*var\(--ob-(warning|caution)\))/g)) {
          if (!new RegExp(`background(?:-color)?\\s*:\\s*var\\(--ob-${d[2]}\\)`).test(body)) hits.push(`${f.rel} ${m[1]!.trim()} { ${d[1]!.trim()} }`);
        }
      }
    expect(hits).toEqual([]);
  });

  /** 每一條 CSS 規則(選擇器以逗號分開的各段、宣告本體);Lit 的 css`` 與 .css 檔都適用(不處理 @media 等巢狀區塊的外層) */
  const rules = (text: string): Array<{ sels: string[]; body: string }> =>
    [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sels: m[1]!.split(',').map((x) => x.replace(/\/\*[\s\S]*?\*\//g, '').trim()).filter(Boolean), body: m[2]! }));

  it('原色當底色的規則:同一條規則裡的字色是同一種狀態的底上字色(-text);填色之內的子元素不用墨色(第四十一輪審查 F3)', () => {
    // 墨色是給一般底色用的,放在原色的底上會掉到 1.7–2.1:1(突變 M4 / M6)。只看規則本身寫出來的字色與框線色;
    // 沒有寫字色、沿用上層字色的規則(例如色條、圓點)不在此列。
    const hits: string[] = [];
    for (const f of nonTheme) {
      const rs = rules(f.text);
      const fills: Array<{ sel: string; fam: string }> = [];
      for (const r of rs) {
        const bg = /(?:^|[\s;])background(?:-color)?\s*:\s*var\(--ob-(alarm|warning|caution|ok)\)/.exec(r.body);
        if (!bg) continue;
        for (const sel of r.sels) fills.push({ sel, fam: bg[1]! });
        const c = /(?:^|[\s;])color\s*:\s*([^;]+)/.exec(r.body);
        if (c && c[1]!.trim() !== `var(--ob-${bg[1]}-text)`) hits.push(`${f.rel} ${r.sels.join(', ')} { color: ${c[1]!.trim()} }(底色 --ob-${bg[1]})`);
      }
      for (const r of rs)
        for (const sel of r.sels) {
          const parent = fills.find((x) => sel.startsWith(`${x.sel} `));
          if (parent && /var\(--ob-(alarm|warning|caution|ok)-ink\)/.test(r.body)) hits.push(`${f.rel} ${sel}(在 ${parent.sel} 的 --ob-${parent.fam} 底上用了墨色)`);
        }
    }
    expect(hits).toEqual([]);
  });

  it('凍結後停用的「凍結」鈕(注意色底,同時是狀態指示)不套停用鈕的半透明:樣式要有 .frozen:disabled { opacity: 1 }(第四十一輪審查 F1)', () => {
    // shared.ts 的 button:disabled { opacity: 0.45 } 會讓字與底一起變淡(2.4–2.8:1)。凡是 class 帶 frozen、又以 ?disabled 停用的鈕,
    // 所在元件的樣式(或它引用的 instructorStyles)要有 .frozen:disabled 的 opacity: 1
    const shared = FILES.find((f) => f.rel === 'components/instructor/instructor-shared.ts')!.text;
    const hasOverride = (text: string): boolean => rules(text).some((r) => r.sels.some((x) => /\.frozen:disabled$/.test(x)) && /(?:^|[\s;])opacity\s*:\s*1\s*(;|$)/.test(r.body));
    const users: string[] = [];
    const missing: string[] = [];
    for (const f of nonTheme)
      for (const m of f.text.matchAll(/<button\b[^>]*>/g)) {
        const cls = /\sclass=("[^"]*"|\$\{[^}]*\})/.exec(m[0]);
        if (!cls || !/\bfrozen\b/.test(cls[1]!.replace(/this\.frozen/g, '')) || !/\?disabled=/.test(m[0])) continue;
        users.push(f.rel);
        if (!hasOverride(f.text) && !(/\binstructorStyles\b/.test(f.text) && hasOverride(shared))) missing.push(`${f.rel} ${m[0]}`);
      }
    expect(users.sort(), '有這種鈕的元件(新增時一併確認)').toEqual(['components/instructor-controls.ts', 'components/instructor/run-control-panel.ts']);
    expect(missing).toEqual([]);
  });

  /**
   * 樣式宣告中寫死的顏色(hex / rgb())只允許下列幾處(snippet 與宣告逐字相同,到顏色值為止);新的顏色請用 theme.css 的變數(三種主題才會一致)。
   * canvas 繪圖的色票(ECDIS、雷達)是 JS 物件而不是樣式宣告,不在此掃描範圍(第四十一輪只列出,見 web-layout.md)。
   */
  const ALLOWED: Array<{ file: string; snippet: string; why: string }> = [
    { file: 'components/vhf-panel.ts', snippet: 'border-color: color-mix(in srgb, var(--ob-warning) 65%, #000', why: '警告色填色鈕自己的外框:原色加深,三種主題都比填色深一階' },
    { file: 'report/report-app.ts', snippet: 'color: #333', why: '列印頁首 / 頁尾(@page,白紙)' },
    { file: 'report/report-app.ts', snippet: 'color: #555', why: '列印頁首 / 頁尾(@page,白紙)' },
    { file: 'report/report.css', snippet: 'background: #fff4e5', why: '列印版低分列的底(白紙)' },
    { file: 'report/report.css', snippet: 'background: #fff', why: '@media print 白紙(後面接 !important)' },
    { file: 'report/report.css', snippet: 'color: #000', why: '@media print 黑字' },
    { file: 'report/report.css', snippet: 'background: rgba(176, 0, 32, 0.08)', why: '講評報告「證書效期」編輯表已逾期列的淡底(主題底色上,字是警報墨色)' },
  ];
  it('寫死的顏色只在白名單內', () => {
    const hits: string[] = [];
    // 陰影(box-shadow 的 rgba(0, 0, 0, …))是中性色,不在此列
    const decl = /(?:^|[\s;{])((?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke)\s*:\s*[^;`}]*?(?:#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)))/g;
    for (const f of nonTheme) {
      for (const m of f.text.matchAll(decl)) {
        const s = m[1]!.replace(/\s+/g, ' ');
        if (!ALLOWED.some((a) => a.file === f.rel && s === a.snippet)) hits.push(`${f.rel}:${s}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('列印版(白紙)的自訂顏色只在 report.css 的 --rp-* 定義;其他元件不自訂顏色變數', () => {
    const hits: string[] = [];
    for (const f of nonTheme)
      for (const m of f.text.matchAll(/(--[a-z][\w-]*)\s*:\s*(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\))/g)) {
        if (!(f.rel === 'report/report.css' && m[1]!.startsWith('--rp-'))) hits.push(`${f.rel}:${m[0]}`);
      }
    expect(hits).toEqual([]);
  });
});
