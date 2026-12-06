// 狀態色(警報 / 警告 / 注意 / 正常)的對比量測(第四十一輪;docs/design/web-layout.md「狀態色的用法」、docs/design/testing.md)。
// auditContrast 在頁面內執行(page.evaluate;函式必須自成一體,不引用模組層級的任何東西):走遍整頁(含各元件的 shadow DOM),
// 找出「用到狀態色」的元素,量計算後的前景色對實際背景(往上找到第一個不透明的背景為止,半透明的底依序合成)的對比(WCAG 2.x 相對亮度)。
//  - 文字(門檻 4.5:1):字色是狀態色(原色或墨色),或字的底色是狀態色 / 狀態色調出來的淡底(color-mix、rgba);SVG 的 <text> 以 fill 當字色。
//  - 標記(門檻 3:1):框線、SVG 圖形的 fill / stroke、沒有字的狀態色色塊(圓點、色條;含 ::before / ::after),對外側的背景。
//    SVG 圖形的外框已 ≥ 3:1 時,輪廓由外框構成,填色不另算。
//    框線與自己的底色相同(填色徽章的外框)時不另算。
//    SVG 的 <text> 疊在同一個 <svg> 內較早畫的圖形上時(警報圖示三角形裡的「!」),以字中心點所在的圖形填色為底。
//  - opacity 以下層背景合成。判定門檻用「濾鏡前」的計算色(fg / bg / ratio);祖先的 filter: brightness(…)(夜間主題的 --ob-dim)
//    另以 shown 記錄實際顯示的對比(前景與背景的 sRGB 各分量都乘上亮度;Chromium 實測如此),只供參考。
//  - 閃爍等動畫在量測期間取消(量穩定的顏色,而不是淡出的那一格),量完再播放。
//  - exclude:範圍外的圖面(雷達 / ECDIS 海圖 / 航跡圖的 SVG 圖面)的選擇器,命中的元素與其子孫不量。
//  - 回傳 status(範圍內的每一項)、other(不是狀態色、對比不到 4.5:1 的文字;只記錄)與 rules(樣式表中用到狀態色的規則,這個狀態下有沒有對到畫面上的元素)。

import { expect, test, type Page } from '@playwright/test';

export interface ContrastItem {
  kind: 'text' | 'mark';
  /** 量的是哪一個屬性:color / fill(SVG 文字)/ border-left-color / background-color / stroke … */
  prop: string;
  /** 狀態色的種類(alarm / warning / caution / ok) */
  status: string;
  /** 怎麼判定為狀態色:fg = 字色或標記色、bg = 字在狀態色的底上、tint = 字在狀態色調出來的淡底上 */
  via: 'fg' | 'bg' | 'tint';
  fg: string;
  bg: string;
  ratio: number;
  /** 祖先有 filter: brightness(…) 時,實際顯示(乘上亮度後)的對比;沒有濾鏡時不給 */
  shown?: number;
  need: number;
  fontSize: string;
  fontWeight: string;
  /** 元件(最近的自訂元素標籤)與元素的簡短路徑 */
  host: string;
  path: string;
  text: string;
}

export interface ContrastRule {
  host: string;
  selector: string;
  decl: string;
  matched: boolean;
}

export interface ContrastAudit {
  theme: string;
  colors: Record<string, string>;
  status: ContrastItem[];
  other: ContrastItem[];
  rules: ContrastRule[];
}

export interface ContrastAuditArg {
  exclude: string[];
  /** 只量這些根元素之內(選擇器;深入 shadow DOM 尋找第一個符合的元素);不給時整頁 */
  roots?: string[];
  /** 也回傳樣式表規則的覆蓋情形(量測工具用;端對端斷言不需要) */
  rules?: boolean;
}

