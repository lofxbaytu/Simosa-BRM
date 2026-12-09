// 簡化教官模式的帶領者控制(第四十三輪;船上帶領者手冊第 4.9 節):
//  A 時間表 compact 的「帶領者要按的項目」(只列 manual 項目、狀態、【觸發】送的指令與完整模式相同);
//  B 精簡纜繩面板(纜名、帶纜的繫船柱、全部帶纜 / 解纜的略過、被擋的鈕、核心拒絕);
//  C 錨面板出現規則(38 個情境檔逐一)。
// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SimCommand } from '../src/types/command.js';
import type { SimEvent } from '../src/types/event.js';
import type { AnchorState, BerthState } from '../src/types/external.js';
import { COMMAND_EVENT } from '../src/components/shared.js';
import { parseScenario } from '../src/lib/scenario.js';
import type { BerthGeometry } from '../src/lib/external-forces.js';
import type { TimelinePanel } from '../src/components/instructor/timeline-panel.js';
import { compactBollard, mooringBulkPlan, mooringLineLabel, type MooringPanel } from '../src/components/instructor/mooring-panel.js';
import { scenarioUsesAnchors, simpleAnchorPanelVisible, simpleMooringPanelVisible } from '../src/lib/simple-controls.js';

type Updatable = HTMLElement & { updateComplete: Promise<unknown> };

