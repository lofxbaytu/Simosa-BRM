// 擱淺 / 碰撞自動凍結(第四十四輪):原因的顯示文字、狀態解析、事件文字、講評摘要、頂列徽章、操作紀錄、駕駛台時鐘方塊、載入凍結的 reason。
// @vitest-environment happy-dom
import { describe, expect, it, beforeAll } from 'vitest';
import { AUTO_FREEZE_CAUSE_LABEL, AUTO_FREEZE_CAUSE_TILE_LABEL, autoFreezeCauseLabel, autoFreezeSummaryText, autoFreezeText, autoFreezeTileLabel } from '../src/lib/auto-freeze.js';
import { defaultState, parseState } from '../src/lib/state-parser.js';
import { eventLabel } from '../src/lib/sim-event.js';
import { parseAssessmentSummary } from '../src/lib/assessment.js';
import { freezeNote } from '../src/components/instructor/debrief-summary.js';
import { stripBadges, type StripStatus } from '../src/lib/strip-badges.js';
import { OperationLogDeriver } from '../src/lib/operation-log.js';
import { freezeCommand, isValidCommand } from '../src/lib/command.js';
import type { SimEvent } from '../src/types/event.js';
import { DemoSim } from '../src/demo/demo-sim.js';

function ev(kind: string, extra: Partial<SimEvent> = {}): SimEvent {
  return { kind, tick: 0, t: 0, source: 'engine', visible: false, seq: 0, ...extra };
}

describe('原因的顯示文字', () => {
  it('三種原因各有短字;未知的原因照原字;空值為空字串', () => {
    expect(AUTO_FREEZE_CAUSE_LABEL).toEqual({ grounding: '擱淺', collision: '碰撞', quayContact: '碰觸碼頭' });
    expect(autoFreezeCauseLabel('quayContact')).toBe('碰觸碼頭');
    expect(autoFreezeCauseLabel('somethingNew')).toBe('somethingNew');
    expect(autoFreezeCauseLabel(undefined)).toBe('');
    expect(autoFreezeText('grounding')).toBe('擱淺,自動凍結');
    expect(autoFreezeText(null)).toBe('');
  });

  it('學員時鐘方塊用的兩字原因:每一種都是兩個字(1093×614 兩列 13 格只放得下兩字);未知的原因照短字', () => {
    expect(Object.keys(AUTO_FREEZE_CAUSE_TILE_LABEL).sort()).toEqual(Object.keys(AUTO_FREEZE_CAUSE_LABEL).sort());
    for (const v of Object.values(AUTO_FREEZE_CAUSE_TILE_LABEL)) expect([...v].length, v).toBe(2);
    expect(autoFreezeTileLabel('quayContact')).toBe('碰岸');
    expect(autoFreezeTileLabel('grounding')).toBe('擱淺');
    expect(autoFreezeTileLabel('somethingNew')).toBe('somethingNew');
    expect(autoFreezeTileLabel(null)).toBe('');
  });

  it('講評摘要:「自動凍結 M 次(擱淺 1、碰撞 1)」;0 次或沒有欄位時空字串', () => {
    expect(autoFreezeSummaryText(2, { grounding: 1, collision: 1 })).toBe('自動凍結 2 次(擱淺 1、碰撞 1)');
    expect(autoFreezeSummaryText(1, undefined)).toBe('自動凍結 1 次');
    expect(autoFreezeSummaryText(0, { grounding: 0 })).toBe('');
    expect(autoFreezeSummaryText(undefined, undefined)).toBe('');
  });
});

