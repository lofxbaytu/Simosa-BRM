// VHF 面板(<brm-vhf>)案例共用的步驟(第三十一輪「往上捲著時的新訊息提示」;specs/01-bridge、02-instructor):
//  - VhfPeer:測試端直接連核心的 VHF 轉送伺服器當另一站(送文字 / DSC;Node 22 內建 WebSocket,協定見 src/Contracts/vhf-protocol.md)。
//    大量訊息(超過畫面保留的 60 則)由它送,不必開第二個頁面逐則打字;
//  - vhfGeometry:面板各部分的外框(版面有沒有因為提示而改變)、提示與標題列徽章的位置;
//  - expectSameBoxes / expectJumpInsideLog / expectBadgeInTitle:提示不佔版面、落在紀錄列的範圍內,徽章不讓標題列變高也不碰到連線藥丸。
import { expect, type Locator, type Page } from '@playwright/test';
import { vhfWsUrl, type E2eEnv } from './env.ts';

/** 測試端的 VHF 站(加入 CH16;不經瀏覽器) */
export class VhfPeer {
  /** 這一站收到的 VHF 訊息(kind、發話 / 送出的站名、文字;依到達順序),例如確認另一站「沒有」發話時看有沒有 pttStart */
  readonly heard: Array<{ kind: string; station: string | undefined; text: string | undefined }> = [];

  private constructor(
    private readonly ws: WebSocket,
    readonly station: string,
  ) {
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const m = JSON.parse(ev.data) as { kind?: string; station?: string; text?: string };
        if (m.kind) this.heard.push({ kind: m.kind, station: m.station, text: m.text });
      } catch {
        /* 不是 JSON:略過 */
      }
    });
  }

  static join(env: E2eEnv, station: string, channel = '16', timeoutMs = 10_000): Promise<VhfPeer> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(vhfWsUrl(env));
      const timer = setTimeout(() => reject(new Error(`VHF 站 ${station} 加入逾時`)), timeoutMs);
      ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'vhf', kind: 'join', station, channel, watch: [] })));
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`VHF 轉送伺服器 ${vhfWsUrl(env)} 連線失敗`));
      });
      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          if ((JSON.parse(ev.data) as { kind?: string }).kind === 'joined') {
            clearTimeout(timer);
            resolve(new VhfPeer(ws, station));
          }
        } catch {
          /* 不是 JSON:略過 */
        }
      });
    });
  }

  text(text: string, channel = '16'): void {
    this.ws.send(JSON.stringify({ type: 'vhf', kind: 'text', channel, text }));
  }

  dsc(category: 'distress' | 'urgency' | 'safety' | 'routine', text = ''): void {
    this.ws.send(JSON.stringify({ type: 'vhf', kind: 'dsc', category, ...(text ? { text } : {}) }));
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* 已關 */
    }
  }
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VhfGeometry {
  /** 面板各部分的外框(不含提示與徽章):有沒有提示都應該相同 */
  boxes: Record<'host' | 'title' | 'titleLabel' | 'status' | 'pill' | 'channels' | 'ptt' | 'logBox' | 'textRow' | 'input' | 'send' | 'dsc' | 'distress' | 'urgency', Box | null>;
  /** 收發狀態燈(文字會變,寬度不固定;另外看) */
  lamp: Box | null;
  /** 標題列副標「角色扮演頻道」的外框(徽章疊在這個位置) */
  subtitle: Box | null;
  /** 「N 則新訊息 ↓」提示 */
  jump: Box | null;
  /** 標題列的未讀 DSC 徽章 */
  badge: Box | null;
  /** 紀錄列內容區的右緣(不含捲軸) */
  logContentRight: number;
  log: { scrollTop: number; clientHeight: number; scrollHeight: number };
  /** 完整落在紀錄列可見範圍內的訊息(由上到下的文字) */
  visible: string[];
}

/** 量 VHF 面板(vhf 是 brm-vhf 的定位器) */
export function vhfGeometry(vhf: Locator): Promise<VhfGeometry> {
  return vhf.evaluate((host) => {
    const sr = host.shadowRoot!;
    const round = (n: number): number => Math.round(n * 100) / 100;
    const box = (el: Element | null): { x: number; y: number; width: number; height: number } | null => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) };
    };
    const log = sr.querySelector<HTMLElement>('.log')!;
    const lb = log.getBoundingClientRect();
    const title = sr.querySelector('.tile-title');
    return {
      boxes: {
        host: box(host),
        title: box(title),
        titleLabel: box(title?.firstElementChild ?? null),
        status: box(sr.querySelector('.status')),
        pill: box(sr.querySelector('.status .pill')),
        channels: box(sr.querySelector('.channels')),
        ptt: box(sr.querySelector('button.ptt')),
        logBox: box(sr.querySelector('.log-wrap') ?? log),
        textRow: box(sr.querySelector('.text-row')),
        input: box(sr.querySelector('.text-row input')),
        send: box(sr.querySelector('button.send')),
        dsc: box(sr.querySelector('.dsc')),
        distress: box(sr.querySelector('.dsc button.distress')),
        urgency: box(sr.querySelector('.dsc button.urgency')),
      },
      lamp: box(sr.querySelector('.status .lamp')),
      subtitle: box(sr.querySelector('.tile-title .zh')),
      jump: box(sr.querySelector('.log-jump')),
      badge: box(sr.querySelector('.unread-badge')),
      logContentRight: round(lb.left + log.clientLeft + log.clientWidth),
      log: { scrollTop: round(log.scrollTop), clientHeight: log.clientHeight, scrollHeight: log.scrollHeight },
      visible: [...log.querySelectorAll('.item')]
        .filter((it) => {
          const b = it.getBoundingClientRect();
          return b.top >= lb.top - 1 && b.bottom <= lb.bottom + 1;
        })
        .map((it) => it.querySelector('.text')?.textContent ?? ''),
    };
  });
}

