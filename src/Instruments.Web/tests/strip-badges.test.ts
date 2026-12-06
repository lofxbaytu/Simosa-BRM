// 第三十九輪:簡化教官模式執行中頂列右側的狀態徽章(lib/strip-badges.ts)—— 組成與順序、故障合併、放不下時收成「+N」與 title、
// 「擱淺」「警報未確認 N」永遠直接顯示;另以 happy-dom 掛上教官站簡化模式的執行階段,確認徽章的 data-strip-badge 與頂列的結構。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { OwnShipState } from '../src/types/state.js';
import type { AlertItem } from '../src/types/alerts.js';
import { STRIP_BADGE_ORDER, fitStripBadges, packsInRows, stripBadgeItems, stripBadges, stripBadgesMinWidth, stripMoreBadge, type StripStatus } from '../src/lib/strip-badges.js';
import { faultCatalogue } from '../src/lib/instructor-command.js';

const NONE: StripStatus = { aground: false, unacknowledged: 0, bnwasStage: 0, frozen: false, phase: undefined, faults: [] };
const ALL: StripStatus = { aground: true, unacknowledged: 12, bnwasStage: 3, frozen: true, phase: 'emergency', faults: ['mainEngine', 'gyroFailure', 'steeringGear', 'blackout', 'radarFailure'] };
const LABELS: Record<string, string> = Object.fromEntries(faultCatalogue().faults.map((f) => [f.name, f.label]));
const label = (id: string) => LABELS[id] ?? id;
/** 測試用的寬度:每個字 10 px + 12 px(內距與邊框) */
const W = (t: string) => [...t].length * 10 + 12;

describe('stripBadges:組成與順序', () => {
  it('沒有任何狀態時沒有徽章', () => {
    expect(stripBadges(NONE, label)).toEqual([]);
  });

  it('依重要性:擱淺 → 警報未確認 → BNWAS → 已凍結 → 階段 → 故障;擱淺與警報未確認固定顯示', () => {
    const b = stripBadges(ALL, label);
    expect(b.map((x) => x.key)).toEqual(['aground', 'alerts', 'bnwas', 'frozen', 'phase', 'faults']);
    expect(b.map((x) => x.key)).toEqual([...STRIP_BADGE_ORDER]);
    expect(b.filter((x) => x.pinned).map((x) => x.key)).toEqual(['aground', 'alerts']);
    expect(b.map((x) => x.text)).toEqual(['擱淺', '警報未確認 12', 'BNWAS 3', '已凍結', '階段 emergency', '故障 5']);
    // 顏色沿用原本頂列的類別:擱淺 / 警報 / 故障 alarm、已凍結 caution、階段 warning、BNWAS 第 2 階段起 alarm
    expect(b.map((x) => x.tone)).toEqual(['alarm', 'alarm', 'alarm', 'caution', 'warning', 'alarm']);
    expect(stripBadges({ ...NONE, bnwasStage: 1 }, label)[0]).toMatchObject({ key: 'bnwas', text: 'BNWAS 1', tone: 'caution' });
  });

  it('階段 normal 不顯示;BNWAS 0 不顯示', () => {
    expect(stripBadges({ ...NONE, phase: 'normal', bnwasStage: 0 }, label)).toEqual([]);
    expect(stripBadges({ ...NONE, phase: 'degraded' }, label).map((x) => x.text)).toEqual(['階段 degraded']);
  });

  it('故障:多個合成一個「故障 N」,title 逐項列出中文名稱與 id;只有一個時顯示名稱、短字「故障 1」', () => {
    const many = stripBadges({ ...NONE, faults: ['mainEngine', 'gyroFailure', 'notInCatalogue'] }, label);
    expect(many).toHaveLength(1);
    expect(many[0]!.text).toBe('故障 3');
    expect(many[0]!.shortText).toBeUndefined();
    expect(many[0]!.detail).toEqual(['故障 3 項:', `  ${LABELS['mainEngine']}(mainEngine)`, `  ${LABELS['gyroFailure']}(gyroFailure)`, '  notInCatalogue']);
    const one = stripBadges({ ...NONE, faults: ['gyroFailure'] }, label);
    expect(one[0]).toMatchObject({ text: `故障:${LABELS['gyroFailure']}`, shortText: '故障 1', detail: [`故障 1 項:${LABELS['gyroFailure']}(gyroFailure)`] });
    // 目錄沒有的故障:用 id
    expect(stripBadges({ ...NONE, faults: ['zzUnknown'] }, label)[0]).toMatchObject({ text: '故障:zzUnknown', detail: ['故障 1 項:zzUnknown'] });
    // 重複或空字串的 id 不重複計算
    expect(stripBadges({ ...NONE, faults: ['gyroFailure', 'gyroFailure', ' '] }, label)[0]!.text).toBe(`故障:${LABELS['gyroFailure']}`);
  });
});

