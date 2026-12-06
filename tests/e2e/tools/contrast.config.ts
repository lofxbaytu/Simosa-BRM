// 狀態色對比量測工具的 Playwright 設定(第四十一輪;tools/contrast-audit.spec.ts):沿用端對端的設定(真實核心、網頁伺服、Chromium),
// 只把 testDir 換成 tools/、不重試。用法見 contrast-audit.spec.ts 檔頭。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import base from '../playwright.config.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

export default { ...base, testDir: here, testMatch: 'contrast-audit.spec.ts', retries: 0, reporter: [['list']] };
