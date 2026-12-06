#!/usr/bin/env node
// 狀態色對比量測的摘要與比對(第四十一輪;tools/contrast-audit.spec.ts 的輸出)。
//   node tools/contrast-report.mjs <audit.jsonl>                   每個主題:元素數、最低對比、不到門檻的各項(去重)、
//                                                                   範圍外的低對比文字(只記錄)、沒有出現在任何狀態的狀態色規則
//   node tools/contrast-report.mjs boxes <before-boxes.jsonl> <after-boxes.jsonl>
//                                                                   修改前後同一組狀態逐元素比外框(容差 0.01 px);印出差異數與前幾項
//   node tools/contrast-report.mjs colors <before.jsonl> <after.jsonl> <theme>
//                                                                   修改前後同一組狀態逐項比計算後的前景 / 背景色(某主題外觀有沒有變)
import fs from 'node:fs';

const readJsonl = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const args = process.argv.slice(2);

if (args[0] === 'boxes') {
  const a = readJsonl(args[1]);
  const b = readJsonl(args[2]);
  const key = (r) => `${r.page}|${r.state}|${r.theme}|${r.viewport}`;
  const bm = new Map(b.map((r) => [key(r), r]));
  let diffs = 0;
  let compared = 0;
  let missing = 0;
  const examples = [];
  for (const ra of a) {
    const rb = bm.get(key(ra));
    if (!rb) {
      console.log(`沒有對應的狀態:${key(ra)}`);
      missing++;
      continue;
    }
    for (const [k, va] of Object.entries(ra.boxes)) {
      const vb = rb.boxes[k];
      compared++;
      if (!vb) {
        diffs++;
        if (examples.length < 30) examples.push(`${key(ra)} ${k}:修改後沒有這個元素`);
        continue;
      }
      if (va.some((x, i) => Math.abs(x - vb[i]) > 0.01)) {
        diffs++;
        if (examples.length < 30) examples.push(`${key(ra)} ${k}:${va.join(',')} → ${vb.join(',')}`);
      }
    }
    for (const k of Object.keys(rb.boxes)) if (!(k in ra.boxes)) {
      diffs++;
      if (examples.length < 30) examples.push(`${key(ra)} ${k}:修改前沒有這個元素`);
    }
  }
  console.log(`狀態 ${a.length}(對不上 ${missing}),比較的元素 ${compared},外框不同 ${diffs}`);
  for (const e of examples) console.log(`  ${e}`);
  process.exit(diffs || missing ? 1 : 0);
}

if (args[0] === 'colors') {
  const a = readJsonl(args[1]).filter((r) => r.theme === args[3]);
  const b = readJsonl(args[2]).filter((r) => r.theme === args[3]);
  const key = (r) => `${r.page}|${r.state}`;
  const bm = new Map(b.map((r) => [key(r), r]));
  const changed = new Map();
  for (const ra of a) {
    const rb = bm.get(key(ra));
    if (!rb) continue;
    const ib = new Map(rb.audit.status.map((i) => [`${i.path}|${i.prop}|${i.text}`, i]));
    for (const i of ra.audit.status) {
      const j = ib.get(`${i.path}|${i.prop}|${i.text}`);
      if (j && (j.fg !== i.fg || j.bg !== i.bg)) changed.set(`${i.host} ${i.path} ${i.prop}`, `${i.fg} 對 ${i.bg} ${i.ratio}:1 → ${j.fg} 對 ${j.bg} ${j.ratio}:1`);
    }
  }
  console.log(`${args[3]}:前景或背景色有變的項目 ${changed.size}`);
  for (const [k, v] of changed) console.log(`  ${k}:${v}`);
  process.exit(0);
}

