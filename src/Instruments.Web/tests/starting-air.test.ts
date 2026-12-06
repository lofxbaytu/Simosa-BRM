// 主機起動空氣(第三十八輪):網頁的警報目錄第 17 筆「起動空氣低壓」(來源 engine,可轉給機控室)、船舶資料推得的上限(FSB2 ASSUMED 19)、
// 教官站「起動空氣:剩 N / 上限 次」(完整教官站的真值面板與簡化模式執行中下方說明的第二行;沒有 engine.startsRemaining 的舊紀錄不顯示;
// Python 參考伺服器來源加註不模擬消耗)、事件 engineStartNoAir 的文字與嚴重度。核心:tests/SimCore.Tests/StartingAirTests.cs。
// @vitest-environment happy-dom

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ALERT_CATALOGUE, ALERT_SOURCE_LABEL, ALERT_TEXT, transferTargets } from '../src/lib/alerts.js';
import { ASSUMED_MAX_CONSECUTIVE_STARTS, getShipConfig } from '../src/lib/ship-config.js';
import { startAirLowThreshold, startAirReadout } from '../src/lib/starting-air.js';
import { eventLabel, eventSeverity, defaultSourceFor } from '../src/lib/sim-event.js';
import { defaultState } from '../src/lib/state-parser.js';
import type { AlertItem } from '../src/types/alerts.js';
import { SIM_EVENT_KINDS, type SimEvent } from '../src/types/event.js';
import type { OwnShipState } from '../src/types/state.js';

type El = HTMLElement & { updateComplete: Promise<unknown> };

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** C# 核心的狀態(有 truth)+ 指定剩餘次數;starts 為 undefined = 舊紀錄沒有這個欄位 */
function coreState(ship: 'FSB1' | 'FSB2', starts: number | undefined, truth = true): OwnShipState {
  const s = defaultState(ship);
  const engine = { ...(s.engine ?? {}), state: 'stopped' as const };
  if (starts === undefined) delete (engine as { startsRemaining?: number }).startsRemaining;
  else (engine as { startsRemaining?: number }).startsRemaining = starts;
  const out: OwnShipState = { ...s, engine };
  if (truth) out.truth = { heading: 0, pos: { lat: 0, lon: 0, x: 0, y: 0 }, cog: 0, sog: 0, stw: 0, depthBelowKeel: 10, headingError_deg: 0, positionError_m: 0 } as NonNullable<OwnShipState['truth']>;
  else delete out.truth;
  return out;
}

