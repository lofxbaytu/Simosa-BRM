// 必要事件 expect 的動作名稱清單與契約一致(第三十七輪 S2):情境編輯器的 EXPECT_ACTIONS、時間表面板的中文標籤 EXPECT_LABEL
// 都要與 src/Contracts/scenario.schema.json $defs.expectSpec 的字串 enum 相同(C# ExpectNamesContractTests、Python test_scenario_params.py 各自比對同一份契約;
// 以後新增名稱時漏改任何一處都會失敗)。
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXPECT_ACTIONS, expectSuggestions } from '../src/lib/scenario-editor.js';
import { EXPECT_LABEL } from '../src/components/instructor/timeline-panel.js';
import { parseScenario } from '../src/lib/scenario.js';
import type { TimelinePanel } from '../src/components/instructor/timeline-panel.js';
import type { SimEvent } from '../src/types/event.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(here, '../../Contracts/scenario.schema.json');
const scenariosDir = path.resolve(here, '../../../data/scenarios');

function contractExpectNames(): string[] {
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as { $defs: { expectSpec: { oneOf: { type?: string; enum?: string[] }[] } } };
  const str = schema.$defs.expectSpec.oneOf.find((o) => o.type === 'string');
  if (!str?.enum) throw new Error('scenario.schema.json $defs.expectSpec 沒有字串 enum');
  return str.enum;
}

describe('expect 動作名稱與契約一致', () => {
  it('EXPECT_ACTIONS 與 scenario.schema.json expectSpec 的 enum 相同(順序也相同)', () => {
    const names = contractExpectNames();
    expect(names).toContain('autopilotHeading');
    expect([...EXPECT_ACTIONS]).toEqual(names);
  });

  it('時間表面板的中文標籤涵蓋契約的每個名稱,沒有多餘的鍵', () => {
    const names = contractExpectNames();
    expect(Object.keys(EXPECT_LABEL).sort()).toEqual([...names].sort());
    for (const n of names) expect(EXPECT_LABEL[n]).toBeTruthy();
    expect(EXPECT_LABEL['autopilotHeading']).toBe('自動舵改航向');
  });

  it('情境編輯器的 expect 建議清單列出 autopilotHeading', () => {
    expect(expectSuggestions()).toContain('autopilotHeading');
  });

  it('E02 standOnAction 在時間表面板顯示「自動舵改航向」,保留「確認:口頭」備援', async () => {
    const file = 'E02_coastal_traffic_strait.yaml';
    const sc = parseScenario(readFileSync(path.join(scenariosDir, file), 'utf8'), file);
    const rule = sc.assessment.required.find((r) => r.id === 'standOnAction');
    expect(rule?.expect).toContainEqual({ type: 'action', name: 'autopilotHeading' });
    expect(rule?.expect).toContainEqual({ type: 'acknowledge', kind: 'verbal' });
    await import('../src/components/instructor/timeline-panel.js');
    const el = document.createElement('brm-timeline-panel') as TimelinePanel & { updateComplete: Promise<unknown> };
    // 必要事件倒數在 after 事件(時間表項目 crossingNoAction 觸發)之後才列出
    const cue: SimEvent = { kind: 'timelineTriggered', tick: 30000, t: 600, source: 'timeline', visible: false, seq: 600, itemId: 'crossingNoAction' };
    Object.assign(el, { timeline: sc.timeline, events: [cue], assessment: sc.assessment, simTime: 610 });
    document.body.appendChild(el);
    await el.updateComplete;
    const exp = el.shadowRoot!.querySelector('.countdown[data-rule="standOnAction"] .exp');
    expect(exp?.textContent).toContain('自動舵改航向');
    expect(exp?.textContent).toContain('確認:口頭');
    el.remove();
  });
});
