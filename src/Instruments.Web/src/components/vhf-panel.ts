// <brm-vhf>:內建 VHF 角色扮演面板(操船台與教官站共用;docs/design/vhf-roleplay.md 第 3 節):
// 頻道旋鈕(16/12/13/14/06/08/10/67/68/69/71/72/73/77)、音量、PTT(按住滑鼠/觸控/空白鍵)、接收指示燈與發話者站名、
// 文字訊息列與輸入(無麥克風時的備援;教官扮演 VTS/引水人/他船)、DSC 兩鍵(DISTRESS/URGENCY,需二次確認)。
// 教官站 dualWatch 可同時守聽 16 + 工作頻道。狀態機與傳輸在 lib/vhf.ts、lib/vhf-client.ts;本元件只負責畫面與輸入。
//
// 訊息紀錄列(docs/design/web-layout.md 第 2.1 節):由舊到新、貼底(第二十九輪 L4);使用者往上捲看舊訊息時不拉回。
// 第三十一輪:往上捲著時他站傳來的訊息(文字、通話紀錄、DSC)記成「未讀」——紀錄列右下角浮出「N 則新訊息 ↓」的按鈕(不佔版面),
// 未讀裡有 DSC DISTRESS / URGENCY 時按鈕換成警報 / 警告色並寫明(短字「N 則 · DSC DISTRESS ↓」),標題列的副標「角色扮演頻道」換成「DSC 遇險」/「DSC 緊急」的徽章;
// 點按鈕、自己捲回底部、自己送出訊息(文字 / 通話 / DSC)或換 client 之後歸零。
// 審查後修正(R31H-REV-1 至 7):滑鼠 / 觸控點按鈕不搬動焦點(打字到一半點它,接著打的字仍進文字欄);觸控在按鈕上拖曳捲的是紀錄列;
// 往上捲著時畫面不移除舊的紀錄(未讀的那一則 DSC 與正在看的那幾則都留著,到狀態機保留的 200 則為止);面板被藏起來時不重量捲軸寬度。

import { LitElement, html, css, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { tileStyles } from './shared.js';
import { VhfClient, type VhfClientOptions } from '../lib/vhf-client.js';
import { DSC_CATEGORY_LABEL, DEFAULT_VHF_URL, VHF_CHANNELS, VHF_STATE_LABEL, type VhfDscCategory, type VhfLogItem } from '../lib/vhf.js';

const CONNECTION_LABEL = { connected: '已連線', connecting: '連線中', disconnected: '未連線' } as const;
const MIC_LABEL = {
  unknown: '麥克風:按 PTT 時要求授權',
  requesting: '麥克風:等待授權…',
  granted: '麥克風:已授權',
  denied: '無麥克風權限:只能以文字通訊(瀏覽器網址列允許麥克風,或 Windows 隱私設定;安裝文件第 2.7 節)',
  unavailable: '此環境沒有麥克風 API:只能以文字通訊(需 https 或 localhost/127.0.0.1;安裝文件第 2.7 節)',
} as const;
/** DSC 二次確認的有效秒數 */
const DSC_ARM_MS = 6000;
/** DSC 列的說明(空間不足時只在 title) */
const DSC_HINT = '簡化 DSC:文字警示送所有站(非真實 DSC 編碼)';
/** 無麥克風(被拒 / 沒有麥克風 API)時 PTT 鈕上的短句(完整說明與錯誤在鈕的 title 與警示列;第二十九輪 L4) */
export const PTT_NO_MIC_LABEL = '無麥克風 · 只能用文字 / DSC';
/** 同上,且此環境無法播放音訊(只收文字) */
export const PTT_NO_MIC_NO_AUDIO_LABEL = '無麥克風 / 無音訊 · 只能用文字 / DSC';
/** 訊息紀錄列「在底部」的容差(px):scrollTop + clientHeight ≥ scrollHeight − 此值 */
const LOG_BOTTOM_SLACK_PX = 4;
/** 看著最新一則(在底部)時畫面保留的紀錄則數;往上捲著時不移除舊的(見 logFloorSeq),最多到狀態機保留的則數(VhfMachine 的 maxLog,預設 200) */
export const VHF_LOG_KEEP = 60;
/**
 * 觸控 / 觸控筆在「N 則新訊息」上移動超過這個距離(px)才算拖曳(開始捲紀錄列,放開時不算點);這段距離本身不捲。
 * 與 Chromium 的觸控容差相同(直接在紀錄列上拖 40 px,紀錄列捲 25 px;在提示上拖也是 25 px —— 實測,docs/design/web-layout.md 第 2.1 節)
 */
const JUMP_DRAG_SLOP_PX = 15;

/** 未讀訊息裡要特別標示的 DSC 類別(safety / routine 與一般訊息一樣只計數) */
export type VhfUnreadDsc = 'distress' | 'urgency';
/** 「N 則新訊息」提示上的 DSC 類別(與 DSC 鈕上的字相同) */
const UNREAD_DSC_LABEL: Readonly<Record<VhfUnreadDsc, string>> = { distress: 'DISTRESS', urgency: 'URGENCY' };
/** 標題列徽章的字:要放進副標「角色扮演頻道」(六個全形字)的位置,所以用 DSC_CATEGORY_LABEL 的中文部分 */
const UNREAD_DSC_BADGE: Readonly<Record<VhfUnreadDsc, string>> = { distress: 'DSC 遇險', urgency: 'DSC 緊急' };

/**
 * 這一則算不算「未讀的新訊息」:只算他站傳來的(對方的文字、對方的通話紀錄、DSC;direction 'rx')——就是訓練裡會漏接的呼叫。
 * 自己送出的(tx)不算:是自己做的事,而且送出後紀錄列會捲回底部。系統訊息(sys:已連線 / 連線中斷 / 伺服器拒絕 / 頻道佔用)不算:
 * 連線狀態與佔用在標題列的藥丸與狀態燈上本來就一直看得到,佔用與拒絕是自己剛按下去的回應;算進去的話重新連線幾次就會出現
 * 「N 則新訊息」而其實沒有人呼叫。
 */
export function countsAsUnread(item: VhfLogItem): boolean {
  return item.direction === 'rx';
}

/** 一則訊息在未讀提示上的 DSC 類別(不是 DISTRESS / URGENCY 的 DSC 回傳 null) */
function unreadDscOf(item: VhfLogItem): VhfUnreadDsc | null {
  return item.kind === 'dsc' && (item.category === 'distress' || item.category === 'urgency') ? item.category : null;
}

/** 兩個類別裡較嚴重的(DISTRESS > URGENCY > 沒有) */
function worseDsc(a: VhfUnreadDsc | null, b: VhfUnreadDsc | null): VhfUnreadDsc | null {
  return a === 'distress' || b === 'distress' ? 'distress' : (a ?? b);
}

/** 未讀提示的完整句子(按鈕的 aria-label 與含 DSC 時的 title):未讀裡有 DSC DISTRESS / URGENCY 時寫明最嚴重的一種 */
export function vhfUnreadText(count: number, dsc: VhfUnreadDsc | null): string {
  return `${count} 則新訊息${dsc ? `,含 DSC ${UNREAD_DSC_LABEL[dsc]}` : ''}`;
}

/**
 * 「N 則新訊息」提示上看得到的字(不含箭頭)。一般的寫「N 則新訊息」;含 DSC 時寫短的「N 則 · DSC DISTRESS」——
 * 壓縮時紀錄列只有兩則高,完整的句子(181 / 195 px 寬)會把下面那一則的訊息內容整段蓋住(審查 R31H-REV-6;短字是 141 / 154 px,
 * 本機字型 Inter / DejaVu Sans)。不分版面一律用短字;完整的句子在按鈕的 aria-label 與 title
 */
export function vhfUnreadLabel(count: number, dsc: VhfUnreadDsc | null): string {
  return dsc ? `${count} 則 · DSC ${UNREAD_DSC_LABEL[dsc]}` : `${count} 則新訊息`;
}

/** 捲動區是否捲在底部(貼底判定;第二十九輪 L4) */
export function isScrolledToBottom(el: { scrollTop: number; clientHeight: number; scrollHeight: number }): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - LOG_BOTTOM_SLACK_PX;
}