describe('狀態解析 flags.autoFreezeCause', () => {
  it('字串照收;沒有時不出現;型別錯誤記入 issues', () => {
    const base = { ...defaultState('FSB1') } as unknown as Record<string, unknown>;
    const ok = parseState({ ...base, flags: { frozen: true, aground: true, collision: false, autoFreezeCause: 'grounding' } });
    expect(ok?.state.flags?.autoFreezeCause).toBe('grounding');
    expect(ok?.issues).not.toContain('flags.autoFreezeCause');
    const none = parseState({ ...base, flags: { frozen: true, aground: false, collision: false } });
    expect(none?.state.flags?.autoFreezeCause).toBeUndefined();
    const bad = parseState({ ...base, flags: { frozen: true, autoFreezeCause: 3 } });
    expect(bad?.state.flags?.autoFreezeCause).toBeUndefined();
    expect(bad?.issues).toContain('flags.autoFreezeCause');
  });
});

describe('事件文字(事件列表、時間軸、重播)', () => {
  it('自動凍結:「自動凍結:擱淺」;載入情境的凍結:「凍結:載入情境」;其他照舊', () => {
    expect(eventLabel(ev('frozen', { message: 'autoFreeze', data: { reason: 'autoFreeze', cause: 'grounding', ukc_m: -0.2 } }))).toBe('自動凍結:擱淺');
    expect(eventLabel(ev('frozen', { message: 'autoFreeze', data: { reason: 'autoFreeze', cause: 'quayContact', berthId: 'B1' } }))).toBe('自動凍結:碰觸碼頭');
    expect(eventLabel(ev('frozen', { source: 'instructor', message: 'scenarioLoad', data: { reason: 'scenarioLoad' } }))).toBe('凍結:載入情境');
    expect(eventLabel(ev('frozen', { source: 'instructor' }))).toBe('凍結');
    expect(eventLabel(ev('frozen', { source: 'instructor', data: { reason: '討論' } }))).toBe('凍結:討論');
  });
});

describe('講評摘要的凍結次數', () => {
  it('core summary 的 autoFreezes / autoFreezeCauses 解析;舊摘要沒有欄位照舊', () => {
    const s = parseAssessmentSummary({ general: { duration_s: 300, freezes: 0, autoFreezes: 1, autoFreezeCauses: { grounding: 1 } }, assessment: {} });
    expect(s?.general).toMatchObject({ freezes: 0, autoFreezes: 1, autoFreezeCauses: { grounding: 1 } });
    const old = parseAssessmentSummary({ general: { duration_s: 300, freezes: 1 }, assessment: {} });
    expect(old?.general.autoFreezes).toBeUndefined();
    expect(old?.general.autoFreezeCauses).toBeUndefined();
  });

  it('「練習時間」列:帶領者按的凍結與自動凍結分開寫;都沒有時空白', () => {
    expect(freezeNote({ freezes: 0, autoFreezes: 1, autoFreezeCauses: { grounding: 1 } })).toBe('自動凍結 1 次(擱淺 1)');
    expect(freezeNote({ freezes: 2, autoFreezes: 1, autoFreezeCauses: { collision: 1 } })).toBe('凍結 2 次 · 自動凍結 1 次(碰撞 1)');
    expect(freezeNote({ freezes: 1 })).toBe('凍結 1 次');
    expect(freezeNote({ freezes: 0 })).toBe('');
  });
});

describe('簡化模式頂列的「已凍結」徽章', () => {
  const NONE: StripStatus = { aground: false, unacknowledged: 0, unacknowledgedHighest: null, bnwasStage: 0, frozen: false, phase: undefined, faults: [] };

  it('自動凍結:「已凍結:擱淺」,放不下時短字「已凍結」,title 寫原因與【恢復】;一般凍結照舊', () => {
    const b = stripBadges({ ...NONE, frozen: true, aground: true, autoFreezeCause: 'grounding' });
    const f = b.find((x) => x.key === 'frozen')!;
    expect(f).toMatchObject({ text: '已凍結:擱淺', shortText: '已凍結', tone: 'caution', pinned: false });
    expect(f.detail).toEqual(['已凍結(模擬暫停)', '擱淺,自動凍結:按【恢復】繼續']);
    expect(stripBadges({ ...NONE, frozen: true, autoFreezeCause: 'quayContact' })[0]!.text).toBe('已凍結:碰觸碼頭');
    expect(stripBadges({ ...NONE, frozen: true })[0]).toMatchObject({ text: '已凍結', detail: ['已凍結(模擬暫停)'] });
    expect(stripBadges({ ...NONE, frozen: true })[0]!.shortText).toBeUndefined();
    // 沒凍結時原因不顯示(核心恢復後不再輸出,這裡也不靠它)
    expect(stripBadges({ ...NONE, frozen: false, autoFreezeCause: 'grounding' })).toEqual([]);
  });
});