describe('警報目錄:017 起動空氣低壓(第三十八輪)', () => {
  it('接在目錄尾端(既有 16 筆不動);warning、Category B、來源 engine(主機)、可轉給機控室', () => {
    expect(ALERT_CATALOGUE).toHaveLength(17);
    expect(ALERT_CATALOGUE.slice(0, 16).map((a) => a.number)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(ALERT_CATALOGUE[16]).toEqual({ id: 'startAirLow', number: 17, priority: 'warning', category: 'B', source: 'engine', text: '起動空氣低壓' });
    expect(ALERT_TEXT['startAirLow']).toBe('起動空氣低壓');
    expect(ALERT_SOURCE_LABEL['engine']).toBe('主機');
    const item = { id: 'startAirLow', number: 17, priority: 'warning', category: 'B', source: 'engine', state: 'activeUnacknowledged', text: '起動空氣低壓' } as AlertItem;
    expect(transferTargets(item)).toContain('ecr');
  });
});

describe('起動空氣上限與教官站讀數', () => {
  it('上限:FSB1 交船文件 19;FSB2 缺值用 ASSUMED 19(標示假設);門檻 ceil(上限 / 3) = 7', () => {
    expect(ASSUMED_MAX_CONSECUTIVE_STARTS).toBe(19);
    expect([getShipConfig('FSB1').maxConsecutiveStarts, getShipConfig('FSB1').maxConsecutiveStartsAssumed]).toEqual([19, false]);
    expect([getShipConfig('FSB2').maxConsecutiveStarts, getShipConfig('FSB2').maxConsecutiveStartsAssumed]).toEqual([19, true]);
    expect([startAirLowThreshold(19), startAirLowThreshold(1), startAirLowThreshold(3), startAirLowThreshold(4)]).toEqual([7, 1, 1, 2]);
  });

  it('startAirReadout:有值 → 「起動空氣:剩 N / 上限 次」;≤ 門檻為 low、0 為 empty;沒有欄位(舊紀錄)回 null;參考伺服器加註', () => {
    expect(startAirReadout(coreState('FSB1', 19))).toMatchObject({ remaining: 19, capacity: 19, low: false, empty: false, text: '起動空氣:剩 19 / 19 次' });
    expect(startAirReadout(coreState('FSB1', 8))!.low).toBe(false);
    expect(startAirReadout(coreState('FSB1', 7))!.low).toBe(true);
    expect(startAirReadout(coreState('FSB1', 0))).toMatchObject({ low: true, empty: true, text: '起動空氣:剩 0 / 19 次' });
    expect(startAirReadout(coreState('FSB2', 12))).toMatchObject({ capacity: 19, capacityAssumed: true });
    expect(startAirReadout(coreState('FSB2', 12))!.title).toContain('假設值');
    expect(startAirReadout(coreState('FSB1', undefined))).toBeNull();
    expect(startAirReadout(null)).toBeNull();
    expect(startAirReadout(coreState('FSB1', 19, false), { reference: true })!.text).toBe('起動空氣:剩 19 / 19 次(參考伺服器不模擬消耗)');
  });
});

describe('教官站顯示', () => {
  beforeAll(async () => {
    await import('../src/components/instructor/sensor-truth-panel.js');
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function truthPanel(state: OwnShipState | null): Promise<El> {
    const el = document.createElement('brm-sensor-truth') as El & { state: OwnShipState | null };
    el.state = state;
    document.body.appendChild(el);
    await el.updateComplete;
    return el;
  }

  it('完整教官站(真值面板):有值顯示一列、低於門檻標紅;舊紀錄不顯示;Python 來源(沒有 truth)加註', async () => {
    let el = await truthPanel(coreState('FSB1', 12));
    let row = el.shadowRoot!.querySelector('[data-start-air]');
    expect(norm(row?.textContent)).toBe('起動空氣:剩 12 / 19 次');
    expect(row!.querySelector('.alarm')).toBeNull();
    expect(row!.getAttribute('title')).toContain('交船文件');
    document.body.innerHTML = '';

    el = await truthPanel(coreState('FSB1', 0));
    row = el.shadowRoot!.querySelector('[data-start-air]');
    expect(norm(row?.textContent)).toBe('起動空氣:剩 0 / 19 次');
    expect(row!.querySelector('.alarm')).not.toBeNull();
    document.body.innerHTML = '';

    el = await truthPanel(coreState('FSB2', undefined));
    expect(el.shadowRoot!.querySelector('[data-start-air]')).toBeNull();
    document.body.innerHTML = '';

    el = await truthPanel(coreState('FSB2', 19, false));
    expect(norm(el.shadowRoot!.querySelector('[data-start-air]')?.textContent)).toBe('起動空氣:剩 19 / 19 次(參考伺服器不模擬消耗)');
    document.body.innerHTML = '';

    el = await truthPanel(null);
    expect(el.shadowRoot!.querySelector('[data-start-air]')).toBeNull();
  });

  it('簡化模式(執行中下方說明的第二行;不在頂列、不在側欄):「起動空氣:剩 N / 上限 次」,低於門檻標紅;舊紀錄不顯示', async () => {
    history.replaceState(null, '', '/?mode=simple&demo=1');
    const app = document.createElement('brm-instructor-app') as El;
    document.body.appendChild(app);
    await app.updateComplete;
    const inner = app as unknown as { stopSource(): void; onState(s: unknown, issues: string[]): void; simplePhase: string };
    inner.stopSource();
    inner.simplePhase = 'running';
    inner.onState(coreState('FSB1', 5), []);
    await app.updateComplete;
    const cell = app.shadowRoot!.querySelector('.stage.running .actions .sum-note > [data-start-air]');
    expect(norm(cell?.textContent)).toBe('起動空氣:剩 5 / 19 次');
    expect(cell!.querySelector('.alarm')).not.toBeNull();
    expect(app.shadowRoot!.querySelectorAll('[data-start-air]')).toHaveLength(1);
    inner.onState(coreState('FSB1', 15), []);
    await app.updateComplete;
    expect(norm(app.shadowRoot!.querySelector('.actions [data-start-air]')?.textContent)).toBe('起動空氣:剩 15 / 19 次');
    expect(app.shadowRoot!.querySelector('.actions [data-start-air] .alarm')).toBeNull();
    inner.onState(coreState('FSB1', undefined), []);
    await app.updateComplete;
    expect(app.shadowRoot!.querySelector('[data-start-air]')).toBeNull();
  });
});

describe('事件 engineStartNoAir', () => {
  const ev: SimEvent = {
    kind: 'engineStartNoAir',
    source: 'engine',
    seq: 9,
    tick: 1000,
    t: 20,
    visible: true,
    message: '起動空氣用完,主機無法起動(車令回 STOP,待空壓機補氣後再下令)',
    data: { startsRemaining: 0, capacity: 19, rpmOrder: 55, telegraph: 'DSAH' },
  };

  it('在事件種類清單內,來源 engine;文字與嚴重度(warning)', () => {
    expect((SIM_EVENT_KINDS as readonly string[]).includes('engineStartNoAir')).toBe(true);
    expect(defaultSourceFor('engineStartNoAir')).toBe('engine');
    expect(eventLabel(ev)).toBe('起動空氣用完:主機無法起動(車令 DSAH) · 下令時剩 0 / 19 次');
    expect(eventSeverity(ev)).toBe('warning');
    expect(eventLabel({ ...ev, data: {} })).toBe('起動空氣用完:主機無法起動 · 下令時剩 0 次');
  });

  it('次數取事件資料的 startsRemaining(下令時的剩餘次數),不寫死 0(審查 REV38-1)', () => {
    // 核心一律送 0;這裡用別的值確認文字跟著事件資料走,而不是另外寫死
    expect(eventLabel({ ...ev, data: { ...ev.data, startsRemaining: 3 } })).toBe('起動空氣用完:主機無法起動(車令 DSAH) · 下令時剩 3 / 19 次');
  });
});
