// 第三十二輪(E08):駕駛台的自動舵面板跟著核心回報的 state.autopilot(docs/design/web-layout.md 第 2.1 節、sensors-alerts.md 第 2.3 節)。
// 原本面板只有本地狀態:時間表在 T+1 接上的自動舵在面板上是「關」、航向方塊「設定 ---」、舵輪「FU」,學員第一次按開關反而送出「開」。
//  a. 核心(時間表、教官站、另一個站)接上 → 面板「開」、設定航向與 ROT 限制是核心的值,通知 <brm-app>(舵輪 AUTO、航向方塊「設定」);
//  b. 接上之後第一次按開關送出 enabled: false;
//  c. 本站送出後,核心回報一致之前(至多 AUTOPILOT_PENDING_MS)顯示本地值;一致或逾時後以核心為準(包含被核心拒絕的指令);
//  d. 核心脫開(電羅經 / 自動舵失效)→ 面板「關」,available = false 時不能再開;
//  e. 重設、重載情境、倒帶:跟著核心;
//  f. 另一個站改設定航向:本站沒有未送出的修改時跟著;打字中(還沒送出)不被蓋掉;
//  g. 核心沒有回報 state.autopilot(Python 參考伺服器):維持本地狀態(原本的行為)。
// 另以 <brm-app>(假 WebSocket)驗整頁:舵輪、航向方塊、送出的指令。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SimCommand } from '../src/types/command.js';
import type { AutopilotStatus } from '../src/types/alerts.js';
import { COMMAND_EVENT } from '../src/components/shared.js';
import { AUTOPILOT_PENDING_MS, type AutopilotChangedDetail } from '../src/components/autopilot-panel.js';
import { defaultState } from '../src/lib/state-parser.js';

type Panel = HTMLElement & { updateComplete: Promise<unknown>; core: AutopilotStatus | undefined; available: boolean; heading: number; now: () => number; disable(): void };

interface Harness {
  el: Panel;
  cmds: SimCommand[];
  changes: AutopilotChangedDetail[];
  clock: { t: number };
  setCore(c: AutopilotStatus | undefined): Promise<void>;
  view(): { label: string; toggle: string; pressed: string | null; disabled: boolean; input: string; rot: string };
  click(sel: string, label?: string): Promise<void>;
}

const AP = (over: Partial<AutopilotStatus> = {}): AutopilotStatus => ({ enabled: true, setHeading: 29, rotLimit_degPerMin: 15, available: true, ...over });

async function mountPanel(props: Record<string, unknown> = {}): Promise<Harness> {
  const el = document.createElement('brm-autopilot') as Panel;
  const clock = { t: 1000 };
  el.now = () => clock.t;
  Object.assign(el, { heading: 28.6, ...props });
  const cmds: SimCommand[] = [];
  const changes: AutopilotChangedDetail[] = [];
  el.addEventListener(COMMAND_EVENT, (ev) => cmds.push((ev as CustomEvent<SimCommand>).detail));
  el.addEventListener('autopilot-changed', (ev) => changes.push((ev as CustomEvent<AutopilotChangedDetail>).detail));
  document.body.appendChild(el);
  await el.updateComplete;
  const r = () => el.shadowRoot!;
  return {
    el,
    cmds,
    changes,
    clock,
    async setCore(c) {
      el.core = c;
      if (c) el.available = c.available;
      await el.updateComplete;
    },
    view() {
      const t = r().querySelector<HTMLButtonElement>('.toggle')!;
      return {
        label: r().querySelector('.panel-title .label')!.textContent!.trim(),
        toggle: t.textContent!.trim(),
        pressed: t.getAttribute('aria-pressed'),
        disabled: t.disabled,
        input: r().querySelector<HTMLInputElement>('.set input')!.value,
        rot: r().querySelector<HTMLInputElement>('.rot input')!.value,
      };
    },
    async click(sel, label) {
      const all = Array.from(r().querySelectorAll<HTMLButtonElement>(sel));
      const b = label === undefined ? all[0] : all.find((x) => x.textContent?.trim() === label);
      b!.click();
      await el.updateComplete;
    },
  };
}

