// 重播檢視的講評引導(第三十六輪 R3;happy-dom):
//  - 「講評摘要」面板裡、摘要之前預設收合的一段,標題「講評引導(情境簡報)N 題 · 提示 M 條」;展開後列引導問題、同儕評估提示與規劃時間;
//  - 與講評報告頁同源(lib/briefing-guide.ts 的 briefingGuideOf;報告頁 buildDebriefReport 的 briefingGuide):E20 / E22 核心夾具的題數、條數、規劃時間兩邊相同;
//  - 教官站紀錄(SessionRecord,結構欄位在 header.scenario.briefingDoc)同樣顯示,有「規劃時間結束」操作紀錄時註明倒數已結束;
//  - 沒有引導內容的紀錄:整段不出現,面板內容與加入前相同(標題列之後直接是講評摘要);
//  - 展開後再載入另一份有引導內容的紀錄:新的一段照樣預設收合(審查後修正 R3-guide-open-carries-over;修正前沿用前一份的展開狀態)。
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ReplayView } from '../src/components/instructor/replay-view.js';
import { briefingGuideOf, briefingGuideTitle } from '../src/lib/briefing-guide.js';
import { parseReplay } from '../src/lib/record-replay.js';
import { parseScenario } from '../src/lib/scenario.js';
import { buildSessionRecord } from '../src/lib/session-record.js';
import { defaultState } from '../src/lib/state-parser.js';
import { buildDebriefReport } from '../src/report/debrief-report.js';
import { fixtureText } from './support/record-corpus.js';

type Updatable = HTMLElement & { updateComplete: Promise<unknown> };
type View = ReplayView & Updatable;
const here = path.dirname(fileURLToPath(import.meta.url));
const NOW = new Date(Date.UTC(2026, 11, 5, 8, 0, 0));

const FIXTURES = [
  'record-E20_comprehensive_assessment_default-core.jsonl',
  'record-E20_comprehensive_assessment_kaohsiung-core.jsonl',
  'record-E22a_handover_conflict-core.jsonl',
  'record-E22b_fatigue_misjudgement-core.jsonl',
  'record-E22c_challenge_senior-core.jsonl',
  'record-E22d_cultural_communication-core.jsonl',
];

async function mountWith(text: string): Promise<View> {
  const el = document.createElement('brm-replay-view') as View;
  document.body.appendChild(el);
  await el.updateComplete;
  el.loadText(text);
  await el.updateComplete;
  return el;
}

function guideOf(el: View): HTMLDetailsElement | null {
  return el.shadowRoot!.querySelector<HTMLDetailsElement>('.side .summary > details.guide');
}

async function blockOf(details: HTMLDetailsElement): Promise<{ questions: string[]; prompts: string[]; planning: string }> {
  const block = details.querySelector('brm-briefing-block') as Updatable;
  await block.updateComplete;
  const r = block.shadowRoot!;
  return {
    questions: Array.from(r.querySelectorAll('details.questions li')).map((li) => li.textContent!.trim()),
    prompts: Array.from(r.querySelectorAll('details.prompts li')).map((li) => li.textContent!.trim()),
    planning: r.querySelector('.planning')?.textContent?.trim() ?? '',
  };
}