/** 紀錄列量不到(面板被藏起來:display: none 時高度是 0;顯示時至少有 min-height) */
function isLogHidden(el: { clientHeight: number }): boolean {
  return el.clientHeight === 0;
}

function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function vhfLogText(item: VhfLogItem): string {
  switch (item.kind) {
    case 'call':
      return `${item.direction === 'tx' ? '本站發話' : `${item.station} 發話`} ${item.duration_s?.toFixed(1) ?? '?'} s`;
    case 'text':
      return `${item.direction === 'tx' ? '本站' : item.station}:${item.text ?? ''}`;
    case 'dsc':
      return `DSC ${DSC_CATEGORY_LABEL[item.category ?? 'routine']} — ${item.direction === 'tx' ? '本站' : item.station}${item.text ? `:${item.text}` : ''}`;
    case 'busy':
    case 'system':
    default:
      return item.text ?? '';
  }
}

@customElement('brm-vhf')
export class VhfPanel extends LitElement {
  static override styles = [
    tileStyles,
    css`
      :host {
        display: block;
        /* 警告色底上的字(未讀提示、標題列徽章的 DSC URGENCY、PTT 忙線、DSC 待發)用主題的 --ob-warning-text(第四十一輪起;
           原本固定 #14100a —— 共用的 --ob-text-on-accent 在日間主題是白色,對比約 2.8:1) */
      }
      /* 駕駛台右欄高度不足時以 --brm-vhf-*(app.ts 的 @container side)只縮訊息紀錄列(約兩則高)與列間距、DSC 說明整句移到 title、
         麥克風說明只留在 PTT 鈕上;字級、頻道鈕 / PTT / 文字欄 / DSC 鈕的大小不縮。未設定時為原尺寸 */
      .tile {
        gap: var(--brm-vhf-gap, 5px);
        /* 外層給的高度比內容矮時在面板內捲動,不以 overflow: hidden 裁掉頻道鈕 / PTT / 音量(各頁面都讓 VHF 取自然高度) */
        overflow-y: auto;
      }
      .status {
        display: flex;
        gap: 6px;
        align-items: center;
        flex-wrap: wrap;
        font-size: 11px;
      }
      .pill {
        border-radius: 10px;
        padding: 0 7px;
        line-height: 18px;
        border: 1px solid var(--ob-border-strong);
        color: var(--ob-text-secondary);
      }
      .pill.connected {
        border-color: var(--ob-ok-ink);
        color: var(--ob-ok-ink);
      }
      .pill.connecting {
        color: var(--ob-caution-ink);
      }
      .pill.disconnected {
        color: var(--ob-alarm-ink);
        border-color: var(--ob-alarm-ink);
      }
      .lamp {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-weight: 600;
      }
      .lamp::before {
        content: '';
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--ob-border-strong);
      }
      .lamp.receiving::before {
        background: var(--ob-ok);
        box-shadow: 0 0 6px var(--ob-ok);
      }
      .lamp.transmitting::before {
        background: var(--ob-alarm);
        box-shadow: 0 0 6px var(--ob-alarm);
      }
      .lamp.busy::before {
        background: var(--ob-warning-ink);
      }
      .channels {
        display: flex;
        flex-wrap: wrap;
        gap: 3px;
        align-items: center;
      }
      .channels button {
        min-width: 32px;
        min-height: 22px;
        padding: 0 5px;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }
      .channels button.occupied {
        border-color: var(--ob-caution-ink);
      }
      .channels .label {
        margin-right: 2px;
      }
      .watch select {
        min-height: 22px;
        padding: 1px 4px;
        font-size: 12px;
      }
      .controls {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 6px;
        align-items: center;
      }
      .ptt {
        min-height: 44px;
        font-size: 15px;
        font-weight: 700;
        letter-spacing: 0.06em;
        touch-action: none;
        user-select: none;
      }
      .ptt.transmitting {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
        border-color: var(--ob-alarm);
      }
      .ptt.busy {
        background: var(--ob-warning);
        color: var(--ob-warning-text);
      }
      /* 無麥克風(被拒 / 沒有麥克風 API):PTT 停用,鈕上直接寫短句(「無麥克風 · 只能用文字 / DSC」;完整說明在 title)。
         以警示色、虛線框顯示,不用停用時的淡色(要看得清楚);字級不縮,放不下時在鈕內換行 */
      .ptt.no-mic:disabled {
        opacity: 1;
        color: var(--ob-warning-ink);
        border-color: var(--ob-warning-ink);
        border-style: dashed;
        letter-spacing: 0;
      }
      .volume {
        display: flex;
        flex-direction: column;
        align-items: center;
        font-size: 10px;
        color: var(--ob-text-secondary);
      }
      .volume input {
        width: 70px;
        min-height: 0;
        padding: 0;
      }
      /* 訊息紀錄列由舊到新排列,收到新訊息時捲到最新一則(貼底;使用者往上捲時不拉回,見 willUpdate() / updated())。
         行高固定(1.3),外層可用 lh 單位依行高指定高度(app.ts 壓縮時為兩則單行訊息:2 × (行高 + 上下內距 2 px) + 間距 1 px)。
         .log-wrap 是紀錄列的外框(第三十一輪):面板裡佔位置的是它 —— 原本寫在 .log 上的高度規則(flex、min / max-height)原樣搬到這裡,
         字級與行高也寫在這裡(lh 單位在哪個元素上用就依那個元素的行高算),所以外框的大小與第三十一輪之前的 .log 相同;
         .log 填滿外框並自己捲動。「N 則新訊息」提示以 position: absolute 浮在外框的右下角,不佔版面高度 */
      .log-wrap {
        position: relative;
        flex: 1 1 auto;
        min-height: var(--brm-vhf-log-min, 54px);
        max-height: var(--brm-vhf-log-max, 150px);
        display: flex;
        flex-direction: column;
        font-size: 11px;
        line-height: 1.3;
      }
      :host([compact]) .log-wrap {
        max-height: var(--brm-vhf-log-max, 90px);
      }
      .log {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      /* 「N 則新訊息 ↓」:往上捲著時他站傳來訊息才出現的按鈕(點它捲到最新一則)。浮在紀錄列外框的右下角,不擠動也不蓋到外框以外的控制項;
         高 22 px(與頻道鈕、DSC 鈕的下限相同)、貼著外框的下緣:壓縮時紀錄列約 35 px 高(兩則各約 16 px),蓋到的是下面那一則的右邊
         與上面那一則字的下緣(1.7–2.7 px;上面那一則折成兩行時,第二行的右邊也被蓋到)。實際量到的(docs/design/web-layout.md 第 2.1 節;
         Linux Chromium,本機字型 Inter / CI 的 DejaVu Sans,對方站名 instructor):一般的提示 85 / 87 px 寬,只蓋到訊息最後幾個字;
         含 DSC 的提示用短字(「N 則 · DSC DISTRESS ↓」,141 / 154 px 寬),操船台 1280×720 下面那一則看得到「…instructor: report」/「…instructor: rep」,
         1093×614 是「…instructor: repo」/「…instructor: r」,1093×614 又有傳統捲軸時(DejaVu Sans)只到「…instruc」。
         被蓋住的部分再往下捲一則(它就到上面那一格)或點提示就看得到。
         紀錄列有佔寬度的捲軸時(Windows)往左讓出捲軸的寬度(--brm-vhf-log-sb 由 reserveLogScrollbar() 量)。
         touch-action: none:觸控在提示上拖曳由 onJumpPointerMove 轉成捲紀錄列(提示不在捲動區裡,瀏覽器自己不會捲它;滑鼠滾輪見 onJumpWheel)。
         顏色:一般訊息用強調色(藍;資訊,不是警示),未讀裡有 DSC URGENCY 用警告色、DISTRESS 用警報色(與紀錄列裡那一則、DSC 鈕的顏色語意相同)。
         類別名稱是 dsc-urgency / dsc-distress,不與 DSC 鈕的 button.urgency / button.distress 相同(版面判定與端對端測試以那兩個選擇器找 DSC 鈕) */
      .log-jump {
        position: absolute;
        right: calc(var(--brm-vhf-log-sb, 0px) + 2px);
        bottom: 0;
        max-width: calc(100% - var(--brm-vhf-log-sb, 0px) - 4px);
        min-height: 22px;
        padding: 0 8px;
        border-radius: 11px;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        touch-action: none;
        box-shadow: var(--ob-shadow);
      }
      .log-jump,
      .log-jump:hover,
      .log-jump:active {
        background: var(--ob-accent);
        color: var(--ob-text-on-accent);
        border-color: var(--ob-accent-strong);
      }
      .log-jump.dsc-urgency,
      .log-jump.dsc-urgency:hover,
      .log-jump.dsc-urgency:active {
        background: var(--ob-warning);
        color: var(--ob-warning-text);
        /* 日間主題的警告色在白底上對比只有約 2.8:1,邊框用加深的警告色讓鈕的輪廓清楚 */
        border-color: color-mix(in srgb, var(--ob-warning) 65%, #000);
      }
      .log-jump.dsc-distress,
      .log-jump.dsc-distress:hover,
      .log-jump.dsc-distress:active {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
        border-color: var(--ob-alarm);
      }
      /* 鍵盤焦點:共用的焦點框是強調色的外框,疊在同樣是強調色的鈕上看不出來,而且會伸到紀錄列外面;改成鈕內一圈與字同色的框 */
      .log-jump:focus-visible {
        outline: none;
        box-shadow: inset 0 0 0 2px currentColor;
      }
      /* 只給螢幕報讀器的狀態(aria-live):不顯示、不佔版面 */
      .sr-only {
        position: absolute;
        left: 0;
        bottom: 0;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* 標題列的未讀 DSC 徽章:疊在副標「角色扮演頻道」的位置上(副標的字改成透明、仍佔原來的寬度),position: absolute 不參與排版,
         所以標題列不會變寬、變高或折行;寬度最多到副標的寬度(max-width: 100%),不會伸到右邊的連線藥丸與收發狀態燈 */
      .tile-title .zh.has-unread {
        position: relative;
        color: transparent;
      }
      .unread-badge {
        position: absolute;
        left: 0;
        top: 50%;
        transform: translateY(-50%);
        max-width: 100%;
        overflow: hidden;
        white-space: nowrap;
        padding: 0 4px;
        border-radius: 4px;
        font-weight: 600;
        line-height: 1.3;
      }
      .unread-badge.dsc-urgency {
        background: var(--ob-warning);
        color: var(--ob-warning-text);
      }
      .unread-badge.dsc-distress {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
      }
      .log .item {
        display: flex;
        gap: 5px;
        align-items: baseline;
        padding: 1px 3px;
        border-left: 3px solid var(--ob-border);
        border-radius: 2px;
      }
      .log .item.tx {
        border-left-color: var(--ob-accent);
      }
      .log .item.rx {
        border-left-color: var(--ob-ok);
      }
      .log .item.warning .text {
        color: var(--ob-warning-ink);
      }
      .log .item.alarm {
        background: color-mix(in srgb, var(--ob-alarm) 14%, transparent);
      }
      .log .item.alarm .text {
        color: var(--ob-alarm-ink);
        font-weight: 600;
      }
      .log .time {
        color: var(--ob-text-muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .log .ch {
        color: var(--ob-text-muted);
        white-space: nowrap;
        min-width: 22px;
      }
      .log .text {
        overflow-wrap: anywhere;
      }
      .text-row {
        display: flex;
        gap: 4px;
      }
      .text-row input {
        flex: 1;
        min-width: 0;
      }
      .dsc {
        display: flex;
        gap: 4px;
        align-items: center;
        font-size: 11px;
      }
      /* 平時的說明文字照常換行;空間不足時(--brm-vhf-hint-display: none)整句不顯示,完整文字在 DSC 列的 title。二次確認中的提示一律顯示 */
      .dsc .hint:not(.warn) {
        min-width: 0;
        display: var(--brm-vhf-hint-display, inline);
      }
      .dsc button {
        min-height: 22px;
        padding: 0 7px;
        font-size: 11px;
        font-weight: 600;
      }
      .dsc button.distress {
        border-color: var(--ob-alarm-ink);
        color: var(--ob-alarm-ink);
      }
      .dsc button.urgency {
        border-color: var(--ob-warning-ink);
        color: var(--ob-warning-ink);
      }
      .dsc button.armed {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
      }
      .dsc button.armed.urgency {
        background: var(--ob-warning);
        color: var(--ob-warning-text);
      }
      .hint {
        font-size: 10px;
        color: var(--ob-text-muted);
      }
      .hint.warn {
        color: var(--ob-warning-ink);
      }
      /* 麥克風說明:空間不足時(--brm-vhf-mic-hint-display: none)不另佔一列 —
         尚未授權 / 等待授權的說明只在 PTT 的 title;無權限 / 無麥克風 API(.on-ptt)時 PTT 鈕上已寫「無麥克風 · 只能用文字 / DSC」,
         完整說明與錯誤在鈕的 title(第二十九輪 L4:這一列在 1280×720 失電後把 DISTRESS / URGENCY 擠到視窗外)。
         其他警示(只有「無法播放音訊」)照常顯示 */
      .hint.mic:not(.warn),
      .hint.mic.on-ptt {
        display: var(--brm-vhf-mic-hint-display, block);
      }
    `,
  ];

