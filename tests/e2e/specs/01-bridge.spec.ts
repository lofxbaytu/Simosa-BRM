// 操船台(index.html):載入後 5 s 內收到核心狀態幀,HDG/SOG 顯示數值(不是 --- / --.-),連線藥丸為「已連線」,無頁面錯誤;
// 文書筆電的視窗大小(1280×720、1366×768、1536×864;E09 失電後,頁首沒有任何「故障」字樣)下每個控制項都點得到、VHF 文字欄 / DSC 不必捲動
// (版面;判定在 support/layout.ts);
// 麥克風被拒時(1280×720、1366×768 失電後)PTT 鈕上寫「無麥克風」、DSC 仍不必捲動,VHF 訊息紀錄列貼底(看得到最新兩則);
// 1093×614(1366×768 在 125 % 縮放)的非關鍵判定(車鐘 / 艏側推鈕內文字、浮貼外力讀數不超出航跡圖;E09 失電後警報標題列一行、
// 2 筆警報完整可見、meta 不截斷);1280×720 的浮貼外力讀數放得下時不攔滑鼠(讀數中央的滾輪縮放、拖曳平移航跡圖);
// 1920×1080(conning 條單列 10 至 13 格):真實核心的狀態與極端數值下讀數列各方塊不被水平裁切,字距加大 3 % 仍通過(第三十一輪);
// 審查後補:顯示的內容沒有少(浪向玫瑰、船速方塊的中文標籤)、橫搖角警報等級看得到字、UKC 六個字元與沒有空白的長字串不被裁切。
// 1366×768、1536×864 與 1093×614(conning 條兩列;船上文書筆電與教官筆電實際看到的排法):平常會出現的數值與狀態下
// 讀數列各方塊不被方塊邊界水平或垂直裁切(第三十一輪)。審查後補:航線方塊速限的數值緊接在自己的標籤後面、擱淺時 UKC 的大字在紅底裡上下置中。
// VHF 往上捲看舊訊息時的新訊息提示(第三十一輪;1280×720、1366×768 失電後,紀錄列壓縮成約兩則高):他站傳來文字與 DSC 時紀錄列出現
// 「N 則新訊息 ↓」(含 DSC 時「N 則 · DSC DISTRESS ↓」)、標題列出現 DSC 徽章,面板各部分的外框不變、版面判定照舊通過、控制項點得到;
// 超過在底部時畫面保留的 60 則時則數照樣對、舊的不移除(未讀的 DSC 讀得到)、使用者在看的那幾則留在原位;點提示(或按 Enter)看到最新一則、
// 提示消失,回到底部後畫面回到 60 則。觸控(審查後補):在提示上拖曳捲的是紀錄列、放開不算點,拖到底之後下一次輕點照常。
// 第三十三輪:學員駕駛台不顯示注入中的故障名稱(教官注入 gyroDrift 後駕駛台整頁沒有 gyroDrift / 「故障」,教官站照常看得到);
// 機艙火警 / 貨物加熱系統故障進中央警報面板(成立、聲響、來源標籤、確認、清除後解除 / 確認後留著);最壞的頁首(擱淺 + 碰撞 + 能見度 + 資料可疑
// + 兩位數的警報未確認 + BNWAS 第 3 階段 + 核心位址;合成狀態)版面判定照舊通過。
import type { Locator, Page } from '@playwright/test';
import { bridgeUrl, instructorUrl } from '../support/env.ts';
import { ensureRunning, ensureScenario, expect, scenarioPath, test } from '../support/fixtures.ts';
import {
  CONNING_NONE, CONNING_ROLL, CONNING_ROUTE, CONNING_ROUTE_USUAL, CONNING_SEA, CONNING_TWO_ROW_ASTERN, CONNING_TWO_ROW_ROUTE, CONNING_TWO_ROW_SEA,
  CONNING_TWO_ROW_STATUSES, CONNING_UNDERWAY, CONNING_USUAL, CONNING_WIDEST,
} from '../support/conning-values.ts';
import { expectDayContrast } from '../support/contrast.ts';
import { BRIDGE_LAYOUT, layoutFailures, overrideConning, probeConning, probeLayout, type ConningReport } from '../support/layout.ts';
import { PageErrors, expectConningSingleRow, expectConningTwoRows, expectHeading, waitConnected } from '../support/pages.ts';
import { VhfPeer, expectBadgeInTitle, expectJumpInsideLog, expectSameBoxes, vhfGeometry, waitFrames } from '../support/vhf.ts';
import type { CoreClient } from '../support/ws.ts';

/**
 * E09 強制觸發全船失電,等 ≥ 2 筆警報與 ≥ 2 個故障(核心狀態有 5 個故障;右欄最吃高度的情況)。第三十二輪以前駕駛台頁首為每個故障畫一個徽章,
 * header 因此折成兩行;第三十三輪起頁首不畫故障(openBridgeAfterBlackout 斷言頁首沒有「故障」字樣)。
 */
async function forceBlackout(core: CoreClient): Promise<void> {
  core.send({ type: 'triggerTimeline', args: { id: 'blackout', force: true } });
  await core.waitState((s) => Array.isArray(s['alerts']) && (s['alerts'] as unknown[]).length >= 2 && Array.isArray(s['faults']) && (s['faults'] as unknown[]).length >= 2, 20_000, '至少 2 筆警報與 2 個故障的狀態幀');
}

/** 還原:重新載入原情境(清掉強制注入的失電;不論斷言結果),不影響後續案例 */
async function restoreScenario(core: CoreClient, before: string | undefined, fallback: string): Promise<void> {
  const id = before ?? fallback;
  core.send({ type: 'loadScenario', value: scenarioPath(id), args: { id, path: scenarioPath(id) } });
  await core.waitState((st) => st.scenario?.id === id && st.t < 5, 30_000, `重新載入 ${id} 後的狀態幀(模擬時間歸零)`);
  await ensureRunning(core);
}

/** 操船台載入失電後的畫面:≥ 2 筆警報、頁首沒有任何「故障」字樣(第三十三輪:學員駕駛台不顯示故障名稱)、VHF 已連線 */
async function openBridgeAfterBlackout(page: Page, env: Parameters<typeof bridgeUrl>[0]): Promise<Locator> {
  await page.goto(bridgeUrl(env));
  await waitConnected(page);
  await expect.poll(() => page.locator('brm-alert-panel .alert').count(), { message: '警報面板列出的警報數' }).toBeGreaterThanOrEqual(2);
  // 警報面板已畫出 ≥ 2 筆警報(核心狀態的 faults 也已到):這時頁首若會畫故障,一定已經畫出來了
  await expect(page.locator('brm-app header'), '頁首(學員駕駛台不顯示故障名稱)').not.toContainText('故障');
  await expect(page.locator('brm-app header .alarms')).toContainText('警報未確認');
  const vhf = page.locator('brm-vhf');
  await expect(vhf.locator('.pill')).toHaveText('已連線');
  return vhf;
}

test('操船台載入並在 5 s 內顯示 HDG/SOG', async ({ page, env }) => {
  const errors = new PageErrors(page);
  await page.goto(bridgeUrl(env));
  // 5 s 自頁面載入完成起算(含 WebSocket 連線與第一幀)
  const hdg = page.locator('brm-heading .hdg .value');
  const sog = page.locator('brm-speed .row', { hasText: 'SOG' }).locator('.value');
  await expect(hdg).toHaveText(/^\d{3}$/, { timeout: 5000 });
  await expect(sog).toHaveText(/^-?\d+\.\d$/, { timeout: 5000 });
  await waitConnected(page);
  // 舵角與舵令也不是 --(核心狀態幀的 rudder / rudderOrder)
  await expect(page.locator('brm-rudder .readouts .value').first()).not.toHaveText(/--/);
  errors.expectNone();
});

test('操船台 1280×720、1366×768 與 1536×864(失電後):控制項不被蓋住,警報面板、VHF 的 PTT / 文字欄 / DSC 與操船台不必捲動就點得到', async ({ page, env, core }) => {
  // 第二十九輪 L2:右欄(BNWAS / 警報 / VHF)原本只佔中段,這兩個視窗下警報面板被擠到高度 0(「靜音」「全部確認」「聲響」被 VHF 蓋住)、
  // VHF 的文字輸入與 DSC 鈕被下排操船台蓋住。現在右欄跨中段與下段兩列;判定與開發時的量測腳本共用 support/layout.ts 的 probeLayout。
  // 第二十九輪 L3:失電後 header 因故障徽章折成兩行,右欄少約 35 px,VHF 的文字欄 / 送出 / DISTRESS / URGENCY 被擠到視窗外(當時的判定清單沒有列它們);
  // 現在這四項是關鍵控制,高度 ≤ 800 px 時 BNWAS 改到航跡圖下方、右欄高度不足時 VHF 只縮訊息紀錄列。
  // 第三十三輪起頁首不畫故障徽章(這裡的失電後 header 在 1280–1536 寬是一行);header 會折行的最壞情形另見「最壞的頁首」案例。
  // 1366×768 是船上文書筆電;1536×864 是 1920×1080 筆電在 Windows 125% 縮放下的視窗;1280×720 是更小的筆電。
  const errors = new PageErrors(page);
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, 'E09_blackout');
  try {
    // 強制觸發全船失電:電羅經、舵機、主機等警報成立(每筆警報有「確認」鈕與「轉移」選單,是右欄最吃高度的情況)
    await forceBlackout(core);
    for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1536, height: 864 }]) {
      await test.step(`${size.width}×${size.height}`, async () => {
        await page.setViewportSize(size);
        await openBridgeAfterBlackout(page, env);
        await expect(page.locator('brm-vhf button.ptt')).toBeVisible();
        const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
        expect(report.controls.total, '量到的控制項數(button / input / select)').toBeGreaterThanOrEqual(70);
        expect(layoutFailures(report), `操船台 ${size.width}×${size.height} 的版面問題`).toEqual([]);
        // 真實點擊(被別的面板攔截時 Playwright 會失敗):警報面板的「聲響」開關、VHF 頻道鈕、文字欄與送出、DISTRESS(第一次按只進入待確認,再按「取消」)、舵令預設鈕
        const sound = page.locator('brm-alert-panel button.sound');
        await expect(sound).toHaveAttribute('aria-pressed', 'true');
        await sound.click();
        await expect(sound).toHaveAttribute('aria-pressed', 'false');
        await sound.click();
        await expect(sound).toHaveAttribute('aria-pressed', 'true');
        await page.locator('brm-vhf .channels button', { hasText: /^12$/ }).click();
        await expect(page.locator('brm-vhf button.ptt')).toContainText('CH12');
        const text = page.locator('brm-vhf .text-row input');
        await text.click();
        await text.fill('版面測試');
        await page.locator('brm-vhf button.send').click({ trial: true });
        await text.fill('');
        const distress = page.locator('brm-vhf button.distress');
        await distress.click();
        await expect(distress).toContainText('再按一次送出 DISTRESS');
        await page.locator('brm-vhf .dsc button.cancel').click();
        await expect(distress).toHaveText('DISTRESS');
        await page.locator('brm-vhf button.urgency').click({ trial: true });
        await page.locator('brm-helm .presets button', { hasText: '正舵' }).click({ trial: true });
        await page.locator('brm-instructor .buttons button.reset').click({ trial: true });
      });
    }
    errors.expectNone();
  } finally {
    await restoreScenario(core, before, 'E09_blackout');
  }
});