export function auditContrast(arg: ContrastAuditArg): ContrastAudit {
  type RGBA = [number, number, number, number];
  const probe = document.createElement('span');
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const parse = (s: string): RGBA | null => {
    if (!s || s === 'none' || s === 'transparent') return s === 'transparent' ? [0, 0, 0, 0] : null;
    let m = /^rgba?\(([^)]+)\)$/.exec(s.trim());
    if (m) {
      const p = m[1]!.split(/[ ,/]+/).filter((x) => x !== '').map(Number);
      return [p[0]!, p[1]!, p[2]!, p.length > 3 ? p[3]! : 1];
    }
    m = /^color\(srgb ([^)]+)\)$/.exec(s.trim());
    if (m) {
      const p = m[1]!.split(/[ /]+/).filter((x) => x !== '').map(Number);
      return [p[0]! * 255, p[1]! * 255, p[2]! * 255, p.length > 3 ? p[3]! : 1];
    }
    // 其他寫法(色名、hex、color-mix 未解析)交給瀏覽器轉成 rgb
    probe.style.color = '';
    probe.style.color = s;
    const c = getComputedStyle(probe).color;
    return c && c !== s ? parse(c) : null;
  };
  const fmt = (c: RGBA): string => `rgb(${c.slice(0, 3).map((v) => Math.round(v)).join(', ')})`;
  const lin = (v: number): number => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const lum = (c: RGBA): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a: RGBA, b: RGBA): number => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  const over = (top: RGBA, below: RGBA): RGBA => {
    const a = top[3];
    return [top[0] * a + below[0] * (1 - a), top[1] * a + below[1] * (1 - a), top[2] * a + below[2] * (1 - a), 1];
  };
  const dim = (c: RGBA, k: number): RGBA => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k), c[3]];
  const same = (a: RGBA, b: RGBA): boolean => Math.abs(a[0] - b[0]) <= 1.5 && Math.abs(a[1] - b[1]) <= 1.5 && Math.abs(a[2] - b[2]) <= 1.5;

  // 主題的狀態色:原色(--ob-alarm …)、墨色(--ob-*-ink,有的話)
  const rootCs = getComputedStyle(document.documentElement);
  const theme = document.documentElement.dataset['theme'] ?? '';
  const families = ['alarm', 'warning', 'caution', 'ok'];
  const statusColors: Array<{ family: string; name: string; c: RGBA }> = [];
  const colors: Record<string, string> = {};
  for (const f of families) {
    for (const name of [`--ob-${f}`, `--ob-${f}-ink`]) {
      const v = rootCs.getPropertyValue(name).trim();
      if (!v) continue;
      const c = parse(v);
      if (!c) continue;
      statusColors.push({ family: f, name, c });
      colors[name] = fmt(c);
    }
  }
  const generalBgs: RGBA[] = [];
  for (const name of ['--ob-bg-app', '--ob-bg-container', '--ob-bg-surface', '--ob-bg-surface-raised', '--ob-bg-input', '--ob-plot-bg']) {
    const c = parse(rootCs.getPropertyValue(name).trim());
    if (c) {
      generalBgs.push(c);
      colors[name] = fmt(c);
    }
  }
  const familyOf = (c: RGBA | null): string | null => {
    if (!c || c[3] === 0) return null;
    for (const s of statusColors) if (same(c, s.c)) return s.family;
    return null;
  };
  /** 狀態色與某個一般底色以 sRGB 混出來的淡底(color-mix(in srgb, 狀態色 p%, 底色)):回傳狀態色種類 */
  const tintOf = (c: RGBA): string | null => {
    if (generalBgs.some((b) => same(b, c))) return null;
    for (const s of statusColors) {
      for (const b of generalBgs) {
        const ps: number[] = [];
        let ok = true;
        for (let i = 0; i < 3; i++) {
          const d = s.c[i]! - b[i]!;
          if (Math.abs(d) < 24) {
            if (Math.abs(c[i]! - b[i]!) > 2.5) ok = false;
            continue;
          }
          ps.push((c[i]! - b[i]!) / d);
        }
        if (!ok || ps.length === 0) continue;
        const p = ps.reduce((x, y) => x + y, 0) / ps.length;
        if (p > 0.04 && p < 0.97 && ps.every((x) => Math.abs(x - p) < 0.025)) return s.family;
      }
    }
    return null;
  };

  const parentOf = (e: Element): Element | null => {
    if (e.assignedSlot) return e.parentElement;
    if (e.parentElement) return e.parentElement;
    const r = e.getRootNode();
    return r instanceof ShadowRoot ? r.host : null;
  };
  const hostOf = (e: Element): string => {
    const r = e.getRootNode();
    return r instanceof ShadowRoot ? r.host.tagName.toLowerCase() : 'document';
  };
  const brightnessOf = (cs: CSSStyleDeclaration): number => {
    const m = /brightness\(([\d.]+)\)/.exec(cs.filter);
    return m ? Number(m[1]) : 1;
  };
  const bgCache = new Map<Element, { c: RGBA; family: string | null; via: 'bg' | 'tint' | null; k: number }>();
  /** 元素自己(含)以上的實際背景:半透明的底往上合成;最上層沒有不透明的底時以白色(瀏覽器預設的畫布)收尾 */
  const bgOf = (e: Element | null): { c: RGBA; family: string | null; via: 'bg' | 'tint' | null; k: number } => {
    if (!e) return { c: [255, 255, 255, 1], family: null, via: null, k: 1 };
    const hit = bgCache.get(e);
    if (hit) return hit;
    const cs = getComputedStyle(e);
    const own = parse(cs.backgroundColor) ?? [0, 0, 0, 0];
    const up = own[3] >= 0.999 ? null : bgOf(parentOf(e));
    const k = brightnessOf(cs) * (up ? up.k : parentK(e));
    let c: RGBA = up ? over(own, up.c) : own;
    let family: string | null = null;
    let via: 'bg' | 'tint' | null = null;
    const f = familyOf(own);
    if (f) {
      family = f;
      via = own[3] >= 0.5 ? 'bg' : 'tint';
    } else if (own[3] > 0) {
      const t = tintOf(c);
      if (t) {
        family = t;
        via = 'tint';
      }
    }
    if (!family && up?.family) {
      family = up.family;
      via = up.via;
    }
    c = [c[0], c[1], c[2], 1];
    const r = { c, family, via, k };
    bgCache.set(e, r);
    return r;
  };
  /** 祖先的 brightness 乘積(不含自己) */
  const kCache = new Map<Element, number>();
  function parentK(e: Element): number {
    let k = 1;
    for (let p = parentOf(e); p; p = parentOf(p)) {
      const hit = kCache.get(p);
      if (hit !== undefined) {
        k *= hit;
        break;
      }
      k *= brightnessOf(getComputedStyle(p));
    }
    return k;
  }
  const opacityOf = (e: Element): number => {
    let o = 1;
    for (let p: Element | null = e; p; p = parentOf(p)) o *= Number(getComputedStyle(p).opacity) || 1;
    return o;
  };
  const pathOf = (e: Element): string => {
    const parts: string[] = [];
    for (let p: Element | null = e; p && parts.length < 4; p = p.parentElement) {
      const cls = typeof p.className === 'string' ? p.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : '';
      parts.unshift(p.tagName.toLowerCase() + (cls ? `.${cls}` : ''));
    }
    return `${hostOf(e)} ${parts.join(' > ')}`;
  };
  const ownText = (e: Element): string => {
    let t = '';
    for (const n of Array.from(e.childNodes)) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? '';
    if (!t.trim() && (e instanceof HTMLInputElement || e instanceof HTMLSelectElement || e instanceof HTMLTextAreaElement)) {
      const v = e instanceof HTMLSelectElement ? (e.selectedOptions[0]?.textContent ?? '') : e.value;
      if (e instanceof HTMLInputElement && ['checkbox', 'radio', 'range', 'color', 'file'].includes(e.type)) return '';
      t = v;
    }
    return t.replace(/\s+/g, ' ').trim();
  };
  const svgGraphic = new Set(['path', 'circle', 'rect', 'line', 'polygon', 'polyline', 'ellipse', 'use']);
  /** SVG 文字底下(同一個 <svg> 內、文件順序較早)包住字中心點的圖形填色,依序疊在 base 上;沒有時回傳 null */
  const svgUnder = (e: Element, base: RGBA): { c: RGBA; family: string | null } | null => {
    const svgEl = (e as SVGGraphicsElement).ownerSVGElement;
    if (!svgEl) return null;
    const r = e.getBoundingClientRect();
    const pt = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2);
    let c = base;
    let family: string | null = null;
    let hit = false;
    for (const g of Array.from(svgEl.querySelectorAll('path, circle, rect, polygon, ellipse'))) {
      if (g === e || g.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING) continue;
      const gs = getComputedStyle(g);
      if (gs.display === 'none' || gs.visibility === 'hidden') continue;
      const f = parse(gs.fill);
      if (!f || f[3] === 0) continue;
      const m = (g as SVGGraphicsElement).getScreenCTM();
      if (!m || !(g as SVGGeometryElement).isPointInFill(pt.matrixTransform(m.inverse()))) continue;
      const a = f[3] * (Number(gs.fillOpacity) || 1) * (Number(gs.opacity) || 1);
      c = over([f[0], f[1], f[2], a], c);
      const fam = familyOf(f);
      if (fam && a >= 0.5) family = fam;
      hit = true;
    }
    return hit ? { c, family } : null;
  };

  // 閃爍等動畫先取消(警報圖示的閃爍以 opacity 動畫,停在任何一格都可能是淡出的樣子),量完再播放
  //(document.getAnimations() 不含 shadow DOM 內的動畫:每個 shadow root 各取一次)
  const animRoots: Array<Document | ShadowRoot> = [document];
  for (let i = 0; i < animRoots.length; i++)
    for (const el of Array.from(animRoots[i]!.querySelectorAll('*'))) if (el.shadowRoot) animRoots.push(el.shadowRoot);
  const running = animRoots.flatMap((r) => r.getAnimations()).filter((a) => a.playState === 'running');
  for (const a of running) a.cancel();
  const status: ContrastItem[] = [];
  const other: ContrastItem[] = [];
  const add = (list: ContrastItem[], it: Omit<ContrastItem, 'ratio'> & { fgC: RGBA; bgC: RGBA; k: number; op: number }): void => {
    const fg = over([it.fgC[0], it.fgC[1], it.fgC[2], it.fgC[3] * it.op], it.bgC);
    const { fgC: _f, bgC: _b, k: _k, op: _o, ...rest } = it;
    const r: ContrastItem = { ...rest, fg: fmt(fg), bg: fmt(it.bgC), ratio: Math.round(ratio(fg, it.bgC) * 100) / 100 };
    if (Math.abs(it.k - 1) > 1e-6) r.shown = Math.round(ratio(dim(fg, it.k), dim(it.bgC, it.k)) * 100) / 100;
    list.push(r);
  };

  const excluded = (e: Element): boolean => arg.exclude.some((s) => e.matches(s));
  const visible = (e: Element, cs: CSSStyleDeclaration): boolean => {
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };

  const visit = (e: Element): void => {
    if (excluded(e)) return;
    const cs = getComputedStyle(e);
    if (cs.display === 'none') return;
    const tag = e.tagName.toLowerCase();
    if (tag === 'canvas' || tag === 'style' || tag === 'script' || tag === 'template') return;
    if (visible(e, cs) && !(e instanceof HTMLOptionElement)) measure(e, cs, tag);
    if (e.shadowRoot) for (const c of Array.from(e.shadowRoot.children)) visit(c);
    for (const c of Array.from(e.children)) visit(c);
  };

  const measure = (e: Element, cs: CSSStyleDeclaration, tag: string): void => {
    const isSvg = e instanceof SVGElement;
    const host = hostOf(e);
    const base = { fontSize: cs.fontSize, fontWeight: cs.fontWeight, host, path: pathOf(e) };
    const text = ownText(e);
    const self = bgOf(e);
    const outside = bgOf(parentOf(e));
    const op = opacityOf(e);
    // 文字
    if (text && (!isSvg || tag === 'text' || tag === 'tspan')) {
      const fgC = parse(isSvg ? cs.fill : cs.color);
      if (fgC) {
        const fam = familyOf(fgC);
        const under = isSvg ? svgUnder(e, self.c) : null;
        const bgFamily = under ? under.family : self.via === 'bg' ? self.family : null;
        const item = { kind: 'text' as const, prop: isSvg ? 'fill' : 'color', need: 4.5, ...base, text: text.slice(0, 40), fgC, bgC: under ? under.c : self.c, k: self.k, op, fg: '', bg: '' };
        if (fam) add(status, { ...item, status: fam, via: 'fg' });
        else if (bgFamily) add(status, { ...item, status: bgFamily, via: 'bg' });
        else {
          // 一般字色(含狀態色淡底上的一般字):不是以狀態色表示狀態的文字,不到 4.5:1 的只記錄
          const tmp: ContrastItem[] = [];
          add(tmp, { ...item, status: !under && self.family ? `淡底:${self.family}` : '', via: !under && self.family ? 'tint' : 'fg' });
          if (tmp[0]!.ratio < 4.5) other.push(tmp[0]!);
        }
      }
    }
    // 框線(與自己的底色相同時是填色的一部分,不另算)
    const ownBg = parse(cs.backgroundColor);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const w = parseFloat(cs.getPropertyValue(`border-${side}-width`));
      const st = cs.getPropertyValue(`border-${side}-style`);
      if (!(w > 0) || st === 'none' || st === 'hidden') continue;
      const c = parse(cs.getPropertyValue(`border-${side}-color`));
      const fam = familyOf(c);
      if (!c || !fam) continue;
      if (ownBg && ownBg[3] > 0.5 && same(ownBg, c)) continue;
      add(status, { kind: 'mark', prop: `border-${side}-color(${w}px)`, status: fam, via: 'fg', need: 3, ...base, text: (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), fgC: c, bgC: outside.c, k: outside.k, op, fg: '', bg: '' });
    }
    // SVG 圖形
    if (isSvg && svgGraphic.has(tag)) {
      // 外框(stroke)本身對外側已 ≥ 3:1 時,圖形的輪廓由外框構成,填色不另算(日間的警告 / 注意圖示:原色填色 + 墨色外框)
      const sc = parseFloat(cs.strokeWidth) >= 1 ? parse(cs.stroke) : null;
      const sk = Number(cs.strokeOpacity) || 1;
      const strokeOk = !!sc && ratio(over([sc[0], sc[1], sc[2], sc[3] * sk * op], outside.c), outside.c) >= 3;
      for (const prop of ['fill', 'stroke']) {
        const v = cs.getPropertyValue(prop);
        if (prop === 'stroke' && !(parseFloat(cs.strokeWidth) > 0)) continue;
        if (prop === 'fill' && strokeOk) continue;
        const c = parse(v);
        const fam = familyOf(c);
        if (!c || !fam) continue;
        const k = Number(cs.getPropertyValue(`${prop}-opacity`)) || 1;
        add(status, { kind: 'mark', prop, status: fam, via: 'fg', need: 3, ...base, text: '', fgC: [c[0], c[1], c[2], c[3] * k], bgC: outside.c, k: outside.k, op, fg: '', bg: '' });
      }
    }
    // 沒有字的狀態色色塊(圓點、色條)
    if (!isSvg && ownBg && ownBg[3] >= 0.999 && !(e.textContent ?? '').trim()) {
      const fam = familyOf(ownBg);
      if (fam) add(status, { kind: 'mark', prop: 'background-color', status: fam, via: 'fg', need: 3, ...base, text: '', fgC: ownBg, bgC: outside.c, k: outside.k, op, fg: '', bg: '' });
    }
    // ::before / ::after
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(e, pseudo);
      if (!ps.content || ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
      const pText = ps.content.replace(/^"|"$/g, '').trim();
      const pBg = parse(ps.backgroundColor);
      const pBgFam = pBg && pBg[3] >= 0.999 ? familyOf(pBg) : null;
      if (pText && pText !== 'none') {
        const fgC = parse(ps.color);
        const fam = familyOf(fgC);
        const bgC = pBgFam ? pBg! : self.c;
        if (fgC && (fam || pBgFam)) add(status, { kind: 'text', prop: `${pseudo} color`, status: (fam ?? pBgFam)!, via: fam ? 'fg' : 'bg', need: 4.5, ...base, fontSize: ps.fontSize, fontWeight: ps.fontWeight, text: pText.slice(0, 40), fgC, bgC, k: self.k, op, fg: '', bg: '' });
      } else if (pBgFam && parseFloat(ps.width) > 0 && parseFloat(ps.height) > 0) {
        add(status, { kind: 'mark', prop: `${pseudo} background-color`, status: pBgFam, via: 'fg', need: 3, ...base, text: '', fgC: pBg!, bgC: self.c, k: self.k, op, fg: '', bg: '' });
      }
      for (const side of ['top', 'right', 'bottom', 'left']) {
        const w = parseFloat(ps.getPropertyValue(`border-${side}-width`));
        const st = ps.getPropertyValue(`border-${side}-style`);
        if (!(w > 0) || st === 'none' || st === 'hidden') continue;
        const c = parse(ps.getPropertyValue(`border-${side}-color`));
        const fam = familyOf(c);
        if (!c || !fam || (pBg && pBg[3] > 0.5 && same(pBg, c))) continue;
        add(status, { kind: 'mark', prop: `${pseudo} border-${side}-color(${w}px)`, status: fam, via: 'fg', need: 3, ...base, text: '', fgC: c, bgC: self.c, k: self.k, op, fg: '', bg: '' });
      }
    }
  };

  // 量的範圍
  const deepFind = (sel: string, root: Document | ShadowRoot = document): Element | null => {
    const r = root.querySelector(sel);
    if (r) return r;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.shadowRoot) {
        const x = deepFind(sel, el.shadowRoot);
        if (x) return x;
      }
    }
    return null;
  };
  if (arg.roots?.length) {
    for (const sel of arg.roots) {
      const r = deepFind(sel);
      if (r) visit(r);
    }
  } else visit(document.documentElement);

  // 樣式表規則的覆蓋(哪些用到狀態色的規則在這個狀態下對到了畫面上的元素)
  const rules: ContrastRule[] = [];
  if (arg.rules) {
    const re = /var\(--ob-(alarm|warning|caution|ok)(-ink|-text)?\b/;
    const seenSheets = new Set<CSSStyleSheet>();
    const walkRules = (list: CSSRuleList, root: Document | ShadowRoot, host: string): void => {
      for (const r of Array.from(list)) {
        if (r instanceof CSSStyleRule) {
          // 由 cssText 取宣告(含 var() 的簡寫 background / border 在 CSSOM 的長寫屬性值是空字串,要看簡寫本身)
          const decls = r.style.cssText
            .split(';')
            .map((d) => d.trim())
            .filter((d) => d && re.test(d));
          if (decls.length && !/^:root|^html/.test(r.selectorText)) {
            const sel = r.selectorText
              .replace(/::?(before|after|placeholder|-webkit-[\w-]+)/g, '')
              .replace(/:(hover|focus|focus-visible|focus-within|active|disabled|enabled|checked)/g, '')
              .replace(/:host\(([^)]*)\)/g, '$1')
              .replace(/:host/g, '')
              .replace(/::slotted\(([^)]*)\)/g, '$1');
            let matched = false;
            for (const s of sel.split(',')) {
              const t = s.trim();
              let els: Element[] = [];
              try {
                els = t === '' ? (root instanceof ShadowRoot ? [root.host] : []) : Array.from(root.querySelectorAll(t));
                if (root instanceof ShadowRoot && t !== '' && root.host.matches(t)) els.push(root.host);
              } catch {
                els = [];
              }
              if (els.some((x) => !excluded(x) && x.getBoundingClientRect().width > 0)) matched = true;
            }
            rules.push({ host, selector: r.selectorText, decl: decls.join('; '), matched });
          }
        } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) walkRules((r as CSSGroupingRule).cssRules, root, host);
      }
    };
    const walkRoot = (root: Document | ShadowRoot, host: string): void => {
      const sheets = [...Array.from(root.styleSheets), ...Array.from(root.adoptedStyleSheets ?? [])];
      for (const s of sheets) {
        // 同一份樣式表可被多個元素實例共用:同一個根只算一次,但不同實例的對應結果各自記錄
        seenSheets.add(s);
        try {
          walkRules(s.cssRules, root, host);
        } catch {
          /* 跨來源 */
        }
      }
      for (const el of Array.from(root.querySelectorAll('*'))) if (el.shadowRoot) walkRoot(el.shadowRoot, el.tagName.toLowerCase());
    };
    walkRoot(document, 'document');
  }
  probe.remove();
  for (const a of running) a.play();
  return { theme, colors, status, other, rules };
}

