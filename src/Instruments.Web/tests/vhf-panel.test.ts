// <brm-vhf> 元件(happy-dom):頻道旋鈕、PTT 鈕狀態(未授權麥克風時停用、發話/接收/佔用指示)、訊息列、文字送出、
// DSC 二次確認、雙守聽選單、空白鍵 PTT;以注入的 VhfClient(假 WebSocket/麥克風/錄音/播放)驅動。
// 檔尾「往上捲著時的新訊息提示」(第三十一輪):「N 則新訊息 ↓」按鈕的則數、哪些訊息算數、DSC 時的文字 / 樣式 / 標題列徽章、
// 點按鈕 / 鍵盤 / 自己捲回底部 / 自己送出 / 換 client 之後歸零、畫面只留 60 則時的則數、空白鍵 PTT 不受影響。
// 審查後補:滑鼠點提示不搬動焦點(打字到一半)、往上捲著時畫面不移除舊的紀錄(未讀的 DSC 還讀得到)、面板被藏起來時不重量捲軸寬度、
// 觸控在提示上拖曳捲的是紀錄列。
// happy-dom 沒有版面:捲動的量值由測試自己設(fakeLogMetrics);提示有沒有蓋到別的控制項、版面有沒有變,由端對端測試以真實 Chromium 量
// (tests/e2e/specs/01-bridge.spec.ts、02-instructor.spec.ts 的「…往上捲看舊訊息時…」)。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CSSResult, CSSResultGroup } from 'lit';
import { VhfClient, type PlayerLike, type RecorderLike } from '../src/lib/vhf-client.js';
import type { VhfPanel } from '../src/components/vhf-panel.js';
import { PTT_NO_MIC_LABEL, PTT_NO_MIC_NO_AUDIO_LABEL, VHF_LOG_KEEP, countsAsUnread, isScrolledToBottom, vhfUnreadLabel, vhfUnreadText } from '../src/components/vhf-panel.js';
import type { VhfLogItem } from '../src/lib/vhf.js';

type Updatable = HTMLElement & { updateComplete: Promise<unknown> };

class FakeWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  binaryType = 'blob';
  sent: Array<string | Uint8Array> = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string | Uint8Array): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }
  json(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
  kinds(): string[] {
    return this.sent.filter((s): s is string => typeof s === 'string').map((s) => (JSON.parse(s) as { kind: string }).kind);
  }
  last(): Record<string, unknown> {
    const t = this.sent.filter((s): s is string => typeof s === 'string');
    return JSON.parse(t[t.length - 1]!) as Record<string, unknown>;
  }
}

class FakeRecorder implements RecorderLike {
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start(): void {
    this.state = 'recording';
  }
  stop(): void {
    this.state = 'inactive';
    this.onstop?.();
  }
}

class FakePlayer implements PlayerLike {
  calls: string[] = [];
  start(): void {
    this.calls.push('start');
  }
  append(): void {}
  end(): void {
    this.calls.push('end');
  }
  abort(): void {}
  setVolume(): void {}
}

/** mic:'ok' 授權、'deny' 按 PTT 時被拒、'none' 沒有麥克風 API(happy-dom 的 navigator 沒有 mediaDevices → unavailable) */
function makeClient(mic: 'ok' | 'deny' | 'none' = 'ok', watch: string[] = [], playback: 'mse' | 'none' = 'mse'): { client: VhfClient; ws: () => FakeWebSocket } {
  const stream = { getTracks: () => [] } as unknown as MediaStream;
  const client = new VhfClient({
    url: 'ws://test:8767/',
    station: 'bridge',
    channel: '16',
    watch,
    webSocketFactory: (url) => new FakeWebSocket(url) as unknown as WebSocket,
    ...(mic === 'none' ? {} : { getUserMedia: () => (mic === 'deny' ? Promise.reject(new Error('denied')) : Promise.resolve(stream)) }),
    recorderFactory: () => new FakeRecorder(),
    playerFactory: () => new FakePlayer(),
    detectPlayback: () => playback,
  });
  return { client, ws: () => FakeWebSocket.instances[FakeWebSocket.instances.length - 1]! };
}

async function mount(props: Record<string, unknown>, attrs: Record<string, string> = {}): Promise<VhfPanel & Updatable> {
  const el = document.createElement('brm-vhf') as VhfPanel & Updatable;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

async function settle(el: Updatable): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  await el.updateComplete;
}

function text(el: HTMLElement): string {
  return el.shadowRoot?.textContent?.replace(/\s+/g, ' ') ?? '';
}

function q<T extends Element>(el: HTMLElement, sel: string): T {
  const n = el.shadowRoot?.querySelector<T>(sel);
  if (!n) throw new Error(`找不到 ${sel}`);
  return n;
}

async function joined(el: VhfPanel & Updatable, ws: FakeWebSocket, id = 's1'): Promise<void> {
  ws.open();
  ws.json({ type: 'vhf', kind: 'joined', id, station: 'bridge', channel: el.client!.machine.channel, watch: [...el.client!.machine.watch], stations: [{ id, station: 'bridge', channel: '16', watch: [], transmitting: null }] });
  await settle(el);
}

beforeAll(async () => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  await import('../src/components/vhf-panel.js');
});

afterEach(() => {
  document.body.innerHTML = '';
  FakeWebSocket.instances = [];
});

