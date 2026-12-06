// 第三十九輪:簡化教官模式執行中頂列右側的狀態徽章(lib/strip-badges.ts)—— 組成與順序、故障合併、放不下時收成「+N」與 title、
// 「擱淺」「警報未確認 N」永遠直接顯示;另以 happy-dom 掛上教官站簡化模式的執行階段,確認徽章的 data-strip-badge 與頂列的結構。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { OwnShipState } from '../src/types/state.js';
import type { AlertItem } from '../src/types/alerts.js';
import { STRIP_BADGE_ORDER, fitStripBadges, packsInRows, stripBadgeItems, stripBadgeRows, stripBadges, stripBadgesMinWidth, stripMoreBadge, type StripStatus } from '../src/lib/strip-badges.js';
import { faultCatalogue } from '../src/lib/instructor-command.js';

const NONE: StripStatus = { aground: false, unacknowledged: 0, unacknowledgedHighest: null, bnwasStage: 0, frozen: false, phase: undefined, faults: [] };
const ALL: StripStatus = { aground: true, unacknowledged: 12, unacknowledgedHighest: 'alarm', bnwasStage: 3, frozen: true, phase: 'emergency', faults: ['mainEngine', 'gyroFailure', 'steeringGear', 'blackout', 'radarFailure'] };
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
    // 顏色:擱淺 / 故障 alarm、已凍結 caution、BNWAS 第 2 階段起 alarm;警報未確認跟最高的未確認等級(這裡 alarm)、階段 emergency alarm(第三十九輪之三;下一個 describe)
    expect(b.map((x) => x.tone)).toEqual(['alarm', 'alarm', 'alarm', 'caution', 'alarm', 'alarm']);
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