test('操船台 1280×720 與 1366×768(失電後、麥克風被拒):PTT 寫「無麥克風」,DISTRESS / URGENCY / 文字欄 / 送出不必捲動;VHF 訊息紀錄列貼底、看得到最新兩則', async ({ page, env, core }) => {
  // 第二十九輪 L4:麥克風被拒(或沒有麥克風 API)時原本固定多一列警示(約 26 px),1280×720 失電後右欄超出約 25 px,
  // DISTRESS / URGENCY 落到視窗外 — 正是文字與 DSC 成為唯一通訊方式的情況(安裝文件第 2.7 節)。現在 PTT 鈕上直接寫短句、
  // 完整說明在 title,壓縮時不另佔一列。另:壓縮後的訊息紀錄列原本固定 30 px 且不捲到最新,只看得到最舊的「VHF 已連線」;
  // 現在約兩則高、收到新訊息時捲到最新一則。
  const errors = new PageErrors(page);
  // 瀏覽器 / Windows 拒絕麥克風(按 PTT 時 getUserMedia 以 NotAllowedError 失敗)
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md) md.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, 'E09_blackout');
  // 另一站(教官站,同頻道 16)送文字與 DSC
  const instructor = await page.context().newPage();
  try {
    await forceBlackout(core);
    await instructor.goto(instructorUrl(env));
    await waitConnected(instructor);
    const vhfI = instructor.locator('brm-vhf');
    await expect(vhfI.locator('.status .pill')).toHaveText('已連線', { timeout: 15_000 });
    for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }]) {
      await test.step(`${size.width}×${size.height}`, async () => {
        await page.setViewportSize(size);
        const vhf = await openBridgeAfterBlackout(page, env);
        // 按一次 PTT → 要求麥克風 → 被拒:鈕停用、鈕上寫短句,完整說明在 title;壓縮時警示不另佔一列
        const ptt = vhf.locator('button.ptt');
        await ptt.click();
        await expect(ptt).toContainText('無麥克風');
        await expect(ptt).toBeDisabled();
        await expect(ptt).toHaveAttribute('title', /無麥克風權限:只能以文字通訊/);
        await expect(vhf.locator('.hint.mic.warn')).toBeHidden();
        const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
        expect(layoutFailures(report), `操船台 ${size.width}×${size.height}(麥克風被拒)的版面問題`).toEqual([]);
        // 他站送 3 則文字與 1 則 DSC URGENCY(無附文,單行):最新一則與前一則都完整落在紀錄列的可見範圍內(不必捲動)
        for (let i = 1; i <= 3; i++) {
          const text = `VTS ${size.width} 第 ${i} 則`;
          await vhfI.locator('.text-row input').fill(text);
          await vhfI.locator('.text-row button.send').click();
          await expect(vhf.locator('.log .item[data-kind="text"] .text', { hasText: text })).toHaveCount(1, { timeout: 5000 });
        }
        const dscBefore = await vhf.locator('.log .item[data-kind="dsc"]').count();
        await vhfI.locator('button.urgency').click();
        await vhfI.locator('button.urgency').click();
        await expect(vhf.locator('.log .item[data-kind="dsc"]')).toHaveCount(dscBefore + 1, { timeout: 5000 });
        await expect(vhf.locator('.log .item').last()).toContainText('URGENCY');
        await expect
          .poll(
            () =>
              vhf.locator('.log').evaluate((log) => {
                const lb = log.getBoundingClientRect();
                return [...log.querySelectorAll('.item')].slice(-2).map((it) => {
                  const b = it.getBoundingClientRect();
                  return b.top >= lb.top - 1 && b.bottom <= lb.bottom + 1;
                });
              }),
            { message: '紀錄列最後兩則(前一則、最新一則)是否完整可見' },
          )
          .toEqual([true, true]);
        // 真實點擊:文字欄與送出、DISTRESS(第一次只進入待確認)→ 取消、URGENCY(點擊前檢查)
        const text = vhf.locator('.text-row input');
        await text.click();
        await text.fill('版面測試');
        await vhf.locator('button.send').click({ trial: true });
        await text.fill('');
        const distress = vhf.locator('button.distress');
        await distress.click();
        await expect(distress).toContainText('再按一次送出 DISTRESS');
        await vhf.locator('.dsc button.cancel').click();
        await vhf.locator('button.urgency').click({ trial: true });
      });
    }
    errors.expectNone();
  } finally {
    await instructor.close();
    await restoreScenario(core, before, 'E09_blackout');
  }
});

test('操船台 1280×720 與 1366×768(失電後):往上捲看舊訊息時他站傳來文字與 DSC,紀錄列出現「N 則新訊息 ↓」、標題列出現 DSC 徽章,版面不變、控制項點得到;點提示看到最新一則', async ({ page, env, core }) => {
  // 第三十一輪:紀錄列貼底只在使用者沒有往上捲時生效。往上捲看先前的指示時,教官或他船又呼叫(含 DSC DISTRESS / URGENCY),原本除了紀錄列本身
  // 沒有任何提示;壓縮時紀錄列只有約兩則高,新訊息完全在可見範圍外 —— 訓練裡會真的漏接呼叫。現在紀錄列右下角浮出「N 則新訊息 ↓」的按鈕
  // (不佔版面),未讀裡有 DSC 時換成警告 / 警報色並寫明,標題列的副標換成徽章(任何捲動位置都看得到)。
  // 另一站由測試端直接連 VHF 轉送伺服器(真實核心;support/vhf.ts 的 VhfPeer),超過 60 則的大量訊息才送得快。
  const errors = new PageErrors(page);
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, 'E09_blackout');
  const peer = await VhfPeer.join(env, 'VTS');
  try {
    await forceBlackout(core);
    for (const [size, how] of [[{ width: 1280, height: 720 }, 'click'], [{ width: 1366, height: 768 }, 'Enter']] as const) {
      await test.step(`${size.width}×${size.height}(${how === 'click' ? '滑鼠點提示' : '鍵盤 Enter'})`, async () => {
        await page.setViewportSize(size);
        const vhf = await openBridgeAfterBlackout(page, env);
        const log = vhf.locator('.log');
        const jump = vhf.locator('.log-jump');
        const badge = vhf.locator('.unread-badge');
        const tag = `VTS ${size.width}`;
        const label = `操船台 ${size.width}×${size.height}`;
        const lastVisible = async (): Promise<string> => (await vhfGeometry(vhf)).visible.at(-1) ?? '';
        // 先有 12 則:紀錄列比可見範圍長、在底部(貼底),沒有提示
        for (let i = 1; i <= 12; i++) peer.text(`${tag} 先前 ${i}`);
        await expect(log.locator('.item .text', { hasText: `${tag} 先前 12` })).toHaveCount(1, { timeout: 5000 });
        await expect.poll(lastVisible, { message: '貼底:看得到最新一則' }).toContain('先前 12');
        await expect(jump).toHaveCount(0);
        await expect(badge).toHaveCount(0);
        const base = await vhfGeometry(vhf);
        expect(base.boxes.logBox!.height, '紀錄列壓縮成約兩則高(px)').toBeLessThan(40);
        // 往上捲:把「先前 8」那一則捲到紀錄列最上面(使用者在看「先前 8」「先前 9」)
        await log.evaluate((el, text) => {
          const item = [...el.querySelectorAll('.item')].find((n) => n.querySelector('.text')?.textContent?.includes(text))!;
          el.scrollTop += item.getBoundingClientRect().top - el.getBoundingClientRect().top;
        }, '先前 8');
        await waitFrames(page);
        const reading = (await vhfGeometry(vhf)).visible;
        expect(reading.length, '往上捲之後看得到的訊息數').toBeGreaterThanOrEqual(1);
        expect(reading[0], '往上捲之後看到的第一則').toContain('先前 8');
        await expect(jump, '只是往上捲、沒有新訊息時不出現提示').toHaveCount(0);

        // 他站傳來 2 則文字:提示寫明則數;一般訊息不動標題列
        peer.text(`${tag} 呼叫 甲`);
        peer.text(`${tag} 呼叫 乙`);
        await expect(jump).toHaveText('2 則新訊息 ↓', { timeout: 5000 });
        await expect(jump).toHaveAttribute('aria-label', '2 則新訊息;捲到最新一則');
        await expect(badge).toHaveCount(0);
        const plain = await vhfGeometry(vhf);
        expectSameBoxes(plain, base, `${label}(2 則新訊息)`);
        expectJumpInsideLog(plain, `${label}(2 則新訊息)`);
        // DSC URGENCY → DISTRESS:提示寫明並換色,標題列出現徽章
        peer.dsc('urgency', 'PAN PAN');
        await expect(jump).toHaveText('3 則 · DSC URGENCY ↓');
        await expect(jump).toHaveClass(/dsc-urgency/);
        await expect(badge).toHaveText('DSC 緊急');
        peer.dsc('distress', 'MAYDAY');
        await expect(jump).toHaveText('4 則 · DSC DISTRESS ↓');
        await expect(jump).toHaveClass(/dsc-distress/);
        await expect(badge).toHaveText('DSC 遇險');
        await expect(badge).toHaveClass(/dsc-distress/);
        // 顏色是主題的警報色(--ob-alarm / --ob-alarm-text)
        const colours = await vhf.evaluate((host) => {
          const sr = host.shadowRoot!;
          const probe = document.createElement('span');
          probe.style.cssText = 'background: var(--ob-alarm); color: var(--ob-alarm-text)';
          sr.appendChild(probe);
          const want = { background: getComputedStyle(probe).backgroundColor, color: getComputedStyle(probe).color };
          probe.remove();
          const of = (sel: string): { background: string; color: string } => {
            const cs = getComputedStyle(sr.querySelector(sel)!);
            return { background: cs.backgroundColor, color: cs.color };
          };
          return { want, jump: of('.log-jump'), badge: of('.unread-badge') };
        });
        expect(colours.jump, '提示的顏色(DISTRESS = 警報色)').toEqual(colours.want);
        expect(colours.badge, '標題列徽章的顏色(DISTRESS = 警報色)').toEqual(colours.want);

        // 版面:使用者在看的那幾則沒有被捲走;面板各部分的外框與沒有提示時相同;提示在紀錄列內、沒有整個蓋住;徽章不讓標題列變高、不碰到連線藥丸
        const g = await vhfGeometry(vhf);
        expect(g.visible, '往上捲著時新訊息不把畫面拉回').toEqual(reading);
        expectSameBoxes(g, base, `${label}(含 DSC 的提示)`);
        expectJumpInsideLog(g, `${label}(含 DSC 的提示)`);
        expectBadgeInTitle(g, base, `${label}(含 DSC 的提示)`);
        const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
        expect(layoutFailures(report), `${label}(有提示與徽章)的版面問題`).toEqual([]);
        // 真實點擊(被提示攔截時 Playwright 會失敗):頻道鈕、文字欄與送出、DISTRESS(第一次只進入待確認)→ 取消、URGENCY、PTT(點擊前檢查)
        await vhf.locator('.channels button', { hasText: /^77$/ }).click({ trial: true });
        await vhf.locator('button.ptt').click({ trial: true });
        const text = vhf.locator('.text-row input');
        await text.click();
        await text.fill('版面測試');
        await vhf.locator('button.send').click({ trial: true });
        await text.fill('');
        const distress = vhf.locator('button.distress');
        await distress.click();
        await expect(distress).toContainText('再按一次送出 DISTRESS');
        await vhf.locator('.dsc button.cancel').click();
        await vhf.locator('button.urgency').click({ trial: true });
        await expect(jump, '操作其他控制項不影響提示').toHaveText('4 則 · DSC DISTRESS ↓');

        // 再來 48 則:紀錄共 65 則(連線訊息 + 12 + 2 + 2 + 48),超過在底部時畫面保留的 60 則。往上捲著的期間不從畫面移除舊的紀錄
        // (審查 R31H-REV-3:原本最舊的被移除,提示寫「DSC DISTRESS」的那一則可能已經不在面板裡)——65 則都在、兩則 DSC 都讀得到,
        // 則數照樣對(52),使用者在看的「先前 8」「先前 9」仍在原位
        for (let i = 1; i <= 48; i++) peer.text(`${tag} 連續 ${i}`);
        await expect(jump).toHaveText('52 則 · DSC DISTRESS ↓', { timeout: 10_000 });
        await expect(log.locator('.item')).toHaveCount(65);
        await expect(log.locator('.item .text').first(), '往上捲著時最舊的一則(連線訊息)仍在畫面上').toContainText('VHF 已連線');
        await expect(log.locator('.item[data-kind="dsc"]'), '未讀的兩則 DSC 都還在面板裡').toHaveCount(2);
        await waitFrames(page);
        const many = await vhfGeometry(vhf);
        expect(many.visible, '來了超過 60 則之後,使用者在看的那幾則仍在原位').toEqual(reading);
        expectSameBoxes(many, base, `${label}(52 則新訊息)`);
        expectJumpInsideLog(many, `${label}(52 則新訊息)`);

        // 點提示(或在提示上按 Enter):捲到最新一則,提示與徽章消失,版面仍相同
        if (how === 'click') await jump.click();
        else {
          await jump.focus();
          await page.keyboard.press('Enter');
        }
        await expect(jump).toHaveCount(0);
        await expect(badge).toHaveCount(0);
        await expect.poll(lastVisible, { message: '點提示之後看得到最新一則' }).toContain('連續 48');
        const after = await vhfGeometry(vhf);
        expectSameBoxes(after, base, `${label}(點提示之後)`);
        expect(layoutFailures(await page.evaluate(probeLayout, BRIDGE_LAYOUT)), `${label}(點提示之後)的版面問題`).toEqual([]);
        // 點提示時畫面還不移除舊的(捲動位置不跳);回到貼底後再來一則:直接看得到、不出現提示,畫面回到最近 60 則
        await expect(log.locator('.item')).toHaveCount(65);
        peer.text(`${tag} 之後`);
        await expect.poll(lastVisible, { message: '回到貼底後新訊息直接看得到' }).toContain('之後');
        await expect(jump).toHaveCount(0);
        await expect(log.locator('.item'), '回到底部後畫面回到最近 60 則').toHaveCount(60);
        await expect.poll(async () => { const l = (await vhfGeometry(vhf)).log; return l.scrollHeight - l.clientHeight - l.scrollTop; }, { message: '移除舊的之後仍在底部(px)' }).toBeLessThanOrEqual(1);
        // 再往上捲、對方再送一則:則數從 1 算起。滑鼠停在提示上滾動(提示蓋住的那一角)捲的是紀錄列;自己捲回底部,提示就消失
        await log.evaluate((el) => (el.scrollTop = 0));
        await waitFrames(page);
        peer.text(`${tag} 最後`);
        await expect(jump).toHaveText('1 則新訊息 ↓', { timeout: 5000 });
        const jb = (await jump.boundingBox())!;
        await page.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2);
        await page.mouse.wheel(0, 40);
        await expect.poll(async () => (await vhfGeometry(vhf)).log.scrollTop, { message: '滑鼠在提示上滾動,捲的是紀錄列(scrollTop)' }).toBeGreaterThan(0);
        await expect(jump, '還沒捲到底,提示還在').toHaveText('1 則新訊息 ↓');
        await page.mouse.wheel(0, 5000);
        await expect(jump, '自己捲回底部,提示消失').toHaveCount(0);
        await expect.poll(lastVisible, { message: '捲回底部後看得到最新一則' }).toContain('最後');
      });
    }
    errors.expectNone();
  } finally {
    peer.close();
    await restoreScenario(core, before, 'E09_blackout');
  }
});