const rows = readJsonl(args[0]);
const themes = [...new Set(rows.map((r) => r.theme))];
const out = [];
const p = (s = '') => out.push(s);
for (const theme of themes) {
  const rs = rows.filter((r) => r.theme === theme);
  const items = rs.flatMap((r) => r.audit.status.map((i) => ({ ...i, page: r.page, state: r.state })));
  const text = items.filter((i) => i.kind === 'text');
  const mark = items.filter((i) => i.kind === 'mark');
  const fails = new Map();
  for (const i of items) {
    if (i.ratio >= i.need) continue;
    const k = `${i.host}|${i.path.replace(/^\S+ /, '')}|${i.prop}|${i.status}|${i.via}`;
    const prev = fails.get(k);
    if (!prev || i.ratio < prev.ratio) fails.set(k, { ...i, n: (prev?.n ?? 0) + 1, pages: new Set([...(prev?.pages ?? []), i.page]) });
    else {
      prev.n++;
      prev.pages.add(i.page);
    }
  }
  const min = (list) => (list.length ? Math.min(...list.map((i) => i.ratio)) : NaN);
  p(`## ${theme}`);
  p(`狀態 ${rs.length} 個;範圍內的元素 ${items.length}(文字 ${text.length}、標記 ${mark.length});最低對比:文字 ${min(text)}:1、標記 ${min(mark)}:1`);
  const perPage = [...new Set(rs.map((r) => r.page))].map((pg) => {
    const its = items.filter((i) => i.page === pg);
    const t = its.filter((i) => i.kind === 'text');
    const m = its.filter((i) => i.kind === 'mark');
    return `${pg}:${its.length} 項,文字最低 ${min(t)}、標記最低 ${min(m)},不到門檻 ${its.filter((i) => i.ratio < i.need).length}`;
  });
  for (const l of perPage) p(`- ${l}`);
  p(`不到門檻(去重後 ${fails.size} 種;原始 ${items.filter((i) => i.ratio < i.need).length} 項):`);
  const sorted = [...fails.values()].sort((x, y) => x.ratio - y.ratio);
  for (const f of sorted) p(`- ${f.ratio}:1${f.shown !== undefined ? `(顯示 ${f.shown}:1)` : ''} < ${f.need}  ${f.kind} ${f.status}/${f.via} ${f.prop}  ${f.fg} 對 ${f.bg}  ${f.fontSize} ${f.fontWeight}  ${f.host} ${f.path.replace(/^\S+ /, '')}「${f.text}」(${f.n} 次;${[...f.pages].join('、')})`);
  // 範圍外的低對比文字
  const others = new Map();
  for (const r of rs)
    for (const i of r.audit.other) {
      const k = `${i.host}|${i.path.replace(/^\S+ /, '')}|${i.fg}|${i.bg}`;
      if (!others.has(k)) others.set(k, { ...i, page: r.page });
    }
  p(`範圍外(不是狀態色)、對比不到 4.5:1 的文字:${others.size} 種(只記錄,這一輪不改)`);
  const byColor = new Map();
  for (const o of others.values()) {
    const k = `${o.fg} 對 ${o.bg} = ${o.ratio}:1`;
    byColor.set(k, [...(byColor.get(k) ?? []), `${o.host} ${o.path.replace(/^\S+ /, '').split(' > ').pop()}`]);
  }
  for (const [k, v] of [...byColor.entries()].sort((a, b) => parseFloat(a[0].split('= ')[1]) - parseFloat(b[0].split('= ')[1]))) p(`- ${k}:${v.length} 種元素(例:${v.slice(0, 3).join(';')})`);
  p();
}
// 規則覆蓋(與主題無關;取所有狀態的聯集)
const rules = new Map();
for (const r of rows)
  for (const rule of r.audit.rules ?? []) {
    const k = `${rule.host}|${rule.selector}|${rule.decl}`;
    rules.set(k, (rules.get(k) ?? false) || rule.matched);
  }
const unmatched = [...rules.entries()].filter(([, m]) => !m).map(([k]) => k);
p(`## 樣式表中用到狀態色的規則:${rules.size} 條;沒有出現在任何量測狀態的:${unmatched.length} 條`);
for (const k of unmatched.sort()) p(`- ${k.replace(/\|/g, '  ')}`);
console.log(out.join('\n'));
