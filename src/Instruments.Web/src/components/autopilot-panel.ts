// 自動舵面板:開/關、設定航向(±1/±10 與輸入框、採用現在航向)、ROT 限制;送 autopilot 指令。開關狀態以 autopilot-changed 事件通知 <brm-app>
// (舵輪的自動舵鎖定、航向方塊的「設定」)。
// 以核心回報的自動舵狀態為準(第三十二輪,E08;docs/design/web-layout.md 第 2.1 節、sensors-alerts.md 第 2.3 節):<brm-app> 把 state.autopilot
// 傳進 core。核心有回報時,面板的開關、設定航向與 ROT 限制跟著核心 —— 時間表、教官站、另一個站接上自動舵、核心脫開(電羅經 / 自動舵失效)、
// 重設、重載情境、倒帶都一樣;所以時間表接上之後學員第一次按開關就是「關」。本站送出指令後等核心回報一致(或逾時 AUTOPILOT_PENDING_MS)
// 之前顯示本地值,畫面不會跳回舊值再跳到新值;輸入框打字中(還沒送出)不被核心的值蓋掉。自動舵未接上時設定航向與 ROT 限制是本地的預設值
// (核心未接上時的設定航向沒有作用;接上時以現在航向為設定值)。核心沒有回報(Python 參考伺服器)時維持本地狀態(原本的行為);
// available = false(電羅經或自動舵失效)時停用「開」並標「不可用」。
// 核心脫開或拒絕時本地值立即讓位(第三十二輪審查後修正):核心回報 available = false(autopilotTripped 只在此時發生),
// 或 <brm-app> 收到本站 / 他站 autopilot 指令的 commandRejected(例如應急操舵中要求接上)時,未確認的指令作廢、立即以核心為準,
// 不等 AUTOPILOT_PENDING_MS —— 電羅經失效時舵輪不會被鎖住 2 s。