describe('操作紀錄', () => {
  it('狀態推得的凍結:自動凍結寫「自動凍結:碰撞」(碰撞本身另有一列),一般凍結寫「凍結」,恢復寫「恢復」', () => {
    const log = new OperationLogDeriver();
    const s0 = { ...defaultState('FSB1'), t: 0 };
    log.push(s0);
    log.push({ ...s0, t: 1, flags: { frozen: true, aground: false, collision: true, autoFreezeCause: 'collision' } });
    log.push({ ...s0, t: 1, flags: { frozen: false, aground: false, collision: true } });
    log.push({ ...s0, t: 2, flags: { frozen: true, aground: false, collision: true } });
    expect(log.all().map((e) => e.label)).toEqual(['自動凍結:碰撞', '碰撞', '恢復', '凍結']);
  });
});

describe('載入情境時的凍結指令', () => {
  it('freezeCommand(reason) 帶 args.reason,沒有 reason 時與 simpleCommand 相同', () => {
    expect(freezeCommand('scenarioLoad')).toEqual({ type: 'freeze', args: { reason: 'scenarioLoad' } });
    expect(freezeCommand()).toEqual({ type: 'freeze' });
    expect(isValidCommand(freezeCommand('scenarioLoad'))).toBe(true);
  });
});

describe('學員駕駛台時鐘方塊', () => {
  beforeAll(async () => {
    await import('../src/components/clock-readout.js');
  });

  it('凍結標示旁寫兩字原因(擱淺 / 碰撞 / 碰岸不是故障名稱;碰觸碼頭的完整字在 title);一般凍結只寫「凍結」', async () => {
    const el = document.createElement('brm-clock') as HTMLElement & { frozen: boolean; autoFreezeCause: string | null; simTime: number; updateComplete: Promise<unknown> };
    el.simTime = 125;
    el.frozen = true;
    el.autoFreezeCause = 'quayContact';
    document.body.appendChild(el);
    await el.updateComplete;
    const label = () => el.shadowRoot!.querySelector('.row.sim .label.caution') as HTMLElement;
    expect(label().textContent).toBe('凍結:碰岸');
    expect(label().getAttribute('title')).toBe('碰觸碼頭,自動凍結');
    el.autoFreezeCause = null;
    await el.updateComplete;
    expect(label().textContent).toBe('凍結');
    expect(label().hasAttribute('title')).toBe(false);
    el.frozen = false;
    await el.updateComplete;
    expect(label()).toBeNull();
    el.remove();
  });
});

describe('示範模式(離線)', () => {
  it('載入情境的凍結(reason scenarioLoad)不算凍結次數,帶領者按的才算(與核心相同)', () => {
    const sim = new DemoSim({ shipId: 'FSB1', initialHeading: 45, initialSpeed_kn: 10 });
    sim.apply(freezeCommand('scenarioLoad'));
    sim.apply({ type: 'resume' });
    expect(parseAssessmentSummary(sim.assessmentSummary())!.general.freezes).toBe(0);
    sim.apply({ type: 'freeze' });
    sim.apply({ type: 'resume' });
    expect(parseAssessmentSummary(sim.assessmentSummary())!.general.freezes).toBe(1);
  });
});