beforeAll(async () => {
  await import('../src/components/autopilot-panel.js');
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('自動舵面板跟著核心(state.autopilot)', () => {
  it('a. 核心接上(時間表 / 教官站 / 另一個站):面板「開」、核心的設定航向與 ROT 限制,並通知頁面(舵輪 AUTO、航向方塊「設定」)', async () => {
    const h = await mountPanel();
    await h.setCore(AP({ enabled: false, setHeading: 0 }));
    expect(h.view()).toMatchObject({ label: 'HAND', toggle: '自動舵 關', pressed: 'false' });
    await h.setCore(AP({ setHeading: 29.4, rotLimit_degPerMin: 12 }));
    expect(h.view()).toMatchObject({ label: 'AUTO', toggle: '自動舵 開', pressed: 'true', input: '29', rot: '12' });
    expect(h.changes.at(-1)).toEqual({ enabled: true, heading: 29, rotLimit: 12 });
    expect(h.cmds).toEqual([]);
    expect(h.el.shadowRoot!.querySelector('.cur')!.textContent).toContain('設定 HDG 029');
  });

  it('b. 核心接上之後,第一次按開關送出 enabled: false(原本送出「開」,要按第二次才關)', async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    await h.click('.toggle');
    expect(h.cmds).toEqual([{ type: 'autopilot', args: { enabled: false, heading: 29, rotLimit: 15 } }]);
    expect(h.view()).toMatchObject({ toggle: '自動舵 關', pressed: 'false' });
    expect(h.changes.at(-1)).toMatchObject({ enabled: false });
  });

  it(`c. 送出後、核心回報一致前顯示本地值(不跳回舊值);一致後以核心為準;核心一直不同(被拒絕)時 ${AUTOPILOT_PENDING_MS} ms 後以核心為準`, async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    await h.click('.set button', '+10');
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: true, heading: 39, rotLimit: 15 } });
    // 指令還沒生效的那幾筆狀態:仍是 029,面板不跳回
    h.clock.t += 100;
    await h.setCore(AP());
    expect(h.view().input).toBe('39');
    // 核心回報一致
    h.clock.t += 50;
    await h.setCore(AP({ setHeading: 39 }));
    expect(h.view().input).toBe('39');
    // 之後核心改了(另一個站):跟著核心
    h.clock.t += 50;
    await h.setCore(AP({ setHeading: 45 }));
    expect(h.view().input).toBe('45');

    // 被拒絕:本站要求接上,核心一直回報未接上(例如應急操舵)→ 逾時前顯示「開」,逾時後「關」
    const r = await mountPanel();
    await r.setCore(AP({ enabled: false }));
    await r.click('.toggle');
    expect(r.cmds.at(-1)).toMatchObject({ args: { enabled: true, heading: 29 } });
    r.clock.t += AUTOPILOT_PENDING_MS - 1;
    await r.setCore(AP({ enabled: false }));
    expect(r.view().pressed).toBe('true');
    r.clock.t += 2;
    await r.setCore(AP({ enabled: false }));
    expect(r.view()).toMatchObject({ pressed: 'false', toggle: '自動舵 關' });
    expect(r.changes.at(-1)).toMatchObject({ enabled: false });
  });

  it('d. 核心脫開(電羅經失效 autopilotTripped):面板「關」、「不可用」,開關停用、按了也不送指令', async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    await h.setCore(AP({ enabled: false, available: false }));
    expect(h.view()).toMatchObject({ label: '不可用', toggle: '自動舵 不可用', pressed: 'false', disabled: true });
    expect(h.changes.at(-1)).toMatchObject({ enabled: false });
    await h.click('.toggle');
    expect(h.cmds).toEqual([]);
  });

  it('d2. 本站指令還沒確認時核心脫開(電羅經 / 自動舵失效,available = false):立即「關」並通知頁面,不等逾時(審查 R32A-REV-1)', async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    await h.click('.set button', '+1');
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: true, heading: 30, rotLimit: 15 } });
    // 同一個廣播週期內注入失效:核心已脫開、不可用(設定航向還是舊值)
    h.clock.t += 40;
    await h.setCore(AP({ enabled: false, available: false }));
    expect(h.view()).toMatchObject({ label: '不可用', toggle: '自動舵 不可用', pressed: 'false', disabled: true });
    expect(h.changes.at(-1)).toMatchObject({ enabled: false });
    // 本站要求接上、核心同時脫開也一樣
    const r = await mountPanel();
    await r.setCore(AP({ enabled: false }));
    await r.click('.toggle');
    expect(r.view().pressed).toBe('true');
    r.clock.t += 40;
    await r.setCore(AP({ enabled: false, available: false }));
    expect(r.view()).toMatchObject({ pressed: 'false', disabled: true });
    expect(r.changes.at(-1)).toMatchObject({ enabled: false });
  });

  it('d3. 核心拒絕本站的指令(commandRejected,例如應急操舵中要求接上):coreRejected() 立即以核心為準,不等逾時(審查 R32A-REV-1)', async () => {
    const h = await mountPanel();
    await h.setCore(AP({ enabled: false }));
    await h.click('.toggle');
    expect(h.cmds.at(-1)).toMatchObject({ args: { enabled: true } });
    h.clock.t += 40;
    await h.setCore(AP({ enabled: false }));
    expect(h.view().pressed).toBe('true');
    (h.el as unknown as { coreRejected(): void }).coreRejected();
    await h.el.updateComplete;
    expect(h.view()).toMatchObject({ pressed: 'false', toggle: '自動舵 關' });
    expect(h.changes.at(-1)).toMatchObject({ enabled: false });
    // 沒有未確認的指令時 coreRejected() 不動面板(他站的指令被拒絕、本站已確認的狀態不變)
    await h.setCore(AP({ setHeading: 50 }));
    (h.el as unknown as { coreRejected(): void }).coreRejected();
    await h.el.updateComplete;
    expect(h.view()).toMatchObject({ pressed: 'true', input: '50' });
  });

  it('d4. 現在航向 359.5 以上時按「開」:設定航向是 0(不是 360),核心回報 0 立即一致(審查 R32A-REV-1)', async () => {
    const h = await mountPanel({ heading: 359.78 });
    await h.setCore(AP({ enabled: false, setHeading: 120 }));
    await h.click('.toggle');
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: true, heading: 0, rotLimit: 15 } });
    expect(h.view().input).toBe('0');
    // 核心回報 0:一致,之後別站改成 10 立即跟著(沒有被當成未確認擋 2 s)
    h.clock.t += 40;
    await h.setCore(AP({ setHeading: 0 }));
    h.clock.t += 40;
    await h.setCore(AP({ setHeading: 10 }));
    expect(h.view().input).toBe('10');
    // 採用現在航向、輸入框打 359.6 也一樣
    h.el.heading = 359.9;
    await h.el.updateComplete;
    await h.click('.cur button');
    expect(h.cmds.at(-1)).toMatchObject({ args: { heading: 0 } });
    expect(h.view().input).toBe('0');
    h.clock.t += 40;
    await h.setCore(AP({ setHeading: 0 }));
    await h.click('.set button', '+10');
    expect(h.view().input).toBe('10');
    const input = h.el.shadowRoot!.querySelector<HTMLInputElement>('.set input')!;
    input.value = '359.6';
    input.dispatchEvent(new Event('change'));
    await h.el.updateComplete;
    expect(h.cmds.at(-1)).toMatchObject({ args: { heading: 0 } });
    expect(h.view().input).toBe('0');
  });

  it('未接上時先調的設定航向在按「開」時換成現在航向(避免瞬間大轉向);ROT 限制保留(README 的說明;行為沒有改)', async () => {
    const h = await mountPanel({ heading: 28.6 });
    await h.setCore(AP({ enabled: false }));
    await h.click('.set button', '+10');
    await h.click('.set button', '+10');
    const rot = h.el.shadowRoot!.querySelector<HTMLInputElement>('.rot input')!;
    rot.value = '9';
    rot.dispatchEvent(new Event('change'));
    await h.el.updateComplete;
    expect(h.cmds).toEqual([]);
    await h.click('.toggle');
    expect(h.cmds).toEqual([{ type: 'autopilot', args: { enabled: true, heading: 29, rotLimit: 9 } }]);
  });

  it('e. 重設、重載情境、倒帶:跟著核心(頁面另外呼叫 disable() 時,下一筆狀態仍以核心為準)', async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    // 重設(核心回到情境開始:未接上)
    h.el.disable();
    await h.setCore(AP({ enabled: false }));
    expect(h.view().pressed).toBe('false');
    // 重載另一個情境,時間表接上 120°
    await h.setCore(AP({ setHeading: 120, rotLimit_degPerMin: 20 }));
    expect(h.view()).toMatchObject({ pressed: 'true', input: '120', rot: '20' });
    // 倒帶到接上之前
    await h.setCore(AP({ enabled: false, setHeading: 120 }));
    expect(h.view().pressed).toBe('false');
    // 頁面關掉面板(例如重設鈕)但核心仍是接上:下一筆狀態回到「開」
    await h.setCore(AP({ setHeading: 29 }));
    h.el.disable();
    await h.el.updateComplete;
    expect(h.view().pressed).toBe('false');
    await h.setCore(AP({ setHeading: 29 }));
    expect(h.view()).toMatchObject({ pressed: 'true', input: '29' });
    expect(h.cmds).toEqual([]);
  });

  it('f. 另一個站改設定航向:本站沒有未送出的修改時跟著;輸入框打字中(還沒送出)不被蓋掉,送出的是打的值', async () => {
    const h = await mountPanel();
    await h.setCore(AP());
    await h.setCore(AP({ setHeading: 35, rotLimit_degPerMin: 10 }));
    expect(h.view()).toMatchObject({ input: '35', rot: '10' });
    const input = h.el.shadowRoot!.querySelector<HTMLInputElement>('.set input')!;
    input.value = '27';
    input.dispatchEvent(new Event('input'));
    await h.setCore(AP({ setHeading: 50, rotLimit_degPerMin: 10 }));
    expect(input.value).toBe('27');
    input.dispatchEvent(new Event('change'));
    await h.el.updateComplete;
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: true, heading: 27, rotLimit: 10 } });
    // ROT 限制同理
    const rot = h.el.shadowRoot!.querySelector<HTMLInputElement>('.rot input')!;
    rot.value = '7';
    rot.dispatchEvent(new Event('input'));
    h.clock.t += AUTOPILOT_PENDING_MS + 1;
    await h.setCore(AP({ setHeading: 27, rotLimit_degPerMin: 25 }));
    expect(rot.value).toBe('7');
    rot.dispatchEvent(new Event('blur'));
    await h.setCore(AP({ setHeading: 27, rotLimit_degPerMin: 25 }));
    expect(h.view().rot).toBe('25');
  });

  it('g. 核心沒有回報 state.autopilot:維持本地狀態(開關、設定航向照原本的行為)', async () => {
    const h = await mountPanel({ heading: 274.6 });
    await h.setCore(undefined);
    await h.click('.toggle');
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: true, heading: 275, rotLimit: 15 } });
    h.clock.t += 10 * AUTOPILOT_PENDING_MS;
    await h.setCore(undefined);
    expect(h.view()).toMatchObject({ pressed: 'true', input: '275' });
    await h.click('.toggle');
    expect(h.cmds.at(-1)).toEqual({ type: 'autopilot', args: { enabled: false, heading: 275, rotLimit: 15 } });
  });
});

