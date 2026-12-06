// 第三十二輪(E08):航向方塊的磁羅經航向(docs/design/web-layout.md 第 2.5 節、sensors-alerts.md 第 2.3 節)。
//  - 最後一列是「設定 029」(左)與「MAG 030」(右),COG 不在航向方塊(數值在船速方塊;航向帶上的圓圈標記保留);
//  - MAG 的三種狀態:有值(三位數)、沒有 sensors / 沒有這個欄位(舊存檔)→「MAG ---」、電羅經無效(航向帶的位置改顯示磁羅經);
//  - 兩個航向差多少都不變色、不提示(判讀是學員的工作);
//  - conning 條把 state.sensors.magneticHeading 傳進航向方塊;「設定」在頁面沒給值時依 state.autopilot(完整教官站、重播)。
// 版面本身(方塊外框、大字字級、航向帶高度不變;不被裁切)由端對端測試以真實 Chromium 量測(01-bridge.spec.ts)。
// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import type { CSSResult, CSSResultGroup } from 'lit';
import { defaultState, parseState } from '../src/lib/state-parser.js';
import { getShipConfig } from '../src/lib/ship-config.js';
import type { OwnShipState } from '../src/types/state.js';

type El = HTMLElement & { updateComplete: Promise<unknown> };

async function mount(tag: string, props: Record<string, unknown> = {}): Promise<El> {
  const el = document.createElement(tag) as El;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}