test.describe('觸控', () => {
  test.use({ hasTouch: true });

  test('操船台 1280×720(觸控):在「N 則新訊息 ↓」上拖曳捲的是紀錄列、放開不算點;拖到底提示消失之後,下一個提示輕點照常', async ({ page, env }) => {
    // 審查後補(R31H-REV-7):提示蓋住紀錄列的右下角,而它不在捲動區裡,瀏覽器不會替它捲紀錄列 —— 元件把觸控在提示上的拖曳轉成紀錄列的捲動
    // (超過 15 px 的容差才算拖曳,與 Chromium 直接拖捲動區相同:拖 40 px 捲 25 px)。拖到底時提示在拖曳途中消失,剩下的移動曾經被 Chromium
    // 當成捲動手勢,接著約半秒內的第一次輕點被吞掉(沒有 click);提示上的 touchmove 一律取消預設行為之後不再發生。
    // 觸控事件以 CDP Input.dispatchTouchEvent 送(真實 Chromium 的觸控流程:pointer / touch 事件、觸控容差、輕點產生 click)。
    const errors = new PageErrors(page);
    const peer = await VhfPeer.join(env, 'VTS');
    try {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(bridgeUrl(env));
      await waitConnected(page);
      const vhf = page.locator('brm-vhf');
      await expect(vhf.locator('.pill')).toHaveText('已連線');
      const log = vhf.locator('.log');
      const jump = vhf.locator('.log-jump');
      const lastVisible = async (): Promise<string> => (await vhfGeometry(vhf)).visible.at(-1) ?? '';
      const scrollTop = async (): Promise<number> => (await vhfGeometry(vhf)).log.scrollTop;
      const cdp = await page.context().newCDPSession(page);
      const drag = async (x: number, y0: number, y1: number, steps = 8): Promise<void> => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
        for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / steps }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      const centre = async (): Promise<{ x: number; y: number }> => {
        const b = (await jump.boundingBox())!;
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      for (let i = 1; i <= 14; i++) peer.text(`觸控 先前 ${i}`);
      await expect.poll(lastVisible, { message: '貼底:看得到最新一則' }).toContain('先前 14');
      await log.evaluate((el) => (el.scrollTop = 60));
      await waitFrames(page);
      peer.text('觸控 呼叫 1');
      await expect(jump).toHaveText('1 則新訊息 ↓', { timeout: 5000 });
      // 在提示上往上拖 40 px:紀錄列往下捲 25 px(40 − 容差 15),提示還在(放開不算點)
      let c = await centre();
      await drag(c.x, c.y, c.y - 40);
      await expect.poll(scrollTop, { message: '在提示上往上拖 40 px 之後紀錄列的 scrollTop' }).toBe(85);
      await waitFrames(page, 3);
      await expect(jump, '拖曳放開不算點').toHaveText('1 則新訊息 ↓');
      // 往下拖 40 px:往上捲 25 px
      await drag(c.x, c.y, c.y + 40);
      await expect.poll(scrollTop, { message: '在提示上往下拖 40 px 之後紀錄列的 scrollTop' }).toBe(60);
      await expect(jump).toHaveText('1 則新訊息 ↓');
      // 一路往上拖到底:提示在拖曳途中消失,看得到最新一則
      await drag(c.x, c.y, c.y - 600, 12);
      await expect(jump, '拖到底,提示消失').toHaveCount(0);
      await expect.poll(lastVisible).toContain('呼叫 1');
      // 緊接著再往上捲、來一則、輕點新的提示:照常捲到最新一則(原本這一次輕點會被吞掉)
      await log.evaluate((el) => (el.scrollTop = 0));
      peer.text('觸控 呼叫 2');
      await expect(jump).toHaveText('1 則新訊息 ↓', { timeout: 5000 });
      c = await centre();
      await page.touchscreen.tap(c.x, c.y);
      await expect(jump, '拖到底之後的下一次輕點照常').toHaveCount(0);
      await expect.poll(lastVisible).toContain('呼叫 2');
      await expect(vhf.locator('button.ptt'), '觸控操作提示不會發話').toHaveText('PTT CH16');
      await expect(vhf.locator('.log .item.tx[data-kind="call"]')).toHaveCount(0);
      errors.expectNone();
    } finally {
      peer.close();
    }
  });
});

/** 浮貼外力讀數的狀態:內容是否放不下([scrollable] 由元件以 ResizeObserver 設定)、是否接收滑鼠 */
async function readoutState(page: Page): Promise<{ scrollable: boolean; pointerEvents: string; scrollHeight: number; clientHeight: number; plotHeight: number }> {
  return page.locator('brm-external-readout').evaluate((el) => ({
    scrollable: el.hasAttribute('scrollable'),
    pointerEvents: getComputedStyle(el).pointerEvents,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    plotHeight: Math.round((el.parentElement ?? el).getBoundingClientRect().height),
  }));
}

/** 航跡圖的縮放倍率(元件內部狀態;只用來比較滾輪前後) */
async function plotZoom(page: Page): Promise<number> {
  return page.locator('brm-track-plot').evaluate((el) => (el as unknown as { zoom: number }).zoom);
}

test('操船台 1093×614(1366×768 在 125 % 縮放;E13 與 E09 失電後):鈕內文字不被切掉、浮貼外力讀數不超出航跡圖、警報標題列一行且 2 筆警報完整可見,非關鍵判定通過', async ({ page, env, core }) => {
  // 第二十九輪 L4:右欄跨到操船台那一列後,1093 寬時車鐘格只剩 125 px,「EFAS 緊急全速倒車 −150」等鈕內文字被 overflow: hidden 切掉、
  // 艏側推快速鈕的「100」溢出鈕外;航跡圖只剩約 100 px,拖船 / 靠泊讀數溢出到下方、蓋住 BNWAS。這個尺寸只要求非關鍵項通過
  // (關鍵控制可以要捲動;判定 1 仍檢查捲得到)。
  // 第二十九輪 L5:L4 為了車鐘 / 艏側推把右欄縮成 300 px,失電後警報面板的標題列折成兩行、警報清單 122 → 94 px(第 2 筆要捲動)、
  // 第 1 筆警報的 meta「… · 00:00:03」被 … 截斷。現在右欄 332 px、操船台五格的左右內距縮小,meta 放不下時換行(不截斷)。
  const errors = new PageErrors(page);
  const id = 'E13_tug_berthing_mailiao';
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, id);
  try {
    await page.setViewportSize({ width: 1093, height: 614 });
    await test.step('E13', async () => {
      await page.goto(bridgeUrl(env));
      await waitConnected(page);
      // E13 有拖船:航跡圖左上角的外力讀數會出現
      await expect(page.locator('brm-external-readout .box')).toBeVisible({ timeout: 10_000 });
      const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
      expect(report.text, '鈕內文字被切掉或溢出').toEqual([]);
      expect(layoutFailures(report).filter((f) => !f.startsWith('關鍵控制:')), '操船台 1093×614 的非關鍵版面問題').toEqual([]);
      // 航跡圖約 100 px、讀數放不下:讀數自己捲動並接收滑鼠([scrollable])
      await expect.poll(async () => (await readoutState(page)).scrollable, { message: '讀數放不下時標示 [scrollable]' }).toBe(true);
      const ro = await readoutState(page);
      expect(ro.scrollHeight, '讀數內容高(px)').toBeGreaterThan(ro.clientHeight + 1);
      expect(ro.pointerEvents, '放不下時讀數接收滑鼠(捲得動)').toBe('auto');
      // 車鐘(緊急全速倒車)與艏側推快速鈕真實點擊前檢查
      await page.locator('brm-telegraph .list button', { hasText: 'EFAS' }).click({ trial: true });
      await page.locator('brm-thruster-lever .quick button', { hasText: 'P 100' }).click({ trial: true });
      // 自動舵面板(第二十九輪第五次審查):「ROT 限制 [15] °/min」一行約 143 px、面板內容寬 142 px — 「°/min」曾超出面板右緣;
      // 判定 6 只看鈕內文字,這裡直接量面板內各元素的右緣(面板出現捲軸時以捲軸內側為界)
      const apOut = await page.locator('brm-autopilot').evaluate((host) => {
        const panel = host.shadowRoot!.querySelector('.panel')!;
        const inner = panel.getBoundingClientRect().left + panel.clientLeft + panel.clientWidth;
        return [...panel.querySelectorAll('*')]
          .map((e) => ({ e, b: e.getBoundingClientRect() }))
          .filter(({ b }) => b.width > 0 && b.right > inner + 0.5)
          .map(({ e, b }) => `${e.tagName.toLowerCase()}「${(e.textContent ?? '').trim().slice(0, 12)}」 +${Math.round(b.right - inner)} px`);
      });
      expect(apOut, '自動舵面板內超出右緣的元素').toEqual([]);
    });
    await test.step('E09 失電後', async () => {
      await ensureScenario(core, 'E09_blackout');
      await forceBlackout(core);
      await openBridgeAfterBlackout(page, env);
      const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
      expect(report.text, '鈕內文字被切掉或溢出').toEqual([]);
      expect(layoutFailures(report).filter((f) => !f.startsWith('關鍵控制:')), '操船台 1093×614 失電後的非關鍵版面問題').toEqual([]);
      const geo = await page.locator('brm-alert-panel').evaluate((host) => {
        const root = host.shadowRoot!;
        const head = [...root.querySelector('.head')!.children].map((c) => c.getBoundingClientRect());
        const list = root.querySelector('.list')!.getBoundingClientRect();
        const items = [...root.querySelectorAll('.alert')].map((a) => a.getBoundingClientRect());
        return {
          headSpan: Math.max(...head.map((b) => b.bottom)) - Math.min(...head.map((b) => b.top)),
          headItem: Math.max(...head.map((b) => b.height)),
          listHeight: list.height,
          full: items.filter((b) => b.top >= list.top - 1 && b.bottom <= list.bottom + 1).length,
          // meta / 警報文字:沒有被截斷(scrollWidth ≤ clientWidth + 1,且不用 text-overflow: ellipsis)
          cut: [...root.querySelectorAll('.alert .meta, .alert .text')]
            .filter((m) => m.scrollWidth > m.clientWidth + 1 || getComputedStyle(m).textOverflow === 'ellipsis')
            .map((m) => `${m.className}「${m.textContent}」 ${m.scrollWidth} > ${m.clientWidth}`),
        };
      });
      expect(geo.headSpan, '警報面板標題列一行(最高的項目 + 2 px 以內)').toBeLessThanOrEqual(geo.headItem + 2);
      expect(geo.full, `警報清單完整可見的筆數(清單 ${Math.round(geo.listHeight)} px)`).toBeGreaterThanOrEqual(2);
      expect(geo.cut, '警報 meta / 文字被截斷').toEqual([]);
    });
    errors.expectNone();
  } finally {
    await restoreScenario(core, before, id);
  }
});