async function mount<T extends HTMLElement>(tag: string, props: Record<string, unknown> = {}, attrs: Record<string, string> = {}): Promise<T & Updatable> {
  const el = document.createElement(tag) as T & Updatable;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const all = <T extends Element>(el: HTMLElement, sel: string) => Array.from(el.shadowRoot!.querySelectorAll<T>(sel));
const one = <T extends Element>(el: HTMLElement, sel: string) => {
  const f = el.shadowRoot!.querySelector<T>(sel);
  if (!f) throw new Error(`找不到 ${sel}`);
  return f;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const scenarioDir = path.resolve(here, '../../../data/scenarios');
const scenarios = readdirSync(scenarioDir)
  .filter((f) => f.endsWith('.yaml'))
  .sort()
  .map((f) => parseScenario(readFileSync(path.join(scenarioDir, f), 'utf-8'), `data/scenarios/${f}`));
const byId = (id: string) => {
  const s = scenarios.find((x) => x.id === id);
  if (!s) throw new Error(`沒有情境 ${id}`);
  return s;
};

function ev(kind: string, t: number, extra: Partial<SimEvent> = {}): SimEvent {
  return { kind, tick: Math.round(t / 0.02), t, source: 'timeline', visible: false, seq: Math.round(t), ...extra };
}

let cmds: SimCommand[] = [];
const onCommand = (e: Event) => cmds.push((e as CustomEvent<SimCommand>).detail);

beforeAll(async () => {
  await import('../src/components/instructor/timeline-panel.js');
  await import('../src/components/instructor/mooring-panel.js');
  await import('../src/components/instructor/anchor-panel.js');
});

beforeEach(() => {
  cmds = [];
  document.body.addEventListener(COMMAND_EVENT, onCommand);
});

afterEach(() => {
  document.body.removeEventListener(COMMAND_EVENT, onCommand);
  document.body.innerHTML = '';
});

describe('A 時間表 compact:帶領者要按的項目', () => {
  it('只列 manual 項目(照情境檔順序)、顯示中文名稱不顯示英文 id;沒有 manual 項目時整段不出現', async () => {
    const e20 = byId('E20_comprehensive_assessment_kaohsiung');
    const el = await mount<TimelinePanel>('brm-timeline-panel', { timeline: e20.timeline, events: [], assessment: e20.assessment, simTime: 0, compact: true });
    const rows = all<HTMLElement>(el, '.leader-item');
    const manual = e20.timeline.filter((i) => i.manual);
    expect(manual.length).toBe(8);
    expect(rows.map((r) => r.dataset['item'])).toEqual(manual.map((i) => i.id));
    expect(rows.map((r) => norm(r.querySelector('.name')!.textContent))).toEqual(manual.map((i) => i.name));
    for (const r of rows) {
      expect(norm(r.textContent)).not.toContain(r.dataset['item']!);
      expect(norm(r.querySelector('.status')!.textContent)).toBe('待手動');
      expect(r.querySelector<HTMLButtonElement>('button.trigger')!.disabled).toBe(false);
    }
    expect(norm(el.shadowRoot!.textContent)).toContain('帶領者要按的項目');
    // 非 manual 項目在 compact 時仍不列
    expect(el.shadowRoot!.querySelector('.item[data-item]')).toBeNull();
    const e01 = byId('E01_baseline');
    const none = await mount<TimelinePanel>('brm-timeline-panel', { timeline: e01.timeline, events: [], assessment: e01.assessment, simTime: 0, compact: true });
    expect(none.shadowRoot!.querySelector('.leader-items')).toBeNull();
    expect(norm(none.shadowRoot!.textContent)).not.toContain('帶領者要按的項目');
  });

  it('【觸發】送出的指令與完整模式的【觸發】逐欄相同(不加 force)', async () => {
    const e04 = byId('E04_pilot_boarding_kaohsiung');
    const compact = await mount<TimelinePanel>('brm-timeline-panel', { timeline: e04.timeline, events: [], assessment: e04.assessment, compact: true });
    one<HTMLButtonElement>(compact, '.leader-item[data-item="pilotOnBoard"] button.trigger').click();
    const full = await mount<TimelinePanel>('brm-timeline-panel', { timeline: e04.timeline, events: [], assessment: e04.assessment });
    one<HTMLButtonElement>(full, '.item[data-item="pilotOnBoard"] button.trigger').click();
    expect(cmds).toHaveLength(2);
    expect(cmds[0]).toEqual({ type: 'triggerTimeline', args: { id: 'pilotOnBoard' } });
    expect(cmds[0]).toEqual(cmds[1]);
  });

  it('狀態:已觸發(鈕停用)、核心拒絕、已停用(鈕停用);核心不支援時停用', async () => {
    const e04 = byId('E04_pilot_boarding_kaohsiung');
    const el = await mount<TimelinePanel>('brm-timeline-panel', { timeline: e04.timeline, events: [], assessment: e04.assessment, compact: true });
    el.events = [
      ev('timelineTriggered', 600, { itemId: 'pilotOnBoard', source: 'instructor' }),
      ev('timelineManual', 610, { itemId: 'leeConfirmed', source: 'instructor', data: { ok: false } }),
    ];
    await el.updateComplete;
    const pob = one<HTMLElement>(el, '.leader-item[data-item="pilotOnBoard"]');
    expect(norm(pob.querySelector('.status')!.textContent)).toBe('已觸發 1 次 @10:00');
    expect(pob.classList.contains('fired')).toBe(true);
    expect(pob.querySelector<HTMLButtonElement>('button.trigger')!.disabled).toBe(true);
    const lee = one<HTMLElement>(el, '.leader-item[data-item="leeConfirmed"]');
    expect(norm(lee.querySelector('.status')!.textContent)).toBe('核心拒絕');
    expect(lee.querySelector<HTMLButtonElement>('button.trigger')!.disabled).toBe(false);
    // 「核心拒絕」優先於其他狀態(與完整模式相同);沒有被拒的項目停用時顯示「已停用」
    el.events = [ev('timelineDisarmed', 620, { itemId: 'leeConfirmed' })];
    await el.updateComplete;
    expect(norm(one<HTMLElement>(el, '.leader-item[data-item="leeConfirmed"] .status').textContent)).toBe('已停用');
    expect(one<HTMLButtonElement>(el, '.leader-item[data-item="leeConfirmed"] button.trigger').disabled).toBe(true);
    el.events = [];
    el.unsupported = true;
    await el.updateComplete;
    expect(all<HTMLButtonElement>(el, '.leader-item button.trigger').every((b) => b.disabled)).toBe(true);
  });
});

const GEO: BerthGeometry = {
  id: 'B',
  quay: [],
  fenders: [],
  bollards: [
    { id: 'P1', x: 0, y: 0 },
    { id: 'P2', x: 10, y: 0 },
  ],
} as unknown as BerthGeometry;

function berth(lines: BerthState['lines']): BerthState {
  return { id: 'MLO-SOB-1', name: '麥寮小油品碼頭', contacts: [], lines };
}

describe('B 精簡纜繩面板', () => {
  it('每條纜一列:中文纜名 + id、狀態、張力、【帶纜】【解纜】;沒有絞纜 / 鬆纜與繫船柱選單', async () => {
    const b = berth([
      { id: 'HEAD', status: 'stowed', tension_t: 0 },
      { id: 'FWDSPRING', status: 'fast', tension_t: 12.3, mbl_t: 50, bollardId: 'P3' },
      { id: 'AFTSPRING', status: 'parted', tension_t: 0 },
      { id: 'X9', status: 'letGo', tension_t: 0 },
    ]);
    const el = await mount<MooringPanel>('brm-mooring-panel', { berth: b, geometry: GEO, lineDefs: [] }, { compact: '' });
    const rows = all<HTMLElement>(el, '.cline');
    expect(rows.map((r) => norm(r.querySelector('.id')!.textContent))).toEqual(['艏纜 HEAD', '艏倒纜 FWDSPRING', '艉倒纜 AFTSPRING', 'X9']);
    expect(norm(rows[1]!.textContent)).toContain('已繫');
    expect(norm(rows[1]!.textContent)).toContain('12.3 t');
    expect(all(el, 'select, input, .act-heave, .act-slack')).toHaveLength(0);
    // 被擋:收存的纜不能解纜、斷裂的纜都不能按
    expect(one<HTMLButtonElement>(el, '[data-line="HEAD"] .act-letGo').disabled).toBe(true);
    expect(one<HTMLButtonElement>(el, '[data-line="HEAD"] .act-makeFast').disabled).toBe(false);
    expect(one<HTMLButtonElement>(el, '[data-line="AFTSPRING"] .act-makeFast').disabled).toBe(true);
    expect(one<HTMLButtonElement>(el, '[data-line="AFTSPRING"] .act-letGo').disabled).toBe(true);
    expect(one<HTMLButtonElement>(el, '[data-line="FWDSPRING"] .act-letGo').disabled).toBe(false);
  });

  it('帶纜的繫船柱:纜目前的 → 情境預設的 → 泊位幾何第一個;都沒有時不帶 bollard', async () => {
    const lines: BerthState['lines'] = [
      { id: 'HEAD', status: 'letGo', tension_t: 0, bollardId: 'P6' },
      { id: 'FWDSPRING', status: 'stowed', tension_t: 0 },
      { id: 'STERN', status: 'stowed', tension_t: 0 },
    ];
    const defs = [{ id: 'FWDSPRING', bollard: 'P3' }];
    expect(compactBollard(lines[0]!, defs, GEO)).toBe('P6');
    expect(compactBollard(lines[1]!, defs, GEO)).toBe('P3');
    expect(compactBollard(lines[2]!, defs, GEO)).toBe('P1');
    expect(compactBollard(lines[2]!, defs, null)).toBe('');
    const el = await mount<MooringPanel>('brm-mooring-panel', { berth: berth(lines), geometry: null, lineDefs: defs }, { compact: '' });
    for (const id of ['HEAD', 'FWDSPRING', 'STERN']) one<HTMLButtonElement>(el, `[data-line="${id}"] .act-makeFast`).click();
    expect(cmds).toEqual([
      { type: 'mooring', args: { lineId: 'HEAD', action: 'makeFast', bollard: 'P6' } },
      { type: 'mooring', args: { lineId: 'FWDSPRING', action: 'makeFast', bollard: 'P3' } },
      { type: 'mooring', args: { lineId: 'STERN', action: 'makeFast' } },
    ]);
  });

  it('全部帶纜:只送未受力的纜(依順序),已繫妥的不重送,斷裂的算略過並列出;全部解纜:只送受力的纜', async () => {
    const lines: BerthState['lines'] = [
      { id: 'HEAD', status: 'stowed', tension_t: 0 },
      { id: 'FWDSPRING', status: 'fast', tension_t: 10, bollardId: 'P3' },
      { id: 'AFTSPRING', status: 'parted', tension_t: 0 },
      { id: 'STERN', status: 'letGo', tension_t: 0, bollardId: 'P1' },
      { id: 'BREAST', status: 'heaving', tension_t: 5, bollardId: 'P2' },
    ];
    expect(mooringBulkPlan(lines, 'makeFast')).toEqual({ send: [lines[0], lines[3]], skipped: [lines[2]] });
    expect(mooringBulkPlan(lines, 'letGo')).toEqual({ send: [lines[1], lines[4]], skipped: [lines[2]] });
    const el = await mount<MooringPanel>('brm-mooring-panel', { berth: berth(lines), geometry: GEO, lineDefs: [{ id: 'HEAD', bollard: 'P6' }] }, { compact: '' });
    one<HTMLButtonElement>(el, 'button.all-fast').click();
    await el.updateComplete;
    expect(cmds).toEqual([
      { type: 'mooring', args: { lineId: 'HEAD', action: 'makeFast', bollard: 'P6' } },
      { type: 'mooring', args: { lineId: 'STERN', action: 'makeFast', bollard: 'P1' } },
    ]);
    expect(norm(one(el, '.bulk-note').textContent)).toBe('帶纜 2 條,1 條略過(艉倒纜 AFTSPRING 斷裂)');
    cmds = [];
    one<HTMLButtonElement>(el, 'button.all-letgo').click();
    await el.updateComplete;
    expect(cmds).toEqual([
      { type: 'mooring', args: { lineId: 'FWDSPRING', action: 'letGo' } },
      { type: 'mooring', args: { lineId: 'BREAST', action: 'letGo' } },
    ]);
    expect(norm(one(el, '.bulk-note').textContent)).toBe('解纜 2 條,1 條略過(艉倒纜 AFTSPRING 斷裂)');
  });

  it('按鈕之後核心拒絕繫纜指令:面板顯示哪條纜與中文原因;按鈕之前的拒絕不顯示', async () => {
    const lines: BerthState['lines'] = [{ id: 'HEAD', status: 'stowed', tension_t: 0 }];
    const rej = (t: number, line: string) => ev('commandRejected', t, { source: 'instructor', data: { command: 'mooring', reason: 'bollardOutOfReach', args: { lineId: line, action: 'makeFast' } } });
    const el = await mount<MooringPanel>('brm-mooring-panel', { berth: berth(lines), geometry: GEO, lineDefs: [], events: [rej(50, 'HEAD')], simTime: 100 }, { compact: '' });
    expect(all(el, '.rejected')).toHaveLength(0);
    one<HTMLButtonElement>(el, '[data-line="HEAD"] .act-makeFast').click();
    el.events = [rej(50, 'HEAD'), ev('timelineTriggered', 100.2, { itemId: 'x' }), rej(100.4, 'HEAD')];
    el.simTime = 101;
    await el.updateComplete;
    expect(all(el, '.rejected').map((r) => norm(r.textContent))).toEqual(['艏纜 HEAD 被拒:繫船柱超出纜長']);
  });

  it('【全部帶纜】四條都被拒(E20 高雄開始時離碼頭還遠):四條的原因都列出,不只最新 3 則', async () => {
    const ids = ['HEAD', 'FWDSPRING', 'AFTSPRING', 'STERN'];
    const lines: BerthState['lines'] = ids.map((id) => ({ id, status: 'stowed', tension_t: 0 }));
    const rej = (t: number, line: string) => ev('commandRejected', t, { source: 'instructor', data: { command: 'mooring', reason: 'bollardOutOfReach', args: { lineId: line, action: 'makeFast' } } });
    const el = await mount<MooringPanel>('brm-mooring-panel', { berth: berth(lines), geometry: GEO, lineDefs: [], events: [], simTime: 100 }, { compact: '' });
    one<HTMLButtonElement>(el, 'button.all-fast').click();
    el.events = ids.map((id, i) => rej(100.1 + i * 0.02, id));
    el.simTime = 101;
    await el.updateComplete;
    expect(all(el, '.rejected').map((r) => norm(r.textContent))).toEqual([
      '艉纜 STERN 被拒:繫船柱超出纜長',
      '艉倒纜 AFTSPRING 被拒:繫船柱超出纜長',
      '艏倒纜 FWDSPRING 被拒:繫船柱超出纜長',
      '艏纜 HEAD 被拒:繫船柱超出纜長',
    ]);
  });

  it('纜名:慣用 id 加中文,其他照原 id', () => {
    expect(mooringLineLabel('STERN')).toBe('艉纜 STERN');
    expect(mooringLineLabel('stern')).toBe('艉纜 stern');
    expect(mooringLineLabel('BREAST1')).toBe('BREAST1');
  });
});

describe('C 錨與纜繩面板的出現規則', () => {
  it('38 個情境檔逐一:用得到錨的是 E09、E10、E12、E20 兩份、E21', () => {
    expect(scenarios).toHaveLength(38);
    const uses = scenarios.filter((s) => scenarioUsesAnchors(s)).map((s) => s.id);
    expect(uses).toEqual(['E09_blackout', 'E10_engine_failure_lee_shore', 'E12_anchoring_kaohsiung', 'E20_comprehensive_assessment_default', 'E20_comprehensive_assessment_kaohsiung', 'E21_cargo_heating_pressure_anping']);
    // 只是附近有錨地(anchorage 區域)、簡報提到錨泊船的情境不算
    for (const id of ['E01_baseline', 'E04_pilot_boarding_kaohsiung', 'E05_pilot_traffic', 'E07_steering_failure', 'E15_distraction_workload_kaohsiung', 'E19_fire_isps_pilotage_kaohsiung']) expect(scenarioUsesAnchors(byId(id)), id).toBe(false);
  });

  it('錨面板:核心有錨資料才出現;情境用得到錨,或錨已不在收存(學員自己下令拋錨)', () => {
    const stowed: AnchorState[] = [
      { side: 'port', status: 'stowed', length_m: 0, tension_t: 0, onBottom_m: 0 } as AnchorState,
      { side: 'starboard', status: 'stowed', length_m: 0, tension_t: 0, onBottom_m: 0 } as AnchorState,
    ];
    const out = [stowed[0]!, { ...stowed[1]!, status: 'holding' } as AnchorState];
    expect(simpleAnchorPanelVisible(byId('E12_anchoring_kaohsiung'), stowed)).toBe(true);
    expect(simpleAnchorPanelVisible(byId('E12_anchoring_kaohsiung'), [])).toBe(false);
    expect(simpleAnchorPanelVisible(byId('E12_anchoring_kaohsiung'), undefined)).toBe(false);
    expect(simpleAnchorPanelVisible(byId('E01_baseline'), stowed)).toBe(false);
    expect(simpleAnchorPanelVisible(byId('E01_baseline'), out)).toBe(true);
    expect(simpleAnchorPanelVisible(null, stowed)).toBe(false);
  });

  it('纜繩面板:核心狀態有泊位且有纜時出現', () => {
    expect(simpleMooringPanelVisible(undefined)).toBe(false);
    expect(simpleMooringPanelVisible(berth([]))).toBe(false);
    expect(simpleMooringPanelVisible(berth([{ id: 'HEAD', status: 'stowed', tension_t: 0 }]))).toBe(true);
  });
});

describe('D 精簡錨面板', () => {
  const anchor = (side: 'port' | 'starboard', status: AnchorState['status'], extra: Partial<AnchorState> = {}) =>
    ({ side, status, length_m: status === 'stowed' ? 0 : 55, tension_t: 0, onBottom_m: status === 'stowed' ? 0 : 20, ...extra }) as AnchorState;

  it('四鈕【拋錨】【鬆鏈】【剎車】【起錨】,沒有目標節數欄;收存時只有拋錨可按', async () => {
    const el = await mount<HTMLElement>('brm-anchor-panel', { anchors: [anchor('port', 'stowed'), anchor('starboard', 'holding')] }, { compact: '' });
    const btns = (side: string) => all<HTMLButtonElement>(el, `.anchor[data-side="${side}"] .actions button`);
    expect(btns('port').map((b) => norm(b.textContent))).toEqual(['拋錨', '鬆鏈', '剎車', '起錨']);
    expect(all(el, 'input.target-sh')).toHaveLength(0);
    expect(btns('port').map((b) => b.disabled)).toEqual([false, true, true, true]);
    // 已著底(抓住):不能再拋,可以鬆鏈、剎車、起錨(E12 走錨時鬆鏈)
    expect(btns('starboard').map((b) => b.disabled)).toEqual([true, false, false, false]);
  });

  it('按鈕送出的指令:拋錨、鬆鏈不帶目標(送到鏈端,由帶領者按剎車停住)', async () => {
    const el = await mount<HTMLElement>('brm-anchor-panel', { anchors: [anchor('port', 'stowed'), anchor('starboard', 'holding')] }, { compact: '' });
    one<HTMLButtonElement>(el, '.anchor[data-side="port"] .act-letGo').click();
    one<HTMLButtonElement>(el, '.anchor[data-side="starboard"] .act-veer').click();
    one<HTMLButtonElement>(el, '.anchor[data-side="starboard"] .act-brake').click();
    expect(cmds).toEqual([
      { type: 'anchor', args: { side: 'port', action: 'letGo' } },
      { type: 'anchor', args: { side: 'starboard', action: 'veer' } },
      { type: 'anchor', args: { side: 'starboard', action: 'brake' } },
    ]);
  });
});