const text = (el: Element | ShadowRoot | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeAll(async () => {
  await import('../src/components/conning-bar.js');
});

describe('航向方塊的最後一列:「設定」與磁羅經「MAG」', () => {
  it('有磁羅經值:三位數「MAG 030」在右,「設定 029」在左;沒有 COG 字樣(航向帶上的 COG 圓圈仍在)', async () => {
    const el = await mount('brm-heading', { heading: 29.2, setHeading: 29, cog: 27.5, magHeading: 30.4 });
    const sub = el.shadowRoot!.querySelector('.sub')!;
    const items = Array.from(sub.children).map((c) => text(c));
    expect(items).toEqual(['設定 029', 'MAG 030']);
    expect(text(el.shadowRoot)).not.toMatch(/COG/);
    expect(el.shadowRoot!.querySelector('.tape svg circle.cogmark')).not.toBeNull();
    const mag = sub.querySelector('.mag')!;
    expect(mag.getAttribute('title')).toContain('磁羅經');
    expect(mag.getAttribute('aria-label')).toBe('磁羅經航向 030');
    // 359.6 → 000(與大字相同的三位數規則)
    const wrap = await mount('brm-heading', { heading: 0, magHeading: 359.6 });
    expect(text(wrap.shadowRoot!.querySelector('.sub .mag'))).toBe('MAG 000');
  });

  it('沒有磁羅經值(沒有 sensors、舊存檔):「MAG ---」;沒有設定航向:「設定 ---」', async () => {
    const el = await mount('brm-heading', { heading: 29.2 });
    expect(Array.from(el.shadowRoot!.querySelector('.sub')!.children).map((c) => text(c))).toEqual(['設定 ---', 'MAG ---']);
    expect(el.shadowRoot!.querySelector('.sub .mag')!.getAttribute('aria-label')).toBe('磁羅經航向 ---');
  });

  it('兩個航向相差很大時不變色、不提示(沒有警示類別、文字只有讀數)', async () => {
    const el = await mount('brm-heading', { heading: 10, setHeading: 10, magHeading: 55 });
    const mag = el.shadowRoot!.querySelector('.sub .mag')!;
    expect(mag.className).toBe('mag');
    expect(mag.querySelector('*')).toBeNull();
    expect(text(mag)).toBe('MAG 055');
    expect(el.shadowRoot!.querySelector('.sub .warning, .sub .alarm, .sub .caution')).toBeNull();
    // 與兩者一致時完全相同的標記
    const same = await mount('brm-heading', { heading: 10, setHeading: 10, magHeading: 10 });
    // 兩邊用同一個取代式:innerHTML 含 Lit 的隨機標記(<!--?lit$九位數字$-->),數字裡剛好有 055 時,只取代一邊會讓比對失敗(約每 150 次一次;第三十九輪驗收時遇到)
    const mask = (html: string) => html.replace(/055|010/g, 'X');
    expect(mask(same.shadowRoot!.querySelector('.sub')!.innerHTML)).toBe(mask(el.shadowRoot!.querySelector('.sub')!.innerHTML));
  });

  it('電羅經無效:大字仍是最後有效值(劃掉 + 「無效」),航向帶的位置改顯示磁羅經(「MAG 030°」+「磁羅經」,字級大於最後一列),不畫航向帶', async () => {
    const el = await mount('brm-heading', { heading: 29.2, setHeading: 29, cog: 27.5, magHeading: 30.4, invalid: true });
    const r = el.shadowRoot!;
    expect(r.querySelector('.hdg .value.big')!.classList.contains('stale')).toBe(true);
    expect(text(r.querySelector('.tile-title'))).toContain('無效');
    const tape = r.querySelector('.tape')!;
    expect(tape.classList.contains('mag')).toBe(true);
    expect(tape.querySelector('svg')).toBeNull();
    const box = tape.querySelector('.mag-tape')!;
    expect(text(box.querySelector('.mag-value'))).toBe('030°');
    expect(Array.from(box.querySelector('.mag-key')!.children).map((c) => text(c))).toEqual(['MAG', '磁羅經']);
    expect(box.getAttribute('aria-label')).toBe('磁羅經航向 030°(電羅經無效)');
    // 最後一列不變
    expect(Array.from(r.querySelector('.sub')!.children).map((c) => text(c))).toEqual(['設定 029', 'MAG 030']);
    // 無效但沒有磁羅經值:「---」(沒有度數符號)
    const none = await mount('brm-heading', { heading: 29.2, invalid: true });
    expect(text(none.shadowRoot!.querySelector('.mag-tape .mag-value'))).toBe('---');
    // 有效時沒有磁羅經的大讀數
    const valid = await mount('brm-heading', { heading: 29.2, magHeading: 30.4 });
    expect(valid.shadowRoot!.querySelector('.mag-tape')).toBeNull();
    expect(valid.shadowRoot!.querySelector('.tape')!.classList.contains('mag')).toBe(false);
  });

  it('樣式:航向帶的位置換成磁羅經時是同一個方框(.tape 的 flex 與最小高度不變),讀數以方框大小決定字級、大於最後一列;沒有藏內容的宣告', () => {
    const ctor = customElements.get('brm-heading') as unknown as { styles: CSSResultGroup };
    const flat = (g: CSSResultGroup): string => (Array.isArray(g) ? g.map((x) => flat(x as CSSResultGroup)).join('\n') : (g as CSSResult).cssText);
    const css = flat(ctor.styles).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    expect(css).toMatch(/\.tape\.mag \{ container-type: size; \}/);
    // 讀數字級:下限 16 px、上限 26 px(最後一列 11 至 12 px);以方框寬(cqi)與高(cqb)設上限,方框最矮 24 px 時也放得下
    expect(css).toMatch(/\.mag-value \{ font-size: clamp\(16px, min\(15cqi, 90cqb\), 26px\); \}/);
    const magRules = css.match(/\.mag[-\w .]*\{[^}]*\}/g) ?? [];
    expect(magRules.length).toBeGreaterThan(0);
    for (const r of magRules) expect(r).not.toMatch(/display: none|visibility: hidden|overflow|text-overflow|height: 0|font-size: 0/);
  });
});