describe('packsInRows:flex-wrap 的排法', () => {
  it('依序排,放不下就換行,超過行數放不下;單項比寬度寬放不下', () => {
    expect(packsInRows([], 0)).toBe(true);
    expect(packsInRows([50, 50], 104, 1, 4)).toBe(true);
    expect(packsInRows([50, 50], 103, 1, 4)).toBe(false);
    expect(packsInRows([50, 50, 50], 103, 2, 4)).toBe(false);
    expect(packsInRows([50, 50, 50], 104, 2, 4)).toBe(true);
    expect(packsInRows([120], 100, 2, 4)).toBe(false);
  });
});

describe('fitStripBadges:放不下的收成「+N」', () => {
  const all = stripBadges(ALL, label);

  it('寬度夠時全部直接顯示,沒有「+N」', () => {
    const fit = fitStripBadges(all, W, 10_000);
    expect(fit.shown.map((s) => s.badge.key)).toEqual([...STRIP_BADGE_ORDER]);
    expect(fit.more).toBeNull();
    expect(fit.collapsed).toEqual([]);
    expect(fit.overflow).toBe(false);
  });

  it('由最不重要的開始收:故障 → 階段 → 已凍結 → BNWAS;擱淺與警報未確認永遠直接顯示', () => {
    const keys = (avail: number) => fitStripBadges(all, W, avail).shown.map((s) => s.badge.key);
    // 兩小行,每行 avail 寬;逐步縮小
    const seen: string[][] = [];
    for (let a = 400; a >= 100; a -= 5) {
      const fit = fitStripBadges(all, W, a);
      expect(fit.shown.map((s) => s.badge.key).slice(0, 2), `寬 ${a}`).toEqual(['aground', 'alerts']);
      // 收起來的永遠是最後面的幾項(依重要性)
      const n = fit.collapsed.length;
      expect(fit.collapsed.map((b) => b.key), `寬 ${a}`).toEqual(STRIP_BADGE_ORDER.slice(STRIP_BADGE_ORDER.length - n));
      if (!fit.overflow) expect(fit.shown.length + fit.collapsed.length).toBe(all.length);
      seen.push(keys(a));
    }
    expect(seen[0]).toEqual([...STRIP_BADGE_ORDER]);
    expect(seen[seen.length - 1]).toEqual(['aground', 'alerts']);
  });

  it('「+N」的文字是收起來的徽章數,title 逐項列出(故障列出每一個),顏色取收起來的最高者', () => {
    // 寬 150:擱淺 32 + 警報未確認 12 92 一行、BNWAS 3 82 + 「+3」32 一行
    expect(fitStripBadges(all, W, 150).collapsed.map((b) => b.key)).toEqual(['frozen', 'phase', 'faults']);
    const fit = fitStripBadges(all, W, 100);
    expect(fit.collapsed.map((b) => b.key)).toEqual(['bnwas', 'frozen', 'phase', 'faults']);
    expect(fit.more?.text).toBe('+4');
    const lines = fit.more!.title.split('\n');
    expect(lines).toContain('BNWAS 第 3 階段');
    expect(lines).toContain('已凍結(模擬暫停)');
    expect(lines).toContain('情境階段 emergency');
    expect(lines).toContain('故障 5 項:');
    for (const f of ALL.faults) expect(fit.more!.title).toContain(`(${f})`);
    expect(fit.more!.tone).toBe('alarm');
    expect(stripMoreBadge([stripBadges({ ...NONE, frozen: true }, label)[0]!])).toMatchObject({ text: '+1', tone: 'caution' });
    expect(stripMoreBadge([])).toBeNull();
  });

  it('只有一個故障:放得下時顯示名稱,放不下時改用「故障 1」(名稱在 title),再放不下才收', () => {
    const one = stripBadges({ ...NONE, frozen: true, faults: ['steeringGear'] }, label);
    const longText = `故障:${LABELS['steeringGear']}`;
    // 已凍結 42;名稱 W(longText);短字「故障 1」52;「+1」32
    const longW = W(longText);
    expect(longW).toBeGreaterThan(W('故障 1'));
    expect(fitStripBadges(one, W, 400).shown.map((s) => s.text)).toEqual(['已凍結', longText]);
    expect(fitStripBadges(one, W, longW).shown.map((s) => s.text)).toEqual(['已凍結', longText]);
    const shortFit = fitStripBadges(one, W, longW - 1);
    expect(shortFit.shown.map((s) => s.text)).toEqual(['已凍結', '故障 1']);
    expect(shortFit.more).toBeNull();
    expect(fitStripBadges(one, W, 52).shown.map((s) => s.text)).toEqual(['已凍結', '故障 1']);
    const collapsed = fitStripBadges(one, W, 51);
    expect(collapsed.shown.map((s) => s.text)).toEqual(['已凍結']);
    expect(collapsed.collapsed.map((b) => b.key)).toEqual(['faults']);
    expect(collapsed.more?.title).toContain('steeringGear');
  });

  it('「+N」排在最後放不下兩小行時往前移(擱淺 +4 / 警報未確認 12)', () => {
    // 擱淺 32、警報未確認 12 92、+4 32:排在最後時三行;排在第二項時兩行(32 + 4 + 32 = 68 ≤ 105、92 ≤ 105)
    const fit = fitStripBadges(all, W, 105);
    expect(fit.overflow).toBe(false);
    expect(fit.moreIndex).toBe(1);
    expect(stripBadgeItems(fit).map((i) => i.text)).toEqual(['擱淺', '+4', '警報未確認 12']);
    expect(stripBadgeItems(fit).map((i) => (i.more ? 'more' : i.badge.key))).toEqual(['aground', 'more', 'alerts']);
  });

  it('連固定的徽章加「+N」都放不下:固定的仍全部直接顯示(不丟資訊),overflow = true;stripBadgesMinWidth 是剛好放得下的寬度', () => {
    const fit = fitStripBadges(all, W, 60);
    expect(fit.overflow).toBe(true);
    expect(fit.shown.map((s) => s.badge.key)).toEqual(['aground', 'alerts']);
    expect(fit.more?.text).toBe('+4');
    const min = stripBadgesMinWidth(all, W);
    expect(fitStripBadges(all, W, min).overflow).toBe(false);
    expect(fitStripBadges(all, W, min - 1).overflow).toBe(true);
    // 擱淺 32 + 「+4」32 一行(68)、警報未確認 12 92 一行
    expect(min).toBe(92);
    expect(stripBadgesMinWidth([], W)).toBe(0);
  });
});