/** 範圍內不到門檻的項目(端對端斷言用) */
export function contrastFailures(audit: ContrastAudit): string[] {
  return audit.status.filter((i) => i.ratio < i.need).map((i) => `${i.host} ${i.path}「${i.text}」${i.prop} ${i.fg} 對 ${i.bg} = ${i.ratio}:1(門檻 ${i.need})`);
}

/**
 * 端對端斷言(01 / 02 / 07 既有案例內):暫時切到日間主題,量 roots 之內的狀態色,families 每一種至少量到一項(確認量到了東西),
 * 範圍內不到門檻的項目必須是 0;量完切回原本的主題(只換顏色,不影響版面)。
 */
export async function expectDayContrast(page: Page, roots: string[], what: string, families: string[]): Promise<ContrastAudit> {
  const prev = await page.evaluate(() => {
    const p = document.documentElement.dataset['theme'] ?? '';
    document.documentElement.dataset['theme'] = 'day';
    return p;
  });
  const t0 = Date.now();
  try {
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const audit = await page.evaluate(auditContrast, { exclude: [], roots });
    test.info().annotations.push({ type: '日間狀態色對比', description: `${what}:${audit.status.length} 項(文字 ${audit.status.filter((i) => i.kind === 'text').length}),量測 ${Date.now() - t0} ms` });
    expect(audit.theme, `${what}:量測時的主題`).toBe('day');
    for (const f of families) expect(audit.status.some((i) => i.status === f), `${what}:量到 ${f} 的狀態色`).toBe(true);
    expect(contrastFailures(audit), `${what}:日間主題狀態色的對比(文字 4.5:1、標記 3:1)`).toEqual([]);
    return audit;
  } finally {
    await page.evaluate((p) => {
      if (p) document.documentElement.dataset['theme'] = p;
      else delete document.documentElement.dataset['theme'];
    }, prev);
  }
}