describe('<brm-vhf>', () => {
  it('渲染頻道旋鈕(14 個頻道)、未連線狀態、PTT 停用;連線並 joined 後顯示守聽與站名', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.channels button')].map((b) => b.textContent?.trim());
    expect(buttons).toEqual(['16', '12', '13', '14', '06', '08', '10', '67', '68', '69', '71', '72', '73', '77']);
    expect(q<HTMLButtonElement>(el, '.channels button.active').textContent?.trim()).toBe('16');
    expect(text(el)).toContain('連線中'); // 注入的 client 由元件啟動連線
    expect(q<HTMLButtonElement>(el, 'button.ptt').disabled).toBe(true);
    expect(el.shadowRoot!.querySelector('.watch')).toBeNull(); // 非雙守聽
    await joined(el, ws());
    expect(text(el)).toContain('已連線');
    expect(text(el)).toContain('守聽');
    expect(text(el)).toContain('VHF 已連線:bridge,頻道 16');
    expect(q<HTMLButtonElement>(el, 'button.ptt').disabled).toBe(false);
    expect(q<HTMLButtonElement>(el, 'button.ptt').textContent?.trim()).toBe('PTT CH16');
    el.remove();
  });

  it('按頻道鈕送 channel 訊息並更新指示;roster 的佔用者標在頻道鈕上', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    await joined(el, ws());
    const btn12 = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.channels button')].find((b) => b.textContent?.trim() === '12')!;
    btn12.click();
    await settle(el);
    expect(ws().last()).toEqual({ type: 'vhf', kind: 'channel', channel: '12', watch: [] });
    expect(q<HTMLButtonElement>(el, '.channels button.active').textContent?.trim()).toBe('12');
    expect(q<HTMLButtonElement>(el, 'button.ptt').textContent?.trim()).toBe('PTT CH12');
    ws().json({ type: 'vhf', kind: 'roster', stations: [{ id: 's1', station: 'bridge', channel: '12', watch: [], transmitting: null }, { id: 's2', station: 'vts', channel: '16', watch: [], transmitting: '16' }] });
    await settle(el);
    const btn16 = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.channels button')].find((b) => b.textContent?.trim() === '16')!;
    expect(btn16.classList.contains('occupied')).toBe(true);
    expect(btn16.title).toContain('vts');
    el.remove();
  });

  it('PTT 按下/放開(pointer 事件):送 pttStart/pttEnd、鈕顯示 TX;空白鍵也可(輸入框內不觸發)', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    await joined(el, ws());
    const ptt = q<HTMLButtonElement>(el, 'button.ptt');
    ptt.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('transmitting');
    expect(ptt.classList.contains('transmitting')).toBe(true);
    expect(ptt.textContent?.trim()).toBe('TX CH16');
    expect(text(el)).toContain('發話中');
    ptt.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('idle');
    expect(ws().kinds()).toEqual(['join', 'pttStart', 'pttEnd']);
    expect(text(el)).toContain('本站發話');
    // 空白鍵
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('transmitting');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, repeat: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('idle');
    expect(ws().kinds()).toEqual(['join', 'pttStart', 'pttEnd', 'pttStart', 'pttEnd']);
    // 文字輸入框內按空白鍵不發話(由元件的 keydown 攔截:composedPath 第一個為 input)
    const input = q<HTMLInputElement>(el, '.text-row input');
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, composed: true }));
    await settle(el);
    expect(client.machine.state).toBe('idle');
    el.remove();
  });

  it('接收與佔用指示:他站發話時顯示 RX 站名;busy 顯示佔用者', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    await joined(el, ws());
    ws().json({ type: 'vhf', kind: 'pttStart', id: 's2', station: 'VTS', channel: '16' });
    await settle(el);
    expect(text(el)).toContain('RX VTS CH16');
    expect(q(el, '.lamp').classList.contains('receiving')).toBe(true);
    ws().json({ type: 'vhf', kind: 'pttEnd', id: 's2', station: 'VTS', channel: '16', duration_s: 3.4 });
    await settle(el);
    expect(text(el)).toContain('VTS 發話 3.4 s');
    expect(q(el, '.log .item.rx[data-kind="call"]')).toBeTruthy();
    ws().json({ type: 'vhf', kind: 'busy', channel: '16', by: 's3', byStation: 'pilot' });
    await settle(el);
    expect(text(el)).toContain('佔用 pilot');
    expect(q<HTMLButtonElement>(el, 'button.ptt').textContent?.trim()).toBe('頻道佔用');
    el.remove();
  });

  it('文字訊息:輸入 + Enter 送 text;收到的文字列於訊息列;無麥克風時 PTT 停用但文字可送', async () => {
    const { client, ws } = makeClient('deny');
    const el = await mount({ client });
    await joined(el, ws());
    const input = q<HTMLInputElement>(el, '.text-row input');
    input.value = 'Port Control, bridge, request pilot';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    expect(q<HTMLButtonElement>(el, 'button.send').disabled).toBe(false);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle(el);
    expect(ws().last()).toEqual({ type: 'vhf', kind: 'text', channel: '16', text: 'Port Control, bridge, request pilot' });
    expect(input.value).toBe('');
    ws().json({ type: 'vhf', kind: 'text', id: 's1', station: 'bridge', channel: '16', text: 'Port Control, bridge, request pilot' });
    ws().json({ type: 'vhf', kind: 'text', id: 's2', station: 'VTS', channel: '16', text: 'Bridge, pilot boarding at 0930' });
    await settle(el);
    expect(text(el)).toContain('本站:Port Control, bridge, request pilot');
    expect(text(el)).toContain('VTS:Bridge, pilot boarding at 0930');
    // 麥克風被拒:按 PTT 後顯示提示、鈕停用
    q<HTMLButtonElement>(el, 'button.ptt').dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(client.mic).toBe('denied');
    expect(text(el)).toContain('無麥克風權限:只能以文字通訊');
    expect(q<HTMLButtonElement>(el, 'button.ptt').disabled).toBe(true);
    expect(client.machine.state).toBe('idle');
    el.remove();
  });

  it('DSC 二次確認:第一次按只進入待確認,再按一次才送;取消鈕與逾時取消;收到 DISTRESS 以 alarm 樣式列出', async () => {
    vi.useFakeTimers();
    try {
      const { client, ws } = makeClient();
      const el = await mount({ client });
      ws().open();
      ws().json({ type: 'vhf', kind: 'joined', id: 's1', station: 'bridge', channel: '16', watch: [], stations: [] });
      await el.updateComplete;
      const distress = q<HTMLButtonElement>(el, '.dsc button.distress');
      distress.click();
      await el.updateComplete;
      expect(distress.textContent?.trim()).toBe('再按一次送出 DISTRESS');
      expect(distress.classList.contains('armed')).toBe(true);
      expect(ws().kinds()).toEqual(['join']);
      q<HTMLButtonElement>(el, '.dsc button.cancel').click();
      await el.updateComplete;
      expect(distress.textContent?.trim()).toBe('DISTRESS');
      distress.click();
      await el.updateComplete;
      vi.advanceTimersByTime(6500);
      await el.updateComplete;
      expect(distress.classList.contains('armed')).toBe(false);
      const urgency = q<HTMLButtonElement>(el, '.dsc button.urgency');
      const input = q<HTMLInputElement>(el, '.text-row input');
      input.value = 'PAN PAN steering failure';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      urgency.click();
      await el.updateComplete;
      urgency.click();
      await el.updateComplete;
      expect(ws().last()).toEqual({ type: 'vhf', kind: 'dsc', category: 'urgency', text: 'PAN PAN steering failure' });
      expect(input.value).toBe('');
      ws().json({ type: 'vhf', kind: 'dsc', id: 's9', station: 'tug', channel: '70', category: 'distress', text: 'MAYDAY' });
      await el.updateComplete;
      const item = q(el, '.log .item[data-kind="dsc"]');
      expect(item.classList.contains('alarm')).toBe(true);
      expect(item.textContent).toContain('DSC DISTRESS 遇險 — tug:MAYDAY');
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it('dualWatch:顯示守聽選單,選擇後送 channel 含 watch;守聽頻道的發話也接收', async () => {
    const { client, ws } = makeClient('ok', ['12']);
    const el = await mount({ client }, { dualWatch: '' });
    await joined(el, ws());
    const sel = q<HTMLSelectElement>(el, '.watch select');
    expect(sel.value).toBe('12');
    expect([...sel.options].map((o) => o.value)).toEqual(['', '12', '13', '14', '06', '08', '10', '67', '68', '69', '71', '72', '73', '77']);
    sel.value = '13';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    expect(ws().last()).toEqual({ type: 'vhf', kind: 'channel', channel: '16', watch: ['13'] });
    ws().json({ type: 'vhf', kind: 'pttStart', id: 's2', station: 'bridge-2', channel: '13' });
    await settle(el);
    expect(text(el)).toContain('RX bridge-2 CH13');
    el.remove();
  });

  it('空間不足時移到 title 的說明:DSC 列與 PTT 的 title 帶完整文字;麥克風說明(未授權)可隱藏、警示不可(第二十九輪 L3)', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    await joined(el, ws());
    // DSC 說明整句在 .dsc 的 title(--brm-vhf-hint-display: none 時文字不顯示,但不截斷成半句)
    expect(q<HTMLElement>(el, '.dsc').title).toBe('簡化 DSC:文字警示送所有站(非真實 DSC 編碼)');
    expect(q<HTMLElement>(el, '.dsc .hint').textContent).toBe('簡化 DSC:文字警示送所有站(非真實 DSC 編碼)');
    // 麥克風尚未授權:說明列是 .hint.mic(非 .warn,可依 --brm-vhf-mic-hint-display 隱藏),PTT 的 title 帶同一句
    const mic = q<HTMLElement>(el, '.hint.mic');
    expect(mic.classList.contains('warn')).toBe(false);
    expect(q<HTMLButtonElement>(el, 'button.ptt').title).toContain('麥克風:按 PTT 時要求授權');
    // 二次確認中:DSC 列不帶 title(警示文字照常顯示)
    q<HTMLButtonElement>(el, 'button.distress').click();
    await settle(el);
    expect(q<HTMLElement>(el, '.dsc').title).toBe('');
    expect(q<HTMLElement>(el, '.dsc .hint.warn').textContent).toContain('s 內未確認自動取消');
    el.remove();
  });

  it('無麥克風權限的說明是警示(.warn),不隨空間不足隱藏', async () => {
    const { client, ws } = makeClient('deny');
    const el = await mount({ client });
    await joined(el, ws());
    q<HTMLButtonElement>(el, 'button.ptt').dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(q<HTMLElement>(el, '.hint.mic').classList.contains('warn')).toBe(true);
    el.remove();
  });

  it('無麥克風(被拒):PTT 停用、鈕上寫「無麥克風 · 只能用文字 / DSC」,完整說明與錯誤在 title;警示列標 on-ptt(壓縮時可隱藏)(第二十九輪 L4)', async () => {
    const { client, ws } = makeClient('deny');
    const el = await mount({ client });
    await joined(el, ws());
    const ptt = q<HTMLButtonElement>(el, 'button.ptt');
    expect(ptt.textContent?.trim()).toBe('PTT CH16');
    expect(ptt.classList.contains('no-mic')).toBe(false);
    ptt.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(client.mic).toBe('denied');
    expect(ptt.disabled).toBe(true);
    expect(ptt.classList.contains('no-mic')).toBe(true);
    expect(ptt.textContent?.trim()).toBe(PTT_NO_MIC_LABEL);
    expect(ptt.title).toContain('無麥克風權限:只能以文字通訊');
    expect(ptt.title).toContain('(Error: denied)');
    // 警示列:完整文字照常產生(非壓縮時顯示);on-ptt 表示 PTT 鈕上已有短句,壓縮時(--brm-vhf-mic-hint-display: none)不另佔一列
    const hint = q<HTMLElement>(el, '.hint.mic');
    expect(hint.classList.contains('warn')).toBe(true);
    expect(hint.classList.contains('on-ptt')).toBe(true);
    expect(hint.textContent).toContain('無麥克風權限:只能以文字通訊');
    // 文字與 DSC 仍可用
    expect(q<HTMLButtonElement>(el, 'button.distress').disabled).toBe(false);
    expect(q<HTMLButtonElement>(el, 'button.urgency').disabled).toBe(false);
    el.remove();
  });

  it('沒有麥克風 API(unavailable):一開始就停用 PTT 並寫短句;同時無法播放音訊時寫「無麥克風 / 無音訊」', async () => {
    const { client, ws } = makeClient('none', [], 'none');
    const el = await mount({ client });
    expect(client.mic).toBe('unavailable');
    const ptt = q<HTMLButtonElement>(el, 'button.ptt');
    // 尚未連線:鈕上仍寫無麥克風,title 註明未連線
    expect(ptt.textContent?.trim()).toBe(PTT_NO_MIC_NO_AUDIO_LABEL);
    expect(ptt.title).toMatch(/^未連線;此環境沒有麥克風 API/);
    await joined(el, ws());
    expect(ptt.disabled).toBe(true);
    expect(ptt.textContent?.trim()).toBe(PTT_NO_MIC_NO_AUDIO_LABEL);
    expect(ptt.title).toContain('此環境沒有麥克風 API');
    expect(ptt.title).toContain('此環境無法播放音訊,只收文字');
    expect(q<HTMLElement>(el, '.hint.mic').className).toMatch(/warn.*on-ptt/);
    el.remove();
  });

  it('只有無法播放音訊(麥克風尚未授權):警示列不標 on-ptt(壓縮時照常顯示),PTT 可用', async () => {
    const { client, ws } = makeClient('ok', [], 'none');
    const el = await mount({ client });
    await joined(el, ws());
    const hint = q<HTMLElement>(el, '.hint.mic');
    expect(hint.classList.contains('warn')).toBe(true);
    expect(hint.classList.contains('on-ptt')).toBe(false);
    expect(hint.textContent).toContain('此環境無法播放音訊');
    expect(q<HTMLButtonElement>(el, 'button.ptt').disabled).toBe(false);
    expect(q<HTMLButtonElement>(el, 'button.ptt').textContent?.trim()).toBe('PTT CH16');
    el.remove();
  });

  it('訊息紀錄列貼底:收到新訊息時捲到最新一則(含第一次);使用者往上捲時不拉回,捲回底部後恢復(第二十九輪 L4)', async () => {
    const { client, ws } = makeClient();
    const el = await mount({ client });
    const log = q<HTMLElement>(el, '.log');
    // happy-dom 沒有版面:以每則 20 px、可見高度 35 px(壓縮時約兩則)模擬 scrollHeight / clientHeight
    const ITEM = 20;
    const VISIBLE = 35;
    Object.defineProperty(log, 'scrollHeight', { configurable: true, get: () => log.querySelectorAll('.item').length * ITEM });
    Object.defineProperty(log, 'clientHeight', { configurable: true, get: () => VISIBLE });
    const bottom = (): number => log.scrollHeight;
    // 第一次(連線訊息)就捲到底
    await joined(el, ws());
    expect(log.querySelectorAll('.item').length).toBe(1);
    expect(log.scrollTop).toBe(bottom());
    const rx = async (text: string): Promise<void> => {
      ws().json({ type: 'vhf', kind: 'text', id: 's2', station: 'VTS', channel: '16', text });
      await settle(el);
    };
    for (let i = 1; i <= 3; i++) await rx(`VTS 呼叫 第 ${i} 則`);
    expect(log.querySelectorAll('.item').length).toBe(4);
    expect(log.scrollTop).toBe(bottom());
    expect(isScrolledToBottom(log)).toBe(true);
    // 使用者往上捲(看舊訊息):新訊息不把畫面拉回底部
    log.scrollTop = 0;
    log.dispatchEvent(new Event('scroll'));
    await rx('VTS 呼叫 第 4 則');
    expect(log.scrollTop).toBe(0);
    // DSC 也一樣不拉回
    ws().json({ type: 'vhf', kind: 'dsc', id: 's9', station: 'tug', channel: '70', category: 'urgency', text: '' });
    await settle(el);
    expect(log.scrollTop).toBe(0);
    // 捲回底部(容差 4 px 內)後恢復貼底
    log.scrollTop = bottom() - VISIBLE - 3;
    log.dispatchEvent(new Event('scroll'));
    await rx('VTS 呼叫 第 5 則');
    expect(log.scrollTop).toBe(bottom());
    // 與紀錄無關的更新(音量)不捲動
    log.scrollTop = 0;
    log.dispatchEvent(new Event('scroll'));
    const vol = q<HTMLInputElement>(el, '.volume input');
    vol.value = '50';
    vol.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    expect(log.scrollTop).toBe(0);
    el.remove();
  });

  it('isScrolledToBottom:scrollTop + clientHeight ≥ scrollHeight − 4 px', () => {
    expect(isScrolledToBottom({ scrollTop: 65, clientHeight: 35, scrollHeight: 100 })).toBe(true);
    expect(isScrolledToBottom({ scrollTop: 61, clientHeight: 35, scrollHeight: 100 })).toBe(true);
    expect(isScrolledToBottom({ scrollTop: 60, clientHeight: 35, scrollHeight: 100 })).toBe(false);
    expect(isScrolledToBottom({ scrollTop: 0, clientHeight: 35, scrollHeight: 20 })).toBe(true);
  });

  it('未注入 client 時依 url/station 自行建立並連線;移除元件時停止', async () => {
    const el = await mount({ url: 'ws://host:8767/', station: 'ecr', clientOptions: { webSocketFactory: (url: string) => new FakeWebSocket(url) as unknown as WebSocket, detectPlayback: () => 'none' } });
    expect(el.client).not.toBeNull();
    expect(FakeWebSocket.instances.at(-1)?.url).toBe('ws://host:8767/');
    expect(el.client!.machine.station).toBe('ecr');
    const c = el.client!;
    el.remove();
    expect(c.connection).toBe('disconnected');
    expect(el.client).toBeNull();
  });
});