describe('教官站簡化模式執行中的頂列(happy-dom)', () => {
  type El = HTMLElement & { updateComplete: Promise<unknown> };
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });
  const alertItem = (id: string): AlertItem => ({ id, number: 1, priority: 'alarm', category: 'B', source: 'gyro', state: 'activeUnacknowledged', text: id, raisedAt_s: 1, escalated: false, count: 1, audible: true, station: 'bridge' });

  it('數值區與徽章區分開;每個徽章帶 data-strip-badge,依重要性排列;數值區沒有狀態項', async () => {
    history.replaceState(null, '', '/instructor.html?demo=1&mode=simple');
    const app = document.createElement('brm-instructor-app') as El;
    document.body.appendChild(app);
    await app.updateComplete;
    const inner = app as unknown as { stopSource(): void; shipState: OwnShipState; hasReceived: boolean; simplePhase: string };
    inner.stopSource();
    inner.simplePhase = 'running';
    inner.shipState = {
      ...inner.shipState,
      flags: { aground: true, frozen: true },
      faults: ['mainEngine', 'gyroFailure'],
      alerts: [alertItem('gyroFailure'), alertItem('mainEngine')],
      bnwas: { mode: 'on', active: true, stage: 2, dormant_s: 540, remaining_s: 0 },
      scenario: { id: 'E09_blackout', phase: 'emergency' },
    };
    inner.hasReceived = true;
    await app.updateComplete;
    const strip = app.shadowRoot!.querySelector('.stage.running .strip')!;
    const vals = strip.querySelector('.vals')!;
    expect([...vals.querySelectorAll(':scope > span > .l')].map((e) => e.textContent)).toEqual(['模擬時間', 'HDG', 'ROT', 'STW / SOG', '舵', '車鐘', 'UKC']);
    // 原本接在數值後面的狀態項都不在數值區(凍結時模擬時間仍標 caution)
    expect(vals.textContent).not.toMatch(/已凍結|擱淺|故障|階段|警報未確認|BNWAS/);
    expect(vals.querySelector(':scope > span:first-child .v')!.classList.contains('caution')).toBe(true);
    const badges = [...strip.querySelectorAll<HTMLElement>('[data-strip-badges] [data-strip-badge]')];
    // happy-dom 沒有排版(寬度未知):不收,全部直接顯示
    expect(badges.map((b) => b.dataset['stripBadge'])).toEqual(['aground', 'alerts', 'bnwas', 'frozen', 'phase', 'faults']);
    expect(badges.map((b) => b.textContent!.trim())).toEqual(['擱淺', '警報未確認 2', 'BNWAS 2', '已凍結', '階段 emergency', '故障 2']);
    expect(badges[5]!.title).toContain('(mainEngine)');
    expect(badges[5]!.title).toContain('(gyroFailure)');
    expect(badges.map((b) => [...b.classList].filter((c) => c !== 'sbadge'))).toEqual([['alarm'], ['alarm'], ['alarm'], ['caution'], ['warning'], ['alarm']]);
  });
});