test('操船台 1280×720(E13):浮貼外力讀數放得下時不攔滑鼠,讀數中央的滾輪縮放航跡圖、拖曳平移', async ({ page, env, core }) => {
  // 第二十九輪 L5:L4 讓讀數在航跡圖矮於 200 px 時接收滑鼠(讓使用者捲得動);1280×720 的航跡圖約 194 px、讀數其實放得下
  // (scrollHeight = clientHeight),讀數範圍內(約占航跡圖 1/4)的滾輪縮放與拖曳平移卻都失效。現在只在讀數真的放不下時才接收滑鼠。
  const errors = new PageErrors(page);
  const id = 'E13_tug_berthing_mailiao';
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, id);
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(bridgeUrl(env));
    await waitConnected(page);
    const box = page.locator('brm-external-readout .box');
    await expect(box).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    const ro = await readoutState(page);
    expect(ro.scrollHeight, `讀數放得下(航跡圖 ${ro.plotHeight} px)`).toBeLessThanOrEqual(ro.clientHeight + 1);
    expect(ro.scrollable, '放得下時不標示 [scrollable]').toBe(false);
    expect(ro.pointerEvents, '放得下時讀數不攔滑鼠').toBe('none');
    // 讀數中央(讀數高的一半,最多 40 px 處):滾輪 → 航跡圖放大;拖曳 → 不再置中跟隨(平移)
    const b = (await page.locator('brm-external-readout').boundingBox())!;
    const x = b.x + b.width / 2;
    const y = b.y + Math.min(b.height / 2, 40);
    const zoom0 = await plotZoom(page);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => plotZoom(page), { message: '讀數中央滾輪後的航跡圖縮放倍率' }).toBeGreaterThan(zoom0);
    const recenter = page.locator('brm-track-plot .toolbar button', { hasText: '置中' });
    await expect(recenter).toHaveClass(/active/);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 10, { steps: 5 });
    await page.mouse.up();
    await expect(recenter, '讀數中央拖曳後航跡圖平移(不再置中跟隨)').not.toHaveClass(/active/);
    await recenter.click();
    errors.expectNone();
  } finally {
    if (before && before !== id) await restoreScenario(core, before, id);
  }
});

test('操船台 1920×1080(conning 條單列 10 至 13 格):真實核心的狀態與極端數值下,讀數列各方塊不被水平裁切,字距加大 3 % 仍通過', async ({ page, env, core }) => {
  // 第三十一輪:視窗寬於 1900 px 時 conning 條排成單列,13 格時每格只有約 117 至 160 px。原本各格的寬度比例與固定的字級(大字 56 px)
  // 讓主機轉速「-150」、UKC「19.2」、艏側推「P 100%」、航線偏移、凍結時的模擬時間、「GNSS 無效」的標題等比方塊寬,被方塊邊界切掉;
  // 「有浪、有橫搖、沒有航線」的組合還對錯了格(時間格只有 134 px)。現在每格 =「基本寬度 + 依比例分到的多餘寬度」,放不下的內容換行。
  // 判定在 support/pages.ts 的 expectConningSingleRow(版面判定通過、排成一列、內容不比方塊高、字距加大 3 % 後判定 4 仍通過)。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(bridgeUrl(env));
  await waitConnected(page);
  await expect(page.locator('brm-heading .hdg .value')).toHaveText(/^\d{3}$/);
  await expect(page.locator('brm-vhf .pill')).toHaveText('已連線');
  // 1) 真實核心目前的狀態(不論前面的案例留下哪一個情境)
  const live = await expectConningSingleRow(page, BRIDGE_LAYOUT, '操船台 1920×1080(核心目前的狀態)');
  expect(live.tiles.length, '格數').toBeGreaterThanOrEqual(10);

  // 2) 極端但合理的數值(support/conning-values.ts)。選填欄位決定格數:航線(或能見度)、浪 / 船間交互作用 / 浪一階運動、橫搖
  const route = CONNING_ROUTE;
  const sea = CONNING_SEA;
  const roll = CONNING_ROLL;
  const none = CONNING_NONE;
  const widest = CONNING_WIDEST;
  const usual = CONNING_USUAL;
  const usualRoute = CONNING_ROUTE_USUAL;
  const combos: Array<{ name: string; cells: number; extra: Record<string, unknown> }> = [
    { name: '10 格', cells: 10, extra: {} },
    { name: '11 格(航線)', cells: 11, extra: { route, visibility_nm: 0.2 } },
    { name: '12 格(航線、浪)', cells: 12, extra: { route, visibility_nm: 10, ...sea } },
    { name: '12 格(浪、橫搖;沒有航線)', cells: 12, extra: { ...sea, roll } },
    { name: '13 格(航線、浪、橫搖)', cells: 13, extra: { route, visibility_nm: 10, ...sea, roll } },
  ];
  for (const combo of combos) {
    await test.step(combo.name, async () => {
      // 最寬的數值
      expect(await page.evaluate(overrideConning, { patch: { ...none, ...widest, ...combo.extra }, config: { rudderMax_deg: 70 }, setHeading: 359 })).toBe(combo.cells);
      await expect(page.locator('brm-engine .top .value.big')).toHaveText('-150');
      await expectConningSingleRow(page, BRIDGE_LAYOUT, `操船台 1920×1080 ${combo.name}、最寬的數值`, combo.cells);
      // 第三十二輪:最寬的數值含電羅經無效 —— 航向帶的位置是磁羅經讀數「359°」,最後一列「設定 359」「MAG 359」
      await expectHeadingGyroInvalid(page, `操船台 1920×1080 ${combo.name}`, { patch: { ...none, ...widest, ...combo.extra }, config: { rudderMax_deg: 70 }, setHeading: 359 }, { set: '359', mag: '359' });
      // 顯示的內容沒有少(審查後補;expectConningSingleRow 也檢查各方塊的圖形與文字都有顯示):浪向玫瑰在單列一律顯示;
      // 船速方塊 125 px 以上(10 至 12 格)標籤的中文部分看得到(第三十一輪的第一版在 150 px 以下省略,11 至 12 格因此少了中文標籤)
      if ('waves' in combo.extra) expect((await page.locator('brm-sea .rose').boundingBox())?.width ?? 0, `${combo.name}:浪向玫瑰的寬度(px)`).toBeGreaterThanOrEqual(24);
      const speedWidth = (await page.locator('brm-speed').boundingBox())!.width;
      if (combo.cells <= 12) expect(speedWidth, `${combo.name}:船速方塊的寬度(px)`).toBeGreaterThan(125);
      if (speedWidth > 125) for (const zh of ['對水', '對地', '航跡向']) await expect(page.locator('brm-speed .label .zh', { hasText: zh }), `${combo.name}:船速方塊的「${zh}」`).toBeVisible();
      // 橫搖角超過警報門檻(25°):警報色的字、沒有徽章的紅底(原本共用樣式的徽章底色加上元件自己的警報字色,紅底紅字,數值看不到)
      if ('roll' in combo.extra) {
        const angle = page.locator('brm-inclinometer .roll-angle');
        await expect(angle).toHaveClass(/alarm/);
        await expect(angle).toHaveText('P 35.5°');
        const colors = await angle.evaluate((el) => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
        expect(colors.background, '橫搖角(警報等級)沒有底色').toBe('rgba(0, 0, 0, 0)');
        expect(colors.color, '橫搖角(警報等級)的字色與方塊的底色不同').not.toBe(await page.locator('brm-inclinometer .tile').evaluate((el) => getComputedStyle(el).backgroundColor));
      }
      // 平常的位數:主要數值的字級不比第三十一輪之前小超過 10 %(之前:航向 50.5(13 格)至 56、轉速 56、UKC 56、ROT 28、船速 28、
      // 舵角 / 艏側推 20、時間 20、航線偏移 28 px);不是靠一路縮字塞進方塊
      const extra = 'route' in combo.extra ? { ...combo.extra, route: usualRoute } : combo.extra;
      expect(await page.evaluate(overrideConning, { patch: { ...none, ...usual, ...extra }, config: { rudderMax_deg: 35 }, issues: ['heading'] })).toBe(combo.cells);
      await expect(page.locator('brm-depth .main .value.big')).toHaveText('19.2');
      const bar = await expectConningSingleRow(page, BRIDGE_LAYOUT, `操船台 1920×1080 ${combo.name}、平常的位數`, combo.cells);
      // 鍵是「父元素的類別>數值的類別」(support/layout.ts 的 probeConning);狀態類別(warning、caution、alarm…)在後面,以開頭比對
      const font = (tag: string, prefix: string): number => {
        const tile = bar.tiles.find((t) => t.tag === tag);
        expect(tile, tag).toBeDefined();
        const key = Object.keys(tile!.fonts).find((k) => k.startsWith(prefix));
        expect(key, `${tag} 的數值 ${prefix}(量到的:${Object.keys(tile!.fonts).join('、')})`).toBeDefined();
        return tile!.fonts[key!]!;
      };
      expect(font('brm-heading', '.hdg>.value.big'), '航向的字級').toBeGreaterThanOrEqual(50.4);
      expect(font('brm-rot', '.tile>.readout.value.mid'), 'ROT 的字級').toBeGreaterThanOrEqual(25.2);
      expect(font('brm-speed', '.row>.value.mid'), 'STW / SOG 的字級').toBeGreaterThanOrEqual(25.2);
      expect(font('brm-rudder', '>.value.small'), '舵角的字級').toBeGreaterThanOrEqual(18);
      expect(font('brm-engine', '.top>.value.big'), '主機轉速的字級').toBeGreaterThanOrEqual(50.4);
      expect(font('brm-thruster', '>.value.small'), '艏側推的字級').toBeGreaterThanOrEqual(18);
      expect(font('brm-depth', '.main'), 'UKC 的字級').toBeGreaterThanOrEqual(50.4);
      expect(font('brm-clock', '.row>.value.small'), '時鐘的字級').toBeGreaterThanOrEqual(18);
      if ('route' in combo.extra) expect(font('brm-route', '.xtd>.value.mid'), '航線偏移的字級').toBeGreaterThanOrEqual(25.2);
    });
  }
  // 3) 尚未收到資料(noData:UKC 顯示 --.-、航向標「可疑」)的 13 格
  expect(await page.evaluate(overrideConning, { patch: { ...none, ...usual, route, visibility_nm: 10, ...sea, roll }, config: { rudderMax_deg: 70 }, noData: true })).toBe(13);
  await expect(page.locator('brm-depth .main .value.big')).toHaveText('--.-');
  await expectConningSingleRow(page, BRIDGE_LAYOUT, '操船台 1920×1080 13 格、尚未收到資料', 13);

  // 4) 再多一位數與沒有空白的長字串(13 格;審查後補。情境的水深、目標船代號、航點名稱都沒有上限):
  //    UKC 1000 m 以上(六個字元)、航線偏移六位數、目標船代號 13 個字元並超限、航點名稱 22 個字元 ——
  //    原本「1234.5」左右各被切約 3 px、「交互作用 <代號> 超限」的「超限」與航線方塊標題的名稱被方塊邊界切掉 6 至 23 px
  const long = {
    depthBelowKeel: 1234.5,
    waterDepth: 1240.6,
    shipInteraction: { active: true, targetId: 'EVER_GIVEN_02', forceSway_t: -123.4, momentYaw_tm: -12345, event: true },
    route: { ...CONNING_UNDERWAY.route, nextWaypoint: 'KAOHSIUNG_2ND_ENTRANCE', xtd_m: -123456, xtdLimit_m: 18520, distanceToWaypoint_nm: 12.34 },
  };
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_UNDERWAY, ...long }, setHeading: 74 })).toBe(13);
  await expect(page.locator('brm-depth .main .value.big')).toHaveText('1234.5');
  await expect(page.locator('brm-route .tile-title .zh')).toHaveText('→ KAOHSIUNG_2ND_ENTRANCE');
  await expect(page.locator('brm-sea .interaction .label')).toHaveText('交互作用 EVER_GIVEN_02 超限');
  await expect(page.locator('brm-route .xtd .value')).toHaveText('123456m');
  const longBar = await expectConningSingleRow(page, BRIDGE_LAYOUT, '操船台 1920×1080 13 格、多一位數與長字串', 13);
  // UKC 六個字元:字級依字元數縮(方塊寬度的 130 % ÷ 6),不低於下限 28 px
  const ukcFont = Object.entries(longBar.tiles.find((t) => t.tag === 'brm-depth')!.fonts).find(([key]) => key.startsWith('.main'))![1];
  expect(ukcFont, 'UKC 1234.5 的字級(px)').toBeGreaterThanOrEqual(28);
  expect(ukcFont, 'UKC 1234.5 的字級(px)').toBeLessThan(41);
  errors.expectNone();
});

/**
 * 電羅經無效時的航向方塊(第三十二輪,E08;docs/design/web-layout.md 第 2.5 節):以 overrideConning 蓋上 arg(電羅經無效的一組數值),
 * 航向方塊依 expectHeading 判定(航向帶的位置是磁羅經讀數、在方框裡、字級比最後一列大;最後一列「設定 / MAG」);再把同一組數值改成
 * 電羅經有效,方塊外框、大字字級與航向帶的方框都相同 —— 換成磁羅經讀數不改版面。conning 條整體的判定(裁切、比方塊高、重疊、
 * 字距加大 3 %)由呼叫的案例在同一組數值下做過(expectConningSingleRow / expectConningTwoRows)。
 */