// ------------------------------------------------------------------ 往上捲著時的新訊息提示(第三十一輪)

/**
 * happy-dom 沒有版面:以每則 20 px、可見高度 35 px(壓縮時約兩則)模擬紀錄列的 scrollHeight / clientHeight;回傳可改的量值。
 * visible 設成 0 = 面板被藏起來(display: none):瀏覽器這時量到的 clientHeight 與 scrollHeight 都是 0
 */
function fakeLogMetrics(log: HTMLElement): { item: number; visible: number; bottom: () => number } {
  const m = { item: 20, visible: 35, bottom: (): number => log.scrollHeight };
  Object.defineProperty(log, 'scrollHeight', { configurable: true, get: () => (m.visible === 0 ? 0 : log.querySelectorAll('.item').length * m.item) });
  Object.defineProperty(log, 'clientHeight', { configurable: true, get: () => m.visible });
  return m;
}

/** 他站(預設 VTS,id s2)在 CH16 傳來一則文字 */
async function rxText(el: VhfPanel & Updatable, ws: FakeWebSocket, text: string, id = 's2', station = 'VTS'): Promise<void> {
  ws.json({ type: 'vhf', kind: 'text', id, station, channel: '16', text });
  await settle(el);
}

/** 他站傳來一則 DSC */
async function rxDsc(el: VhfPanel & Updatable, ws: FakeWebSocket, category: string, text = '', id = 's9'): Promise<void> {
  ws.json({ type: 'vhf', kind: 'dsc', id, station: 'tug', channel: '70', category, text });
  await settle(el);
}

