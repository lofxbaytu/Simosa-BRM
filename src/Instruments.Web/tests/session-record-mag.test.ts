// 第三十二輪(E08):教官站存檔(SessionRecord 版本 7)的抽樣多存磁羅經指示 sensors.magneticHeading 與自動舵狀態 autopilot,
// 重播檢視的航向方塊才看得到「MAG」與「設定」;版本 6 以前的舊存檔沒有這兩個欄位 → 照樣載入,顯示「MAG ---」「設定 ---」。
// 夾具 record-E08-core.jsonl 每 20 s 一筆狀態,T+1 接上自動舵(29°)。(核心紀錄 JSONL 本來就是完整狀態,不受影響。存檔大小的變化記在 docs/design/web-layout.md 第 2.5 節。)
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseReplay } from '../src/lib/record-replay.js';
import { loadReplayText, replayDisplayState, type ReplayState } from '../src/lib/replay-states.js';
import { SESSION_RECORD_VERSION, StateSampler, buildSessionRecord, sampleState } from '../src/lib/session-record.js';
import { getShipConfig } from '../src/lib/ship-config.js';
import { parseState } from '../src/lib/state-parser.js';
import type { OwnShipState } from '../src/types/state.js';

const here = path.dirname(fileURLToPath(import.meta.url));
type El = HTMLElement & { updateComplete: Promise<unknown> };

/** E08 夾具裡 t 在 [from, to) 的原始狀態,經 parseState(與教官站即時收到的相同) */
function e08States(from: number, to: number): OwnShipState[] {
  const out: OwnShipState[] = [];
  let prev: OwnShipState | undefined;
  for (const line of readFileSync(path.join(here, 'fixtures', 'record-E08-core.jsonl'), 'utf8').split('\n')) {
    if (!line.includes('"kind":"state"')) continue;
    const o = JSON.parse(line) as { state: { t: number } };
    if (o.state.t < from) continue;
    if (o.state.t >= to) break;
    const r = parseState(o.state, prev)!;
    prev = r.state;
    out.push(r.state);
  }
  return out;
}

function record(states: readonly unknown[]): Record<string, unknown> {
  return JSON.parse(
    JSON.stringify(
      buildSessionRecord({ mode: 'full', source: 'ws://x', scenario: null, shipId: 'FSB1', sampleInterval_s: 1, states: states as never, operations: [], markers: [], commands: [], summary: null, events: [], coreSummary: null }, new Date(Date.UTC(2026, 11, 5))),
    ),
  ) as Record<string, unknown>;
}

async function headingSub(s: ReplayState): Promise<string[]> {
  const bar = document.createElement('brm-conning-bar') as El & { state: OwnShipState; config: unknown; issues: string[] };
  Object.assign(bar, { state: replayDisplayState(s), config: getShipConfig('FSB1'), issues: [] });
  document.body.appendChild(bar);
  await bar.updateComplete;
  const h = bar.shadowRoot!.querySelector('brm-heading') as El;
  await h.updateComplete;
  const out = Array.from(h.shadowRoot!.querySelector('.sub')!.children).map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim());
  bar.remove();
  return out;
}

beforeAll(async () => {
  await import('../src/components/conning-bar.js');
});

describe('教官站存檔版本 7:磁羅經與自動舵', () => {
  it('版本是 7;抽樣(sampleState)存 sensors.magneticHeading 與 autopilot', () => {
    expect(SESSION_RECORD_VERSION).toBe(7);
    const s = e08States(20, 21)[0]!;
    expect(s.autopilot!.enabled).toBe(true);
    expect(s.autopilot!.setHeading).toBeCloseTo(29, 6);
    const p = sampleState(s);
    expect(p.sensors?.magneticHeading).toBe(s.sensors!.magneticHeading);
    expect(p.autopilot).toEqual(s.autopilot);
  });

  it('E08 T+20 s 的抽樣存成存檔 → 重播:航向方塊「設定 029」「MAG 030」(與核心紀錄 JSONL 重播相同)', async () => {
    const sampler = new StateSampler();
    for (const s of e08States(0, 100)) sampler.push(s);
    const json = JSON.stringify(record(sampler.all()));
    const data = loadReplayText(json);
    const at2 = data.states.find((s) => s.t >= 20)!;
    expect(await headingSub(at2)).toEqual(['設定 029', 'MAG 030']);
    // 核心紀錄 JSONL 重播同一時刻(夾具每 20 s 一筆狀態)
    const core = loadReplayText(readFileSync(path.join(here, 'fixtures', 'record-E08-core.jsonl'), 'utf8'));
    const coreAt2 = core.states.find((s) => s.t >= at2.t)!;
    expect(coreAt2.t).toBe(at2.t);
    expect(await headingSub(coreAt2)).toEqual(['設定 029', 'MAG 030']);
  });

  it('版本 6 的舊存檔(抽樣沒有 magneticHeading 與 autopilot):照樣載入,「MAG ---」「設定 ---」,不是「MAG 000」', async () => {
    const sampler = new StateSampler();
    for (const s of e08States(0, 100)) sampler.push(s);
    const rec = record(sampler.all());
    rec['version'] = 6;
    for (const st of rec['states'] as Array<Record<string, any>>) {
      delete st['autopilot'];
      delete st['sensors']['magneticHeading'];
    }
    const json = JSON.stringify(rec);
    const r = parseReplay(json);
    expect(r.errors).toEqual([]);
    expect(r.states.length).toBe(5);
    const data = loadReplayText(json);
    const at2 = data.states.find((s) => s.t >= 20)!;
    expect(at2.sensors).toBeDefined();
    expect(at2.sensors!.magneticHeading).toBeUndefined();
    expect(await headingSub(at2)).toEqual(['設定 ---', 'MAG ---']);
  });
});