async function expectHeadingGyroInvalid(
  page: Page,
  label: string,
  arg: { patch: Record<string, unknown>; config: Record<string, unknown>; setHeading: number },
  expected: { set: string; mag: string },
  scope: 'page' | 'conning' = 'page',
): Promise<void> {
  const sensors = arg.patch['sensors'] as Record<string, unknown>;
  expect(sensors['headingValid'], `${label}:這一組數值是電羅經無效`).toBe(false);
  await page.evaluate(overrideConning, arg);
  await expect(page.locator('brm-heading .tile-title .invalid-tag')).toHaveText('無效');
  const invalid = await expectHeading(page, `${label}、電羅經無效`, { ...expected, invalid: true });
  await page.evaluate(overrideConning, { ...arg, patch: { ...arg.patch, sensors: { ...sensors, headingValid: true } } });
  await expect(page.locator('brm-heading .tile-title .invalid-tag')).toHaveCount(0);
  const valid = await expectHeading(page, `${label}、電羅經有效`, { ...expected, invalid: false });
  const rows = (await page.evaluate(probeConning)).rows;
  if (rows === 2) await expectConningTwoRows(page, BRIDGE_LAYOUT, `${label}、同一組數值電羅經有效`, { scope });
  else await expectConningSingleRow(page, BRIDGE_LAYOUT, `${label}、同一組數值電羅經有效`);
  const round = (b: { left: number; top: number; width: number; height: number }) => [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 10) / 10);
  expect(round(invalid.tile), `${label}:電羅經無效與有效時航向方塊的外框相同`).toEqual(round(valid.tile));
  expect(round(invalid.tape), `${label}:電羅經無效與有效時航向帶的方框相同`).toEqual(round(valid.tape));
  expect(invalid.bigFont, `${label}:電羅經無效與有效時大字的字級相同`).toBe(valid.bigFont);
  // 回到電羅經無效(呼叫的案例之後的斷言以它為準)
  await page.evaluate(overrideConning, arg);
}

/** probeConning 量到的字級:鍵是「父元素的類別>數值的類別」,狀態類別(warning、caution、alarm…)在後面,以開頭比對 */
function conningFont(bar: ConningReport, tag: string, prefix: string): number {
  const tile = bar.tiles.find((t) => t.tag === tag);
  expect(tile, tag).toBeDefined();
  const key = Object.keys(tile!.fonts).find((k) => k.startsWith(prefix));
  expect(key, `${tag} 的數值 ${prefix}(量到的:${Object.keys(tile!.fonts).join('、')})`).toBeDefined();
  return tile!.fonts[key!]!;
}

test('操船台 1366×768、1536×864 與 1093×614(conning 條兩列 10 至 13 格):平常會出現的數值與狀態下,讀數列各方塊不被方塊邊界水平或垂直裁切,字距加大 3 % 仍通過', async ({ page, env, core }) => {
  // 第三十一輪:視窗 ≤ 1900 px 時 conning 條排成兩列,每個方塊只有約 107 至 135 px 高。原本兩列共用 6 欄(有傾斜儀時 7 欄)的格線,
  // 航向的「設定 / COG」、主機的車鐘位置與主機狀態、UKC 的「吃水 F/A」、航線下方的幾列在 1366×768 平常的數值下就被方塊下緣切掉;
  // 流方塊標題裡較長的流場來源標示、時間方塊「GNSS 無效」的標題被方塊右緣切掉;13 格時浪、傾斜儀、航線三格放不下。
  // 現在兩列各自分配寬度,各方塊依自己的寬度與高度排(行高固定、大字的字級以方塊高度設上限、圖形可以縮短)。
  // 判定在 support/pages.ts 的 expectConningTwoRows(版面判定通過、排成兩列、內容不比方塊高、沒有被方塊邊界切掉的文字、
  // 各方塊的圖形與文字都有顯示、文字不重疊、字距加大 3 % 後仍通過)。
  const errors = new PageErrors(page);
  await ensureScenario(core, 'E20_comprehensive_assessment_kaohsiung');
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(bridgeUrl(env));
  await waitConnected(page);
  await expect(page.locator('brm-heading .hdg .value')).toHaveText(/^\d{3}$/);
  await expect(page.locator('brm-vhf .pill')).toHaveText('已連線');
  const sizes = [{ width: 1366, height: 768 }, { width: 1536, height: 864 }];
  // 1) 真實核心目前的狀態(E20:有航線,11 格)
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expectConningTwoRows(page, BRIDGE_LAYOUT, `操船台 ${size.width}×${size.height}(核心目前的狀態)`, { cells: 11 });
  }

  // 2) 合成的數值(support/conning-values.ts 的 CONNING_TWO_ROW_*:平常會出現的位數與狀態)。選填欄位決定格數
  const none = CONNING_NONE;
  const route = CONNING_TWO_ROW_ROUTE;
  const sea = CONNING_TWO_ROW_SEA;
  const roll = CONNING_ROLL;
  const combos: Array<{ name: string; cells: number; extra: Record<string, unknown> }> = [
    { name: '10 格', cells: 10, extra: {} },
    { name: '11 格(航線)', cells: 11, extra: { route, visibility_nm: 0.2 } },
    { name: '12 格(航線、浪)', cells: 12, extra: { route, visibility_nm: 0.2, ...sea } },
    { name: '13 格(航線、浪、橫搖)', cells: 13, extra: { route, visibility_nm: 0.2, ...sea, roll } },
  ];
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const combo of combos) {
      await test.step(`${size.width}×${size.height} ${combo.name}`, async () => {
        const label = `操船台 ${size.width}×${size.height} ${combo.name}`;
        // 各種狀態同時出現:感測器無效、凍結、擱淺、主機故障並 EFAS、艏側推不可用、最長的流場來源標示、99:59:59、西經
        expect(await page.evaluate(overrideConning, { patch: { ...none, ...CONNING_TWO_ROW_STATUSES, ...combo.extra }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(combo.cells);
        await expect(page.locator('brm-clock .row.sim .value')).toHaveText('99:59:59 凍結:碰岸');
        // 第四十四輪:自動凍結的原因(碰觸碼頭寫「碰岸」)在 1366×768、1536×864 的 10 至 13 格都直接顯示
        await expect(page.locator('brm-clock .row.sim .cause'), `${label}:時鐘方塊顯示自動凍結的原因`).toBeVisible();
        await expect(page.locator('brm-clock .tile-title .zh')).toHaveText('時間與位置 GNSS 無效');
        await expect(page.locator('brm-current .tile-title .zh')).toHaveText('流(流場網格·流場表)');
        await expect(page.locator('brm-depth .rows .row').last()).toHaveText('吃水 F/A5.7 / 6.1');
        await expect(page.locator('brm-engine .bottom')).toHaveText(/EFAS 緊急全速倒車\s*故障 100%/);
        const bar = await expectConningTwoRows(page, BRIDGE_LAYOUT, `${label}、各種狀態`, { cells: combo.cells });
        // 第三十二輪:各種狀態含電羅經無效 —— 航向帶的位置是磁羅經讀數「288°」(與有效時同一個方框,不另加高度)
        await expectHeadingGyroInvalid(page, label, { patch: { ...none, ...CONNING_TWO_ROW_STATUSES, ...combo.extra }, config: { rudderMax_deg: 35 }, setHeading: 288 }, { set: '288', mag: '288' });
        // 主要數值的字級不比修改前小超過 10 %(修改前:大字 3.2vw、迴轉率 / 船速 / 航線偏移 1.6vw、舵角 / 艏側推 / 時鐘 1.1vw)
        const vw = size.width / 100;
        expect(conningFont(bar, 'brm-heading', '.hdg>.value.big'), `${label}:航向的字級`).toBeGreaterThanOrEqual(0.9 * 3.2 * vw);
        expect(conningFont(bar, 'brm-rot', '.tile>.readout.value.mid'), `${label}:迴轉率的字級`).toBeGreaterThanOrEqual(0.9 * 1.6 * vw);
        expect(conningFont(bar, 'brm-speed', '.row>.value.mid'), `${label}:STW / SOG 的字級`).toBeGreaterThanOrEqual(0.9 * 1.6 * vw);
        expect(conningFont(bar, 'brm-rudder', '>.value.small'), `${label}:舵角的字級`).toBeGreaterThanOrEqual(0.9 * 1.1 * vw);
        expect(conningFont(bar, 'brm-engine', '.top>.value.big'), `${label}:主機轉速的字級`).toBeGreaterThanOrEqual(0.9 * 3.2 * vw);
        expect(conningFont(bar, 'brm-thruster', '>.value.small'), `${label}:艏側推的字級`).toBeGreaterThanOrEqual(0.9 * 1.1 * vw);
        expect(conningFont(bar, 'brm-depth', '.main'), `${label}:UKC 的字級`).toBeGreaterThanOrEqual(0.9 * 3.2 * vw);
        expect(conningFont(bar, 'brm-clock', '.row>.value.small'), `${label}:時鐘的字級`).toBeGreaterThanOrEqual(0.9 * 1.1 * vw);
        if ('route' in combo.extra) {
          expect(conningFont(bar, 'brm-route', '.xtd>.value.mid'), `${label}:航線偏移的字級`).toBeGreaterThanOrEqual(0.9 * 1.6 * vw);
          // 航線方塊:「L 偏左」沒有被擠成直排(一行),「速限」與「能見度」在同一列
          const routeBoxes = await page.locator('brm-route').evaluate((host) => {
            const root = host.shadowRoot!;
            const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
            // 文字本身的範圍(標籤與數值的格子比文字寬:數值的欄吃剩下的寬度、「能見度」的左邊有內距)
            const textOf = (sel: string) => {
              const range = document.createRange();
              range.selectNodeContents(root.querySelector(sel)!);
              const b = range.getBoundingClientRect();
              return { left: b.left, right: b.right };
            };
            return { side: r('.xtd .side'), limit: r('.rows .label.k-lim'), vis: r('.rows .label.k-vis'), limitText: textOf('.rows .label.k-lim'), limitValue: textOf('.rows .v.k-lim'), visText: textOf('.rows .label.k-vis') };
          });
          expect(routeBoxes.side.height, `${label}:「L 偏左」的高度(px;一行)`).toBeLessThan(20);
          expect(Math.abs(routeBoxes.limit.top - routeBoxes.vis.top), `${label}:「速限」與「能見度」在同一列`).toBeLessThan(2);
          // 審查後的修正:速限的數值緊接在「速限」後面,離「能見度」比離自己的標籤遠(原本數值靠右:離自己的標籤 200 px 以上、離「能見度」12 px,
          // 畫面上讀成「速限 ……… 12.5 kn 能見度 0.2 nm」)
          const own = routeBoxes.limitValue.left - routeBoxes.limitText.right;
          const next = routeBoxes.visText.left - routeBoxes.limitValue.right;
          expect(own, `${label}:速限的數值到「速限」的距離(px)`).toBeGreaterThanOrEqual(0);
          expect(own, `${label}:速限的數值到「速限」的距離(px)`).toBeLessThanOrEqual(8);
          expect(next, `${label}:「能見度」到速限的數值的距離(px;至少 18,而且比速限的數值到自己的標籤遠)`).toBeGreaterThanOrEqual(Math.max(17.5, own + 6));
        }
        // 審查後的修正:UKC 的大字在標題列與下方各列之間上下置中 —— 擱淺(警報)時紅底(.main)的上緣不貼著數字。原本大字排在 .main 的最上面,
        // 行高 0.82 的數字幾乎沒有上緣的留白(CI 的字型下比紅底高出 0.5 px),下面卻空著。多出來的高度有 8 px 以上時(10 格兩欄約 30 px)判定
        const ukc = await page.locator('brm-depth').evaluate((host) => {
          const root = host.shadowRoot!;
          const main = root.querySelector('.main')!;
          const m = main.getBoundingClientRect();
          const v = root.querySelector('.main .value.big')!.getBoundingClientRect();
          return { alarm: main.classList.contains('alarm'), above: v.top - m.top, below: m.bottom - v.bottom };
        });
        expect(ukc.alarm, `${label}:擱淺時 UKC 是警報的紅底`).toBe(true);
        if (combo.cells === 10) expect(ukc.above + ukc.below, `${label}:UKC 大字上下多出來的高度(px;10 格時兩欄)`).toBeGreaterThanOrEqual(8);
        if (ukc.above + ukc.below >= 8) {
          expect(ukc.above, `${label}:UKC 大字的行框上緣離紅底上緣(px)`).toBeGreaterThanOrEqual(2);
          expect(Math.abs(ukc.above - ukc.below), `${label}:UKC 大字上下的留白相差(px;「擱淺」的降部讓下面多最多 4 px)`).toBeLessThanOrEqual(4.5);
        }
        // 倒俥、滿舵 70°、緊急全速倒車 -150 並「啟動中 100%」、艏側推 P 100%、航向可疑
        expect(await page.evaluate(overrideConning, { patch: { ...none, ...CONNING_TWO_ROW_ASTERN, ...combo.extra }, config: { rudderMax_deg: 70 }, issues: ['heading'], setHeading: 359 })).toBe(combo.cells);
        await expect(page.locator('brm-engine .top .value.big')).toHaveText('-150');
        await expect(page.locator('brm-clock .row.sim .value')).toHaveText('23:59:59 凍結');
        await expectConningTwoRows(page, BRIDGE_LAYOUT, `${label}、倒俥滿舵`, { cells: combo.cells });
      });
    }
  }
  // 3) 1093×614(1366×768 在 125 % 縮放;方塊 107 px 高,13 格時最窄):關鍵控制本來就要捲動(第 6 節),這裡只判定 conning 條
  await page.setViewportSize({ width: 1093, height: 614 });
  for (const [name, values, config] of [['各種狀態', CONNING_TWO_ROW_STATUSES, { rudderMax_deg: 35 }], ['倒俥滿舵', CONNING_TWO_ROW_ASTERN, { rudderMax_deg: 70 }]] as const) {
    expect(await page.evaluate(overrideConning, { patch: { ...none, ...values, route, visibility_nm: 0.2, ...sea, roll }, config, setHeading: 288 })).toBe(13);
    await expectConningTwoRows(page, BRIDGE_LAYOUT, `操船台 1093×614 13 格、${name}`, { cells: 13, scope: 'conning' });
    if (name === '各種狀態') {
      // 第四十四輪:方塊最窄(約 164 px)時「凍結:碰岸」比這一列寬,只寫「凍結」,原因在 title(clock-readout.ts 的 @container 172 px)
      await expect(page.locator('brm-clock .row.sim .cause'), '1093×614 13 格:時鐘方塊不寫原因').toBeHidden();
      await expect(page.locator('brm-clock .row.sim .label.caution'), '1093×614 13 格:原因在 title').toHaveAttribute('title', '碰觸碼頭,自動凍結');
    }
  }
  // 第三十二輪:方塊最矮(107 px)、13 格最窄時電羅經無效 —— 磁羅經讀數放在航向帶的方框裡(航向帶最矮 24 px)
  await expectHeadingGyroInvalid(page, '操船台 1093×614 13 格', { patch: { ...none, ...CONNING_TWO_ROW_STATUSES, route, visibility_nm: 0.2, ...sea, roll }, config: { rudderMax_deg: 35 }, setHeading: 288 }, { set: '288', mag: '288' }, 'conning');
  errors.expectNone();
});