import { LitElement, html, css, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { dispatchCommand, tileStyles } from './shared.js';
import { autopilotCommand } from '../lib/command.js';
import { formatHeading } from '../lib/format.js';
import { clamp, normalizeHeading } from '../lib/angles.js';
import type { AutopilotStatus } from '../types/alerts.js';

/**
 * 送出指令後等核心回報一致的上限(ms)。核心以 25 Hz(每 40 ms)廣播狀態(SimCore.Host 啟動訊息與 WebSocketStateServer)、
 * 指令在下一步(20 ms)生效,區網上通常 0.1 s 內就一致;2 s 與「資料逾時」的門檻(app.ts 的 STALE_MS)相同:比偶發的延遲
 * (GC、WebView 忙碌)長,又短到另一個站同時改的值很快就看得出來。逾時後以核心為準。核心脫開(available = false)
 * 與核心拒絕(commandRejected)不等逾時,立即以核心為準(見 syncFromCore、coreRejected)。
 */
export const AUTOPILOT_PENDING_MS = 2000;

/** 整數設定航向 0–359(359.5 以上進位成 0 而不是 360:否則與核心回報的 0 永遠比對不上,輸入框顯示「360」直到逾時) */
export function roundHeading(h: number): number {
  return Math.round(normalizeHeading(h)) % 360;
}

export interface AutopilotChangedDetail {
  enabled: boolean;
  heading: number;
  rotLimit: number;
}

@customElement('brm-autopilot')
export class AutopilotPanel extends LitElement {
  static override styles = [
    tileStyles,
    css`
      :host {
        /* 尺寸容器:操船台只佔左欄寬度後這一格在 1366 寬時約 200 px(@container) */
        container-type: inline-size;
      }
      .panel {
        height: 100%;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .toggle {
        font-weight: 700;
        font-size: 14px;
        min-height: 34px;
      }
      .toggle.on {
        background: var(--ob-accent);
        color: var(--ob-text-on-accent);
        border-color: var(--ob-accent-strong);
      }
      .set {
        display: grid;
        grid-template-columns: auto auto 1fr auto auto;
        gap: 3px;
        align-items: center;
      }
      .set input {
        width: 100%;
        text-align: center;
        font-size: 18px;
        font-weight: 600;
        min-width: 0;
      }
      .rot {
        display: flex;
        align-items: center;
        /* 放不下一行時(1093 / 1152 寬、面板出現捲軸後內容寬約 132–139 px,這一列要約 143 px)
           輸入框與「°/min」一起換到「ROT 限制」下一行,不超出面板右緣;字級與輸入框大小不變 */
        flex-wrap: wrap;
        gap: 2px 6px;
      }
      .rot .value {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
      }
      .rot input {
        width: 56px;
        text-align: center;
      }
      .cur {
        display: flex;
        justify-content: space-between;
        align-items: center;
        /* 放不下時「採用現在航向」鈕換到下一行(不擠壓文字、不被裁掉) */
        flex-wrap: wrap;
        gap: 2px 6px;
        font-size: 11px;
        color: var(--ob-text-secondary);
      }
      /* 窄格(內容寬 < 240 px):±1 / ±10 鈕與航向輸入框只縮左右內距,整列留在格內;字級與鈕 / 輸入框的高度不變 */
      @container (max-width: 240px) {
        .panel {
          gap: 4px;
        }
        .set button {
          padding: 4px 4px;
          min-width: 0;
        }
        .set input {
          padding: 3px 2px;
        }
      }
      /* 更窄(< 180 px,1093 寬的視窗):±10 移到第二列(−10 在左半、+10 在右半),第一列是 −1、航向輸入框、+1,輸入框放得下三位數;
         面板比格子高時(1093×614 約多 29 px、出現捲軸時 44 px)在面板內捲動,「採用現在航向」不被格子裁掉 */
      @container (max-width: 180px) {
        .panel {
          overflow-y: auto;
          scrollbar-width: thin;
        }
        .set {
          grid-template-columns: auto 1fr 1fr auto;
          grid-template-areas:
            'm1 in in p1'
            'm10 m10 p10 p10';
        }
        .set .m10 {
          grid-area: m10;
        }
        .set .m1 {
          grid-area: m1;
        }
        .set input {
          grid-area: in;
        }
        .set .p1 {
          grid-area: p1;
        }
        .set .p10 {
          grid-area: p10;
        }
      }
    `,
  ];

  /** 目前航向(供「採用現在航向」) */
  @property({ type: Number }) heading = 0;
  @property({ type: Number }) rotLimitMax = 60;
  /** 核心回報的自動舵可用性(state.autopilot.available;核心未回報時 true) */
  @property({ type: Boolean }) available = true;
  /** 核心回報的自動舵狀態(state.autopilot);undefined = 核心沒有回報(Python 參考伺服器),面板維持本地狀態 */
  @property({ attribute: false }) core: AutopilotStatus | undefined = undefined;

  @state() private enabled = false;
  @state() private setHeading = 0;
  @state() private rotLimit = 15;

  /** 本站送出、核心還沒回報一致的指令(until 之後以核心為準) */
  private pending: { enabled: boolean; heading: number; rotLimit: number; until: number } | null = null;
  /** 輸入框打字中(input 之後、change / blur 之前):核心的值不蓋掉 */
  private headingDraft = false;
  private rotDraft = false;
  /** 時鐘(ms;測試可換) */
  now: () => number = () => performance.now();

  /** 由外部(重設、切換資料來源、手動舵令)關閉自動舵;核心有回報時下一筆狀態再以核心為準 */
  disable(): void {
    this.pending = null;
    if (!this.enabled) return;
    this.enabled = false;
    this.notify();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('core')) this.syncFromCore();
  }

  /**
   * 核心拒絕了 autopilot 指令(<brm-app> 收到 commandRejected,command = autopilot;例如應急操舵中要求接上、自動舵不可用):
   * 未確認的指令作廢,立即以核心最後回報的狀態為準(不等 AUTOPILOT_PENDING_MS)。核心只拒絕「接上」的要求,被拒絕時核心是未接上。
   * 拒絕的是另一個站的指令時本站的未確認指令也一併作廢:之後核心照做時下一筆狀態仍會跟著(只少了本地值先行)。
   */
  coreRejected(): void {
    if (!this.pending) return;
    this.pending = null;
    this.syncFromCore();
  }

  /** 以核心回報的狀態更新面板(本站有未確認的指令、或輸入框打字中時,那些值先不動) */
  private syncFromCore(): void {
    const c = this.core;
    if (!c) return;
    const coreHeading = roundHeading(c.setHeading);
    const coreRot = Math.round(c.rotLimit_degPerMin);
    const p = this.pending;
    if (p) {
      const confirmed = c.enabled === p.enabled && (!p.enabled || (coreHeading === p.heading && coreRot === p.rotLimit));
      // 核心回報不可用(電羅經 / 自動舵失效,核心已脫開且拒絕接上):未確認的指令不可能生效,立即讓位
      if (!confirmed && c.available !== false && this.now() < p.until) return;
      this.pending = null;
    }
    let changed = false;
    if (this.enabled !== c.enabled) {
      this.enabled = c.enabled;
      changed = true;
    }
    if (c.enabled) {
      if (!this.headingDraft && this.setHeading !== coreHeading) {
        this.setHeading = coreHeading;
        changed = true;
      }
      if (!this.rotDraft && this.rotLimit !== coreRot) {
        this.rotLimit = coreRot;
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  private notify(): void {
    const detail: AutopilotChangedDetail = { enabled: this.enabled, heading: this.setHeading, rotLimit: this.rotLimit };
    this.dispatchEvent(new CustomEvent<AutopilotChangedDetail>('autopilot-changed', { detail, bubbles: true, composed: true }));
  }

  private send(): void {
    this.pending = { enabled: this.enabled, heading: this.setHeading, rotLimit: this.rotLimit, until: this.now() + AUTOPILOT_PENDING_MS };
    dispatchCommand(this, autopilotCommand({ enabled: this.enabled, heading: this.setHeading, rotLimit: this.rotLimit }));
    this.notify();
  }

  private toggle(): void {
    if (!this.enabled) {
      // 開啟時以現在航向為設定值(避免瞬間大轉向),使用者再調整
      this.setHeading = roundHeading(this.heading);
    }
    this.enabled = !this.enabled;
    this.send();
  }

  private adjust(delta: number): void {
    this.setHeading = roundHeading(this.setHeading + delta);
    if (this.enabled) this.send();
    else this.notify();
  }

  private onHeadingInput(ev: Event): void {
    this.headingDraft = false;
    const v = Number((ev.target as HTMLInputElement).value);
    if (!Number.isFinite(v)) return;
    this.setHeading = roundHeading(v);
    if (this.enabled) this.send();
    else this.notify();
  }

  private onRotInput(ev: Event): void {
    this.rotDraft = false;
    const v = Number((ev.target as HTMLInputElement).value);
    if (!Number.isFinite(v)) return;
    this.rotLimit = Math.round(clamp(v, 1, this.rotLimitMax));
    if (this.enabled) this.send();
    else this.notify();
  }

  private useCurrent(): void {
    this.setHeading = roundHeading(this.heading);
    if (this.enabled) this.send();
    else this.notify();
  }

  override render() {
    return html`
      <div class="panel">
        <div class="panel-title"><span>自動舵 AUTOPILOT</span><span class="label ${this.available ? '' : 'alarm'}">${this.available ? (this.enabled ? 'AUTO' : 'HAND') : '不可用'}</span></div>
        <button class="toggle ${this.enabled ? 'on' : ''}" aria-pressed=${this.enabled} ?disabled=${!this.available && !this.enabled} title=${this.available ? '' : '電羅經或自動舵失效,自動舵不可啟用'} @click=${this.toggle}>
          ${this.enabled ? '自動舵 開' : this.available ? '自動舵 關' : '自動舵 不可用'}
        </button>
        <div class="set">
          <button class="m10" title="−10°" @click=${() => this.adjust(-10)}>−10</button>
          <button class="m1" title="−1°" @click=${() => this.adjust(-1)}>−1</button>
          <input
            type="number"
            min="0"
            max="359"
            step="1"
            aria-label="設定航向"
            .value=${String(this.setHeading)}
            @input=${() => (this.headingDraft = true)}
            @blur=${() => (this.headingDraft = false)}
            @change=${this.onHeadingInput}
          />
          <button class="p1" title="+1°" @click=${() => this.adjust(1)}>+1</button>
          <button class="p10" title="+10°" @click=${() => this.adjust(10)}>+10</button>
        </div>
        <div class="rot">
          <span class="label">ROT 限制</span>
          <span class="value">
            <input
              type="number"
              min="1"
              max=${this.rotLimitMax}
              step="1"
              aria-label="ROT 限制"
              .value=${String(this.rotLimit)}
              @input=${() => (this.rotDraft = true)}
              @blur=${() => (this.rotDraft = false)}
              @change=${this.onRotInput}
            />
            <span class="label">°/min</span>
          </span>
        </div>
        <div class="cur">
          <span>設定 HDG ${formatHeading(this.setHeading)} · 現在 ${formatHeading(this.heading)}</span>
          <button @click=${this.useCurrent}>採用現在航向</button>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'brm-autopilot': AutopilotPanel;
  }
  interface HTMLElementEventMap {
    'autopilot-changed': CustomEvent<AutopilotChangedDetail>;
  }
}