/** 使用者把紀錄列捲到最上面(捲動事件要自己發) */
function scrollUp(log: HTMLElement): void {
  log.scrollTop = 0;
  log.dispatchEvent(new Event('scroll'));
}

const jumpOf = (el: HTMLElement): HTMLButtonElement | null => el.shadowRoot!.querySelector<HTMLButtonElement>('.log-jump');
const badgeOf = (el: HTMLElement): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('.unread-badge');
const srStatus = (el: HTMLElement): string => (el.shadowRoot!.querySelector('.sr-only')?.textContent ?? '').trim();
const label = (b: Element | null): string => (b?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** 連線、先收 5 則(紀錄列比可見範圍長,在底部)。回傳常用的東西 */
async function mountWithLog(mic: 'ok' | 'deny' | 'none' = 'ok'): Promise<{ el: VhfPanel & Updatable; client: VhfClient; ws: FakeWebSocket; log: HTMLElement; m: ReturnType<typeof fakeLogMetrics> }> {
  const { client, ws } = makeClient(mic);
  const el = await mount({ client });
  const log = q<HTMLElement>(el, '.log');
  const m = fakeLogMetrics(log);
  await joined(el, ws());
  for (let i = 1; i <= 5; i++) await rxText(el, ws(), `VTS 先前的訊息 ${i}`);
  expect(log.scrollTop).toBe(m.bottom());
  return { el, client, ws: ws(), log, m };
}

describe('<brm-vhf> 往上捲著時的新訊息提示', () => {
  it('在底部收到訊息不出現提示;往上捲之後他站傳來訊息才出現「N 則新訊息 ↓」按鈕,則數跟著增加,畫面不拉回', async () => {
    const { el, ws, log } = await mountWithLog();
    // 在底部:沒有提示、沒有標題列徽章、報讀器的狀態是空的
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    expect(srStatus(el)).toBe('');
    // 只是往上捲(沒有新訊息):也沒有提示
    scrollUp(log);
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    // 來 1 則
    await rxText(el, ws, 'Bridge, VTS, do you read');
    const jump = jumpOf(el);
    expect(jump).not.toBeNull();
    expect(jump!.tagName).toBe('BUTTON');
    expect(label(jump)).toBe('1 則新訊息 ↓');
    expect(jump!.getAttribute('aria-label')).toBe('1 則新訊息;捲到最新一則');
    expect(jump!.title).toBe('捲到最新一則');
    expect(jump!.className.trim()).toBe('log-jump');
    expect(log.scrollTop).toBe(0);
    // 一般訊息:標題列不提示(副標照常顯示);報讀器只說「有未讀的新訊息」(不唸則數)
    expect(badgeOf(el)).toBeNull();
    expect(q(el, '.tile-title .zh').classList.contains('has-unread')).toBe(false);
    expect(q(el, '.tile-title .zh').textContent).toBe('角色扮演頻道');
    expect(srStatus(el)).toBe('VHF 有未讀的新訊息');
    // 再來 2 則:則數 3;報讀器的狀態文字不變(不會每來一則就唸一次)
    await rxText(el, ws, 'Bridge, VTS, call me on 12');
    await rxText(el, ws, 'Bridge, VTS, over');
    expect(label(jumpOf(el))).toBe('3 則新訊息 ↓');
    expect(jumpOf(el)!.getAttribute('aria-label')).toBe('3 則新訊息;捲到最新一則');
    expect(srStatus(el)).toBe('VHF 有未讀的新訊息');
    expect(log.scrollTop).toBe(0);
    el.remove();
  });

  it('提示在紀錄列的外框裡、是紀錄列的兄弟(不在捲動區裡,不跟著捲走),DOM 順序在紀錄列之後、文字欄之前;樣式是 position: absolute(不佔版面)', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    const jump = jumpOf(el)!;
    const wrap = q<HTMLElement>(el, '.log-wrap');
    expect(log.parentElement).toBe(wrap);
    expect(jump.parentElement).toBe(wrap);
    expect(log.contains(jump)).toBe(false);
    const order = [...q(el, '.tile').children].map((c) => c.className.split(' ')[0]);
    expect(order.indexOf('log-wrap')).toBeGreaterThan(order.indexOf('controls'));
    expect(order.indexOf('log-wrap')).toBe(order.indexOf('text-row') - 1);
    expect([...wrap.children].map((c) => c.className.split(' ')[0])).toEqual(['log', 'log-jump', 'sr-only']);
    // 樣式:提示與標題列徽章不參與排版;紀錄列的高度規則在外框上(與原本寫在 .log 上的相同)
    const ctor = customElements.get('brm-vhf') as unknown as { styles: CSSResultGroup };
    const flat = (g: CSSResultGroup): string => (Array.isArray(g) ? g.map((x) => flat(x as CSSResultGroup)).join('\n') : (g as CSSResult).cssText);
    const css = flat(ctor.styles).replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (selector: string): string => {
      const i = css.indexOf(`${selector} {`);
      expect(i, `樣式裡有 ${selector}`).toBeGreaterThanOrEqual(0);
      return css.slice(i, css.indexOf('}', i));
    };
    expect(rule('\n      .log-jump')).toMatch(/position:\s*absolute/);
    expect(rule('\n      .log-jump')).toMatch(/min-height:\s*22px/);
    expect(rule('\n      .unread-badge')).toMatch(/position:\s*absolute/);
    expect(rule('\n      .unread-badge')).toMatch(/max-width:\s*100%/);
    expect(rule('\n      .log-wrap')).toMatch(/position:\s*relative/);
    expect(rule('\n      .log-wrap')).toMatch(/min-height:\s*var\(--brm-vhf-log-min, 54px\)/);
    expect(rule('\n      .log-wrap')).toMatch(/max-height:\s*var\(--brm-vhf-log-max, 150px\)/);
    expect(rule('\n      .log-wrap')).toMatch(/font-size:\s*11px/);
    expect(rule('\n      .log-wrap')).toMatch(/line-height:\s*1\.3/);
    expect(rule(':host([compact]) .log-wrap')).toMatch(/max-height:\s*var\(--brm-vhf-log-max, 90px\)/);
    el.remove();
  });

  it('哪些訊息算數:對方的文字、對方的通話紀錄、DSC 算;系統訊息(頻道佔用、伺服器拒絕、連線中斷)不算', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    // 系統訊息:頻道佔用(自己按 PTT 的回應)、伺服器拒絕 —— 紀錄列多了兩則,但沒有提示
    const before = log.querySelectorAll('.item').length;
    ws.json({ type: 'vhf', kind: 'busy', channel: '16', by: 's3', byStation: 'pilot' });
    await settle(el);
    ws.json({ type: 'vhf', kind: 'error', message: '測試' });
    await settle(el);
    expect(log.querySelectorAll('.item').length).toBe(before + 2);
    expect(jumpOf(el)).toBeNull();
    expect(log.scrollTop).toBe(0);
    // 對方的通話紀錄(pttStart → pttEnd)
    ws.json({ type: 'vhf', kind: 'pttStart', id: 's2', station: 'VTS', channel: '16' });
    await settle(el);
    expect(jumpOf(el)).toBeNull(); // 發話中還沒有紀錄
    ws.json({ type: 'vhf', kind: 'pttEnd', id: 's2', station: 'VTS', channel: '16', duration_s: 3.4 });
    await settle(el);
    expect(label(jumpOf(el))).toBe('1 則新訊息 ↓');
    // 對方的文字
    await rxText(el, ws, 'Bridge, VTS, do you read');
    expect(label(jumpOf(el))).toBe('2 則新訊息 ↓');
    // 例行的 DSC(不是 DISTRESS / URGENCY):只計數,不特別標示
    await rxDsc(el, ws, 'routine');
    expect(label(jumpOf(el))).toBe('3 則新訊息 ↓');
    expect(jumpOf(el)!.className.trim()).toBe('log-jump');
    expect(badgeOf(el)).toBeNull();
    // 連線中斷(系統訊息):不算
    (ws.onclose as unknown as () => void)();
    await settle(el);
    expect(text(el)).toContain('VHF 連線中斷');
    expect(label(jumpOf(el))).toBe('3 則新訊息 ↓');
    el.remove();
  });

  it('countsAsUnread / vhfUnreadText:只算他站傳來的;文字寫明則數與最嚴重的 DSC 類別', () => {
    const item = (over: Partial<VhfLogItem>): VhfLogItem => ({ seq: 1, at: 0, kind: 'text', direction: 'rx', station: 'VTS', channel: '16', severity: 'info', ...over });
    expect(countsAsUnread(item({ kind: 'text', direction: 'rx' }))).toBe(true);
    expect(countsAsUnread(item({ kind: 'call', direction: 'rx' }))).toBe(true);
    expect(countsAsUnread(item({ kind: 'dsc', direction: 'rx', category: 'distress' }))).toBe(true);
    expect(countsAsUnread(item({ kind: 'text', direction: 'tx' }))).toBe(false);
    expect(countsAsUnread(item({ kind: 'call', direction: 'tx' }))).toBe(false);
    expect(countsAsUnread(item({ kind: 'dsc', direction: 'tx', category: 'distress' }))).toBe(false);
    expect(countsAsUnread(item({ kind: 'system', direction: 'sys' }))).toBe(false);
    expect(countsAsUnread(item({ kind: 'busy', direction: 'sys' }))).toBe(false);
    expect(vhfUnreadText(1, null)).toBe('1 則新訊息');
    expect(vhfUnreadText(70, null)).toBe('70 則新訊息');
    expect(vhfUnreadText(3, 'urgency')).toBe('3 則新訊息,含 DSC URGENCY');
    expect(vhfUnreadText(3, 'distress')).toBe('3 則新訊息,含 DSC DISTRESS');
    // 按鈕上看得到的字:一般的寫「N 則新訊息」;含 DSC 時寫短的「N 則 · DSC …」(審查 R31H-REV-6:壓縮時完整的句子把下面那一則的訊息整段蓋住)
    expect(vhfUnreadLabel(1, null)).toBe('1 則新訊息');
    expect(vhfUnreadLabel(70, null)).toBe('70 則新訊息');
    expect(vhfUnreadLabel(3, 'urgency')).toBe('3 則 · DSC URGENCY');
    expect(vhfUnreadLabel(136, 'distress')).toBe('136 則 · DSC DISTRESS');
  });

  it('未讀裡有 DSC:提示寫明並換成警告 / 警報的樣式,標題列出現徽章(副標的位置);DISTRESS 蓋過 URGENCY', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    await rxDsc(el, ws, 'urgency', 'PAN PAN');
    let jump = jumpOf(el)!;
    expect(label(jump)).toBe('1 則 · DSC URGENCY ↓');
    expect(jump.classList.contains('dsc-urgency')).toBe(true);
    expect(jump.classList.contains('dsc-distress')).toBe(false);
    // 提示與徽章不帶 DSC 鈕的類別名稱:button.urgency / button.distress 仍然只找得到 DSC 鈕(版面判定與端對端測試用這兩個選擇器)
    expect(el.shadowRoot!.querySelectorAll('button.urgency').length).toBe(1);
    expect(el.shadowRoot!.querySelectorAll('button.distress').length).toBe(1);
    expect(el.shadowRoot!.querySelectorAll('.urgency, .distress').length).toBe(2);
    // 看得到的字是短的;報讀器與滑鼠停在上面(title)是完整的句子
    expect(jump.getAttribute('aria-label')).toBe('1 則新訊息,含 DSC URGENCY;捲到最新一則');
    expect(jump.title).toBe('1 則新訊息,含 DSC URGENCY;捲到最新一則');
    let badge = badgeOf(el)!;
    expect(badge.textContent).toBe('DSC 緊急');
    expect(badge.classList.contains('dsc-urgency')).toBe(true);
    expect(badge.title).toBe('未讀的新訊息裡有 DSC URGENCY 緊急');
    // 徽章在副標裡面(疊在副標的位置;副標的字仍在,只是透明)、不在右邊的狀態區
    const zh = q<HTMLElement>(el, '.tile-title .zh');
    expect(zh.classList.contains('has-unread')).toBe(true);
    expect(badge.parentElement).toBe(zh);
    expect(zh.firstChild?.textContent).toBe('角色扮演頻道');
    expect(q(el, '.tile-title .status').contains(badge)).toBe(false);
    expect(q(el, '.tile-title .status .pill')).toBeTruthy();
    expect(q(el, '.tile-title .status .lamp')).toBeTruthy();
    expect(srStatus(el)).toBe('VHF 未讀的新訊息裡有 DSC URGENCY 緊急');
    // 一般訊息:則數加一,仍是 URGENCY
    await rxText(el, ws, 'Bridge, VTS, do you read');
    expect(label(jumpOf(el))).toBe('2 則 · DSC URGENCY ↓');
    // DISTRESS 蓋過 URGENCY
    await rxDsc(el, ws, 'distress', 'MAYDAY');
    jump = jumpOf(el)!;
    expect(label(jump)).toBe('3 則 · DSC DISTRESS ↓');
    expect(jump.getAttribute('aria-label')).toBe('3 則新訊息,含 DSC DISTRESS;捲到最新一則');
    expect(jump.title).toBe('3 則新訊息,含 DSC DISTRESS;捲到最新一則');
    expect(jump.classList.contains('dsc-distress')).toBe(true);
    expect(jump.classList.contains('dsc-urgency')).toBe(false);
    expect(el.shadowRoot!.querySelectorAll('.urgency, .distress').length).toBe(2);
    badge = badgeOf(el)!;
    expect(badge.textContent).toBe('DSC 遇險');
    expect(badge.classList.contains('dsc-distress')).toBe(true);
    expect(srStatus(el)).toBe('VHF 未讀的新訊息裡有 DSC DISTRESS 遇險');
    // 之後再來 URGENCY:仍是 DISTRESS
    await rxDsc(el, ws, 'urgency');
    expect(label(jumpOf(el))).toBe('4 則 · DSC DISTRESS ↓');
    expect(badgeOf(el)!.textContent).toBe('DSC 遇險');
    expect(log.scrollTop).toBe(0);
    el.remove();
  });

  it('點提示 → 捲到最新一則,提示與標題列徽章消失;之後在底部收到訊息不再出現', async () => {
    const { el, ws, log, m } = await mountWithLog();
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    await rxDsc(el, ws, 'distress', 'MAYDAY');
    expect(label(jumpOf(el))).toBe('2 則 · DSC DISTRESS ↓');
    expect(badgeOf(el)).not.toBeNull();
    jumpOf(el)!.click();
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    expect(q(el, '.tile-title .zh').classList.contains('has-unread')).toBe(false);
    expect(srStatus(el)).toBe('');
    // 回到貼底:新訊息照舊捲到最新一則,不出現提示
    await rxText(el, ws, 'Bridge, VTS, roger');
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 再往上捲:則數從頭算(不含先前看過的)
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, one more');
    expect(label(jumpOf(el))).toBe('1 則新訊息 ↓');
    el.remove();
  });

  it('鍵盤:在提示上按空白鍵不發話(交給按鈕的預設行為),其他按鈕上與提示消失後空白鍵照常是 PTT', async () => {
    const { el, client, ws, log, m } = await mountWithLog();
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    const jump = jumpOf(el)!;
    // 焦點在提示上按空白鍵:元件不攔(瀏覽器在放開時觸發按鈕的 click)、不發話
    const down = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, composed: true, cancelable: true });
    jump.dispatchEvent(down);
    await settle(el);
    await settle(el);
    expect(down.defaultPrevented).toBe(false);
    expect(client.machine.state).toBe('idle');
    jump.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true, composed: true }));
    await settle(el);
    await settle(el);
    expect(ws.kinds()).toEqual(['join']);
    // Enter 也不被攔
    const enter = new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true, composed: true, cancelable: true });
    jump.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    // 瀏覽器的預設行為 = click:捲到最新一則
    jump.click();
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 焦點在別的按鈕(頻道鈕)上按空白鍵:照舊是 PTT(攔下預設行為,不會按到那個鈕)
    const ch12 = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.channels button')].find((b) => b.textContent?.trim() === '12')!;
    const onButton = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, composed: true, cancelable: true });
    ch12.dispatchEvent(onButton);
    await settle(el);
    await settle(el);
    expect(onButton.defaultPrevented).toBe(true);
    expect(client.machine.state).toBe('transmitting');
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('idle');
    expect(client.machine.channel).toBe('16');
    // 提示消失後,在頁面上按空白鍵:照常發話
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('transmitting');
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    await settle(el);
    await settle(el);
    expect(ws.kinds()).toEqual(['join', 'pttStart', 'pttEnd', 'pttStart', 'pttEnd']);
    el.remove();
  });

  it('自己捲回底部(容差 4 px 內)→ 提示與標題列徽章消失', async () => {
    const { el, ws, log, m } = await mountWithLog();
    scrollUp(log);
    await rxDsc(el, ws, 'urgency');
    await rxText(el, ws, 'Bridge, VTS, do you read');
    expect(label(jumpOf(el))).toBe('2 則 · DSC URGENCY ↓');
    // 往下捲但還沒到底:提示還在
    log.scrollTop = m.bottom() - m.visible - 20;
    log.dispatchEvent(new Event('scroll'));
    await settle(el);
    expect(label(jumpOf(el))).toBe('2 則 · DSC URGENCY ↓');
    expect(badgeOf(el)).not.toBeNull();
    // 捲到底
    log.scrollTop = m.bottom() - m.visible - 3;
    log.dispatchEvent(new Event('scroll'));
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    expect(srStatus(el)).toBe('');
    el.remove();
  });

  it('滑鼠在提示上滾動:捲的是紀錄列(提示蓋住的那一角照樣捲得動),不交給外層', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    const wheel = new Event('wheel', { bubbles: true, cancelable: true });
    Object.defineProperty(wheel, 'deltaY', { value: 40 });
    jumpOf(el)!.dispatchEvent(wheel);
    expect(log.scrollTop).toBe(40);
    expect(wheel.defaultPrevented).toBe(true);
    el.remove();
  });

  it('自己送出時捲回最新一則並清掉未讀:文字的回送、自己的通話紀錄、DSC 的回送(第三十一輪改:原本往上捲著時自己送出也不捲)', async () => {
    const { el, client, ws, log, m } = await mountWithLog();
    // 文字:伺服器把本站的文字回送(id 與本站相同)
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    await rxDsc(el, ws, 'urgency');
    expect(label(jumpOf(el))).toBe('2 則 · DSC URGENCY ↓');
    await rxText(el, ws, 'VTS, bridge, loud and clear', 's1', 'bridge');
    expect(q(el, '.log .item:last-child').classList.contains('tx')).toBe(true);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    // 通話:放開 PTT 後的本站通話紀錄
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, say again');
    expect(label(jumpOf(el))).toBe('1 則新訊息 ↓');
    const ptt = q<HTMLButtonElement>(el, 'button.ptt');
    ptt.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(client.machine.state).toBe('transmitting');
    expect(log.scrollTop).toBe(0); // 按下時還沒有紀錄,不捲
    ptt.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));
    await settle(el);
    await settle(el);
    expect(q(el, '.log .item:last-child').getAttribute('data-kind')).toBe('call');
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // DSC:伺服器把本站的 DSC 回送
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, standing by');
    expect(label(jumpOf(el))).toBe('1 則新訊息 ↓');
    await rxDsc(el, ws, 'urgency', 'PAN PAN', 's1');
    expect(q(el, '.log .item:last-child').classList.contains('tx')).toBe(true);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull(); // 自己送出的 DSC 不算未讀
    el.remove();
  });

  it('畫面保留的範圍:在底部時只留最近 60 則;往上捲著時不移除舊的 —— 來了 70 則,則數是 70,正在看的與未讀的(含那一則 DSC)都還在;回到底部後下一則到達才回到 60 則', async () => {
    const { el, ws, log, m } = await mountWithLog();
    const texts = (): string[] => [...log.querySelectorAll('.item .text')].map((n) => n.textContent ?? '');
    const send = (from: number, to: number, prefix: string): void => {
      for (let i = from; i <= to; i++) ws.json({ type: 'vhf', kind: 'text', id: 's2', station: 'VTS', channel: '16', text: `${prefix}${i}` });
    };
    expect(VHF_LOG_KEEP).toBe(60);
    // 在底部:紀錄共 66 則(連線訊息 + 5 + 60),畫面只留最近 60 則(與第三十一輪之前相同)
    send(1, 60, 'B');
    await settle(el);
    expect(log.querySelectorAll('.item').length).toBe(60);
    expect(texts()[0]).toBe('VTS:B1');
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 往上捲著時來 70 則:則數是 70;舊的不移除(60 + 70 = 130 則都在),使用者正在看的那一則還是同一個節點
    scrollUp(log);
    const reading = log.querySelector('.item')!;
    send(1, 64, 'K');
    await settle(el);
    expect(label(jumpOf(el))).toBe('64 則新訊息 ↓');
    for (let i = 65; i <= 70; i++) await rxText(el, ws, `K${i}`);
    expect(label(jumpOf(el))).toBe('70 則新訊息 ↓');
    expect(log.querySelectorAll('.item').length).toBe(130);
    expect(reading.isConnected).toBe(true);
    expect(reading.querySelector('.text')?.textContent).toBe('VTS:B1');
    expect(log.querySelector('.item')).toBe(reading);
    expect(log.scrollTop).toBe(0);
    // 未讀的 DSC DISTRESS 之後再來 65 則(超過 60):那一則仍在畫面上(提示與徽章寫「含 DSC DISTRESS」,要讀得到內容)
    await rxDsc(el, ws, 'distress', 'MAYDAY position 22-33N');
    send(71, 135, 'K');
    await settle(el);
    expect(label(jumpOf(el))).toBe('136 則 · DSC DISTRESS ↓');
    expect(badgeOf(el)!.textContent).toBe('DSC 遇險');
    const dsc = log.querySelector('.item[data-kind="dsc"]');
    expect(dsc).not.toBeNull();
    expect(dsc!.classList.contains('alarm')).toBe(true);
    expect(dsc!.querySelector('.text')?.textContent).toContain('MAYDAY position 22-33N');
    expect(log.querySelectorAll('.item').length).toBe(196);
    // 點提示:捲到最新一則、提示與徽章消失;那一則 DSC 還在(往上捲找得到),畫面還沒有回到 60 則
    jumpOf(el)!.click();
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    expect(log.querySelector('.item[data-kind="dsc"]')).toBe(dsc);
    expect(log.querySelectorAll('.item').length).toBe(196);
    // 與紀錄無關的更新(音量)不改變畫面保留的範圍
    const vol = q<HTMLInputElement>(el, '.volume input');
    vol.value = '40';
    vol.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    expect(log.querySelectorAll('.item').length).toBe(196);
    // 在底部時下一則到達:回到最近 60 則(舊的從最上面移除),仍在底部
    await rxText(el, ws, 'after');
    expect(log.querySelectorAll('.item').length).toBe(60);
    expect(texts().at(-1)).toBe('VTS:after');
    expect(texts()[0]).toBe('VTS:K77');
    expect(reading.isConnected).toBe(false);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    el.remove();
  });

  it('往上捲著時超過狀態機保留的 200 則:最舊的才被移除,則數照樣對;節點跟著訊息走(以 seq 為 key)', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    await rxDsc(el, ws, 'urgency', 'PAN PAN');
    for (let i = 1; i <= 150; i++) ws.json({ type: 'vhf', kind: 'text', id: 's2', station: 'VTS', channel: '16', text: `K${i}` });
    await settle(el);
    // 連線訊息 + 5 + DSC + 150 = 157 則,全部在畫面上
    expect(log.querySelectorAll('.item').length).toBe(157);
    expect(label(jumpOf(el))).toBe('151 則 · DSC URGENCY ↓');
    const nodeOf = (t: string): Element => [...log.querySelectorAll('.item')].find((it) => it.querySelector('.text')?.textContent === `VTS:${t}`)!;
    const k100 = nodeOf('K100');
    const first = log.querySelector('.item')!;
    // 再來 100 則:狀態機只留最近 200 則,最舊的 57 則(含那一則 DSC)被移除;K100 那個節點仍是 K100(瀏覽器因此能把使用者在看的留在原位)
    for (let i = 151; i <= 250; i++) ws.json({ type: 'vhf', kind: 'text', id: 's2', station: 'VTS', channel: '16', text: `K${i}` });
    await settle(el);
    expect(log.querySelectorAll('.item').length).toBe(200);
    expect(label(jumpOf(el))).toBe('251 則 · DSC URGENCY ↓');
    expect(log.querySelector('.item .text')?.textContent).toBe('VTS:K51');
    expect(first.isConnected).toBe(false);
    expect(k100.isConnected).toBe(true);
    expect(k100.querySelector('.text')?.textContent).toBe('VTS:K100');
    expect(log.querySelector('.item[data-kind="dsc"]')).toBeNull(); // 超過狀態機的上限時那一則 DSC 才不在面板裡(文件第 6 節的限制)
    expect(log.scrollTop).toBe(0);
    el.remove();
  });

  it('換 client(元件移除後重新接上、建立新的 client)→ 未讀歸零', async () => {
    const el = await mount({ url: 'ws://host:8767/', station: 'bridge', clientOptions: { webSocketFactory: (url: string) => new FakeWebSocket(url) as unknown as WebSocket, detectPlayback: () => 'none' } });
    const log = q<HTMLElement>(el, '.log');
    const m = fakeLogMetrics(log);
    const ws1 = FakeWebSocket.instances.at(-1)!;
    await joined(el, ws1);
    for (let i = 1; i <= 5; i++) await rxText(el, ws1, `VTS 先前的訊息 ${i}`);
    scrollUp(log);
    await rxText(el, ws1, 'Bridge, VTS, do you read');
    await rxDsc(el, ws1, 'distress', 'MAYDAY');
    expect(label(jumpOf(el))).toBe('2 則 · DSC DISTRESS ↓');
    expect(badgeOf(el)).not.toBeNull();
    const first = el.client;
    el.remove();
    document.body.appendChild(el);
    await settle(el);
    expect(el.client).not.toBe(first);
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    expect(srStatus(el)).toBe('');
    // 新的 client 的紀錄從頭開始、貼底
    const ws2 = FakeWebSocket.instances.at(-1)!;
    expect(ws2).not.toBe(ws1);
    await joined(el, ws2);
    for (let i = 1; i <= 3; i++) await rxText(el, ws2, `新連線的訊息 ${i}`);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    el.remove();
  });

  it('注入的 client 換成另一個 → 未讀歸零', async () => {
    const { el, ws, log } = await mountWithLog();
    scrollUp(log);
    await rxDsc(el, ws, 'urgency');
    expect(label(jumpOf(el))).toBe('1 則 · DSC URGENCY ↓');
    el.client = makeClient().client;
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    expect(badgeOf(el)).toBeNull();
    el.remove();
  });

  it('紀錄列的外框改變(ResizeObserver):貼底時重新捲到底;往上捲著而變高到看得到底部時,未讀歸零', async () => {
    let fire: (() => void) | null = null;
    class FakeResizeObserver {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    try {
      const { el, ws, log, m } = await mountWithLog();
      expect(fire).not.toBeNull();
      // 貼底時紀錄列變矮(壓縮生效):重新捲到底(第二十九輪 L4 的行為,照舊)
      log.scrollTop = m.bottom() - m.visible;
      m.visible = 20;
      fire!();
      expect(log.scrollTop).toBe(m.bottom());
      m.visible = 35;
      // 往上捲著、有未讀;紀錄列變矮:不拉回、未讀還在
      scrollUp(log);
      await rxDsc(el, ws, 'distress');
      expect(label(jumpOf(el))).toBe('1 則 · DSC DISTRESS ↓');
      m.visible = 20;
      fire!();
      await settle(el);
      expect(log.scrollTop).toBe(0);
      expect(label(jumpOf(el))).toBe('1 則 · DSC DISTRESS ↓');
      // 紀錄列變高到整段都看得到(沒有捲動事件):算看到了
      m.visible = 400;
      fire!();
      await settle(el);
      expect(jumpOf(el)).toBeNull();
      expect(badgeOf(el)).toBeNull();
      el.remove();
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal('WebSocket', FakeWebSocket);
    }
  });

  it('面板被藏起來時(高度 0,量不到)不把未讀清掉:往上捲著的繼續記未讀;原本貼底的,重新顯示後仍貼底', async () => {
    // 完整教官站切到「重播檢視」分頁時整個即時畫面是 display: none:紀錄列的高度變成 0(ResizeObserver 會觸發),重新顯示時瀏覽器把捲動位置歸零
    let fire: (() => void) | null = null;
    class FakeResizeObserver {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    try {
      const { el, ws, log, m } = await mountWithLog();
      scrollUp(log);
      await rxDsc(el, ws, 'distress');
      expect(label(jumpOf(el))).toBe('1 則 · DSC DISTRESS ↓');
      // 藏起來
      m.visible = 0;
      fire!();
      log.dispatchEvent(new Event('scroll'));
      await settle(el);
      expect(label(jumpOf(el))).toBe('1 則 · DSC DISTRESS ↓');
      expect(badgeOf(el)).not.toBeNull();
      // 藏著時又來一則:繼續記未讀(不當成「在底部」)
      await rxText(el, ws, 'Bridge, VTS, do you read');
      expect(label(jumpOf(el))).toBe('2 則 · DSC DISTRESS ↓');
      // 重新顯示:未讀還在
      m.visible = 35;
      fire!();
      await settle(el);
      expect(label(jumpOf(el))).toBe('2 則 · DSC DISTRESS ↓');
      expect(log.scrollTop).toBe(0);
      // 回到底部(貼底)之後再藏起來、來一則、重新顯示:沒有提示,重新顯示後捲到最新一則
      jumpOf(el)!.click();
      await settle(el);
      expect(jumpOf(el)).toBeNull();
      m.visible = 0;
      log.scrollTop = 0;
      fire!();
      log.dispatchEvent(new Event('scroll'));
      await rxText(el, ws, 'Bridge, VTS, roger');
      expect(jumpOf(el)).toBeNull();
      log.scrollTop = 0;
      m.visible = 35;
      fire!();
      await settle(el);
      expect(log.scrollTop).toBe(m.bottom());
      expect(jumpOf(el)).toBeNull();
      // 再往上捲、藏起來(只有捲動事件,沒有新訊息)、重新顯示後來一則:仍是往上捲著(記未讀、不拉回)
      scrollUp(log);
      m.visible = 0;
      log.dispatchEvent(new Event('scroll'));
      m.visible = 35;
      await rxText(el, ws, 'Bridge, VTS, one more');
      expect(label(jumpOf(el))).toBe('1 則新訊息 ↓');
      expect(log.scrollTop).toBe(0);
      el.remove();
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal('WebSocket', FakeWebSocket);
    }
  });

  it('紀錄列的捲軸佔寬度時(Windows 的傳統捲軸)把寬度交給樣式,提示往左讓出捲軸', async () => {
    const { el, ws, log } = await mountWithLog();
    const wrap = q<HTMLElement>(el, '.log-wrap');
    expect(wrap.style.getPropertyValue('--brm-vhf-log-sb')).toBe('0px');
    Object.defineProperty(log, 'offsetWidth', { configurable: true, get: () => 326 });
    Object.defineProperty(log, 'clientWidth', { configurable: true, get: () => 311 });
    await rxText(el, ws, 'Bridge, VTS, do you read');
    expect(wrap.style.getPropertyValue('--brm-vhf-log-sb')).toBe('15px');
    const ctor = customElements.get('brm-vhf') as unknown as { styles: CSSResultGroup };
    const flat = (g: CSSResultGroup): string => (Array.isArray(g) ? g.map((x) => flat(x as CSSResultGroup)).join('\n') : (g as CSSResult).cssText);
    expect(flat(ctor.styles)).toMatch(/\.log-jump \{[^}]*right:\s*calc\(var\(--brm-vhf-log-sb, 0px\) \+ 2px\)/);
    el.remove();
  });

  it('面板被藏起來的期間有更新(來一則訊息):捲軸的寬度不被寫成 0;重新顯示時(ResizeObserver)再量一次', async () => {
    let fire: (() => void) | null = null;
    class FakeResizeObserver {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    try {
      const { el, ws, log, m } = await mountWithLog();
      const wrap = q<HTMLElement>(el, '.log-wrap');
      const sb = (): string => wrap.style.getPropertyValue('--brm-vhf-log-sb');
      // 傳統捲軸 15 px;面板被藏起來時瀏覽器量到的寬度都是 0
      let scrollbar = 15;
      Object.defineProperty(log, 'offsetWidth', { configurable: true, get: () => (m.visible === 0 ? 0 : 326) });
      Object.defineProperty(log, 'clientWidth', { configurable: true, get: () => (m.visible === 0 ? 0 : 326 - scrollbar) });
      scrollUp(log);
      await rxDsc(el, ws, 'distress');
      expect(sb()).toBe('15px');
      // 藏起來(完整教官站切到「重播檢視」)→ 這時來一則(元件更新一次)
      m.visible = 0;
      fire!();
      await rxText(el, ws, 'Bridge, VTS, do you read');
      expect(label(jumpOf(el))).toBe('2 則 · DSC DISTRESS ↓');
      expect(sb()).toBe('15px');
      // 重新顯示:沒有元件更新,由 ResizeObserver 重量(這裡捲軸換成 17 px,確認真的重量了)
      m.visible = 35;
      scrollbar = 17;
      fire!();
      expect(sb()).toBe('17px');
      el.remove();
    } finally {
      vi.unstubAllGlobals();
      vi.stubGlobal('WebSocket', FakeWebSocket);
    }
  });

  it('滑鼠點提示不搬動焦點:打字到一半(焦點在文字欄)點提示,焦點留在文字欄;焦點原本就在提示上(鍵盤)才交給紀錄列', async () => {
    const { el, ws, log, m } = await mountWithLog();
    const input = q<HTMLInputElement>(el, '.text-row input');
    const focusLog = vi.spyOn(log, 'focus');
    scrollUp(log);
    input.focus();
    input.value = 'Roger VTS,';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await rxText(el, ws, 'Bitumen One, say again your ETA');
    expect(el.shadowRoot!.activeElement).toBe(input);
    let jump = jumpOf(el)!;
    // 按下時「取得焦點」的預設行為被取消(真實瀏覽器因此不把焦點從文字欄移到按鈕)
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    jump.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    jump.click();
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 焦點沒有被搬到紀錄列:接著打的字仍進文字欄(焦點離開文字欄的話空白鍵就是 PTT),草稿還在
    expect(focusLog).not.toHaveBeenCalled();
    expect(el.shadowRoot!.activeElement).toBe(input);
    expect(input.value).toBe('Roger VTS,');
    // 鍵盤:焦點在提示上(Tab 走到)時按它 → 提示隨即消失,焦點交給紀錄列(不交的話掉回頁面)
    scrollUp(log);
    await rxText(el, ws, 'Bitumen One, VTS, over');
    jump = jumpOf(el)!;
    jump.focus();
    expect(el.shadowRoot!.activeElement).toBe(jump);
    jump.click();
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    expect(focusLog).toHaveBeenCalledTimes(1);
    expect(focusLog).toHaveBeenCalledWith({ preventScroll: true });
    el.remove();
  });

  it('觸控在提示上拖曳:超過容差(15 px)後捲的是紀錄列,放開後的 click 不算點;容差內的輕點照常捲到最新一則;滑鼠拖曳不捲;touchmove 取消預設行為', async () => {
    const { el, ws, log, m } = await mountWithLog();
    const pointer = (type: string, y: number, pointerType = 'touch', id = 7): Event => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(ev, { pointerId: { value: id }, pointerType: { value: pointerType }, clientY: { value: y } });
      return ev;
    };
    // 真實的點擊(滑鼠 / 觸控)其 click 的 detail ≥ 1;鍵盤觸發的與 element.click() 是 0
    const tapClick = (): Event => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, do you read');
    await rxText(el, ws, 'Bridge, VTS, over');
    let jump = jumpOf(el)!;
    // 手指按在提示上往上拖:容差(15 px,與 Chromium 相同)之內不捲,超過之後紀錄列跟著手指往下捲(與直接拖紀錄列同方向)
    jump.dispatchEvent(pointer('pointerdown', 100));
    jump.dispatchEvent(pointer('pointermove', 90));
    expect(log.scrollTop).toBe(0);
    jump.dispatchEvent(pointer('pointermove', 70));
    expect(log.scrollTop).toBe(15);
    jump.dispatchEvent(pointer('pointermove', 60));
    expect(log.scrollTop).toBe(25);
    // 別的指頭的移動不算
    jump.dispatchEvent(pointer('pointermove', 10, 'touch', 8));
    expect(log.scrollTop).toBe(25);
    jump.dispatchEvent(pointer('pointerup', 60));
    log.dispatchEvent(new Event('scroll'));
    // 放開後瀏覽器若仍送出 click:不算點,提示還在、位置不變
    jump.dispatchEvent(tapClick());
    await settle(el);
    expect(log.scrollTop).toBe(25);
    expect(label(jumpOf(el))).toBe('2 則新訊息 ↓');
    // 放開之後的移動不再捲
    jump.dispatchEvent(pointer('pointermove', 20));
    expect(log.scrollTop).toBe(25);
    // 往下拖(手指往下 35 px = 容差 15 + 20):紀錄列往上捲 20 px
    jump.dispatchEvent(pointer('pointerdown', 50));
    jump.dispatchEvent(pointer('pointermove', 85));
    jump.dispatchEvent(pointer('pointercancel', 85));
    expect(log.scrollTop).toBe(5);
    // 拖曳之後(瀏覽器沒有送 click)鍵盤照常:Enter / 空白鍵的 click(detail 0)捲到最新一則
    jump.click();
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 輕點(移動在容差內):照常捲到最新一則
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, one more');
    jump = jumpOf(el)!;
    jump.dispatchEvent(pointer('pointerdown', 100));
    jump.dispatchEvent(pointer('pointermove', 96));
    jump.dispatchEvent(pointer('pointerup', 96));
    jump.dispatchEvent(tapClick());
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 滑鼠按住拖曳:不捲(滑鼠用滾輪),放開的 click 照常算點
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, last');
    jump = jumpOf(el)!;
    jump.dispatchEvent(pointer('pointerdown', 100, 'mouse', 1));
    jump.dispatchEvent(pointer('pointermove', 60, 'mouse', 1));
    expect(log.scrollTop).toBe(0);
    jump.dispatchEvent(pointer('pointerup', 60, 'mouse', 1));
    jump.dispatchEvent(tapClick());
    await settle(el);
    expect(log.scrollTop).toBe(m.bottom());
    expect(jumpOf(el)).toBeNull();
    // 拖到底(提示在拖曳途中消失)之後,下一個提示的輕點不受上一次拖曳影響
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, again');
    jump = jumpOf(el)!;
    jump.dispatchEvent(pointer('pointerdown', 100));
    jump.dispatchEvent(pointer('pointermove', 100 - m.bottom() - 20));
    log.dispatchEvent(new Event('scroll'));
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    scrollUp(log);
    await rxText(el, ws, 'Bridge, VTS, and again');
    jump = jumpOf(el)!;
    // 上一次那一指沒有在按鈕上放開(按鈕先消失了):同一個指標之後在新的提示上移動(觸控筆懸停)不捲
    jump.dispatchEvent(pointer('pointermove', 40));
    expect(log.scrollTop).toBe(0);
    jump.dispatchEvent(pointer('pointerdown', 100));
    jump.dispatchEvent(pointer('pointerup', 100));
    jump.dispatchEvent(tapClick());
    await settle(el);
    expect(jumpOf(el)).toBeNull();
    expect(log.scrollTop).toBe(m.bottom());
    // 提示上的 touchmove 一律取消預設行為(非被動):拖到底、提示在拖曳途中消失時,剩下的移動不會變成瀏覽器的捲動手勢而吞掉下一次輕點
    const tm = new Event('touchmove', { bubbles: true, cancelable: true });
    jump.dispatchEvent(tm);
    expect(tm.defaultPrevented).toBe(true);
    // 樣式:提示上的觸控不交給瀏覽器平移(移動事件才會一直送來)
    const ctor = customElements.get('brm-vhf') as unknown as { styles: CSSResultGroup };
    const flat = (g: CSSResultGroup): string => (Array.isArray(g) ? g.map((x) => flat(x as CSSResultGroup)).join('\n') : (g as CSSResult).cssText);
    expect(flat(ctor.styles).replace(/\/\*[\s\S]*?\*\//g, '')).toMatch(/\.log-jump \{[^}]*touch-action:\s*none/);
    el.remove();
  });
});