// E08 真實核心(第三十二輪):時間表 T+1 接上的自動舵在面板上是「開」029、航向方塊「設定 029」、舵輪 AUTO;航向方塊的「MAG」= 核心的磁羅經指示;
// 電羅經漂移時 HDG 與 MAG 的差變大;按一次開關核心的自動舵就脫開;電羅經失效時航向帶的位置是磁羅經讀數。單列 / 兩列的 conning 案例另判定電羅經無效時
// 航向方塊的外框、大字字級與航向帶的方框和有效時相同,磁羅經讀數在方框裡。
test('操船台 1366×768(E08 真實核心):時間表 T+1 接上的自動舵,面板「開」029、航向方塊「設定 029」與磁羅經「MAG」;電羅經漂移時兩個航向的差變大;按一次開關就關;電羅經失效時航向帶的位置是磁羅經', async ({ page, env, core }) => {
  // 第三十二輪(E08):原本駕駛台看不到磁羅經(核心每一筆狀態都有 sensors.magneticHeading),電羅經失效後學員沒有可以比對的航向;
  // 自動舵面板只有本地狀態 —— 時間表在 T+1 接上的自動舵在面板上是「關」、航向方塊「設定 ---」、舵輪「FU」,第一次按開關反而送出「開」。
  const errors = new PageErrors(page);
  const before = (await core.nextState(5000)).scenario?.id;
  const id = 'E08_gyro_failure';
  try {
    // 重新載入(T+1 的時間表動作才會在這個案例裡發生)並等時間表接上自動舵
    core.send({ type: 'loadScenario', value: scenarioPath(id), args: { id, path: scenarioPath(id) } });
    await core.waitState((st) => st.scenario?.id === id && st.t < 1, 30_000, `重新載入 ${id} 後的狀態幀(T+1 之前)`);
    await ensureRunning(core);
    await core.waitState((st) => st.scenario?.id === id && (st['autopilot'] as { enabled?: boolean } | undefined)?.enabled === true, 10_000, 'T+1 時間表接上自動舵');
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(bridgeUrl(env));
    await waitConnected(page);
    const panel = page.locator('brm-autopilot');
    const sub = page.locator('brm-heading .sub > *');
    // 1) 面板跟著核心:「開」、設定航向 029、ROT 限制 15;航向方塊「設定 029」;舵輪 AUTO
    await expect(panel.locator('.toggle')).toHaveText('自動舵 開');
    await expect(panel.locator('.toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('.set input')).toHaveValue('29');
    await expect(panel.locator('.rot input')).toHaveValue('15');
    await expect(sub.first()).toHaveText('設定 029');
    await expect(page.locator('brm-helm')).toContainText('AUTO');
    // 2) 磁羅經:「MAG」的整數 = 核心 state.sensors.magneticHeading 四捨五入(三位數)
    const magOfCore = (st: { [k: string]: unknown } | null) => {
      const m = (st?.['sensors'] as { magneticHeading?: number } | undefined)?.magneticHeading;
      return m === undefined ? null : String(Math.round(m) % 360).padStart(3, '0');
    };
    await expect.poll(async () => (await sub.nth(1).textContent())?.trim() === `MAG ${magOfCore(core.last)}`, { message: '航向方塊的 MAG 與核心的磁羅經指示' }).toBe(true);
    const readDiff = async () => {
      const hdg = Number(await page.locator('brm-heading .hdg .value.big').textContent());
      const mag = Number((await sub.nth(1).textContent())!.replace('MAG', '').trim());
      return Math.abs(((hdg - mag + 540) % 360) - 180);
    };
    const diff0 = await readDiff();
    expect(diff0, '電羅經漂移前 HDG 與 MAG 相差(°;磁羅經的剩餘誤差約 1°)').toBeLessThanOrEqual(2);
    // 3) 電羅經漂移(提早並加快:−60°/分;時間表本來在 T+60 以 −1°/分開始):HDG 與 MAG 的差變大,不變色、不提示
    core.send({ type: 'injectFault', args: { name: 'gyroDrift', args: { rate_degPerMin: -60 } } });
    await expect.poll(readDiff, { message: 'HDG 與 MAG 相差(°)', timeout: 15_000 }).toBeGreaterThanOrEqual(diff0 + 4);
    await expect(page.locator('brm-heading .sub .mag')).toHaveClass('mag');
    // 4) 按一次開關:送出 enabled: false,核心的自動舵脫開;面板「關」、舵輪回到 FU、航向方塊「設定 ---」
    await panel.locator('.toggle').click();
    await core.waitState((st) => (st['autopilot'] as { enabled?: boolean } | undefined)?.enabled === false, 5000, '按一次開關之後核心的自動舵脫開');
    await expect(panel.locator('.toggle')).toHaveText('自動舵 關');
    await expect(page.locator('brm-helm')).not.toContainText('AUTO');
    await expect(sub.first()).toHaveText('設定 ---');
    // 4b) 應急操舵中按「開」:核心以 emergencySteering 拒絕(commandRejected,學員站不顯示的事件)→ 面板立即回到「關」、舵輪不被鎖在 AUTO
    //     (審查後修正 R32A-REV-1:原本本地值先行到逾時 AUTOPILOT_PENDING_MS = 2 s,舵輪鈕全部停用約 2 s;這裡只給 1 s,小於逾時)
    core.send({ type: 'steeringMode', args: { mode: 'emergency' } });
    await core.waitState((st) => (st['steering'] as { mode?: string } | undefined)?.mode === 'emergency', 5000, '切到應急操舵');
    const rejected = core.waitEvent('commandRejected', 5000);
    await panel.locator('.toggle').click();
    expect(((await rejected)['data'] as Record<string, unknown>)['reason'], '核心拒絕的原因').toBe('emergencySteering');
    await expect(panel.locator('.toggle'), '核心拒絕後面板立即「關」(不等 2 s 逾時)').toHaveText('自動舵 關', { timeout: 1000 });
    await expect(page.locator('brm-helm'), '核心拒絕後舵輪立即回到手操').not.toContainText('AUTO', { timeout: 1000 });
    core.send({ type: 'steeringMode', args: { mode: 'fu' } });
    await core.waitState((st) => (st['steering'] as { mode?: string } | undefined)?.mode === 'fu', 5000, '切回 FU');
    // 5) 電羅經失效:大字標「無效」(劃掉的最後有效值),航向帶的位置是磁羅經讀數(與最後一列的 MAG 相同),自動舵不可用
    core.send({ type: 'injectFault', value: 'gyroFailure' });
    await core.waitState((st) => (st['sensors'] as { headingValid?: boolean } | undefined)?.headingValid === false, 5000, '電羅經失效');
    await expect(page.locator('brm-heading .tile-title .invalid-tag')).toHaveText('無效');
    await expect(page.locator('brm-heading .hdg .value.big')).toHaveClass(/stale/);
    await expect(page.locator('brm-heading .tape .mag-tape')).toBeVisible();
    await expect(page.locator('brm-heading .tape svg')).toHaveCount(0);
    await expect(panel.locator('.toggle')).toHaveText('自動舵 不可用');
    await expect.poll(async () => {
      const big = (await page.locator('brm-heading .mag-tape .mag-value').textContent())?.trim();
      const small = (await sub.nth(1).textContent())?.trim();
      return big !== undefined && small === `MAG ${big.replace('°', '')}`;
    }, { message: '航向帶位置的磁羅經讀數與最後一列的 MAG 相同' }).toBe(true);
    await expectHeading(page, '操船台 1366×768 E08 電羅經失效', { set: '---', mag: (await sub.nth(1).textContent())!.replace('MAG', '').trim(), invalid: true });
    await expectConningTwoRows(page, BRIDGE_LAYOUT, '操船台 1366×768 E08 電羅經失效');
    errors.expectNone();
  } finally {
    await restoreScenario(core, before, 'E05_pilot_traffic');
  }
});

// ------------------------------------------------------------------ 第三十三輪:學員駕駛台不顯示故障名稱;機艙火警 / 貨物加熱進警報面板

/** 頁面內:整頁看得到的文字(各元件 shadow root 的文字節點)與 title / aria-label / placeholder 屬性、document.title */
function pageVisibleText(): string {
  const out: string[] = [document.title];
  const walk = (root: Document | ShadowRoot): void => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      for (const attr of ['title', 'aria-label', 'placeholder']) {
        const v = el.getAttribute(attr);
        if (v) out.push(v);
      }
      if (el.shadowRoot) walk(el.shadowRoot);
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || p.tagName === 'STYLE' || p.tagName === 'SCRIPT') continue;
      const t = (n.textContent ?? '').trim();
      if (t) out.push(t);
    }
  };
  walk(document);
  return out.join(' | ');
}

/** 注入前:清除所有故障、等核心狀態沒有故障也沒有警報(確認 / 解除後) */
async function clearAllFaults(core: CoreClient): Promise<void> {
  core.send({ type: 'clearFault' });
  core.send({ type: 'alertAcknowledge' });
  await core.waitState((s) => ((s['faults'] as unknown[] | undefined) ?? []).length === 0 && ((s['alerts'] as unknown[] | undefined) ?? []).length === 0, 10_000, '沒有故障與警報的狀態幀');
}

type CoreAlert = { id: string; priority: string; state: string; audible: boolean; source: string; number: number };
const coreAlert = (s: Record<string, unknown>, id: string): CoreAlert | undefined => ((s['alerts'] as CoreAlert[] | undefined) ?? []).find((a) => a.id === id);