/** 等頁面畫過 n 個畫面(捲動事件在下一個畫面才送) */
export function waitFrames(page: Page, n = 2): Promise<void> {
  return page.evaluate(
    (k) =>
      new Promise<void>((resolve) => {
        let i = 0;
        const step = (): void => {
          if (++i >= k) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    n,
  );
}

/** 外框改成相對於面板(host)左上角的座標(面板所在的欄捲動過時,頁面座標會不同) */
function relativeBoxes(g: VhfGeometry): Record<string, Box | null> {
  const host = g.boxes.host!;
  const round = (n: number): number => Math.round(n * 100) / 100;
  return Object.fromEntries(Object.entries(g.boxes).map(([k, b]) => [k, b ? { x: round(b.x - host.x), y: round(b.y - host.y), width: b.width, height: b.height } : null]));
}

/**
 * 面板各部分的外框與基準完全相同(提示與徽章不佔版面;量到 0.01 px)。
 * relative:只比相對於面板左上角的位置與大小 —— 面板在會捲動的欄裡(完整教官站的右欄),操作時欄被捲動過,頁面座標不能直接比。
 */
export function expectSameBoxes(now: VhfGeometry, base: VhfGeometry, label: string, options: { relative?: boolean } = {}): void {
  if (options.relative) expect(relativeBoxes(now), `${label}:VHF 面板各部分的外框(相對於面板)與沒有提示時相同`).toEqual(relativeBoxes(base));
  else expect(now.boxes, `${label}:VHF 面板各部分的外框與沒有提示時相同`).toEqual(base.boxes);
}

/**
 * 提示落在紀錄列的範圍內、不蓋到捲軸,高度不小於面板裡小按鈕的下限(22 px),而且沒有把紀錄列整個蓋住:
 * 左邊至少留 minLeftPx(時間、頻道與訊息的開頭)、蓋住的面積不到紀錄列的一半。
 */
export function expectJumpInsideLog(g: VhfGeometry, label: string, minLeftPx = 90): void {
  const j = g.jump;
  const l = g.boxes.logBox;
  expect(j, `${label}:有「N 則新訊息」提示`).not.toBeNull();
  expect(l, `${label}:有紀錄列`).not.toBeNull();
  if (!j || !l) return;
  expect(j.height, `${label}:提示的高度(px)`).toBeGreaterThanOrEqual(22);
  expect(j.x, `${label}:提示的左緣在紀錄列內`).toBeGreaterThanOrEqual(l.x - 0.5);
  expect(j.y, `${label}:提示的上緣在紀錄列內`).toBeGreaterThanOrEqual(l.y - 0.5);
  expect(j.x + j.width, `${label}:提示的右緣不超出紀錄列的內容區(不蓋到捲軸)`).toBeLessThanOrEqual(g.logContentRight + 0.5);
  expect(j.y + j.height, `${label}:提示的下緣在紀錄列內`).toBeLessThanOrEqual(l.y + l.height + 0.5);
  expect(j.x - l.x, `${label}:提示左邊留給訊息的寬度(px)`).toBeGreaterThanOrEqual(minLeftPx);
  expect((j.width * j.height) / (l.width * l.height), `${label}:提示蓋住紀錄列的面積比例`).toBeLessThan(0.5);
}

/** 標題列的徽章疊在副標的位置上、不超出副標、不碰到右邊的連線藥丸;標題列的高度與沒有徽章時相同(沒有變高或折行) */
export function expectBadgeInTitle(g: VhfGeometry, base: VhfGeometry, label: string): void {
  const b = g.badge;
  const s = g.subtitle;
  const pill = g.boxes.pill;
  const title = g.boxes.title;
  expect(b, `${label}:標題列有未讀 DSC 的徽章`).not.toBeNull();
  if (!b || !s || !pill || !title) return;
  expect(title.height, `${label}:標題列的高度(px)`).toBe(base.boxes.title!.height);
  // 副標在標題列裡的位置與大小不變(徽章不參與排版);相對於標題列比,面板所在的欄捲動過也一樣
  const inTitle = (sub: Box, t: Box): Box => ({ x: Math.round((sub.x - t.x) * 100) / 100, y: Math.round((sub.y - t.y) * 100) / 100, width: sub.width, height: sub.height });
  expect(inTitle(s, title), `${label}:副標在標題列裡的外框與沒有徽章時相同`).toEqual(inTitle(base.subtitle!, base.boxes.title!));
  expect(b.x, `${label}:徽章的左緣在副標內`).toBeGreaterThanOrEqual(s.x - 0.5);
  expect(b.x + b.width, `${label}:徽章的右緣不超出副標`).toBeLessThanOrEqual(s.x + s.width + 0.5);
  expect(b.y, `${label}:徽章的上緣在標題列內`).toBeGreaterThanOrEqual(title.y - 0.5);
  expect(b.y + b.height, `${label}:徽章的下緣在標題列內`).toBeLessThanOrEqual(title.y + title.height + 0.5);
  expect(pill.x - (b.x + b.width), `${label}:徽章右緣到連線藥丸的距離(px)`).toBeGreaterThanOrEqual(6);
  // 狀態燈與藥丸在同一行(標題列沒有折行)
  if (g.lamp) expect(Math.abs(g.lamp.y + g.lamp.height / 2 - (pill.y + pill.height / 2)), `${label}:狀態燈與連線藥丸的垂直中心差(px)`).toBeLessThanOrEqual(3);
}