// --- 整頁(brm-app 即時模式;假 WebSocket) ---
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
}

describe('駕駛台整頁:時間表接上的自動舵(E08 T+1)', () => {
  it('面板「開」029、航向方塊「設定 029」「MAG 030」、舵輪 AUTO;第一次按開關送出 enabled: false;核心脫開後舵輪回到 FU', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('AudioContext', undefined);
    try {
      history.replaceState(null, '', '/');
      await import('../src/app.js');
      const app = document.createElement('brm-app') as HTMLElement & { updateComplete: Promise<unknown> };
      document.body.appendChild(app);
      await app.updateComplete;
      const ws = FakeWebSocket.instances.filter((i) => !i.url.includes(':8767')).at(-1)!;
      ws.readyState = 1;
      ws.onopen?.();
      const frame = (t: number, autopilot: AutopilotStatus, headingValid = true) => ({
        ...defaultState('FSB1'),
        t,
        tick: Math.round(t / 0.02),
        heading: 29.1,
        sensors: { headingValid, positionValid: true, depthValid: true, stwValid: true, magneticHeading: 30.0026 },
        autopilot,
      });
      const settle = async () => {
        await app.updateComplete;
        for (const tag of ['brm-autopilot', 'brm-conning-bar', 'brm-helm']) await (app.shadowRoot!.querySelector(tag) as unknown as { updateComplete: Promise<unknown> }).updateComplete;
        const bar = app.shadowRoot!.querySelector('brm-conning-bar')!;
        await (bar.shadowRoot!.querySelector('brm-heading') as unknown as { updateComplete: Promise<unknown> }).updateComplete;
        await app.updateComplete;
      };
      const read = () => {
        const bar = app.shadowRoot!.querySelector('brm-conning-bar')!;
        const hd = bar.shadowRoot!.querySelector('brm-heading')!.shadowRoot!;
        const panel = app.shadowRoot!.querySelector('brm-autopilot')!.shadowRoot!;
        const helm = (app.shadowRoot!.querySelector('brm-helm')!.shadowRoot!.textContent ?? '').replace(/\s+/g, ' ');
        return {
          sub: Array.from(hd.querySelector('.sub')!.children).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()),
          toggle: panel.querySelector('.toggle')!.textContent!.trim(),
          input: panel.querySelector<HTMLInputElement>('.set input')!.value,
          helm: /AUTO/.test(helm) ? 'AUTO' : 'FU',
        };
      };
      ws.onmessage?.({ data: JSON.stringify(frame(0.5, AP({ enabled: false, setHeading: 0 }))) });
      await settle();
      expect(read()).toMatchObject({ sub: ['設定 ---', 'MAG 030'], toggle: '自動舵 關', helm: 'FU' });
      ws.onmessage?.({ data: JSON.stringify(frame(1.5, AP())) });
      await settle();
      expect(read()).toEqual({ sub: ['設定 029', 'MAG 030'], toggle: '自動舵 開', input: '29', helm: 'AUTO' });
      const before = ws.sent.length;
      (app.shadowRoot!.querySelector('brm-autopilot')!.shadowRoot!.querySelector('.toggle') as HTMLButtonElement).click();
      await settle();
      const sent = ws.sent.slice(before).map((s) => JSON.parse(s) as SimCommand);
      expect(sent).toEqual([{ type: 'autopilot', args: { enabled: false, heading: 29, rotLimit: 15 } }]);
      expect(read()).toMatchObject({ toggle: '自動舵 關', helm: 'FU', sub: ['設定 ---', 'MAG 030'] });
      // 核心照做(關)之後再由時間表 / 教官站接上 → 又跟著
      // (每一筆狀態是瀏覽器的一個工作,之間面板會更新一次:這裡逐筆等更新完)
      ws.onmessage?.({ data: JSON.stringify(frame(2.0, AP({ enabled: false }))) });
      await settle();
      ws.onmessage?.({ data: JSON.stringify(frame(3.0, AP({ setHeading: 40 }))) });
      await settle();
      expect(read()).toMatchObject({ toggle: '自動舵 開', input: '40', helm: 'AUTO', sub: ['設定 040', 'MAG 030'] });
      // 電羅經失效:核心脫開、不可用
      ws.onmessage?.({ data: JSON.stringify(frame(4.0, AP({ enabled: false, setHeading: 40, available: false }), false)) });
      await settle();
      expect(read()).toMatchObject({ toggle: '自動舵 不可用', helm: 'FU', sub: ['設定 ---', 'MAG 030'] });
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('應急操舵中按「開」被核心拒絕(commandRejected 事件框,學員站不顯示):面板立即「關」、舵輪立即回到 FU,不等逾時(審查 R32A-REV-1)', async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal('AudioContext', undefined);
    try {
      history.replaceState(null, '', '/');
      await import('../src/app.js');
      const app = document.createElement('brm-app') as HTMLElement & { updateComplete: Promise<unknown> };
      document.body.appendChild(app);
      await app.updateComplete;
      const ws = FakeWebSocket.instances.filter((i) => !i.url.includes(':8767')).at(-1)!;
      ws.readyState = 1;
      ws.onopen?.();
      const frame = (t: number) => ({
        ...defaultState('FSB1'),
        t,
        tick: Math.round(t / 0.02),
        heading: 29.1,
        sensors: { headingValid: true, positionValid: true, depthValid: true, stwValid: true, magneticHeading: 30.1 },
        autopilot: AP({ enabled: false }),
      });
      const panelEl = () => app.shadowRoot!.querySelector('brm-autopilot') as unknown as HTMLElement & { updateComplete: Promise<unknown> };
      const settle = async () => {
        await app.updateComplete;
        for (const tag of ['brm-autopilot', 'brm-helm']) await (app.shadowRoot!.querySelector(tag) as unknown as { updateComplete: Promise<unknown> }).updateComplete;
        await app.updateComplete;
      };
      const read = () => {
        const helm = (app.shadowRoot!.querySelector('brm-helm')!.shadowRoot!.textContent ?? '').replace(/\s+/g, ' ');
        return { toggle: panelEl().shadowRoot!.querySelector('.toggle')!.textContent!.trim(), helm: /AUTO/.test(helm) ? 'AUTO' : 'FU' };
      };
      ws.onmessage?.({ data: JSON.stringify(frame(5.0)) });
      await settle();
      expect(read()).toEqual({ toggle: '自動舵 關', helm: 'FU' });
      const before = ws.sent.length;
      (panelEl().shadowRoot!.querySelector('.toggle') as HTMLButtonElement).click();
      await settle();
      expect(ws.sent.slice(before).map((x) => JSON.parse(x) as SimCommand)).toEqual([{ type: 'autopilot', args: { enabled: true, heading: 29, rotLimit: 15 } }]);
      // 送出後的下一筆狀態:核心仍未接上(指令還沒到 / 被拒絕之前),本地值先行
      ws.onmessage?.({ data: JSON.stringify(frame(5.04)) });
      await settle();
      expect(read()).toEqual({ toggle: '自動舵 開', helm: 'AUTO' });
      // 核心以 emergencySteering 拒絕(與 SimulationEngine.RejectCommand 相同的框;visible 為 false)
      ws.onmessage?.({
        data: JSON.stringify({
          type: 'event',
          event: { kind: 'commandRejected', tick: 253, t: 5.06, source: 'bridge', visible: false, message: 'autopilot:emergencySteering', data: { command: 'autopilot', reason: 'emergencySteering', args: { enabled: true, heading: 29, rotLimit: 15 } } },
        }),
      });
      await settle();
      expect(read()).toEqual({ toggle: '自動舵 關', helm: 'FU' });
      // 別的指令被拒絕(例如拖船令)不影響自動舵面板
      (panelEl().shadowRoot!.querySelector('.toggle') as HTMLButtonElement).click();
      await settle();
      ws.onmessage?.({ data: JSON.stringify({ type: 'event', event: { kind: 'commandRejected', tick: 260, t: 5.2, source: 'instructor', visible: false, data: { command: 'tugControl', reason: 'unknownTug' } } }) });
      await settle();
      expect(read()).toEqual({ toggle: '自動舵 開', helm: 'AUTO' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