test('教官站注入電羅經漂移(gyroDrift,沒有警報):駕駛台頁首沒有「故障」字樣,整頁(文字、title / aria-label)沒有 gyroDrift、「電羅經漂移」與「故障:」徽章,「故障」字樣不比注入前多,重新整理後也一樣;教官站頁首與故障面板看得到', async ({ page, env, core }) => {
  // 第三十三輪(使用者 2026-12-05 決定「學員駕駛台都不顯示」):第三十二輪以前駕駛台頁首為 state.faults 每一項畫「故障:<id>」徽章,
  // 像 gyroDrift 這種要學員自己發現的故障等於先把答案告訴學員。教官站照常顯示。
  const errors = new PageErrors(page);
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, 'E05_pilot_traffic');
  const instructor = await page.context().newPage();
  try {
    await clearAllFaults(core);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(bridgeUrl(env));
    await waitConnected(page);
    await page.waitForTimeout(500);
    const countFault = (t: string): number => t.split('故障').length - 1;
    const baseline = countFault(await page.evaluate(pageVisibleText)); // 注入前(固定說明文字裡的「故障」)
    await instructor.setViewportSize({ width: 1536, height: 864 });
    await instructor.goto(instructorUrl(env));
    await waitConnected(instructor);
    // 教官站的故障面板按鈕注入(真實 UI → 核心)
    await instructor.locator('brm-fault-panel button[data-fault="gyroDrift"]').click();
    const injected = await core.waitState((s) => ((s['faults'] as string[] | undefined) ?? []).includes('gyroDrift'), 10_000, 'faults 含 gyroDrift');
    expect(injected['alerts'], 'gyroDrift 沒有警報').toBeUndefined();
    // 教官站:頁首徽章與故障面板「現行 1」
    await expect(instructor.locator('brm-instructor-app header')).toContainText('故障:gyroDrift');
    await expect(instructor.locator('brm-fault-panel .panel-title .zh')).toHaveText('現行 1');
    await expect(instructor.locator('brm-fault-panel button[data-fault="gyroDrift"]')).toHaveClass(/active/);
    // 駕駛台:等核心再送 1 s 以上的狀態幀(頁面一定已收到含 faults 的狀態),再查頁首與整頁。
    // 整頁不能直接斷言沒有「故障」二字:磁羅經的 title「不受電羅經故障影響」是固定說明,主機狀態「故障」是模擬出來的儀器指示
    // (主機真的停了才出現)。所以整頁比的是:沒有故障 id、沒有目錄名稱「電羅經漂移」、沒有「故障:」徽章樣式,
    // 而且「故障」出現的次數與注入前相同(注入沒有讓任何地方多出故障字樣)。
    await core.waitState((s) => s.t > injected.t + 1, 5000, '注入後 1 s 的狀態幀');
    for (const step of ['注入後', '重新整理後']) {
      if (step === '重新整理後') {
        await page.reload();
        await waitConnected(page);
        await core.waitState((s) => s.t > injected.t + 2, 5000, '重新整理後的狀態幀');
        await page.waitForTimeout(500);
      }
      await expect(page.locator('brm-app header'), `${step}:頁首`).not.toContainText('故障');
      const text = await page.evaluate(pageVisibleText);
      expect(text.includes('gyroDrift'), `${step}:駕駛台整頁出現 gyroDrift`).toBe(false);
      expect(text.includes('電羅經漂移'), `${step}:駕駛台整頁出現目錄名稱「電羅經漂移」`).toBe(false);
      expect(/故障\s*[::]/.test(text), `${step}:駕駛台整頁出現「故障:」徽章樣式`).toBe(false);
      expect(countFault(text), `${step}:駕駛台整頁「故障」字樣比注入前多`).toBe(baseline);
    }
    errors.expectNone();
    // 第四十一輪審查 F3:教官站故障面板的日間對比。再注入一個成立 BAM 警告的故障(測深儀失效),已注入的鈕(警告色底)裡有
    // 情境代號(.ex,不降透明度)與「警告」小標(底上字色);其他鈕的「警報 / 警告」小標是一般底上的墨色
    await instructor.locator('brm-fault-panel button[data-fault="echoSounderFailure"]').click();
    await expect(instructor.locator('brm-fault-panel button[data-fault="echoSounderFailure"]')).toHaveClass(/active/);
    await expect(instructor.locator('brm-fault-panel button[data-fault="echoSounderFailure"] .alert-tag')).toHaveText('警告');
    await expect(instructor.locator('brm-fault-panel button[data-fault="gyroDrift"] .ex')).not.toHaveText('');
    await expectDayContrast(instructor, ['brm-fault-panel'], '教官站故障面板(兩個已注入的故障)', ['warning', 'alarm']);
  } finally {
    await instructor.close();
    await clearAllFaults(core).catch(() => undefined);
    await restoreScenario(core, before, 'E05_pilot_traffic');
  }
});

for (const c of [
  { fault: 'fireAlarmEngineRoom', title: '機艙火警', source: '火警', rawSource: 'fire', number: '015', priority: 'alarm', clearAfterAck: true },
  { fault: 'cargoHeatingFailure', title: '貨物加熱系統故障', source: '貨物', rawSource: 'cargo', number: '016', priority: 'warning', clearAfterAck: false },
] as const) {
  test(`注入 ${c.fault}(1280×720,最窄的右欄之一):駕駛台警報面板出現「${c.title}」(${c.priority}、有聲響)、標題與來源不折行不被切、不能轉給機控室;按確認後變已確認,${c.clearAfterAck ? '清除故障後消失' : '故障不清除就以已確認留著'}`, async ({ page, env, core }) => {
    // 第三十三輪:這兩種只記錄的故障原本只有 20 s 的橫幅(情境訊息)與頁首徽章,中央警報面板沒有、沒有聲響、不能確認。
    const errors = new PageErrors(page);
    const before = (await core.nextState()).scenario?.id;
    await ensureScenario(core, 'E05_pilot_traffic');
    try {
      await clearAllFaults(core);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(bridgeUrl(env));
      await waitConnected(page);
      core.send({ type: 'injectFault', value: c.fault });
      const raised = await core.waitState((s) => coreAlert(s, c.fault) !== undefined, 10_000, `${c.fault} 警報成立`);
      expect(coreAlert(raised, c.fault)).toMatchObject({ priority: c.priority, state: 'activeUnacknowledged', audible: true, number: Number(c.number) });
      const row = page.locator(`brm-alert-panel .alert[data-alert="${c.fault}"]`);
      await expect(row).toBeVisible();
      await expect(row).toHaveAttribute('data-state', 'activeUnacknowledged');
      await expect(row.locator('.text')).toHaveText(c.title);
      // 來源標籤比 meta 的來源段本身(標題「機艙火警」「貨物加熱系統故障」就含有「火警」「貨物」,對整列 toContainText 擋不住
      // 來源標籤沒用到;審查 R33-REV-1)。meta 的各段:狀態 · 優先序 類別 · 來源 · 編號 · 成立時間(alert-panel.ts)
      const segs = row.locator('.meta .seg');
      await expect(segs.nth(2)).toHaveText(c.source);
      await expect(segs.nth(3)).toHaveText(c.number);
      await expect(row.locator('.meta')).not.toContainText(c.rawSource);
      // 有聲響:「靜音 30s」可按(有聲響的警報才可按)、頁首「警報未確認 1」;頁首沒有故障名稱
      await expect(page.locator('brm-alert-panel .head button.silence')).toBeEnabled();
      await expect(page.locator('brm-app header .alarms')).toContainText('警報未確認 1');
      await expect(page.locator('brm-app header')).not.toContainText('故障');
      await expect(page.locator('brm-app header')).not.toContainText(c.fault);
      // 標題與來源:不被切(scrollWidth ≤ clientWidth + 1、不用 …)、標題一行(高度 < 1.5 行)
      const geo = await row.evaluate((r) => {
        const text = r.querySelector('.text') as HTMLElement;
        const lh = parseFloat(getComputedStyle(text).lineHeight) || parseFloat(getComputedStyle(text).fontSize) * 1.3;
        return {
          textCut: text.scrollWidth > text.clientWidth + 1 || getComputedStyle(text).textOverflow === 'ellipsis' && text.scrollWidth > text.clientWidth,
          textLines: text.getBoundingClientRect().height / lh,
          metaCut: [...r.querySelectorAll('.meta')].some((m) => (m as HTMLElement).scrollWidth > (m as HTMLElement).clientWidth + 1),
          options: [...r.querySelectorAll('select.transfer option')].map((o) => o.textContent ?? ''),
        };
      });
      expect(geo.textCut, '警報標題被切').toBe(false);
      expect(geo.textLines, '警報標題的行數').toBeLessThan(1.5);
      expect(geo.metaCut, '警報 meta 被切').toBe(false);
      expect(geo.options.some((o) => o.includes('左翼')), '轉移選單有左翼').toBe(true);
      expect(geo.options.some((o) => o.includes('機控室')), '轉移選單沒有機控室').toBe(false);
      const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
      expect(layoutFailures(report), `操船台 1280×720 ${c.fault} 的版面問題`).toEqual([]);
      // 確認(真實點擊)→ 已確認、不再發聲
      await row.locator('button.ack').click();
      await expect(row).toHaveAttribute('data-state', 'activeAcknowledged');
      const acked = await core.waitState((s) => coreAlert(s, c.fault)?.state === 'activeAcknowledged', 5000, `${c.fault} 已確認`);
      expect(coreAlert(acked, c.fault)!.audible).toBe(false);
      if (c.clearAfterAck) {
        core.send({ type: 'clearFault', value: c.fault });
        await core.waitState((s) => coreAlert(s, c.fault) === undefined, 5000, `${c.fault} 解除`);
        await expect(row).toHaveCount(0);
      } else {
        // 故障不清除:3 s 後仍以「已確認」留在面板,不升級、不再響
        await core.waitState((s) => s.t > acked.t + 3, 8000, '確認後 3 s');
        await expect(row).toHaveAttribute('data-state', 'activeAcknowledged');
        expect(coreAlert(await core.nextState(), c.fault)).toMatchObject({ state: 'activeAcknowledged', audible: false, priority: c.priority });
      }
      errors.expectNone();
    } finally {
      await clearAllFaults(core).catch(() => undefined);
      await restoreScenario(core, before, 'E05_pilot_traffic');
    }
  });
}

test('最壞的頁首(合成狀態:擱淺 + 碰撞 + 能見度 + 資料可疑 + 兩位數的警報未確認 + BNWAS 第 3 階段 + 長的核心位址):1280×720 與 1093×614 頁首折成兩行、1536×864 顯示位址,版面判定照舊通過', async ({ page, env }) => {
  // 第三十三輪:頁首不再有故障徽章之後,即時模式的頁首還會折行的最壞情形(web-layout.md 第 2.1 節「最壞的頁首」)。量到(Linux Chromium):
  // 1093×614 與 1280×720 兩行(兩種字型);1366×768 一行;1536×864 在 DejaVu Sans(CI 字型)下未確認警報到兩位數(≥ 10)時兩行
  // (右欄 427.4 px)、本機字型一行;1600 寬以上一行。所以合成狀態用 12 筆未確認的警報(「警報未確認 12」;審查 R33-REV-2:
  // 原本 3 筆時 1536×864 兩種字型都是一行,擋不住兩位數折行的情形)。1536×864 的行數依字型不同,只要求 ≥ 1 行,判定全部照跑。
  // 判定與其他案例相同(support/layout.ts,一項都不放寬);1093×614 與既有的 1093×614 案例相同,只要求非關鍵項通過(關鍵控制可以要捲動)。
  // 1536 寬(> 1500 px)時核心位址另外顯示,用一個 26 字元的位址(ws://192.168.100.200:18765)代替測試環境的 127.0.0.1。
  // 示範模式(?demo=1,頁首多一個選船的 select)在 1366×768 也是兩行,但示範模式沒有 VHF、套不上 BRIDGE_LAYOUT 的關鍵控制,只量過、不在這裡跑。
  const errors = new PageErrors(page);
  for (const c of [
    { width: 1280, height: 720, minLines: 2, keys: true },
    { width: 1093, height: 614, minLines: 2, keys: false },
    { width: 1536, height: 864, minLines: 1, keys: true },
  ]) {
    await test.step(`${c.width}×${c.height}`, async () => {
      await page.setViewportSize({ width: c.width, height: c.height });
      await page.goto(bridgeUrl(env));
      await waitConnected(page);
      const lines = await page.evaluate(holdWorstHeader, WORST_HEADER_ALERTS);
      test.info().annotations.push({ type: '最壞的頁首行數', description: `${c.width}×${c.height}:${lines} 行` });
      expect(lines, '頁首行數').toBeGreaterThanOrEqual(c.minLines);
      await expect(page.locator('brm-app header .alarms')).toContainText(`警報未確認 ${WORST_HEADER_ALERTS}`);
      await expect(page.locator('brm-app header .alarms')).toContainText('BNWAS 第 3 階段');
      await expect(page.locator('brm-app header .alarms')).toContainText('碰撞');
      await expect(page.locator('brm-app header')).not.toContainText('故障');
      if (c.width > 1500) await expect(page.locator('brm-app header .ws-url')).toHaveText('ws://192.168.100.200:18765');
      const report = await page.evaluate(probeLayout, BRIDGE_LAYOUT);
      const failures = layoutFailures(report).filter((f) => c.keys || !f.startsWith('關鍵控制:'));
      expect(failures, `操船台 ${c.width}×${c.height}(最壞的頁首)的版面問題`).toEqual([]);
      if (!c.keys) expect(report.text, '鈕內文字被切掉或溢出').toEqual([]);
      // 第四十一輪:日間主題頁首的狀態徽章與警報面板的未確認警報列(淡底上的墨色字、圖示)對比(docs/design/web-layout.md「狀態色的用法」)
      if (c.width === 1280) {
        await expectDayContrast(page, ['brm-alert-panel', 'header'], '最壞的頁首(12 筆未確認警報)', ['alarm']);
        // 第四十一輪審查 F3:操船台教官鈕「凍結」凍結後停用(注意色底、底上字色)也是狀態指示,不套停用的半透明。
        // 以實例屬性把 brm-instructor 固定成已凍結(與上面固定頁首相同的手法;下一個視窗重新載入頁面)
        await page.evaluate(() => {
          const el = document.querySelector('brm-app')!.shadowRoot!.querySelector('brm-instructor') as HTMLElement & { requestUpdate(): void; updateComplete: Promise<unknown> };
          Object.defineProperty(el, 'frozen', { configurable: true, get: () => true, set: () => undefined });
          el.requestUpdate();
          return el.updateComplete;
        });
        await expect(page.locator('brm-instructor .buttons button.frozen')).toBeDisabled();
        await expectDayContrast(page, ['brm-instructor'], '操船台教官鈕(已凍結)', ['caution']);
      }
    });
  }
  errors.expectNone();
});

