// 傾斜儀(橫搖指示;state.roll,情境 ship.roll.enabled 時才有;state.schema.json roll、docs/design/visual-client.md 第 4 節「橫搖視角」):
//  - 弧形刻度 ±30°(每 5° 刻度、每 10° 標數字),指針指向目前橫搖角 angle_deg(右傾正 → 指針偏向 S 側,即畫面上「船傾向哪一舷」);
//  - 靜傾 staticHeel_deg(迴轉離心 + 風傾的等效靜傾)以獨立的細標記顯示,動態橫搖 = angle_deg − staticHeel_deg 另列數值,靜態與動態分離判讀;
//  - 數值:橫搖角以 P/S 表示(右傾 S、左傾 P)、靜傾、動態、角速度(度/秒)與自然週期;|角度| ≥ warnAbove 以警示色、≥ alarmAbove 以警報色;
//  - 量程外的角度夾在 ±30° 指針極限,數值照實顯示。無 roll(roll 屬性 undefined)時顯示「--」(conning-bar 只在 state 有 roll 時放此方塊)。

import { LitElement, html, svg, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { conningTileStyles, tileStyles } from './shared.js';
import { formatSignedDeg } from '../lib/format.js';
import { clamp } from '../lib/angles.js';
import type { RollState } from '../types/state.js';

/** 橫搖/傾斜角以左右表示:−3.25 → "P 3.3°"、+1.5 → "S 1.5°"、0 → "0.0°";無值 "--"。 */
export function formatHeel(deg: number | undefined | null, digits = 1): string {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return '--';
  const rounded = Number(deg.toFixed(digits));
  const abs = Math.abs(rounded).toFixed(digits) + '°';
  if (rounded > 0) return `S ${abs}`;
  if (rounded < 0) return `P ${abs}`;
  return abs;
}

const W = 140;
const H = 78;
/** 指針樞軸與弧半徑(viewBox 單位) */
const CX = W / 2;
const CY = 72;
const R = 60;
/** 量程(度) */
export const INCLINOMETER_RANGE_DEG = 30;

function tip(deg: number, radius: number): [number, number] {
  const a = (clamp(deg, -INCLINOMETER_RANGE_DEG, INCLINOMETER_RANGE_DEG) * Math.PI) / 180;
  return [CX + radius * Math.sin(a), CY - radius * Math.cos(a)];
}

@customElement('brm-inclinometer')
export class Inclinometer extends LitElement {
  static override styles = [
    tileStyles,
    conningTileStyles,
    css`
      .scale {
        flex: 1;
        min-height: 40px;
      }
      .arc {
        fill: none;
        stroke: var(--ob-scale);
        stroke-width: 1.5;
      }
      .tick {
        stroke: var(--ob-scale);
      }
      .tick.minor {
        stroke: var(--ob-scale-minor);
      }
      .pointer {
        stroke: var(--ob-pointer);
        stroke-width: 3;
        stroke-linecap: round;
      }
      .pointer.warn {
        stroke: var(--ob-warning-ink);
      }
      .pointer.alarm {
        stroke: var(--ob-alarm-ink);
      }
      .static-marker {
        fill: none;
        stroke: var(--ob-order);
        stroke-width: 2;
      }
      .pivot {
        fill: var(--ob-scale);
      }
      .readouts {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 1px 8px;
        font-size: 11px;
      }
      .readouts .value {
        font-size: clamp(11px, min(0.9vw, 9cqi), 16px);
      }
      .readouts .value.main {
        font-size: clamp(12px, min(1.1vw, 11cqi), 20px);
      }
      /* 窄方塊(≤ 200 px):數值改成單欄,每項一行(兩欄時「靜傾」與「T / 速率」會被方塊右緣裁切)。conning 條單列一律單欄,見本樣式末的樣式查詢區塊 */
      @container (max-width: 200px) {
        .readouts {
          grid-template-columns: minmax(0, 1fr);
        }
        .readouts > span {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: baseline;
          gap: 0 4px;
        }
      }
      .value.warn {
        color: var(--ob-warning-ink);
      }
      /* 警報等級是「警報色的字」,與警示等級(.value.warn)同一種寫法。共用樣式的 .alarm 是徽章(紅底、深色字;shared.ts),
         這裡只改字色的話是紅底紅字,|橫搖角| ≥ 警報門檻時數值看不到(審查第三十一輪 conning 條時發現,兩列與單列都是):
         把徽章的底色、內距與圓角一併取消 */
      .value.alarm {
        color: var(--ob-alarm-ink);
        background: none;
        padding: 0;
        border-radius: 0;
      }
      /* conning 條單列:數值一律單欄、每項一行(兩欄時每欄要約 170 px 才放得下「T / 速率 12.5 s −10.5°/s」;原本 200 px 以上排兩欄,
         2560 寬的單列(方塊約 200 至 250 px)被方塊右緣裁切);放不下一行時數值換到標籤的下一行(靠右),「T / 速率」的週期與角速度
         (樣板的 .nb)各自不拆開、整段比方塊寬時在兩者之間換行。字級可到方塊寬度的 12.2%(橫搖角)與 10%(其餘) */
      @container style(--brm-conning-single: 1) {
        .readouts {
          grid-template-columns: minmax(0, 1fr);
        }
        .readouts > span {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: baseline;
          gap: 0 4px;
          min-width: 0;
        }
        .readouts > span > .value {
          margin-left: auto;
          text-align: right;
        }
        .readouts .roll-period {
          white-space: normal;
        }
        .readouts .value {
          font-size: clamp(11px, min(0.9vw, 10cqi), 16px);
        }
        .readouts .value.main {
          font-size: clamp(12px, min(1.1vw, 12.2cqi), 20px);
        }
      }
      /* conning 條兩列(方塊約 107 至 135 px 高):刻度在左、四項數值在右(單欄,各一行;「T / 速率」的數值在標籤的下一行,共五行、標籤的行高 13 px)。
         原本刻度在上、數值在下:200 px 以下四項各一行,刻度(至少 40 px)加四行比方塊高 18 至 32 px,最後一兩行被方塊下緣切掉;
         200 px 以上數值排兩欄,每欄放不下「T / 速率 12.5 s −10.5°/s」,被方塊右緣切掉 7 px 以上。
         刻度是等比例縮放的圖形,吃剩下的寬度(兩列時傾斜儀至少約 200 px 寬,刻度約 70 px 寬以上) */
      @container style(--brm-conning-single: 0) {
        .tile {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          grid-template-rows: auto minmax(0, 1fr);
          column-gap: 8px;
        }
        .tile-title {
          grid-column: 1 / -1;
        }
        .scale {
          grid-column: 1;
          grid-row: 2;
          min-width: 0;
          min-height: 0;
        }
        .readouts {
          grid-column: 2;
          grid-row: 2;
          align-self: center;
          grid-template-columns: auto;
          gap: 0;
          line-height: 13px;
        }
        .readouts > span {
          display: flex;
          flex-wrap: nowrap;
          justify-content: space-between;
          align-items: baseline;
          gap: 0 6px;
        }
        .readouts .label {
          line-height: 13px;
        }
        .readouts > span > .value {
          margin-left: auto;
          text-align: right;
        }
        /* 數值的行高 = 字級(標籤 13 px 與字級較大的一個決定列高);字級另以方塊高度設上限(13.5cqb / 橫搖角 16cqb:
           方塊 107 px 高時 14.4 / 17.1 px,五行放得下;只在約 1600 px 以上寬而矮的視窗起作用,1366×768、1536×864 與 1536×730 不受影響) */
        .readouts .value {
          font-size: clamp(11px, min(0.9vw, 9cqi, 13.5cqb), 16px);
        }
        .readouts .value.main {
          font-size: clamp(12px, min(1.1vw, 11cqi, 16cqb), 20px);
        }
        /* 「T / 速率」(第四項):數值固定在標籤的下一行(靠右),右欄的寬度不被「標籤 + 數值」一行的寬度撐寬 */
        .readouts > span:nth-child(4) {
          flex-direction: column;
          align-items: stretch;
        }
      }
    `,
  ];

  /** 橫搖狀態(state.roll;undefined = 無資料) */
  @property({ attribute: false }) roll: RollState | undefined = undefined;
  /** 警示門檻(度;|橫搖角| ≥ 此值以警示色) */
  @property({ type: Number }) warnAbove = 15;
  /** 警報門檻(度) */
  @property({ type: Number }) alarmAbove = 25;

  override render() {
    const r = this.roll;
    const angle = r?.angle_deg;
    const level = typeof angle !== 'number' ? '' : Math.abs(angle) >= this.alarmAbove ? 'alarm' : Math.abs(angle) >= this.warnAbove ? 'warn' : '';
    const ticks = [];
    for (let d = -INCLINOMETER_RANGE_DEG; d <= INCLINOMETER_RANGE_DEG; d += 5) {
      const major = d % 10 === 0;
      const [x1, y1] = tip(d, R);
      const [x2, y2] = tip(d, R - (major ? 8 : 4));
      ticks.push(svg`<line class="tick ${major ? '' : 'minor'}" x1=${x1} y1=${y1} x2=${x2} y2=${y2} />`);
      if (major) {
        const [tx, ty] = tip(d, R + 8);
        ticks.push(svg`<text x=${tx} y=${ty + 3} font-size="9" text-anchor="middle">${Math.abs(d)}</text>`);
      }
    }
    const [ax, ay] = tip(angle ?? 0, R - 10);
    const [sx, sy] = tip(r?.staticHeel_deg ?? 0, R + 1);
    const [arcL, arcR] = [tip(-INCLINOMETER_RANGE_DEG, R), tip(INCLINOMETER_RANGE_DEG, R)];
    const dynamic = r ? r.angle_deg - r.staticHeel_deg : undefined;
    return html`
      <div class="tile">
        <div class="tile-title"><span>HEEL</span><span class="zh">傾斜儀 ±${INCLINOMETER_RANGE_DEG}°</span></div>
        <div class="scale">
          <svg viewBox="0 0 ${W} ${H}" aria-label="傾斜儀">
            <text x="4" y="12" font-size="11" font-weight="600">P</text>
            <text x=${W - 12} y="12" font-size="11" font-weight="600">S</text>
            <path class="arc" d="M ${arcL[0]} ${arcL[1]} A ${R} ${R} 0 0 1 ${arcR[0]} ${arcR[1]}" />
            ${ticks}
            ${r ? svg`<polygon class="static-marker" points="${sx - 4},${sy - 7} ${sx + 4},${sy - 7} ${sx},${sy}" transform="rotate(${clamp(r.staticHeel_deg, -INCLINOMETER_RANGE_DEG, INCLINOMETER_RANGE_DEG)} ${sx} ${sy})" />` : nothing}
            ${r ? svg`<line class="pointer ${level}" x1=${CX} y1=${CY} x2=${ax} y2=${ay} />` : nothing}
            <circle class="pivot" cx=${CX} cy=${CY} r="3" />
          </svg>
        </div>
        <div class="readouts">
          <span><span class="label">橫搖</span> <span class="value main roll-angle ${level}">${formatHeel(angle)}</span></span>
          <span><span class="label">靜傾</span> <span class="value roll-static" style="color: var(--ob-order)">${formatHeel(r?.staticHeel_deg)}</span></span>
          <span><span class="label">動態</span> <span class="value roll-dynamic">${formatHeel(dynamic)}</span></span>
          <span><span class="label">T / 速率</span> <span class="value roll-period"><span class="nb">${r && r.naturalPeriod_s > 0 ? `${r.naturalPeriod_s.toFixed(1)} s` : '--'}</span> <span class="nb">${r ? formatSignedDeg(r.rate_degps) + '/s' : ''}</span></span></span>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'brm-inclinometer': Inclinometer;
  }
}