  /** VHF 轉送伺服器網址(ws://<核心主機>:8767/) */
  @property() url = DEFAULT_VHF_URL;
  /** 站名(?station=;教官站 instructor) */
  @property() station = 'bridge';
  /** 初始頻道 */
  @property() channel = '16';
  /** 教官站:可另外守聽一個頻道(16 + 工作頻道) */
  @property({ type: Boolean }) dualWatch = false;
  @property({ type: Boolean, reflect: true }) compact = false;
  /** 不自動連線(測試或外部注入 client) */
  @property({ type: Boolean }) manual = false;
  /** 可注入的客戶端(測試用;未給時依 url/station 建立) */
  @property({ attribute: false }) client: VhfClient | null = null;
  /** 建立客戶端時的額外選項(測試注入假 WebSocket/錄音/播放) */
  @property({ attribute: false }) clientOptions: Partial<VhfClientOptions> = {};

  @state() private draft = '';
  @state() private armed: VhfDscCategory | null = null;
  @state() private volume = 1;
  @state() private tick = 0;

  private unsubscribe: (() => void) | null = null;
  private ownClient = false;
  private armTimer: ReturnType<typeof setTimeout> | null = null;
  private keyDown = false;
  // 訊息紀錄列貼底(第二十九輪 L4):壓縮時紀錄列只有約兩則高,由舊到新排列;不捲到最新的話只看得到最舊的「VHF 已連線」
  /** 這次更新前紀錄列是否捲在底部(willUpdate 量;使用者往上捲時為 false,不強制拉回) */
  private logWasAtBottom = true;
  /** 紀錄列目前是否貼底(捲動事件與程式捲動時更新;紀錄列變矮時依此決定是否重新捲到底) */
  private logStuck = true;
  /** 上次畫面上最新一則的 seq 與所屬的 client(換 client 時視為第一次) */
  private lastLogSeq = 0;
  private lastLogClient: VhfClient | null = null;
  private logResize: ResizeObserver | null = null;
  // 未讀的新訊息(第三十一輪):使用者往上捲著(不在底部)時他站傳來的訊息,到達時不在可見範圍、之後也還沒有捲到底
  /** 未讀則數(countsAsUnread 的訊息才算;是計數器,不是從畫面上的節點數出來的 —— 畫面只留最近 60 則,超過時則數照樣對) */
  @state() private unread = 0;
  /** 未讀裡最嚴重的 DSC 類別(DISTRESS > URGENCY;沒有時 null) */
  @state() private unreadDsc: VhfUnreadDsc | null = null;
  /** 這次更新有新的紀錄(willUpdate 算,updated 用) */
  private logGrew = false;
  /** 這次更新之後要捲到最新一則:第一次 / 換 client、原本就在底部、或新到的紀錄裡有自己送出的 */
  private followLog = false;
  /**
   * 畫面上最舊一則的 seq 下限(render 只畫 seq ≥ 這個值的紀錄)。看著最新一則而且有新紀錄時(貼底 / 自己送出 / 換 client)更新成
   * 「最近 VHF_LOG_KEEP 則的第一則」;往上捲著時不動 —— 這段時間不從畫面移除舊的紀錄:未讀的訊息(包括提示上寫的那一則 DSC)與
   * 使用者正在看的那幾則都留在畫面上,回到底部後下一則訊息到達時才回到 VHF_LOG_KEEP 則。上限是狀態機保留的則數(200)
   */
  private logFloorSeq = 0;
  /** 觸控 / 觸控筆按在「N 則新訊息」上的那一指(拖曳時捲紀錄列);滑鼠不記 */
  private jumpDrag: { id: number; startY: number; lastY: number } | null = null;
  /** 這次按在提示上的觸控已經移動超過 JUMP_DRAG_SLOP_PX:是拖曳,瀏覽器接著送出的 click 不算點 */
  private jumpDragged = false;

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.client && !this.manual) {
      this.client = new VhfClient({ ...this.clientOptions, url: this.url, station: this.station, channel: this.channel, watch: this.dualWatch ? ['16'].filter((c) => c !== this.channel) : [] });
      this.ownClient = true;
    }
    this.attach();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.ownClient) {
      this.client?.stop();
      this.client = null;
      this.ownClient = false;
    }
    if (this.armTimer) clearTimeout(this.armTimer);
    this.logResize?.disconnect();
    this.logResize = null;
  }

  override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('client') && this.client && !this.unsubscribe) this.attach();
    // 量「更新前」是否在底部:到 updated() 時新訊息已經畫上去,一定看起來像往上捲了。
    // 面板被藏起來時(完整教官站切到「重播檢視」分頁:display: none,高度 0、量不到)沿用藏起來之前的狀態 ——
    // 原本貼底就繼續貼底,原本往上捲著就繼續記未讀(不可以因為量到 0 就當成「在底部」而把未讀清掉)
    const log = this.logElement;
    this.logWasAtBottom = !log || (isLogHidden(log) ? this.logStuck : isScrolledToBottom(log));
    // 這次更新新到的紀錄(seq 比上次畫的最新一則大;換 client 時全部算新的):有沒有自己送出的、有幾則他站傳來的
    const items = this.client?.machine.log ?? [];
    const seq = items.length > 0 ? items[items.length - 1]!.seq : 0;
    const fresh = this.client !== this.lastLogClient;
    const since = fresh ? 0 : this.lastLogSeq;
    let own = false;
    let incoming = 0;
    let incomingDsc: VhfUnreadDsc | null = null;
    for (let i = items.length - 1; i >= 0 && items[i]!.seq > since; i--) {
      const item = items[i]!;
      if (item.direction === 'tx') own = true;
      if (!countsAsUnread(item)) continue;
      incoming++;
      incomingDsc = worseDsc(incomingDsc, unreadDscOf(item));
    }
    this.logGrew = seq > since;
    this.lastLogClient = this.client;
    this.lastLogSeq = seq;
    // 捲到最新一則的三種情形:第一次 / 換 client;原本就在底部(貼底);自己剛送出訊息(文字 / 通話 / DSC 的回送)——
    // 自己送出的那一則要看得到(那是伺服器已經轉送的確認),接下來要看的也是對方的回覆;一般聊天介面都是這樣。
    // 其餘(往上捲著時他站傳來訊息)不拉回,改記成未讀
    this.followLog = fresh || this.logWasAtBottom || own;
    if (this.followLog) {
      this.unread = 0;
      this.unreadDsc = null;
    } else if (incoming > 0) {
      this.unread += incoming;
      this.unreadDsc = worseDsc(this.unreadDsc, incomingDsc);
    }
    // 畫面保留的範圍(logFloorSeq 的說明):只有看著最新一則時來了新紀錄才把舊的移出畫面
    if (fresh || (this.logGrew && this.followLog)) this.logFloorSeq = items.length > VHF_LOG_KEEP ? items[items.length - VHF_LOG_KEEP]!.seq : 0;
  }

  override updated(): void {
    const log = this.logElement;
    if (!log) return;
    this.observeLogSize(log);
    this.reserveLogScrollbar(log);
    if (this.logGrew && this.followLog) this.scrollLogToBottom(log);
  }

  private get logElement(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>('.log') ?? null;
  }

  private scrollLogToBottom(log: HTMLElement): void {
    log.scrollTop = log.scrollHeight;
    this.logStuck = true;
    this.markRead();
  }

  /** 使用者看到最新一則了(在底部):未讀歸零,提示與標題列徽章消失 */
  private markRead(): void {
    if (this.unread !== 0) this.unread = 0;
    if (this.unreadDsc !== null) this.unreadDsc = null;
    // 提示隨即消失:按在它上面的那一指不再捲紀錄列(之後的 pointerup 不會送到已經移除的按鈕)
    this.jumpDrag = null;
  }

  private readonly onLogScroll = (ev: Event): void => {
    const log = ev.currentTarget as HTMLElement;
    if (isLogHidden(log)) return;
    this.logStuck = isScrolledToBottom(log);
    // 自己捲回底部(或紀錄列變高、內容變少使捲動位置被夾到底部)
    if (this.logStuck) this.markRead();
  };

  /**
   * 紀錄列的外框改變(右欄高度改變使壓縮生效、視窗縮放;寬度改變使訊息重新折行)時:原本貼底就重新捲到底,最新一則不會被擠到可見範圍外;
   * 原本往上捲著而變高之後剛好看得到底部時,也算看到了(沒有捲動事件)
   */
  private observeLogSize(log: HTMLElement): void {
    if (this.logResize || typeof ResizeObserver === 'undefined') return;
    this.logResize = new ResizeObserver(() => {
      // 面板被藏起來(高度變成 0)不是「看到底部了」;重新顯示時會再觸發一次
      if (isLogHidden(log)) return;
      // 重新顯示、或捲軸出現 / 消失使內容區的寬度改變時重量捲軸的寬度(藏起來的期間量不到,見 reserveLogScrollbar)
      this.reserveLogScrollbar(log);
      if (this.logStuck) this.scrollLogToBottom(log);
      else if (isScrolledToBottom(log)) {
        this.logStuck = true;
        this.markRead();
      }
    });
    this.logResize.observe(log);
  }

  /**
   * 紀錄列的捲軸佔寬度時(Windows 的傳統捲軸約 15–17 px;覆蓋式捲軸是 0)把寬度交給樣式,「N 則新訊息」提示往左讓出捲軸。
   * 面板被藏起來時(display: none;offsetWidth 與 clientWidth 都是 0)量不到,沿用藏起來之前的寬度 —— 不可以寫成 0:
   * 藏起來的期間只要有一次更新(來一則訊息),重新顯示後提示就蓋在捲軸上,到下一次更新才恢復;重新顯示時由 ResizeObserver 再量一次
   */
  private reserveLogScrollbar(log: HTMLElement): void {
    if (isLogHidden(log)) return;
    const width = Math.max(0, log.offsetWidth - log.clientWidth);
    const wrap = log.parentElement;
    const value = `${width}px`;
    if (wrap && wrap.style.getPropertyValue('--brm-vhf-log-sb') !== value) wrap.style.setProperty('--brm-vhf-log-sb', value);
  }

  /**
   * 點「N 則新訊息」(滑鼠 / 觸控 / Enter / 空白鍵):捲到最新一則,按鈕隨即消失。
   * 焦點:原本就在按鈕上(鍵盤操作)才交給紀錄列(可以用方向鍵繼續捲;不交的話按鈕一消失焦點就掉回頁面。紀錄列不能聚焦的瀏覽器不動作);
   * 滑鼠 / 觸控點按鈕不取得焦點(onJumpMouseDown),焦點留在原處 —— 打字到一半點它看最新一則,接著打的字仍進文字欄
   * (焦點一離開文字欄,空白鍵就是 PTT:每打一個空白發話一次、其餘的字全部不見)
   */
  private onJumpClick(ev: MouseEvent): void {
    // 剛才那一指是拖曳(已經捲了紀錄列)而瀏覽器仍送出 click:不算點。鍵盤觸發的 click 其 detail 是 0,不受影響
    const dragged = this.jumpDragged;
    this.jumpDragged = false;
    if (dragged && ev.detail !== 0) return;
    const log = this.logElement;
    if (!log) return;
    const hadFocus = this.shadowRoot?.activeElement === ev.currentTarget;
    this.scrollLogToBottom(log);
    if (hadFocus) log.focus({ preventScroll: true });
  }

  /** 滑鼠 / 觸控按下提示:取消「按下時取得焦點」的預設行為(click 照常發生),焦點留在使用者原本的地方(見 onJumpClick) */
  private onJumpMouseDown(ev: MouseEvent): void {
    ev.preventDefault();
  }

  /**
   * 觸控 / 觸控筆在提示上拖曳:提示蓋住紀錄列的右下角(壓縮時含 DSC 的提示佔紀錄列寬度的 43–51 %),而它不在捲動區裡,
   * 瀏覽器不會替它捲紀錄列 —— 自己把移動量轉成紀錄列的捲動(樣式 touch-action: none,移動事件才會一直送來)。
   * 移動超過 JUMP_DRAG_SLOP_PX 算拖曳,放開時不算點(onJumpClick);沒有移動的輕點照常是「捲到最新一則」。滑鼠不適用(滑鼠用滾輪,見 onJumpWheel)
   */
  private onJumpPointerDown(ev: PointerEvent): void {
    this.jumpDragged = false;
    this.jumpDrag = ev.pointerType === 'mouse' ? null : { id: ev.pointerId, startY: ev.clientY, lastY: ev.clientY };
  }

  private onJumpPointerMove(ev: PointerEvent): void {
    const drag = this.jumpDrag;
    const log = this.logElement;
    if (!drag || drag.id !== ev.pointerId || !log) return;
    if (!this.jumpDragged) {
      // 還在容差內:可能只是輕點時手指的晃動,不捲
      const moved = drag.startY - ev.clientY;
      if (Math.abs(moved) <= JUMP_DRAG_SLOP_PX) return;
      this.jumpDragged = true;
      // 從離開容差的那一點開始捲(與瀏覽器直接拖捲動區的手感相同)
      drag.lastY = drag.startY - Math.sign(moved) * JUMP_DRAG_SLOP_PX;
    }
    // 手指往上 = 內容跟著往上 = scrollTop 增加(與直接拖紀錄列相同的方向)
    const dy = drag.lastY - ev.clientY;
    drag.lastY = ev.clientY;
    if (dy !== 0) log.scrollTop += dy;
  }

  private onJumpPointerEnd(ev: PointerEvent): void {
    if (this.jumpDrag?.id === ev.pointerId) this.jumpDrag = null;
  }

  /**
   * 提示上的 touchmove 一律取消預設行為(非被動的監聽)。平常有 touch-action: none,這一步沒有作用;要它是為了「拖到底、提示在拖曳途中消失」:
   * 按鈕被移出畫面之後,同一指剩下的移動仍送到這個(已經不在頁面上的)按鈕,不取消的話 Chromium 把它當成一次捲動手勢,
   * 接著約半秒內的第一次輕點被吞掉(沒有 click;真實 Chromium 以 CDP 觸控事件實測,docs/design/web-layout.md 第 2.1 節)
   */
  private readonly jumpTouchMove = {
    handleEvent: (ev: TouchEvent): void => {
      if (ev.cancelable) ev.preventDefault();
    },
    passive: false,
  };

  /** 滑鼠在提示上滾動:提示蓋住紀錄列的右下角,滾輪照樣捲紀錄列(不讓它變成捲外層的面板) */
  private onJumpWheel(ev: WheelEvent): void {
    const log = this.logElement;
    if (!log || ev.deltaY === 0) return;
    ev.preventDefault();
    log.scrollTop += ev.deltaY;
  }

  private attach(): void {
    const c = this.client;
    if (!c) return;
    this.unsubscribe?.();
    this.unsubscribe = c.onChange(() => {
      this.tick++;
    });
    this.volume = c.volumeLevel;
    if (!this.manual) c.start();
  }

  // ---------------------------------------------------------------- PTT(滑鼠/觸控/空白鍵)
  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.code !== 'Space' || ev.repeat || this.keyDown) return;
    const target = ev.composedPath()[0];
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    // 焦點在「N 則新訊息」上:空白鍵是按那個鈕(捲到最新一則),不是發話;不攔下,讓瀏覽器照按鈕的預設行為處理
    if (target instanceof HTMLElement && target.classList.contains('log-jump')) return;
    ev.preventDefault();
    this.keyDown = true;
    void this.client?.pttDown();
  };

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code !== 'Space' || !this.keyDown) return;
    this.keyDown = false;
    void this.client?.pttUp();
  };

  private readonly onWindowBlur = (): void => {
    this.keyDown = false;
    void this.client?.pttUp();
  };

  private pttDown(ev: Event): void {
    ev.preventDefault();
    (ev.currentTarget as HTMLElement | null)?.focus?.();
    void this.client?.pttDown();
  }

  private pttUp(ev: Event): void {
    ev.preventDefault();
    void this.client?.pttUp();
  }

  // ---------------------------------------------------------------- 文字 / DSC
  private sendText(): void {
    const t = this.draft.trim();
    if (!t) return;
    this.client?.sendText(t);
    this.draft = '';
  }

  private onTextKey(ev: KeyboardEvent): void {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      this.sendText();
    }
    ev.stopPropagation();
  }

  private dsc(category: VhfDscCategory): void {
    if (this.armed === category) {
      this.client?.sendDsc(category, this.draft.trim());
      this.draft = '';
      this.disarm();
      return;
    }
    this.armed = category;
    if (this.armTimer) clearTimeout(this.armTimer);
    this.armTimer = setTimeout(() => this.disarm(), DSC_ARM_MS);
  }

  private disarm(): void {
    this.armed = null;
    if (this.armTimer) {
      clearTimeout(this.armTimer);
      this.armTimer = null;
    }
  }

  private setVolume(ev: Event): void {
    const v = Number((ev.target as HTMLInputElement).value) / 100;
    this.volume = v;
    this.client?.setVolume(v);
  }

  override render() {
    const c = this.client;
    const m = c?.machine;
    const state = m?.state ?? 'idle';
    const conn = c?.connection ?? 'disconnected';
    // 畫面上的紀錄:seq ≥ logFloorSeq 的那一段(在底部時是最近 VHF_LOG_KEEP 則;往上捲著時舊的不移除,見 logFloorSeq)
    const all = m?.log ?? [];
    let first = all.length;
    while (first > 0 && all[first - 1]!.seq >= this.logFloorSeq) first--;
    const log = first === 0 ? all : all.slice(first);
    const rx = m?.receivingFrom;
    const busy = m?.busyBy;
    const canPtt = !!c && c.machine.joined && c.mic !== 'unavailable' && c.mic !== 'denied';
    // 無麥克風(被拒 / 沒有麥克風 API):PTT 鈕上寫短句,完整說明(含錯誤與無法播放音訊)在鈕的 title 與警示列
    const micBlocked = c !== null && (c.mic === 'denied' || c.mic === 'unavailable');
    const micText = c && c.mic !== 'granted' ? `${MIC_LABEL[c.mic]}${c.micError ? `(${c.micError})` : ''}${c.playback === 'none' ? ';此環境無法播放音訊,只收文字' : ''}` : '';
    const pttTitle = canPtt
      ? `按住說話(滑鼠/觸控/空白鍵)${c && c.mic !== 'granted' ? `;${MIC_LABEL[c.mic]}` : ''}`
      : !c
        ? '未連線'
        : micBlocked
          ? `${c.machine.joined ? '' : '未連線;'}${micText}`
          : c.machine.joined
            ? MIC_LABEL[c.mic]
            : '未連線';
    const pttLabel =
      state === 'transmitting'
        ? `TX CH${m?.channel}`
        : micBlocked
          ? c.playback === 'none'
            ? PTT_NO_MIC_NO_AUDIO_LABEL
            : PTT_NO_MIC_LABEL
          : state === 'busy'
            ? '頻道佔用'
            : `PTT CH${m?.channel ?? ''}`;
    void this.tick;
    const unread = this.unread;
    const unreadDsc = unread > 0 ? this.unreadDsc : null;
    const unreadText = vhfUnreadText(unread, unreadDsc);
    return html`
      <div class="tile">
        <div class="tile-title">
          <span>VHF <span class="zh ${unreadDsc ? 'has-unread' : ''}">角色扮演頻道${unreadDsc ? html`<span class="unread-badge dsc-${unreadDsc}" title=${`未讀的新訊息裡有 DSC ${DSC_CATEGORY_LABEL[unreadDsc]}`}>${UNREAD_DSC_BADGE[unreadDsc]}</span>` : nothing}</span></span>
          <span class="status">
            <span class="pill ${conn}" title=${c?.url ?? ''}>${CONNECTION_LABEL[conn]}</span>
            <span class="lamp ${state}" aria-live="polite">${state === 'receiving' && rx ? `RX ${rx.station} CH${rx.channel}` : state === 'busy' && busy ? `佔用 ${busy.station}` : VHF_STATE_LABEL[state]}</span>
          </span>
        </div>
        <div class="channels" role="group" aria-label="頻道">
          <span class="label">CH</span>
          ${VHF_CHANNELS.map((ch) => {
            const occupant = m?.occupantOf(ch);
            return html`<button class="${m?.channel === ch ? 'active' : ''} ${occupant ? 'occupied' : ''}" title=${occupant ? `${occupant.station} 發話中` : `頻道 ${ch}`} @click=${() => c?.setChannel(ch)}>${ch}</button>`;
          })}
          ${this.dualWatch
            ? html`<label class="watch">守聽
                <select .value=${m?.watch[0] ?? ''} @change=${(e: Event) => c?.setWatch((e.target as HTMLSelectElement).value || null)}>
                  <option value="">—</option>
                  ${VHF_CHANNELS.filter((ch) => ch !== m?.channel).map((ch) => html`<option value=${ch} ?selected=${m?.watch[0] === ch}>${ch}</option>`)}
                </select></label>`
            : nothing}
        </div>
        <div class="controls">
          <button
            class="ptt ${state} ${micBlocked ? 'no-mic' : ''}"
            ?disabled=${!canPtt}
            title=${pttTitle}
            @pointerdown=${this.pttDown}
            @pointerup=${this.pttUp}
            @pointercancel=${this.pttUp}
            @pointerleave=${(e: PointerEvent) => (state === 'transmitting' ? this.pttUp(e) : undefined)}
            @contextmenu=${(e: Event) => e.preventDefault()}
          >
            ${pttLabel}
          </button>
          <label class="volume">音量 ${Math.round(this.volume * 100)}
            <input type="range" min="0" max="100" .value=${String(Math.round(this.volume * 100))} @input=${this.setVolume} />
          </label>
        </div>
        ${c && c.mic !== 'granted' ? html`<div class="hint mic ${micBlocked || c.playback === 'none' ? 'warn' : ''} ${micBlocked ? 'on-ptt' : ''}">${micText}</div>` : nothing}
        <div class="log-wrap">
          <div class="log" aria-label="VHF 訊息" @scroll=${this.onLogScroll}>
            ${log.length === 0 ? html`<div class="hint">尚無通話;同頻道的語音會自動播放,文字訊息列於此</div>` : nothing}
            ${repeat(
              log,
              (item) => item.seq,
              (item) => html`<div class="item ${item.direction} ${item.severity}" data-kind=${item.kind}><span class="time">${clock(item.at)}</span><span class="ch">${item.kind === 'system' ? '' : `CH${item.channel}`}</span><span class="text">${vhfLogText(item)}</span></div>`,
            )}
          </div>
          ${unread > 0
            ? html`<button class="log-jump ${unreadDsc ? `dsc-${unreadDsc}` : ''}" title=${unreadDsc ? `${unreadText};捲到最新一則` : '捲到最新一則'} aria-label=${`${unreadText};捲到最新一則`} @click=${this.onJumpClick} @mousedown=${this.onJumpMouseDown} @wheel=${this.onJumpWheel} @pointerdown=${this.onJumpPointerDown} @pointermove=${this.onJumpPointerMove} @pointerup=${this.onJumpPointerEnd} @pointercancel=${this.onJumpPointerEnd} @touchmove=${this.jumpTouchMove}>${vhfUnreadLabel(unread, unreadDsc)} <span aria-hidden="true">↓</span></button>`
            : nothing}
          <span class="sr-only" role="status">${unread > 0 ? (unreadDsc ? `VHF 未讀的新訊息裡有 DSC ${DSC_CATEGORY_LABEL[unreadDsc]}` : 'VHF 有未讀的新訊息') : ''}</span>
        </div>
        <div class="text-row">
          <input
            type="text"
            placeholder=${`文字訊息(CH${m?.channel ?? ''};無麥克風時的備援)`}
            .value=${this.draft}
            maxlength="500"
            @input=${(e: Event) => (this.draft = (e.target as HTMLInputElement).value)}
            @keydown=${this.onTextKey}
            @keyup=${(e: Event) => e.stopPropagation()}
          />
          <button class="send" ?disabled=${!m?.joined || !this.draft.trim()} @click=${this.sendText}>送出</button>
        </div>
        <div class="dsc" title=${this.armed ? '' : DSC_HINT}>
          <span class="label">DSC</span>
          <button class="distress ${this.armed === 'distress' ? 'armed' : ''}" ?disabled=${!m?.joined} @click=${() => this.dsc('distress')}>${this.armed === 'distress' ? '再按一次送出 DISTRESS' : 'DISTRESS'}</button>
          <button class="urgency ${this.armed === 'urgency' ? 'armed' : ''}" ?disabled=${!m?.joined} @click=${() => this.dsc('urgency')}>${this.armed === 'urgency' ? '再按一次送出 URGENCY' : 'URGENCY'}</button>
          ${this.armed ? html`<button class="cancel" @click=${() => this.disarm()}>取消</button><span class="hint warn">文字欄內容會附在 DSC 警示;${DSC_ARM_MS / 1000} s 內未確認自動取消</span>` : html`<span class="hint">${DSC_HINT}</span>`}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'brm-vhf': VhfPanel;
  }
}