/** 最壞的頁首的未確認警報筆數:兩位數(「警報未確認 12」比一位數寬,1536×864 在 DejaVu Sans 下因此折成兩行) */
const WORST_HEADER_ALERTS = 12;

/**
 * 頁面內:把駕駛台的狀態固定成最壞的頁首(以實例屬性蓋過 Lit 的存取子,之後每一幀的指定都被忽略),回傳排版後頁首的行數
 * (依各項目的上下範圍分群)。狀態另帶 5 個故障(含兩種只記錄的)與 nAlerts 筆未確認的警報(取下面 Category B 清單的前 nAlerts 筆,最多 13)。
 */
function holdWorstHeader(nAlerts: number): Promise<number> {
  type App = HTMLElement & { shipState: Record<string, unknown>; requestUpdate(): void; updateComplete: Promise<unknown> };
  const app = document.querySelector('brm-app') as App;
  const base = app.shipState;
  const alert = (id: string, number: number, source: string, raisedAt_s: number) => ({ id, number, priority: 'alarm', category: 'B', source, state: 'activeUnacknowledged', text: id, raisedAt_s, escalated: false, count: 1, audible: true, station: 'bridge' });
  // 警報目錄(src/SimCore/Alerts/AlertCatalogue.cs)的 Category B 各筆:[id, 編號, 來源](合成狀態一律當 alarm、未確認)
  const catalogue: Array<[string, number, string]> = [
    ['gyroFailure', 1, 'gyro'], ['gpsFailure', 2, 'gnss'], ['echoSounderFailure', 3, 'echoSounder'], ['logFailure', 4, 'log'],
    ['autopilotFailure', 5, 'autopilot'], ['steeringGear', 6, 'steering'], ['steeringFuOnly', 7, 'steering'], ['steeringPumpFailure', 8, 'steering'],
    ['mainEngine', 9, 'engine'], ['bowThruster', 10, 'thruster'], ['fireAlarmEngineRoom', 15, 'fire'], ['cargoHeatingFailure', 16, 'cargo'], ['bnwas', 14, 'bnwas'],
  ];
  const held = {
    ...base,
    flags: { ...((base['flags'] as object | undefined) ?? {}), aground: true, collision: true },
    visibility_nm: 0.4,
    faults: ['mainEngine', 'gyroFailure', 'steeringGear', 'fireAlarmEngineRoom', 'cargoHeatingFailure'],
    alerts: catalogue.slice(0, nAlerts).map(([id, number, source], i) => alert(id, number, source, 10 + i)),
    bnwas: { mode: 'on', active: true, stage: 3, dormant_s: 360, remaining_s: 0 },
  };
  Object.defineProperty(app, 'shipState', { configurable: true, get: () => held, set: () => undefined });
  Object.defineProperty(app, 'issues', { configurable: true, get: () => ['heading', 'sog', 'cog'], set: () => undefined });
  Object.defineProperty(app, 'wsUrl', { configurable: true, get: () => 'ws://192.168.100.200:18765', set: () => undefined });
  app.requestUpdate();
  return app.updateComplete.then(
    () =>
      new Promise<number>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const header = app.shadowRoot!.querySelector('header')!;
            const items: Element[] = [];
            for (const c of Array.from(header.children)) {
              if (c.classList.contains('alarms')) items.push(...Array.from(c.children));
              else if (!c.classList.contains('banner') && !c.classList.contains('spacer')) items.push(c);
            }
            const rects = items.map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0).sort((a, b) => a.top - b.top);
            const rows: Array<{ bottom: number }> = [];
            for (const b of rects) {
              const last = rows[rows.length - 1];
              if (last && b.top < last.bottom - 2) last.bottom = Math.max(last.bottom, b.bottom);
              else rows.push({ bottom: b.bottom });
            }
            resolve(rows.length);
          }),
        ),
      ),
  );
}

test('主機起動空氣(第三十八輪,E05 FSB1,1280×720):連續停俥再進車用到剩 7 次時駕駛台出現「起動空氣低壓」(warning、主機、017、可轉給機控室);用完後停俥、等軸停住再下 DSAH:車令照收、主機不點火(主機方塊「故障」、事件 engineStartNoAir),教官站顯示「起動空氣:剩 0 / 19 次」;補回 1 次後不會自己點火,回 STOP 再下令才起動', async ({ page, env, core, browser }) => {
  // 使用者 2026-12-05 決定「擋下 + 自動補氣 + 警報」:上限 19(FSB1 交船文件);消耗依下令(由停俥起動或換向);剩 ≤ ceil(19 / 3) = 7 次低壓警報;
  // 空壓機 3600 s 由 0 補滿(每 189.5 s 補 1 次,假設值)。學員駕駛台沒有剩餘次數的數值,只有警報與主機方塊的「故障」。
  test.setTimeout(150_000);
  const errors = new PageErrors(page);
  const before = (await core.nextState()).scenario?.id;
  await ensureScenario(core, 'E05_pilot_traffic');
  // 前面的案例可能已用過空氣:重新載入回滿(載入 / 重設時起動空氣回到上限)
  core.send({ type: 'loadScenario', value: scenarioPath('E05_pilot_traffic'), args: { id: 'E05_pilot_traffic', path: scenarioPath('E05_pilot_traffic') } });
  await core.waitState((s) => s.scenario?.id === 'E05_pilot_traffic' && s.t < 5 && starts(s) === 19, 30_000, 'E05 重新載入、起動空氣 19 次');
  const noAir = core.collectEvents('engineStartNoAir');
  let instructor: Page | null = null;
  try {
    await clearAllFaults(core);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(bridgeUrl(env));
    await waitConnected(page);
    // 停俥再進車 12 次(每次 1 次起動空氣)→ 剩 7:低壓警報成立
    for (let i = 0; i < 12; i++) {
      core.send({ type: 'telegraph', value: 'STOP' });
      core.send({ type: 'telegraph', value: 'DSAH' });
    }
    const low = await core.waitState((s) => starts(s) === 7 && coreAlert(s, 'startAirLow') !== undefined, 15_000, '剩 7 次、startAirLow 成立');
    expect(coreAlert(low, 'startAirLow')).toMatchObject({ priority: 'warning', state: 'activeUnacknowledged', audible: true, number: 17, source: 'engine' });
    const row = page.locator('brm-alert-panel .alert[data-alert="startAirLow"]');
    await expect(row).toBeVisible();
    await expect(row.locator('.text')).toHaveText('起動空氣低壓');
    const segs = row.locator('.meta .seg');
    await expect(segs.nth(2)).toHaveText('主機');
    await expect(segs.nth(3)).toHaveText('017');
    const geo = await row.evaluate((r) => {
      const text = r.querySelector('.text') as HTMLElement;
      const lh = parseFloat(getComputedStyle(text).lineHeight) || parseFloat(getComputedStyle(text).fontSize) * 1.3;
      return {
        textCut: text.scrollWidth > text.clientWidth + 1,
        textLines: text.getBoundingClientRect().height / lh,
        metaCut: [...r.querySelectorAll('.meta')].some((m) => (m as HTMLElement).scrollWidth > (m as HTMLElement).clientWidth + 1),
        options: [...r.querySelectorAll('select.transfer option')].map((o) => o.textContent ?? ''),
      };
    });
    expect(geo.textCut, '警報標題被切').toBe(false);
    expect(geo.textLines, '警報標題的行數').toBeLessThan(1.5);
    expect(geo.metaCut, '警報 meta 被切').toBe(false);
    expect(geo.options.some((o) => o.includes('機控室')), '轉移選單有機控室(來源 engine)').toBe(true);
    // 學員駕駛台不顯示剩餘次數(已知限制;規劃時決定)
    await expect(page.locator('brm-app')).not.toContainText('起動空氣:剩');
    expect(layoutFailures(await page.evaluate(probeLayout, BRIDGE_LAYOUT)), '操船台 1280×720 起動空氣低壓的版面問題').toEqual([]);
    // 第四十一輪:日間主題未確認的警告列(淡底上的墨色字、警告圖示)與頁首的狀態色對比
    await expectDayContrast(page, ['brm-alert-panel', 'header'], '操船台起動空氣低壓(未確認的警告)', ['warning']);

    // 再 7 次 → 剩 0;停俥、等軸停住(倍率 10;MMG 軸還在同向轉時再進車不需起動,空氣用完也一樣,是既有規則)
    for (let i = 0; i < 7; i++) {
      core.send({ type: 'telegraph', value: 'STOP' });
      core.send({ type: 'telegraph', value: 'DSAH' });
    }
    core.send({ type: 'telegraph', value: 'STOP' });
    await core.waitState((s) => starts(s) === 0, 10_000, '剩 0 次');
    core.send({ type: 'timeScale', value: 10 });
    await core.waitState((s) => engine(s)?.state === 'stopped', 60_000, '停俥、軸停住(轉速低於軸靜止門檻)');
    // 用完時下 DSAH:車令照收(車鐘 DSAH),起動時間後主機不點火 → failed、engineStartNoAir
    core.send({ type: 'timeScale', value: 1 });
    core.send({ type: 'telegraph', value: 'DSAH' });
    const blocked = await core.waitState((s) => s['telegraph'] === 'DSAH' && engine(s)?.state === 'failed', 20_000, '沒有空氣:主機 failed、車鐘 DSAH');
    expect(starts(blocked)).toBe(0);
    await expect.poll(() => noAir.events.length, { message: 'engineStartNoAir 事件數' }).toBe(1);
    expect(noAir.events[0]!['data']).toMatchObject({ startsRemaining: 0, capacity: 19, telegraph: 'DSAH' });
    const tile = page.locator('brm-engine .bottom .alarm');
    await expect(tile).toContainText('故障');
    await expect(page.locator('brm-engine .teleg')).toContainText('DSAH');
    expect(layoutFailures(await page.evaluate(probeLayout, BRIDGE_LAYOUT)), '操船台 1280×720 主機無法起動時的版面問題').toEqual([]);

    // 教官站(完整模式)的感測器真值面板:「起動空氣:剩 0 / 19 次」(標紅)
    instructor = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const instructorErrors = new PageErrors(instructor);
    await instructor.goto(instructorUrl(env));
    await waitConnected(instructor);
    const airRow = instructor.locator('brm-sensor-truth [data-start-air]');
    await expect(airRow).toHaveText('起動空氣:剩 0 / 19 次');
    await expect(airRow.locator('.alarm')).toHaveCount(1);

    // 空壓機補回 1 次(倍率 10 = 核心 MaxTimeScale 的上限,約 190 s 模擬時間、牆上約 19 s):主機不自己點火、仍 failed;教官站剩 1
    core.send({ type: 'timeScale', value: 10 });
    const refilled = await core.waitState((s) => starts(s) === 1, 30_000, '補回 1 次');
    core.send({ type: 'timeScale', value: 1 });
    expect(engine(refilled)?.state).toBe('failed');
    await expect(airRow).toHaveText('起動空氣:剩 1 / 19 次');
    expect(noAir.events.length, '補回時不會再發 engineStartNoAir').toBe(1);
    // 回 STOP 再下令 → 起動(扣 1 → 0)、不再 failed
    core.send({ type: 'telegraph', value: 'STOP' });
    core.send({ type: 'telegraph', value: 'DSAH' });
    await core.waitState((s) => engine(s)?.state === 'running' && starts(s) === 0, 20_000, '補回後再下令:主機運轉、剩 0');
    await expect(tile).toHaveCount(0);
    expect(noAir.events.length).toBe(1);
    instructorErrors.expectNone();
    errors.expectNone();
  } finally {
    noAir.stop();
    core.send({ type: 'timeScale', value: 1 });
    await instructor?.close().catch(() => undefined);
    // 重新載入:起動空氣回滿、低壓警報解除(clearAllFaults 會等不到「沒有警報」)
    await restoreScenario(core, before, 'E05_pilot_traffic');
  }
});

const engine = (s: Record<string, unknown>): { state?: string; startsRemaining?: number } | undefined => s['engine'] as { state?: string; startsRemaining?: number } | undefined;
const starts = (s: Record<string, unknown>): number | undefined => engine(s)?.startsRemaining;