describe('stripBadges:顏色與頁首原本的規則相同(第三十九輪之三)', () => {
  // 頁首原本(instructor-app.ts renderHeader;完整教官站現在仍是):「警報未確認 N」最高的未確認等級是 warning / caution → 橘框(warn-badge),
  // 其他 → 紅底(alarm);「階段」emergency → alarm,其他 → warning。頂列第一版一律 alarm / warning
  const alerts = (st: Partial<StripStatus>) => stripBadges({ ...NONE, ...st }, label).find((b) => b.key === 'alerts');
  const cases: Array<[StripStatus['unacknowledgedHighest'], 'alarm' | 'warning', string]> = [
    ['emergencyAlarm', 'alarm', '警報未確認 3 筆(最高等級:緊急警報)'],
    ['alarm', 'alarm', '警報未確認 3 筆(最高等級:警報)'],
    ['warning', 'warning', '警報未確認 3 筆(最高等級:警告)'],
    ['caution', 'warning', '警報未確認 3 筆(最高等級:注意)'],
    [null, 'alarm', '警報未確認 3 筆'],
  ];
  for (const [top, tone, detail] of cases) {
    it(`警報未確認:最高等級 ${top ?? 'null'} → ${tone},title「${detail}」;文字、固定、順序不變`, () => {
      const b = alerts({ unacknowledged: 3, unacknowledgedHighest: top })!;
      expect(b).toMatchObject({ key: 'alerts', text: '警報未確認 3', tone, detail: [detail], pinned: true });
      // 與其他徽章一起時仍排第二(擱淺之後)
      expect(stripBadges({ ...ALL, unacknowledgedHighest: top }, label).map((x) => x.key)).toEqual([...STRIP_BADGE_ORDER]);
      expect(stripBadges({ ...ALL, unacknowledgedHighest: top }, label)[1]!.tone).toBe(tone);
    });
  }

  it('沒有未確認警報時沒有徽章(不論最高等級欄)', () => {
    expect(alerts({ unacknowledged: 0, unacknowledgedHighest: 'warning' })).toBeUndefined();
  });

  it('階段:emergency → alarm;其他非 normal 的階段 → warning;文字、不固定、順序不變', () => {
    expect(stripBadges({ ...NONE, phase: 'emergency' }, label)).toEqual([{ key: 'phase', text: '階段 emergency', tone: 'alarm', detail: ['情境階段 emergency'], pinned: false }]);
    for (const phase of ['degraded', 'recovery', 'Emergency', 'emergency2']) {
      expect(stripBadges({ ...NONE, phase }, label), phase).toEqual([{ key: 'phase', text: `階段 ${phase}`, tone: 'warning', detail: [`情境階段 ${phase}`], pinned: false }]);
    }
  });

  it('「+N」的顏色取收起來各項裡最高的:只收了非 emergency 的階段 → warning;收了 emergency 的階段 → alarm;只收了已凍結 → caution', () => {
    const phaseOnly = (phase: string) => stripMoreBadge(stripBadges({ ...NONE, phase }, label));
    expect(phaseOnly('degraded')).toMatchObject({ text: '+1', tone: 'warning', title: '情境階段 degraded' });
    expect(phaseOnly('emergency')).toMatchObject({ text: '+1', tone: 'alarm', title: '情境階段 emergency' });
    // 經 fitStripBadges 收起來(一小行):警報(warning 等級)+ 已凍結 + 階段,寬度只放得下「警報未確認 1」與「+N」
    const st = (phase: string): StripStatus => ({ ...NONE, unacknowledged: 1, unacknowledgedHighest: 'warning', frozen: true, phase });
    for (const [phase, tone] of [['degraded', 'warning'], ['emergency', 'alarm']] as const) {
      const fit = fitStripBadges(stripBadges(st(phase), label), W, W('警報未確認 1') + 4 + W('+2'), { rows: 1 });
      expect(fit.shown.map((s) => s.badge.key), phase).toEqual(['alerts']);
      expect(fit.shown[0]!.badge.tone, phase).toBe('warning');
      expect(fit.collapsed.map((b) => b.key), phase).toEqual(['frozen', 'phase']);
      expect(fit.more, phase).toMatchObject({ text: '+2', tone });
      const items = stripBadgeItems(fit);
      expect(items.map((i) => i.text), phase).toEqual(['警報未確認 1', '+2']);
      expect(items[0]!.title, phase).toBe('警報未確認 1 筆(最高等級:警告)');
    }
    // 只收了已凍結(caution):「+1」caution
    const frozenOnly = fitStripBadges(stripBadges({ ...NONE, unacknowledged: 1, unacknowledgedHighest: 'caution', frozen: true }, label), W, W('警報未確認 1') + 4 + W('+1'), { rows: 1 });
    expect(frozenOnly.collapsed.map((b) => b.key)).toEqual(['frozen']);
    expect(frozenOnly.more).toMatchObject({ text: '+1', tone: 'caution' });
  });

  it('「+N」收起來的項目同時有 warning 與 alarm 時是 alarm(兩種先後都試;審查 REV39c-2)', () => {
    // C2 之後 ALL 的「階段 emergency」也是 alarm,上一個 describe 的「+4」分不出 alarm 與 warning 的先後;這裡用非 emergency 的階段(warning)
    // 和 alarm 的徽章混在一起。warning 在前、alarm 在後:階段 degraded + 故障
    const warnFirst = stripBadges({ ...NONE, phase: 'degraded', faults: ['gyroFailure'] }, label);
    expect(warnFirst.map((b) => [b.key, b.tone])).toEqual([['phase', 'warning'], ['faults', 'alarm']]);
    expect(stripMoreBadge(warnFirst)).toMatchObject({ text: '+2', tone: 'alarm' });
    // alarm 在前、warning 在後:BNWAS 3 + 階段 degraded
    const alarmFirst = stripBadges({ ...NONE, bnwasStage: 3, phase: 'degraded' }, label);
    expect(alarmFirst.map((b) => [b.key, b.tone])).toEqual([['bnwas', 'alarm'], ['phase', 'warning']]);
    expect(stripMoreBadge(alarmFirst)).toMatchObject({ text: '+2', tone: 'alarm' });
    // 三種都有(caution、warning、alarm):已凍結 + 階段 degraded + 故障
    expect(stripMoreBadge(stripBadges({ ...NONE, frozen: true, phase: 'degraded', faults: ['gyroFailure', 'mainEngine'] }, label))).toMatchObject({ text: '+3', tone: 'alarm' });
    // 經 fitStripBadges 收起來:ALL 的階段換成 degraded,寬 100 收成「+4」(BNWAS 3 alarm、已凍結 caution、階段 degraded warning、故障 5 alarm)
    const fit = fitStripBadges(stripBadges({ ...ALL, phase: 'degraded' }, label), W, 100);
    expect(fit.collapsed.map((b) => [b.key, b.tone])).toEqual([['bnwas', 'alarm'], ['frozen', 'caution'], ['phase', 'warning'], ['faults', 'alarm']]);
    expect(fit.more).toMatchObject({ text: '+4', tone: 'alarm' });
  });

  it('寬度只看文字:同樣的狀態、不同的最高等級與階段,排法(直接顯示、收起來、「+N」位置)相同', () => {
    for (const a of [300, 200, 150, 120, 100, 80, 60]) {
      const shape = (top: StripStatus['unacknowledgedHighest'], phase: string) => {
        const fit = fitStripBadges(stripBadges({ ...ALL, unacknowledgedHighest: top, phase }, label), W, a);
        return { shown: fit.shown.map((s) => s.text), collapsed: fit.collapsed.map((b) => b.key), more: fit.more?.text, at: fit.moreIndex, overflow: fit.overflow, hidden: fit.moreHidden };
      };
      expect(shape('warning', 'emergency'), `寬 ${a}`).toEqual(shape('alarm', 'emergency'));
      expect(shape('caution', 'degraded'), `寬 ${a}`).toEqual(shape('emergencyAlarm', 'degraded'));
      // 階段 emergency(alarm)與同字數的其他階段(warning):排法相同,只差文字
      const em = shape('alarm', 'emergency');
      const other = shape('alarm', 'emergencx');
      expect({ ...other, shown: other.shown.map((t) => t.replace('emergencx', 'emergency')) }, `寬 ${a}`).toEqual(em);
    }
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

describe('stripBadgeRows:瀏覽器 flex-wrap 的實際排法', () => {
  it('一小行的第一項一定放進去(比寬度寬時獨佔一小行),之後放不下就換行', () => {
    expect(stripBadgeRows([], 100)).toEqual([]);
    expect(stripBadgeRows([50, 50], 104, 4)).toEqual([0, 0]);
    expect(stripBadgeRows([50, 50], 103, 4)).toEqual([0, 1]);
    // 比寬度寬的項目獨佔一小行,下一項換到下一小行
    expect(stripBadgeRows([120, 30, 30], 100, 4)).toEqual([0, 1, 1]);
    expect(stripBadgeRows([30, 120, 30], 100, 4)).toEqual([0, 1, 2]);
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
    // 寬 80:「警報未確認 12」92 比寬度寬(獨佔一小行、左邊被裁);擱淺 32 + 「+4」32 = 68 一小行 →「擱淺 +4 / 警報未確認 12」兩小行都看得到
    const fit = fitStripBadges(all, W, 80);
    expect(fit.overflow).toBe(true);
    expect(fit.shown.map((s) => s.badge.key)).toEqual(['aground', 'alerts']);
    expect(fit.more?.text).toBe('+4');
    expect(fit.moreHidden).toBe(false);
    expect(fit.moreIndex).toBe(1);
    expect(stripBadgeItems(fit).map((i) => i.text)).toEqual(['擱淺', '+4', '警報未確認 12']);
    // 寬 60:一小行只放得下一個徽章(擱淺 + 「+4」= 68 > 60)。審查 REV39-1:原本仍排成「擱淺 / +4 / 警報未確認 12」,
    // 「警報未確認 12」落在看不到的第三小行。現在固定的各佔一小行,「+4」不畫,收起來的各項接在「警報未確認 12」的 title 後面
    const narrow = fitStripBadges(all, W, 60);
    expect(narrow.overflow).toBe(true);
    expect(narrow.moreHidden).toBe(true);
    const items = stripBadgeItems(narrow);
    expect(items.map((i) => i.text)).toEqual(['擱淺', '警報未確認 12']);
    expect(stripBadgeRows(items.map((i) => W(i.text)), 60)).toEqual([0, 1]);
    expect(items[0]!.title).toBe('擱淺(UKC ≤ 0)');
    expect(items[1]!.title.split('\n').slice(0, 2)).toEqual(['警報未確認 12 筆(最高等級:警報)', '另有 4 項頂列放不下:']);
    expect(items[1]!.title).toContain(narrow.more!.title);
    const onlyAlerts = fitStripBadges(stripBadges({ ...ALL, aground: false }, label), W, 10);
    expect(onlyAlerts.overflow).toBe(true);
    expect(onlyAlerts.moreHidden).toBe(false);
    expect(stripBadgeItems(onlyAlerts).map((i) => i.text)).toEqual(['警報未確認 12', '+4']);
    const min = stripBadgesMinWidth(all, W);
    expect(fitStripBadges(all, W, min).overflow).toBe(false);
    expect(fitStripBadges(all, W, min - 1).overflow).toBe(true);
    // 擱淺 32 + 「+4」32 一行(68)、警報未確認 12 92 一行
    expect(min).toBe(92);
    expect(stripBadgesMinWidth([], W)).toBe(0);
  });
});

describe('fitStripBadges:任何寬度下「擱淺」「警報未確認 N」都落在看得到的前兩小行(審查 REV39-1)', () => {
  // 依瀏覽器 flex-wrap 的實際排法(stripBadgeRows)驗證畫面上的順序:各寬度由寬到窄掃過,固定的徽章永遠在前兩小行;
  // 「+N」能排進前兩小行時一定排進去,排不進時(moreHidden)收起來的每一項都在某個徽章的 title 裡
  const cases: Array<[string, StripStatus]> = [
    ['全部狀態', ALL],
    ['沒有擱淺', { ...ALL, aground: false }],
    ['擱淺與一個警報', { ...ALL, unacknowledged: 1 }],
    ['只有擱淺與已凍結', { ...NONE, aground: true, frozen: true }],
  ];
  const widthFns: Array<[string, (t: string) => number]> = [
    ['每字 10 px', W],
    // 較寬的字型:每字 14 px + 16 px
    ['每字 14 px', (t: string) => [...t].length * 14 + 16],
  ];
  for (const [name, st] of cases) {
    for (const [wname, width] of widthFns) {
      it(`${name}(${wname})`, () => {
        const badges = stripBadges(st, label);
        for (let a = 400; a >= 8; a--) {
          const fit = fitStripBadges(badges, width, a);
          const items = stripBadgeItems(fit);
          const rowOf = stripBadgeRows(items.map((i) => width(i.text)), a, 4);
          items.forEach((it, i) => {
            if (it.badge?.pinned) expect(rowOf[i], `寬 ${a}:${it.text} 在第 ${rowOf[i]! + 1} 小行`).toBeLessThan(2);
            if (it.more) expect(rowOf[i], `寬 ${a}:「${it.text}」在第 ${rowOf[i]! + 1} 小行`).toBeLessThan(2);
          });
          expect(items.filter((i) => i.badge?.pinned).map((i) => i.badge!.key), `寬 ${a}`).toEqual(badges.filter((b) => b.pinned).map((b) => b.key));
          // 「+N」放在任何位置都排不進前兩小行,才可以不畫
          if (fit.more && fit.moreHidden) {
            const shownW = fit.shown.map((s) => width(s.text));
            for (let at = 0; at <= shownW.length; at++) {
              const rows = stripBadgeRows([...shownW.slice(0, at), width(fit.more.text), ...shownW.slice(at)], a, 4);
              expect(Math.max(...rows), `寬 ${a}:「+N」排在第 ${at} 項時`).toBeGreaterThanOrEqual(2);
            }
          }
          // 資訊不丟:收起來的每一項都在畫面上某個徽章的 title 裡
          const titles = items.map((i) => i.title).join('\n');
          for (const b of fit.collapsed) for (const line of b.detail) expect(titles, `寬 ${a}:${b.key}`).toContain(line);
        }
      });
    }
  }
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
    // 兩筆 alarm 等級的未確認警報 → 「警報未確認 2」紅底;階段 emergency → 紅底(第三十九輪之三)
    expect(badges.map((b) => [...b.classList].filter((c) => c !== 'sbadge'))).toEqual([['alarm'], ['alarm'], ['alarm'], ['caution'], ['alarm'], ['alarm']]);
    expect(badges[1]!.title).toBe('警報未確認 2 筆(最高等級:警報)');
  });
});
