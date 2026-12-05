// 第三十三輪:學員駕駛台頁首不顯示注入中的故障名稱(教官站照常顯示);機艙火警(fireAlarmEngineRoom)與貨物加熱系統故障
// (cargoHeatingFailure)進中央警報面板 —— 網頁的警報目錄與 C# AlertCatalogue.cs 一致、來源標籤、不能轉移給機控室、
// 故障目錄(modelled = false 而有 alert)與教官站的「只記錄」說明、示範模式也成立這兩筆警報。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AlertItem } from '../src/types/alerts.js';
import type { OwnShipState } from '../src/types/state.js';
import { ALERT_CATALOGUE, ALERT_SOURCE_LABEL, transferTargets } from '../src/lib/alerts.js';
import { alertNoun, faultCatalogue, faultKindNote } from '../src/lib/instructor-command.js';
import { DemoSim, DEMO_DT } from '../src/demo/demo-sim.js';

type El = HTMLElement & { updateComplete: Promise<unknown> };

async function mount<T extends HTMLElement = El>(tag: string, props: Record<string, unknown> = {}): Promise<T & El> {
  const el = document.createElement(tag) as T & El;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ');

function alert(over: Partial<AlertItem>): AlertItem {
  return { id: 'x', number: 1, priority: 'alarm', category: 'B', source: 'gyro', state: 'activeUnacknowledged', text: 'x', raisedAt_s: 0, escalated: false, count: 1, audible: true, station: 'bridge', ...over };
}

const FIRE = alert({ id: 'fireAlarmEngineRoom', number: 15, priority: 'alarm', source: 'fire', text: '機艙火警', raisedAt_s: 480.02 });
const CARGO = alert({ id: 'cargoHeatingFailure', number: 16, priority: 'warning', source: 'cargo', text: '貨物加熱系統故障', raisedAt_s: 120.02 });
const FAULTS = ['gyroDrift', 'fireAlarmEngineRoom', 'cargoHeatingFailure', 'ecdisFreeze'];

beforeAll(async () => {
  await import('../src/components/alert-panel.js');
  await import('../src/components/instructor/fault-panel.js');
  await import('../src/app.js');
  await import('../src/instructor-app.js');
});

afterEach(() => {
  document.body.innerHTML = '';
});

/** 停掉頁面的資料來源後直接給狀態(示範來源每一步都會覆寫 shipState) */
async function withState(app: El, patch: Partial<OwnShipState>): Promise<OwnShipState> {
  const inner = app as unknown as { stopSource(): void; shipState: OwnShipState; hasReceived: boolean };
  inner.stopSource();
  const state = { ...inner.shipState, ...patch };
  inner.shipState = state;
  inner.hasReceived = true;
  await app.updateComplete;
  return state;
}

describe('駕駛台頁首不顯示故障名稱(第三十三輪;使用者 2026-12-05 決定「學員駕駛台都不顯示」)', () => {
  it('state.faults 有值時頁首沒有任何故障徽章、整頁沒有故障 id;擱淺、碰撞與警報未確認等其他徽章照舊', async () => {
    history.replaceState(null, '', '/?demo=1');
    const app = await mount('brm-app');
    await withState(app, { faults: FAULTS, flags: { aground: true, collision: true }, alerts: [FIRE, CARGO], visibility_nm: 0.5 });
    const header = app.shadowRoot!.querySelector('header')!;
    const badges = [...header.querySelectorAll('.alarms > *')].map((e) => norm(e.textContent).trim());
    expect(badges).toEqual(['擱淺', '碰撞', '能見度 0.5 nm', '警報未確認 2']);
    expect(norm(header.textContent)).not.toContain('故障');
    // 整頁(含各元件的 shadow root、title 與 aria-label)都沒有故障 id;警報面板以警報標題顯示(BAM 指示,照舊)
    const html = app.shadowRoot!.innerHTML + [...app.shadowRoot!.querySelectorAll('*')].map((e) => e.shadowRoot?.innerHTML ?? '').join('');
    for (const f of ['gyroDrift', 'ecdisFreeze']) expect(html).not.toContain(f);
    const panel = app.shadowRoot!.querySelector('brm-alert-panel')!;
    expect(norm(panel.shadowRoot!.textContent)).toContain('機艙火警');
    expect(norm(panel.shadowRoot!.textContent)).toContain('貨物加熱系統故障');
  });

  it('教官站(完整模式與簡化模式)照常在頁首顯示注入中的故障', async () => {
    history.replaceState(null, '', '/instructor.html?demo=1');
    const full = await mount('brm-instructor-app');
    await withState(full, { faults: FAULTS });
    const fullHeader = norm(full.shadowRoot!.querySelector('header')!.textContent);
    for (const f of FAULTS) expect(fullHeader).toContain(`故障:${f}`);
    document.body.innerHTML = '';
    history.replaceState(null, '', '/instructor.html?demo=1&mode=simple');
    const simple = await mount('brm-instructor-app');
    await withState(simple, { faults: FAULTS });
    expect(norm(simple.shadowRoot!.querySelector('header')!.textContent)).toContain('故障:gyroDrift');
  });
});

describe('機艙火警與貨物加熱系統故障進中央警報面板(第三十三輪)', () => {
  it('網頁警報目錄與 C# AlertCatalogue.cs 一致(id、編號、優先序、類別、來源;既有 14 筆不動,兩筆追加在尾端)', () => {
    // happy-dom 環境的 import.meta.url 不是 file:,以 vitest 的工作目錄(src/Instruments.Web)為準
    const cs = readFileSync(path.resolve(process.cwd(), '../SimCore/Alerts/AlertCatalogue.cs'), 'utf8');
    const ids: Record<string, string> = {
      'AlertIds.ShallowWater': 'shallowWater', 'AlertIds.OffHeading': 'offHeading', 'AlertIds.HeadingMonitor': 'headingMonitor', 'AlertIds.Bnwas': 'bnwas',
      'RecordOnlyFaultNames.FireAlarmEngineRoom': 'fireAlarmEngineRoom', 'RecordOnlyFaultNames.CargoHeatingFailure': 'cargoHeatingFailure',
      'AlertIds.StartAirLow': 'startAirLow',
    };
    const re = /new\(([\w.]+), (\d+), AlertPriority\.(\w+), AlertCategory\.(\w), "(\w+)"/g;
    const fromCs = [...cs.matchAll(re)].map((m) => {
      const key = m[1]!;
      const id = ids[key] ?? key.replace(/^FaultNames\./, '').replace(/^./, (c) => c.toLowerCase());
      return { id, number: Number(m[2]), priority: m[3]!.replace(/^./, (c) => c.toLowerCase()), category: m[4], source: m[5] };
    });
    // FaultNames 的常數名稱與值:SteeringGear → steeringGear 等(EchoSounderFailure → echoSounderFailure);GpsFailure 的值是 gpsFailure
    // 第三十八輪在尾端再追加 017 起動空氣低壓(starting-air.test.ts)
    expect(fromCs).toHaveLength(17);
    expect(ALERT_CATALOGUE.map(({ id, number, priority, category, source }) => ({ id, number, priority, category, source }))).toEqual(fromCs);
    expect(ALERT_CATALOGUE.slice(14, 16).map((a) => [a.id, a.number, a.text])).toEqual([
      ['fireAlarmEngineRoom', 15, '機艙火警'],
      ['cargoHeatingFailure', 16, '貨物加熱系統故障'],
    ]);
  });

  it('來源標籤(火警 / 貨物)與轉移目的站:不能轉移給機控室,只在駕駛台三站之間', () => {
    expect(ALERT_SOURCE_LABEL['fire']).toBe('火警');
    expect(ALERT_SOURCE_LABEL['cargo']).toBe('貨物');
    expect(transferTargets(FIRE)).toEqual(['bridge', 'portWing', 'stbdWing']);
    expect(transferTargets(CARGO)).toEqual(['bridge', 'portWing', 'stbdWing']);
    expect(transferTargets(alert({ id: 'mainEngine', source: 'engine' }))).toContain('ecr'); // 對照:機艙類仍可轉給機控室
  });

  it('警報面板顯示兩筆新警報:標題、來源標籤、確認鈕;轉移選單沒有「機控室」', async () => {
    const el = await mount('brm-alert-panel', { alerts: [FIRE, CARGO], simTime: 500 });
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.alert')];
    expect(rows.map((r) => r.dataset['alert'])).toEqual(['fireAlarmEngineRoom', 'cargoHeatingFailure']); // alarm 在 warning 之前
    // 標題(.text)與 meta 的來源段分開比:標題「機艙火警」「貨物加熱系統故障」本身就含有「火警」「貨物」,
    // 對整列文字 toContain 擋不住來源標籤沒用到(審查 R33-REV-1:拿掉 ALERT_SOURCE_LABEL 的兩筆時,meta 顯示原始的 fire / cargo 照樣通過)。
    // meta 的各段(alert-panel.ts):狀態 · 優先序 類別 · 來源 · 編號 · 成立時間
    const segs = (r: HTMLElement) => [...r.querySelectorAll('.meta .seg')].map((s) => norm(s.textContent).trim());
    expect(norm(rows[0]!.querySelector('.text')!.textContent).trim()).toBe('機艙火警');
    expect(norm(rows[1]!.querySelector('.text')!.textContent).trim()).toBe('貨物加熱系統故障');
    expect(segs(rows[0]!).slice(1)).toEqual(['警報 B', '火警', '015', '00:08:00']);
    expect(segs(rows[1]!).slice(1)).toEqual(['警告 B', '貨物', '016', '00:02:00']);
    expect(norm(rows[0]!.querySelector('.meta')!.textContent)).toMatch(/·\s*火警\s*·/);
    expect(norm(rows[1]!.querySelector('.meta')!.textContent)).toMatch(/·\s*貨物\s*·/);
    for (const r of rows) expect(norm(r.querySelector('.meta')!.textContent)).not.toMatch(/fire|cargo/i);
    for (const r of rows) {
      expect(r.querySelector('button.ack')).not.toBeNull();
      const options = [...r.querySelectorAll('select.transfer option')].map((o) => norm(o.textContent));
      expect(options.some((o) => o.includes('左翼'))).toBe(true);
      expect(options.some((o) => o.includes('機控室'))).toBe(false);
    }
  });

  it('故障目錄:兩者 modelled = false、帶 alert;教官站選單寫「只記錄 · 觸發警報 / 警告」', async () => {
    const { faults } = faultCatalogue();
    const by = Object.fromEntries(faults.map((f) => [f.name, f]));
    expect(by['fireAlarmEngineRoom']).toMatchObject({ modelled: false, alert: 'alarm', exercise: 'E19' });
    expect(by['cargoHeatingFailure']).toMatchObject({ modelled: false, alert: 'warning', exercise: 'E21' });
    expect(faultKindNote(by['fireAlarmEngineRoom']!)).toBe('(只記錄 · 觸發警報)');
    expect(faultKindNote(by['cargoHeatingFailure']!)).toBe('(只記錄 · 觸發警告)');
    expect(faultKindNote(by['radarFailure']!)).toBe('(只記錄)');
    expect(faultKindNote(by['gyroFailure']!)).toBe('');
    expect([alertNoun('alarm'), alertNoun('warning'), alertNoun('caution'), alertNoun('emergencyAlarm')]).toEqual(['警報', '警告', '注意', '警報']);
    const panel = await mount('brm-fault-panel', { active: [] });
    const options = [...panel.shadowRoot!.querySelectorAll('.custom select option')].map((o) => norm(o.textContent));
    expect(options).toContain('機艙火警(E19) · 警報');
    expect(options).toContain('貨物加熱系統故障(E21) · 警告');
    expect(options).toContain('雷達失效(E03)');
    expect(panel.shadowRoot!.querySelector('button[data-fault="fireAlarmEngineRoom"]')).toBeNull(); // 仍是只記錄,收在選單
  });

  it('示範模式:注入兩種故障後成立對應警報(alarm / warning,來源 fire / cargo),清除後解除', () => {
    const sim = new DemoSim({ initialSpeed_kn: 8, alerts: true });
    const run = (s: number) => {
      for (let i = 0; i < Math.round(s / DEMO_DT); i++) sim.step();
    };
    run(1);
    sim.apply({ type: 'injectFault', value: 'fireAlarmEngineRoom' });
    sim.apply({ type: 'injectFault', value: 'cargoHeatingFailure' });
    run(0.5);
    const out = sim.output().alerts!.filter((a) => a.id !== 'headingMonitor');
    expect(out.map((a) => `${a.id}:${a.priority}:${a.source}:${a.number}`)).toEqual(['fireAlarmEngineRoom:alarm:fire:15', 'cargoHeatingFailure:warning:cargo:16']);
    sim.apply({ type: 'alertAcknowledge', args: { id: 'fireAlarmEngineRoom' } });
    sim.apply({ type: 'clearFault', value: 'fireAlarmEngineRoom' });
    run(0.5);
    expect(sim.output().alerts!.some((a) => a.id === 'fireAlarmEngineRoom')).toBe(false);
    expect(sim.output().alerts!.find((a) => a.id === 'cargoHeatingFailure')!.state).toBe('activeUnacknowledged');
  });
});