describe('重播檢視的講評引導(第三十六輪 R3)', () => {
  beforeAll(async () => {
    await import('../src/components/instructor/replay-view.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each(FIXTURES)('%s:預設收合;標題的題數 / 條數與講評報告頁相同;展開後列出全部引導問題、提示與規劃時間', async (name) => {
    const text = fixtureText(name);
    const data = parseReplay(text);
    const report = buildDebriefReport({ data, now: NOW }).briefingGuide!;
    expect(report).not.toBeNull();
    expect(briefingGuideOf(data.header.scenario)).toEqual(report); // 搬到 lib 後同一個函式
    const el = await mountWith(text);
    const details = guideOf(el)!;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);
    const title = details.querySelector('summary')!.textContent!.trim();
    expect(title).toBe(`講評引導(情境簡報)${report.debriefQuestions.length} 題 · 提示 ${report.peerAssessmentPrompts.length} 條`);
    expect(title).toBe(briefingGuideTitle(report));
    // 位置:面板標題之後、講評摘要之前
    const children = Array.from(el.shadowRoot!.querySelector('.side .summary')!.children).map((c) => c.tagName.toLowerCase() + (c.className ? `.${c.className}` : ''));
    expect(children.slice(0, 3)).toEqual(['div.panel-title', 'details.guide', 'brm-debrief-summary']);
    details.open = true;
    const b = await blockOf(details);
    expect(b.questions).toEqual(report.debriefQuestions);
    expect(b.prompts).toEqual(report.peerAssessmentPrompts);
    expect(b.planning).toBe(report.planningTimeMin ? `簡報後規劃時間 ${report.planningTimeMin} 分鐘` : '');
  });

  it('沒有引導內容的紀錄(舊紀錄):整段不出現,面板標題之後直接是講評摘要', async () => {
    const lines = fixtureText('record-E07-core.jsonl').split('\n');
    const header = JSON.parse(lines[0]!) as { scenario: Record<string, unknown> };
    const stripped = { ...(header.scenario['briefing'] as Record<string, unknown>) };
    for (const k of ['planningTimeMin', 'peerAssessmentPrompts', 'debriefQuestions']) delete stripped[k];
    header.scenario['briefing'] = stripped;
    lines[0] = JSON.stringify(header);
    const el = await mountWith(lines.join('\n'));
    expect(guideOf(el)).toBeNull();
    expect(el.shadowRoot!.querySelector('brm-briefing-block')).toBeNull();
    const children = Array.from(el.shadowRoot!.querySelector('.side .summary')!.children).map((c) => c.tagName.toLowerCase());
    expect(children.slice(0, 2)).toEqual(['div', 'brm-debrief-summary']);
    // 再載入有引導內容的紀錄就出現;換回沒有的就消失(不殘留上一份的)
    el.loadText(fixtureText('record-E22a_handover_conflict-core.jsonl'));
    await el.updateComplete;
    expect(guideOf(el)).not.toBeNull();
    el.loadText(lines.join('\n'));
    await el.updateComplete;
    expect(guideOf(el)).toBeNull();
  });

  it('展開後再載入另一份有引導內容的紀錄(E20 → E22a → E20,連續兩份都有):新的一段預設收合,標題換成新紀錄的', async () => {
    const e20 = fixtureText('record-E20_comprehensive_assessment_default-core.jsonl');
    const e22 = fixtureText('record-E22a_handover_conflict-core.jsonl');
    const el = await mountWith(e20);
    const first = guideOf(el)!;
    first.querySelector('summary')!.click(); // 使用者點標題展開(不經 Lit)
    expect(first.open).toBe(true);
    await el.updateComplete;
    el.loadText(e22);
    await el.updateComplete;
    const second = guideOf(el)!;
    expect(second.open).toBe(false); // 修正前:同一個 <details> 元素被沿用,仍是展開
    expect(second.querySelector('summary')!.textContent!.trim()).toBe(briefingGuideTitle(briefingGuideOf(parseReplay(e22).header.scenario)!));
    second.open = true;
    await el.updateComplete;
    el.loadText(e20);
    await el.updateComplete;
    expect(guideOf(el)!.open).toBe(false);
    // 同一份紀錄播放中(重新繪製)不會把使用者展開的一段收回去
    const third = guideOf(el)!;
    third.open = true;
    el.seekTo(parseReplay(e20).tStart + 5);
    await el.updateComplete;
    expect(guideOf(el)).toBe(third);
    expect(third.open).toBe(true);
  });

  it('只有規劃時間的紀錄:標題寫規劃時間', async () => {
    const lines = fixtureText('record-E07-core.jsonl').split('\n');
    const header = JSON.parse(lines[0]!) as { scenario: Record<string, unknown> };
    header.scenario['briefing'] = { text: '簡報', planningTimeMin: 7 };
    lines[0] = JSON.stringify(header);
    const el = await mountWith(lines.join('\n'));
    const details = guideOf(el)!;
    expect(details.querySelector('summary')!.textContent!.trim()).toBe('講評引導(情境簡報)規劃時間 7 分鐘');
    details.open = true;
    expect((await blockOf(details)).planning).toBe('簡報後規劃時間 7 分鐘');
  });

  it('教官站紀錄(header.scenario.briefingDoc):同樣顯示;有「規劃時間結束」操作紀錄時註明倒數已結束', async () => {
    const sc = parseScenario(readFileSync(path.join(here, '../../../data/scenarios/E22a_handover_conflict.yaml'), 'utf8'), 'data/scenarios/E22a_handover_conflict.yaml');
    const base = {
      mode: 'simple' as const,
      source: 'ws://x',
      scenario: sc,
      shipId: 'FSB1',
      sampleInterval_s: 1,
      states: [defaultState('FSB1'), { ...defaultState('FSB1'), t: 60, tick: 3000 }],
      markers: [],
      commands: [],
      summary: null,
    };
    for (const [operations, ended] of [
      [[], false],
      [[{ seq: 1, t: 0, wall: '2026-10-17T00:55:00Z', kind: 'planningTime' as const, label: '規劃時間結束(5 分鐘)', value: 5 }], true],
    ] as const) {
      const text = JSON.stringify(buildSessionRecord({ ...base, operations: [...operations] }));
      const report = buildDebriefReport({ data: parseReplay(text), now: NOW }).briefingGuide!;
      const el = await mountWith(text);
      const details = guideOf(el)!;
      expect(details).not.toBeNull();
      expect(details.querySelector('summary')!.textContent!.trim()).toBe(`講評引導(情境簡報)${report.debriefQuestions.length} 題 · 提示 ${report.peerAssessmentPrompts.length} 條`);
      details.open = true;
      const b = await blockOf(details);
      expect(b.questions).toEqual(sc.briefingDoc.debriefQuestions);
      expect(b.prompts).toEqual(sc.briefingDoc.peerAssessmentPrompts);
      expect(b.planning).toBe(`簡報後規劃時間 5 分鐘${ended ? '(教官站倒數已計時結束)' : ''}`);
      document.body.innerHTML = '';
    }
  });
});