describe('conning 條:磁羅經與設定航向', () => {
  const cfg = getShipConfig('FSB1');
  const heading = async (state: OwnShipState, props: Record<string, unknown> = {}) => {
    const bar = await mount('brm-conning-bar', { state, config: cfg, issues: [], ...props });
    const h = bar.shadowRoot!.querySelector('brm-heading') as El & { magHeading?: number; setHeading?: number };
    await h.updateComplete;
    return { bar, h, sub: Array.from(h.shadowRoot!.querySelector('.sub')!.children).map((c) => text(c)) };
  };
  const base = (): OwnShipState => ({ ...defaultState('FSB1'), heading: 29.2, cog: 27.6 });

  it('把 state.sensors.magneticHeading 傳進航向方塊;沒有 sensors 時「MAG ---」', async () => {
    const withSen = await heading({ ...base(), sensors: { headingValid: true, positionValid: true, depthValid: true, stwValid: true, magneticHeading: 30.0026 } });
    expect(withSen.h.magHeading).toBeCloseTo(30.0026, 6);
    expect(withSen.sub[1]).toBe('MAG 030');
    const none = await heading(base());
    expect(none.h.magHeading).toBeUndefined();
    expect(none.sub[1]).toBe('MAG ---');
  });

  it('COG 只在船速方塊(數值),不在航向方塊的文字', async () => {
    const { bar, h } = await heading({ ...base(), sensors: { headingValid: true, positionValid: true, depthValid: true, stwValid: true, magneticHeading: 30 } });
    expect(text(h.shadowRoot)).not.toContain('COG');
    const speed = bar.shadowRoot!.querySelector('brm-speed') as El;
    await speed.updateComplete;
    expect(text(speed.shadowRoot)).toMatch(/COG/);
  });

  it('電羅經無效(sensors.headingValid = false):航向方塊收到 invalid,航向帶的位置是磁羅經', async () => {
    const { h } = await heading({ ...base(), sensors: { headingValid: false, positionValid: true, depthValid: true, stwValid: true, magneticHeading: 31.2 } });
    expect(text(h.shadowRoot!.querySelector('.mag-tape .mag-value'))).toBe('031°');
  });

  it('「設定」:頁面沒給值時依 state.autopilot(接上 → 核心的設定航向;未接上 / 沒有 autopilot → ---);null = 未接上;數字 = 頁面的值', async () => {
    const on = { enabled: true, setHeading: 29, rotLimit_degPerMin: 15, available: true };
    expect((await heading({ ...base(), autopilot: on })).sub[0]).toBe('設定 029');
    expect((await heading({ ...base(), autopilot: { ...on, enabled: false } })).sub[0]).toBe('設定 ---');
    expect((await heading(base())).sub[0]).toBe('設定 ---');
    expect((await heading({ ...base(), autopilot: on }, { setHeading: null })).sub[0]).toBe('設定 ---');
    expect((await heading({ ...base(), autopilot: on }, { setHeading: 35 })).sub[0]).toBe('設定 035');
    expect((await heading(base(), { setHeading: 274.6 })).sub[0]).toBe('設定 275');
  });
});

describe('狀態解析:磁羅經指示缺欄位時省略(不補 0)', () => {
  it('sensors 沒有 magneticHeading:欄位省略並回報問題,航向方塊顯示「MAG ---」而不是「MAG 000」', async () => {
    const raw = { ...defaultState('FSB1'), heading: 29.2, sensors: { headingValid: true, positionValid: true, depthValid: true, stwValid: true } };
    const res = parseState(raw)!;
    expect(res.state.sensors).toBeDefined();
    expect('magneticHeading' in res.state.sensors!).toBe(false);
    expect(res.issues).toContain('sensors.magneticHeading');
    const bar = await mount('brm-conning-bar', { state: res.state, config: getShipConfig('FSB1'), issues: [] });
    const h = bar.shadowRoot!.querySelector('brm-heading') as El;
    await h.updateComplete;
    expect(text(h.shadowRoot!.querySelector('.sub .mag'))).toBe('MAG ---');
    // 有值時照常(正規化到 0–360)
    const ok = parseState({ ...raw, sensors: { ...raw.sensors, magneticHeading: 390.5 } })!;
    expect(ok.state.sensors!.magneticHeading).toBeCloseTo(30.5, 6);
  });
});
