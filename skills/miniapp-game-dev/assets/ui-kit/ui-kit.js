/* Studio UI Kit — zero-dependency game UI engine (2.8.5)
 * 提供：h/render、基础原语（Hero / Grid / TabBar / CTA / StatChip）、
 *      DUCK 派生骨架组件（DuckTopBar / DuckTabBar / DuckHero / EggGrid / MarketCard / PassCard / RaceTrack / TaskGroup ...）
 *      与 8 个页面骨架 pages.{home, eggs, market, tasks, collections, pass, race, goos}、
 *      Toast 优先级队列（与里程碑分通道共存）、FX、probe()（与 probe-skeleton.js 同算法）、audit()。
 * 2.8.5：任务页改为扩展式（TaskGroup 受控 accordion：折叠只显示前 maxRows 行 + 渐隐 + 「+N」，点开显示全部）。
 * 只抽布局结构 / 尺寸比例 / 色值 token / 交互骨架；不含参考的美术素材、叙事文案与经济数值。
 * 只做 DOM 呈现与反馈，不替代状态机 / 经济 / 存档。 */
(function (global) {
  'use strict';
  var VERSION = '2.0.0';

  function fnv(str) {
    var hsh = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      hsh ^= str.charCodeAt(i);
      hsh = Math.imul(hsh, 0x01000193) >>> 0;
    }
    return ('00000000' + hsh.toString(16)).slice(-8);
  }

  function append(parent, child) {
    if (child == null || child === false) return;
    if (typeof child === 'string' || typeof child === 'number') parent.appendChild(document.createTextNode(String(child)));
    else parent.appendChild(child);
  }

  function h(tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    if (props.class) el.className = props.class;
    if (props.id) el.id = props.id;
    if (props.text != null) el.textContent = String(props.text);
    if (props.attrs) {
      for (var k in props.attrs) {
        if (Object.prototype.hasOwnProperty.call(props.attrs, k)) el.setAttribute(k, String(props.attrs[k]));
      }
    }
    if (props.style) {
      for (var s in props.style) {
        if (!Object.prototype.hasOwnProperty.call(props.style, s)) continue;
        if (s.indexOf('--') === 0 && el.style.setProperty) el.style.setProperty(s, String(props.style[s]));
        else el.style[s] = props.style[s];
      }
    }
    if (props.on) {
      for (var ev in props.on) {
        if (Object.prototype.hasOwnProperty.call(props.on, ev)) el.addEventListener(ev, props.on[ev]);
      }
      if (props.on.click) el.__click = true;
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (Array.isArray(c)) {
        for (var j = 0; j < c.length; j++) append(el, c[j]);
      } else append(el, c);
    }
    return el;
  }

  function render(root, node) {
    if (root.replaceChildren) root.replaceChildren(node);
    else {
      while (root.firstChild) root.removeChild(root.firstChild);
      if (node) root.appendChild(node);
    }
    return node;
  }

  /* 无回调的按钮标记 inert（2.8.6）：避免「看起来能点、点了没反应」的死控件。
   * 组件渲染时统一走 inertable()：未传回调的 button 加 data-inert="1" + aria-disabled="true"。 */
  function markInert(node) {
    if (!node) return node;
    if ((node.tagName || '') === 'BUTTON' && !node.__click) {
      node.setAttribute('data-inert', '1');
      node.setAttribute('aria-disabled', 'true');
    }
    var ch = node.children || [];
    for (var i = 0; i < ch.length; i++) markInert(ch[i]);
    return node;
  }
  function inertable(fn) {
    return function () { return markInert(fn.apply(null, arguments)); };
  }

  /* ---------------- components ---------------- */

  function StatChip(opts) {
    opts = opts || {};
    return h('span', { class: 'se-chip', attrs: { 'data-kind': opts.kind || 'coin' } },
      h('i', { class: 'se-chip-dot', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'se-chip-val', text: opts.value == null ? 0 : opts.value })
    );
  }

  function Hero(opts) {
    opts = opts || {};
    var art = h('div', { class: 'se-hero-art' + (opts.rarity ? ' se-rarity-' + opts.rarity : '') },
      opts.art ? opts.art : h('i', { class: 'se-hero-blob', attrs: { 'aria-hidden': 'true' } })
    );
    var meta = h('div', { class: 'se-hero-meta' });
    if (opts.level != null) meta.appendChild(h('div', { class: 'se-hero-lv', text: 'Lv.' + opts.level }));
    if (opts.progress != null) {
      var pct = Math.max(0, Math.min(100, Math.round(opts.progress * 100)));
      meta.appendChild(h('div', {
        class: 'se-bar',
        attrs: { role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' },
      }, h('i', { class: 'se-bar-fill', style: { width: pct + '%' } })));
    }
    return h('section', { class: 'se-hero', attrs: { 'aria-label': opts.label || 'hero' } }, art, meta);
  }

  function Grid(opts) {
    opts = opts || {};
    var cells = opts.cells || [];
    var grid = h('div', {
      class: 'se-grid',
      style: { '--se-cols': String(opts.cols || 5) },
      attrs: { role: 'grid' },
    });
    for (var i = 0; i < cells.length; i++) {
      (function (idx) {
        var c = cells[idx] || {};
        var btn = h('button', {
          class: 'se-cell',
          attrs: {
            type: 'button', role: 'gridcell', 'data-state': c.state || 'empty', 'data-i': String(idx),
            'aria-label': c.label || ('cell ' + (idx + 1)),
          },
          on: opts.onTap ? { click: function () { opts.onTap(idx, c); } } : null,
        }, c.icon ? c.icon : null);
        grid.appendChild(btn);
      })(i);
    }
    return grid;
  }

  function CTA(opts) {
    opts = opts || {};
    var attrs = { type: 'button' };
    if (opts.disabled) attrs.disabled = 'disabled';
    return h('button', {
      class: 'se-cta',
      attrs: attrs,
      on: opts.onClick ? { click: opts.onClick } : null,
    },
      h('span', { class: 'se-cta-label', text: opts.label || '' }),
      opts.sub ? h('small', { class: 'se-cta-sub', text: opts.sub }) : null
    );
  }

  function TabBar(opts) {
    opts = opts || {};
    var tabs = opts.tabs || [];
    var nav = h('nav', { class: 'se-tabbar', attrs: { role: 'tablist' } });
    for (var i = 0; i < tabs.length; i++) {
      (function (idx) {
        var t = tabs[idx] || {};
        var active = idx === (opts.active || 0);
        var btn = h('button', {
          class: 'se-tab',
          attrs: { type: 'button', role: 'tab', 'aria-selected': active ? 'true' : 'false', 'data-active': active ? '1' : '0' },
          on: opts.onSelect ? { click: function () { opts.onSelect(idx, t); } } : null,
        },
          h('i', { class: 'se-tab-icon', attrs: { 'data-icon': t.icon || '', 'aria-hidden': 'true' } }),
          t.badge ? h('i', { class: 'se-tab-badge', attrs: { 'aria-hidden': 'true' } }) : null
        );
        nav.appendChild(btn);
      })(i);
    }
    return nav;
  }

  /* ---------------- toast manager (priority + separate milestone channel) ---------------- */

  function createToasts(opts) {
    opts = opts || {};
    var root = opts.root || null;
    var milestoneRoot = opts.milestoneRoot || null;
    var defaultDuration = opts.duration || 2200;
    var schedule = opts.schedule || function (fn, ms) {
      var t = setTimeout(fn, ms);
      return function () { clearTimeout(t); };
    };
    var active = null;
    var queue = [];
    var milestone = null;

    function paint() {
      if (!root) return;
      if (active) {
        root.replaceChildren(h('div', {
          class: 'se-toast',
          attrs: { 'data-priority': String(active.priority), role: 'status' },
          text: active.text,
        }));
      } else if (root.replaceChildren) root.replaceChildren();
    }

    function startActive(item) {
      if (active && active.cancel) active.cancel();
      active = { text: item.text, priority: item.priority, duration: item.duration, cancel: null };
      paint();
      active.cancel = schedule(function () {
        active = null;
        next();
      }, active.duration);
    }

    function next() {
      if (active) return;
      if (queue.length) {
        var it = queue.shift();
        startActive(it);
      } else paint();
    }

    function show(text, o) {
      o = o || {};
      var priority = o.priority == null ? 1 : o.priority;
      var duration = o.duration || defaultDuration;
      var item = { text: String(text), priority: priority, duration: duration };

      // milestone goes to its own channel: never overwritten by toast, never overwrites toast
      if (priority >= 3 && milestoneRoot) {
        if (milestone && milestone.cancel) milestone.cancel();
        milestone = { text: item.text, priority: 3 };
        milestoneRoot.replaceChildren(h('div', {
          class: 'se-milestone',
          attrs: { 'data-priority': '3', role: 'status' },
          text: item.text,
        }));
        milestone.cancel = schedule(function () {
          milestone = null;
          if (milestoneRoot.replaceChildren) milestoneRoot.replaceChildren();
        }, o.milestoneDuration || 2600);
        return;
      }

      if (!active) { startActive(item); return; }
      if (priority > active.priority) {
        var cur = { text: active.text, priority: active.priority, duration: active.duration };
        if (active.cancel) active.cancel();
        active = null;
        queue.unshift(cur);
        startActive(item);
        return;
      }
      queue.push(item);
    }

    function activeInfo() {
      return {
        text: active ? active.text : null,
        priority: active ? active.priority : 0,
        queued: queue.length,
        milestone: milestone ? milestone.text : null,
      };
    }

    function dispose() {
      if (active && active.cancel) active.cancel();
      if (milestone && milestone.cancel) milestone.cancel();
      active = null;
      milestone = null;
      queue = [];
    }

    return { show: show, activeInfo: activeInfo, dispose: dispose };
  }

  /* ---------------- fx ---------------- */

  function reducedMotion() {
    return typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function animate(el, frames, o) {
    if (!el || !el.animate || reducedMotion()) return null;
    try { return el.animate(frames, o); } catch (e) { return null; }
  }

  function pulse(el) {
    animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
  }
  function shake(el) {
    animate(el, [{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: 200 });
  }
  function floatText(container, text, x, y) {
    if (!container) return null;
    var el = h('span', { class: 'se-float', text: text, style: { left: (x || 0) + 'px', top: (y || 0) + 'px' } });
    container.appendChild(el);
    var anim = animate(el, [
      { transform: 'translateY(0)', opacity: 1 },
      { transform: 'translateY(-28px)', opacity: 0 },
    ], { duration: 700, easing: 'ease-out' });
    if (anim && anim.finished && anim.finished.then) {
      anim.finished.then(function () { if (el.remove) el.remove(); }).catch(function () {});
    } else if (el.remove) el.remove();
    return el;
  }

  /* ---------------- probe (same algorithm as scripts/probe-skeleton.js) ---------------- */

  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, LINK: 1, META: 1 };

  function probe() {
    var items = [];
    function walk(el, depth, path) {
      if (!el || !el.tagName || SKIP[el.tagName]) return;
      items.push({ el: el, depth: depth, path: path });
      var kids = el.children || [];
      var k = 0;
      for (var i = 0; i < kids.length; i++) {
        var c = kids[i];
        if (!c || !c.tagName || SKIP[c.tagName]) continue;
        walk(c, depth + 1, path + '.' + k);
        k++;
      }
    }
    if (typeof document !== 'undefined' && document.body) walk(document.body, 0, '0');

    var tree = [], geom = [], style = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i], el = it.el;
      tree.push(it.path + ':' + el.tagName + (el.id ? '#' + el.id : ''));
      var r = { x: 0, y: 0, width: 0, height: 0 };
      try { r = el.getBoundingClientRect() || r; } catch (e) {}
      var visible = r.width > 0 && r.height > 0;
      if (!visible) continue;
      var q = function (v) { return Math.round(v / 4); };
      geom.push(it.path + ':' + q(r.x) + ',' + q(r.y) + ',' + q(r.width) + ',' + q(r.height));
      var cs = null;
      try { cs = getComputedStyle(el); } catch (e) {}
      if (cs) {
        style.push(it.path + ':' + [
          cs.backgroundColor || '', cs.color || '', cs.borderRadius || '',
          cs.boxShadow || '', cs.fontSize || '', cs.backgroundImage || '',
        ].join(';'));
      }
    }
    return {
      version: 1,
      elements: items.length,
      visible: geom.length,
      treeHash: fnv(tree.join('|')),
      geomHash: fnv(geom.join('|')),
      styleHash: fnv(style.join('|')),
    };
  }

  /* ---------------- audit (zero-scroll + tap targets) ---------------- */

  function audit(opts) {
    opts = opts || {};
    var root = opts.root || (typeof document !== 'undefined' ? document.body : null);
    var issues = [];
    var docEl = (typeof document !== 'undefined' && document.documentElement) || {};
    var overflowX = Math.max(0, (docEl.scrollWidth || 0) - (docEl.clientWidth || 0));
    var overflowY = Math.max(0, (docEl.scrollHeight || 0) - (docEl.clientHeight || 0));
    if (overflowX > 0) issues.push({ code: 'scroll-x', detail: overflowX + 'px' });
    if (overflowY > 0) issues.push({ code: 'scroll-y', detail: overflowY + 'px' });

    var minTap = opts.minTap || 44;
    var els = (root && root.querySelectorAll) ? root.querySelectorAll('button, [role="button"], a, [data-tap]') : [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
      if (r.width < minTap || r.height < minTap) {
        issues.push({
          code: 'tap-target',
          detail: (el.id || el.className || el.tagName || 'el') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height),
        });
      }
    }
    return {
      ok: issues.length === 0,
      issues: issues,
      overflowX: overflowX,
      overflowY: overflowY,
      tapChecked: els.length,
    };
  }

  /* =====================================================================
   * DUCK-derived components & pages (2.8.4)
   * 抽自 D:/work/code/game-shots/duck-20261213/ 真机截图骨架 + 178 规范采样 token。
   * 只抽：布局结构 / 尺寸比例 / 色值 token / 交互骨架。
   * 不抄：DUCK 美术素材（立绘/图标/背景）、角色文案、数值含义。占位图形均为 CSS 自绘。
   * ===================================================================== */

  function DuckTopBar(o) {
    o = o || {};
    return h('header', { class: 'se-topbar se-topbar-duck' },
      h('div', { class: 'se-topbar-left' },
        h('div', { class: 'se-avatar' }, h('span', { class: 'se-avatar-name', text: o.player || 'Player' })),
        h('div', { class: 'se-group' },
          h('i', { class: 'se-group-emblem', attrs: { 'aria-hidden': 'true' } }),
          h('span', { class: 'se-group-name', text: o.group || '' }),
          o.groupDot ? h('i', { class: 'se-red-dot', attrs: { 'aria-hidden': 'true' } }) : null
        ),
        h('button', { class: 'se-cam', attrs: { type: 'button', 'aria-label': 'camera' }, on: o.onCam ? { click: o.onCam } : null },
          h('i', { class: 'se-cam-lens', attrs: { 'aria-hidden': 'true' } }))
      ),
      h('div', { class: 'se-wallet' },
        h('span', { class: 'se-wallet-item', attrs: { 'data-kind': 'corn' } },
          h('i', { class: 'se-wallet-ico', attrs: { 'aria-hidden': 'true' } }),
          h('b', { text: o.corn == null ? '0' : o.corn })),
        h('span', { class: 'se-wallet-item', attrs: { 'data-kind': 'star' } },
          h('i', { class: 'se-wallet-ico', attrs: { 'aria-hidden': 'true' } }),
          h('b', { text: o.stars == null ? '0' : o.stars }))
      )
    );
  }

  function DuckTabBar(o) {
    o = o || {};
    var tabs = o.tabs || [];
    var nav = h('nav', { class: 'se-tabbar se-tabbar-duck', attrs: { role: 'tablist' } });
    for (var i = 0; i < tabs.length; i++) {
      (function (idx) {
        var t = tabs[idx] || {};
        var active = idx === (o.active || 0);
        var btn = h('button', {
          class: 'se-tab se-tab-duck',
          attrs: {
            type: 'button', role: 'tab', 'aria-selected': active ? 'true' : 'false',
            'data-active': active ? '1' : '0', 'data-tone': t.tone || 'gold',
          },
          on: o.onSelect ? { click: function () { o.onSelect(idx, t); } } : null,
        },
          h('i', { class: 'se-tab-icon', attrs: { 'aria-hidden': 'true' } }),
          t.badge ? h('i', { class: 'se-tab-badge', text: String(t.badge), attrs: { 'aria-hidden': 'true' } }) : null,
          t.label ? h('span', { class: 'se-tab-label', text: t.label }) : null
        );
        nav.appendChild(btn);
      })(i);
    }
    return nav;
  }

  function DuckHero(o) {
    o = o || {};
    var rarity = o.rarity || 'uncommon';
    return h('section', { class: 'se-duck-hero-wrap' },
      h('div', { class: 'se-hero-head' },
        h('i', { class: 'se-coin-lg', attrs: { 'aria-hidden': 'true' } }),
        h('b', { class: 'se-hero-value', text: o.value == null ? '0' : o.value })
      ),
      h('div', { class: 'se-duck-hero', attrs: { 'data-rarity': rarity } },
        h('span', { class: 'se-lv-tag', text: o.levelLabel || ('LVL ' + (o.level == null ? 1 : o.level)) }),
        h('span', { class: 'se-rarity-tag', text: o.rarityLabel || rarity.toUpperCase() }),
        h('div', { class: 'se-duck-art' },
          o.art ? o.art : h('i', { class: 'se-duck-silhouette', attrs: { 'aria-hidden': 'true' } })),
        o.bubble ? h('button', {
          class: 'se-bubble', attrs: { type: 'button' },
          on: o.onFeed ? { click: o.onFeed } : null,
        }, o.bubble) : null
      )
    );
  }

  function DuckDots(o) {
    o = o || {};
    var dots = o.dots || [];
    var row = h('div', { class: 'se-dots', attrs: { role: 'list' } });
    for (var i = 0; i < dots.length; i++) {
      row.appendChild(h('i', { class: 'se-dot', attrs: { 'data-state': dots[i], 'aria-hidden': 'true' } }));
    }
    return row;
  }

  function DuckProgress(o) {
    o = o || {};
    var pct = Math.max(0, Math.min(100, Math.round((o.progress || 0) * 100)));
    var row = h('div', { class: 'se-progress-row' },
      h('span', { class: 'se-progress-badge', text: o.badge == null ? '' : String(o.badge) }),
      h('div', { class: 'se-progress-bar', attrs: { role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' } },
        h('i', { class: 'se-progress-fill', style: { width: pct + '%' } }),
        h('i', { class: 'se-progress-gem', style: { left: pct + '%' }, attrs: { 'aria-hidden': 'true' } })
      )
    );
    var pills = o.pills || [];
    for (var i = 0; i < pills.length; i++) row.appendChild(h('span', { class: 'se-pill', text: pills[i] }));
    return row;
  }

  function EggGrid(o) {
    o = o || {};
    var cells = o.cells || [];
    var grid = h('div', { class: 'se-egg-grid', attrs: { role: 'grid' } });
    for (var i = 0; i < cells.length; i++) {
      (function (idx) {
        var c = cells[idx] || {};
        var state = c.state || 'empty';
        var btn = h('button', {
          class: 'se-egg',
          attrs: {
            type: 'button', role: 'gridcell', 'data-state': state,
            'data-rarity': c.rarity || 'none', 'data-i': String(idx),
            'aria-label': c.label || ('egg ' + (idx + 1)),
          },
          on: o.onTap ? { click: function () { o.onTap(idx, c); } } : null,
        });
        grid.appendChild(btn);
      })(i);
    }
    return grid;
  }

  function MarketTabs(o) {
    o = o || {};
    var tabs = o.tabs || ['DUCKS', 'GODS'];
    var row = h('div', { class: 'se-market-tabs', attrs: { role: 'tablist' } });
    for (var i = 0; i < tabs.length; i++) {
      (function (idx) {
        row.appendChild(h('button', {
          class: 'se-market-tab',
          attrs: { type: 'button', role: 'tab', 'data-active': idx === (o.active || 0) ? '1' : '0' },
          on: o.onSelect ? { click: function () { o.onSelect(idx, tabs[idx]); } } : null,
        }, tabs[idx]));
      })(i);
    }
    return row;
  }

  function RarityFilter(o) {
    o = o || {};
    var items = o.items || [];
    var row = h('div', { class: 'se-rarity-filter', attrs: { role: 'tablist' } });
    for (var i = 0; i < items.length; i++) {
      (function (idx) {
        var it = items[idx] || {};
        row.appendChild(h('button', {
          class: 'se-rarity-filter-item',
          attrs: {
            type: 'button', role: 'tab', 'data-tone': it.tone || 'uncommon',
            'data-active': idx === (o.active || 0) ? '1' : '0',
          },
          on: o.onSelect ? { click: function () { o.onSelect(idx, it); } } : null,
        }, it.label || it.key || ''));
      })(i);
    }
    return row;
  }

  function MarketCard(o) {
    o = o || {};
    return h('article', { class: 'se-market-card', attrs: { 'data-tone': o.tone || 'uncommon' } },
      h('div', { class: 'se-market-card-top' },
        h('span', { class: 'se-market-price' }, h('i', { class: 'se-coin', attrs: { 'aria-hidden': 'true' } }), h('b', { text: o.price == null ? '0' : o.price })),
        h('span', { class: 'se-market-title', text: o.title || '' })
      ),
      h('div', { class: 'se-market-card-bottom' },
        h('span', { class: 'se-market-seller', text: o.seller || '' }),
        h('i', { class: 'se-art-blob', attrs: { 'aria-hidden': 'true' } })
      )
    );
  }

  function CountdownRow(o) {
    o = o || {};
    return h('section', { class: 'se-countdown-row' },
      h('div', { class: 'se-countdown-head' },
        h('span', { class: 'se-countdown-time', text: o.time || '00.00' }),
        h('span', { class: 'se-countdown-unit', text: o.unit || '' }),
        h('span', { class: 'se-countdown-price' }, h('i', { class: 'se-coin', attrs: { 'aria-hidden': 'true' } }), h('b', { text: o.price || '' }))
      ),
      h('div', { class: 'se-countdown-actions' },
        h('button', { class: 'se-square-btn', attrs: { type: 'button', 'aria-label': 'refresh' }, on: o.onRefresh ? { click: o.onRefresh } : null },
          h('i', { class: 'se-refresh-ico', attrs: { 'aria-hidden': 'true' } })),
        h('button', { class: 'se-cta se-cta-sm', attrs: { type: 'button' }, on: o.onBuy ? { click: o.onBuy } : null },
          h('span', { class: 'se-cta-label', text: o.buyLabel || '' })),
        h('button', { class: 'se-cta se-cta-sm', attrs: { type: 'button' }, on: o.onAlt ? { click: o.onAlt } : null },
          h('span', { class: 'se-cta-label', text: o.altLabel || '' }))
      )
    );
  }

  function TaskRow(o) {
    o = o || {};
    var pct = Math.max(0, Math.min(100, Math.round((o.progress || 0) * 100)));
    return h('article', { class: 'se-task-row', attrs: { 'data-state': o.state || 'active' } },
      h('i', { class: 'se-task-ico', attrs: { 'data-tone': o.tone || 'gold', 'aria-hidden': 'true' } }),
      h('div', { class: 'se-task-body' },
        h('b', { class: 'se-task-title', text: o.title || '' }),
        h('div', { class: 'se-bar se-bar-sm' }, h('i', { class: 'se-bar-fill', style: { width: pct + '%' } })),
        h('small', { class: 'se-task-prog', text: o.progressText || (pct + '%') })
      ),
      h('button', {
        class: 'se-task-btn',
        attrs: { type: 'button', 'data-state': o.state || 'active' },
        on: o.onClaim ? { click: o.onClaim } : null,
      }, o.actionLabel || '')
    );
  }

  /* 扩展式任务分组（2.8.5）：受控 accordion——折叠只显示前 maxRows 行 + 渐隐 + 「+N」；
   * 点标题行或「+N」展开全部行，chevron 翻转，aria-expanded 同步。状态由调用方持有。 */
  function TaskGroup(o) {
    o = o || {};
    var rows = o.rows || [];
    var expanded = !!o.expanded;
    var maxRows = o.maxRows == null ? 2 : o.maxRows;
    var hidden = Math.max(0, rows.length - maxRows);
    var overflow = hidden > 0;
    var shown = expanded ? rows : rows.slice(0, maxRows);
    var head = h('button', {
      class: 'se-task-group-head',
      attrs: { type: 'button', 'aria-expanded': expanded ? 'true' : 'false' },
      on: o.onToggle ? { click: function () { o.onToggle(!expanded); } } : null,
    },
      h('b', { class: 'se-task-group-title', text: o.title || '' }),
      h('i', { class: 'se-chevron', attrs: { 'aria-hidden': 'true' } }));
    var card = h('section', {
      class: 'se-task-group',
      attrs: { 'data-expanded': expanded ? '1' : '0', 'data-overflow': overflow ? '1' : '0' },
    }, head);
    if (o.desc) card.appendChild(h('small', { class: 'se-task-group-desc', text: o.desc }));
    var body = h('div', {
      class: 'se-task-group-body',
      attrs: { 'data-clipped': (!expanded && overflow) ? '1' : '0' },
    });
    for (var i = 0; i < shown.length; i++) body.appendChild(TaskRow(shown[i]));
    card.appendChild(body);
    if (!expanded && overflow) {
      card.appendChild(h('button', {
        class: 'se-task-group-more',
        attrs: { type: 'button', 'aria-label': 'expand' },
        on: o.onToggle ? { click: function () { o.onToggle(true); } } : null,
      }, '+' + hidden));
    }
    return card;
  }

  function CollectionCard(o) {
    o = o || {};
    var dots = o.dots || [];
    var card = h('article', { class: 'se-collection-card', attrs: { 'data-tone': o.tone || 'gold', 'data-locked': o.locked ? '1' : '0' } },
      o.redDot ? h('i', { class: 'se-red-dot se-red-dot-corner', attrs: { 'aria-hidden': 'true' } }) : null,
      h('i', { class: 'se-collection-art', attrs: { 'aria-hidden': 'true' } }),
      h('b', { class: 'se-collection-name', text: o.name || '' })
    );
    var dotRow = h('div', { class: 'se-collection-dots' });
    for (var i = 0; i < dots.length; i++) dotRow.appendChild(h('i', { class: 'se-cdot', attrs: { 'data-on': dots[i] ? '1' : '0', 'aria-hidden': 'true' } }));
    card.appendChild(dotRow);
    if (o.rewards && o.rewards.length) {
      var rw = h('div', { class: 'se-collection-rewards' });
      for (var j = 0; j < o.rewards.length; j++) {
        var r = o.rewards[j] || {};
        rw.appendChild(h('span', { class: 'se-collection-reward', attrs: { 'data-kind': r.kind || 'corn' } },
          h('i', { class: 'se-wallet-ico', attrs: { 'aria-hidden': 'true' } }),
          h('b', { text: r.value == null ? '' : r.value })));
      }
      card.appendChild(rw);
    }
    return card;
  }

  function PassCard(o) {
    o = o || {};
    var perks = o.perks || [];
    var card = h('article', { class: 'se-pass-card', attrs: { 'data-tier': o.tier || 'green' } },
      h('div', { class: 'se-pass-head' },
        h('b', { class: 'se-pass-title', text: o.title || '' }),
        h('i', { class: 'se-duck-silhouette se-pass-art', attrs: { 'aria-hidden': 'true' } })
      )
    );
    var list = h('ul', { class: 'se-check-list' });
    for (var i = 0; i < perks.length; i++) list.appendChild(h('li', { class: 'se-check-item', text: perks[i] }));
    card.appendChild(list);
    if (o.ctaLabel) {
      card.appendChild(h('button', {
        class: 'se-cta se-cta-sm se-pass-cta', attrs: { type: 'button' },
        on: o.onCta ? { click: o.onCta } : null,
      }, h('span', { class: 'se-cta-label', text: o.ctaLabel })));
    }
    return card;
  }

  function RaceTrack(o) {
    o = o || {};
    var nodes = o.nodes || [];
    var card = h('section', { class: 'se-race-card' },
      h('div', { class: 'se-race-head' },
        h('div', {},
          h('b', { class: 'se-race-title', text: o.title || '' }),
          h('small', { class: 'se-race-sub', text: o.sub || '' })),
        h('span', { class: 'se-race-chip', text: o.chip == null ? '' : String(o.chip) })
      )
    );
    var track = h('div', { class: 'se-race-track' });
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i] || {};
      track.appendChild(h('div', { class: 'se-race-row', attrs: { 'data-dir': i % 2 ? 'right' : 'left' } },
        h('span', { class: 'se-race-node', attrs: { 'data-active': n.active ? '1' : '0' } },
          h('b', { text: n.value == null ? '' : n.value }),
          h('small', { text: n.label || '' }))));
    }
    card.appendChild(track);
    if (o.ctaLabel) {
      card.appendChild(h('button', {
        class: 'se-cta se-cta-white', attrs: { type: 'button' },
        on: o.onCta ? { click: o.onCta } : null,
      }, h('span', { class: 'se-cta-label', text: o.ctaLabel })));
    }
    return card;
  }

  function InventorySheet(o) {
    o = o || {};
    var lines = o.lines || [];
    var sheet = h('div', { class: 'se-sheet se-inventory-sheet' },
      h('div', { class: 'se-inv-head' },
        h('i', { class: 'se-inv-ico', attrs: { 'aria-hidden': 'true' } }),
        h('div', {},
          h('b', { class: 'se-inv-title', text: o.title || '' }),
          lines.map ? h('div', { class: 'se-inv-lines' }, lines.map(function (ln) { return h('small', { text: ln }); })) : null)
      )
    );
    if (o.actions && o.actions.length) {
      var row = h('div', { class: 'se-inv-actions' });
      for (var i = 0; i < o.actions.length; i++) {
        (function (idx) {
          var a = o.actions[idx] || {};
          row.appendChild(h('button', {
            class: 'se-cta se-cta-sm',
            attrs: { type: 'button', 'data-state': a.disabled ? 'disabled' : 'active' },
            on: a.onClick ? { click: a.onClick } : null,
          }, h('span', { class: 'se-cta-label', text: a.label || '' })));
        })(i);
      }
      sheet.appendChild(row);
    }
    return h('div', { class: 'se-sheet-layer', attrs: { 'data-open': o.open ? '1' : '0' } }, sheet);
  }

  /* ---------------- DUCK pages (screen skeletons) ---------------- */

  /* 任务页子页骨架（2.8.6）：挑战榜 / 好友。抽自 11a_challenge_* 与 11b_friends_* 真机截图骨架。 */
  function ChallengeBoard(o) {
    o = o || {};
    var rows = o.rows || [];
    var card = h('section', { class: 'se-card se-challenge-card' },
      h('b', { class: 'se-challenge-title', text: o.title || '' }));
    if (o.desc) card.appendChild(h('small', { class: 'se-challenge-desc', text: o.desc }));
    if (o.countdown) card.appendChild(h('small', { class: 'se-challenge-countdown', text: o.countdown }));
    var list = h('div', { class: 'se-challenge-list' });
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      list.appendChild(h('div', { class: 'se-challenge-row' },
        h('b', { class: 'se-challenge-rank', text: r.rank == null ? String(i + 1) : String(r.rank) }),
        h('i', { class: 'se-challenge-avatar', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'se-challenge-name', text: r.name || '' }),
        h('span', { class: 'se-challenge-score', attrs: { 'data-kind': 'star' } },
          h('i', { class: 'se-wallet-ico', attrs: { 'aria-hidden': 'true' } }), h('b', { text: r.score || '' })),
        h('span', { class: 'se-challenge-score', attrs: { 'data-kind': 'corn' } },
          h('i', { class: 'se-wallet-ico', attrs: { 'aria-hidden': 'true' } }), h('b', { text: r.reward || '' }))
      ));
    }
    card.appendChild(list);
    if (o.moreLabel) card.appendChild(h('div', { class: 'se-challenge-more', text: o.moreLabel }));
    if (o.me) {
      card.appendChild(h('div', { class: 'se-challenge-me' },
        h('b', { class: 'se-challenge-me-title', text: o.me.title || '' }),
        h('span', { class: 'se-challenge-me-val', text: o.me.value || '' }),
        o.me.actionLabel ? h('button', {
          class: 'se-task-btn', attrs: { type: 'button' },
          on: o.me.onAction ? { click: o.me.onAction } : null,
        }, o.me.actionLabel) : null));
    }
    return card;
  }

  function FriendsPanel(o) {
    o = o || {};
    var cols = o.cols || [];
    var card = h('section', { class: 'se-card se-friends-card' },
      h('b', { class: 'se-friends-title', text: o.title || '' }));
    if (o.desc) card.appendChild(h('small', { class: 'se-friends-desc', text: o.desc }));
    var colRow = h('div', { class: 'se-friends-cols' });
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i] || {};
      colRow.appendChild(h('div', { class: 'se-friends-col' },
        h('b', { class: 'se-friends-val', text: c.value || '' }),
        h('small', { class: 'se-friends-label', text: c.label || '' })));
    }
    card.appendChild(colRow);
    if (o.inviteLabel) {
      card.appendChild(h('button', {
        class: 'se-cta se-cta-sm', attrs: { type: 'button' },
        on: o.onInvite ? { click: o.onInvite } : null,
      }, h('span', { class: 'se-cta-label', text: o.inviteLabel })));
    }
    return card;
  }

  var pages = {
    home: function (s) {
      s = s || {};
      var lb = s.labels || {};
      return h('div', { class: 'se-page se-home' },
        h('div', { class: 'se-rail se-rail-left' },
          h('button', { class: 'se-rail-btn', attrs: { type: 'button', 'data-kind': 'pass' }, on: s.onPass ? { click: s.onPass } : null },
            h('i', { class: 'se-rail-ico', attrs: { 'aria-hidden': 'true' } }),
            h('span', { class: 'se-rail-label', text: lb.pass || 'PASS' })),
          h('button', { class: 'se-rail-btn', attrs: { type: 'button', 'data-kind': 'daily' }, on: s.onDaily ? { click: s.onDaily } : null },
            h('i', { class: 'se-rail-ico', attrs: { 'aria-hidden': 'true' } }),
            h('span', { class: 'se-rail-label', text: lb.daily || 'DAILY' }))
        ),
        h('div', { class: 'se-rail se-rail-right' },
          h('button', { class: 'se-rail-btn', attrs: { type: 'button', 'data-kind': 'race' }, on: s.onRace ? { click: s.onRace } : null },
            h('i', { class: 'se-rail-ico', attrs: { 'aria-hidden': 'true' } }),
            h('span', { class: 'se-rail-label', text: lb.race || 'RACE' })),
          h('button', { class: 'se-rail-btn', attrs: { type: 'button', 'data-kind': 'crate' }, on: s.onCrate ? { click: s.onCrate } : null },
            h('i', { class: 'se-rail-ico', attrs: { 'aria-hidden': 'true' } }),
            h('span', { class: 'se-rail-label', text: lb.crate || s.crateLabel || '8d' }))
        ),
        h('div', { class: 'se-home-center' },
          DuckHero({ level: s.level, rarity: s.rarity, value: s.value, bubble: s.bubble, onFeed: s.onFeed, art: s.art, levelLabel: s.levelLabel, rarityLabel: s.rarityLabel }),
          DuckDots({ dots: s.dots }),
          DuckProgress({ badge: s.badge, progress: s.progress, pills: s.pills })
        )
      );
    },
    eggs: function (s) {
      s = s || {};
      return h('div', { class: 'se-page se-eggs' },
        h('div', { class: 'se-night-banner' },
          h('span', { class: 'se-night-chip', text: s.chip || '0' }),
          h('button', { class: 'se-night-confirm', attrs: { type: 'button' }, on: s.onConfirm ? { click: s.onConfirm } : null },
            s.confirm || 'CONFIRM')
        ),
        EggGrid({ cells: s.cells, onTap: s.onTap }),
        h('div', { class: 'se-eggs-foot' },
          h('i', { class: 'se-mini-duck', attrs: { 'aria-hidden': 'true' } }),
          h('button', { class: 'se-cta se-cta-sm se-cta-gold2', attrs: { type: 'button' }, on: s.onAuto ? { click: s.onAuto } : null },
            h('span', { class: 'se-cta-label', text: s.autoLabel || 'AUTO MERGE' }))
        )
      );
    },
    market: function (s) {
      s = s || {};
      return h('div', { class: 'se-page se-market' },
        h('div', { class: 'se-market-banner' },
          MarketTabs({ tabs: s.tabs || ['DUCKS', 'GODS'], active: s.activeTab || 0, onSelect: s.onTab })),
        RarityFilter({ items: s.filters || [], active: s.activeFilter || 0, onSelect: s.onFilter }),
        MarketCard(s.card || {}),
        CountdownRow(s.countdown || {})
      );
    },
    tasks: function (s) {
      s = s || {};
      var activeSub = s.activeSub || 0;
      var tabs = s.subtabs || [{ label: 'TASKS', dot: false }, { label: 'CHALLENGE', dot: true }, { label: 'FRIENDS', dot: false }];
      var sub = h('div', { class: 'se-subtabs', attrs: { role: 'tablist' } });
      for (var t = 0; t < tabs.length; t++) {
        (function (idx) {
          var tb = tabs[idx] || {};
          sub.appendChild(h('button', {
            class: 'se-subtab',
            attrs: { type: 'button', role: 'tab', 'data-active': idx === activeSub ? '1' : '0', 'aria-selected': idx === activeSub ? 'true' : 'false' },
            on: s.onSub ? { click: function () { s.onSub(idx); } } : null,
          }, tb.label, tb.dot ? h('i', { class: 'se-red-dot', attrs: { 'aria-hidden': 'true' } }) : null));
        })(t);
      }
      var page = h('div', { class: 'se-page se-tasks', attrs: { 'data-sub': String(activeSub) } }, sub);

      // 子页 1：挑战榜骨架（11a_challenge_*）
      if (activeSub === 1) {
        page.appendChild(ChallengeBoard(s.challenge || {}));
        return page;
      }
      // 子页 2：好友骨架（11b_friends_*）
      if (activeSub === 2) {
        var friends = s.friends || {};
        page.appendChild(FriendsPanel(friends.panel || {}));
        var frows = friends.rows || [];
        var flist = h('section', { class: 'se-card se-friends-card' },
          h('b', { class: 'se-friends-title', text: friends.listTitle || '' }));
        for (var fi = 0; fi < frows.length; fi++) {
          var fr = frows[fi] || {};
          flist.appendChild(h('div', { class: 'se-friend-row' },
            h('i', { class: 'se-friend-avatar', attrs: { 'aria-hidden': 'true' } }),
            h('span', { class: 'se-friend-name', text: fr.name || '' }),
            h('span', { class: 'se-friend-score', text: fr.score || '' })));
        }
        page.appendChild(flist);
        if (friends.referrerTitle) {
          page.appendChild(h('section', { class: 'se-card se-friends-card' },
            h('b', { class: 'se-friends-title', text: friends.referrerTitle }),
            friends.referrerDesc ? h('small', { class: 'se-friends-desc', text: friends.referrerDesc }) : null));
        }
        return page;
      }

      // 子页 0：分类胶囊（可点）+ 物品卡 + 扩展式分组列表
      var pills = s.pills || [];
      var activePill = s.activePill || 0;
      var pillRow = h('div', { class: 'se-cat-pills' });
      for (var p = 0; p < pills.length; p++) {
        (function (idx) {
          pillRow.appendChild(h('button', {
            class: 'se-cat-pill',
            attrs: { type: 'button', 'data-active': idx === activePill ? '1' : '0' },
            on: s.onPill ? { click: function () { s.onPill(idx); } } : null,
          }, pills[idx]));
        })(p);
      }
      var slots = s.slots || [];
      var slotRow = h('div', { class: 'se-item-slots' });
      for (var i = 0; i < slots.length; i++) {
        (function (idx) {
          var sl = slots[idx] || {};
          slotRow.appendChild(h('div', { class: 'se-item-slot', attrs: { 'data-tone': sl.tone || 'gold' } },
            h('i', { class: 'se-item-art', attrs: { 'aria-hidden': 'true' } }),
            h('b', { class: 'se-item-count', text: sl.count == null ? '' : String(sl.count) })));
        })(i);
      }
      // 扩展式任务页：一列可展开/折叠的分组卡片（groups）；旧入参 rows 兼容为单个默认展开分组
      var allGroups = s.groups || (s.rows ? [{ id: 'default', title: s.rowsTitle || '', rows: s.rows, expanded: s.rowsExpanded !== false }] : []);
      var groups = allGroups.filter(function (g) {
        if (!g || !g.tag || !pills.length || activePill === 0) return true;
        return g.tag === pills[activePill];
      });
      var groupNodes = groups.map(function (g) {
        g = g || {};
        return TaskGroup({
          title: g.title, desc: g.desc, rows: g.rows || [], expanded: !!g.expanded, maxRows: g.maxRows,
          onToggle: s.onToggle ? function (next) { s.onToggle(g.id, next); } : (g.onToggle || null),
        });
      });
      page.appendChild(pillRow);
      page.appendChild(h('section', { class: 'se-card se-items-card' },
        h('b', { class: 'se-card-title', text: s.itemsTitle || '' }),
        slotRow,
        h('button', { class: 'se-cta se-cta-white se-cta-sm', attrs: { type: 'button' }, on: s.onViewItems ? { click: s.onViewItems } : null },
          h('span', { class: 'se-cta-label', text: s.viewItemsLabel || '' }))
      ));
      if (groupNodes.length) page.appendChild(h('div', { class: 'se-task-groups' }, groupNodes));
      return page;
    },
    collections: function (s) {
      s = s || {};
      var collectors = s.collectors || [];
      var crow = h('div', { class: 'se-collector-row' });
      for (var i = 0; i < collectors.length; i++) {
        var c = collectors[i] || {};
        crow.appendChild(h('div', { class: 'se-collector' },
          h('i', { class: 'se-collector-avatar', attrs: { 'aria-hidden': 'true' } }),
          h('b', { class: 'se-collector-name', text: c.name || '' }),
          h('small', { class: 'se-collector-score', text: c.score == null ? '' : String(c.score) })));
      }
      var cards = s.cards || [];
      var grid = h('div', { class: 'se-collection-grid' });
      for (var j = 0; j < cards.length; j++) grid.appendChild(CollectionCard(cards[j]));
      return h('div', { class: 'se-page se-collections' },
        h('b', { class: 'se-section-title', text: s.collectorsTitle || 'TOP COLLECTORS' }),
        crow,
        h('b', { class: 'se-section-title', text: s.seriesTitle || 'ALL SERIES' }),
        grid
      );
    },
    pass: function (s) {
      s = s || {};
      return h('div', { class: 'se-page se-pass' },
        h('div', { class: 'se-pass-ticker' }, h('span', { text: s.ticker || '' })),
        h('div', { class: 'se-pass-tiers' },
          (s.tiers || []).map(function (t, i) {
            return h('button', {
              class: 'se-pass-tier',
              attrs: { type: 'button', 'data-active': i === (s.activeTier || 0) ? '1' : '0' },
              on: s.onTier ? { click: function () { s.onTier(i, t); } } : null,
            },
              h('i', { class: 'se-pass-crown', attrs: { 'aria-hidden': 'true' } }),
              h('span', { text: t }));
          })),
        PassCard(s.card || {})
      );
    },
    race: function (s) {
      s = s || {};
      return h('div', { class: 'se-page se-race' },
        h('div', { class: 'se-page-head' },
          h('button', { class: 'se-back-btn', attrs: { type: 'button', 'aria-label': 'back' }, on: s.onBack ? { click: s.onBack } : null }, '‹'),
          h('div', {},
            h('b', { class: 'se-page-title', text: s.title || '' }),
            h('small', { class: 'se-page-sub', text: s.sub || '' }))),
        RaceTrack(s.track || {})
      );
    },
    goos: function (s) {
      s = s || {};
      return h('div', { class: 'se-page se-goos' },
        h('div', { class: 'se-seg', attrs: { role: 'tablist' } },
          (s.segs || []).map(function (sg, i) {
            return h('button', {
              class: 'se-seg-item',
              attrs: { type: 'button', role: 'tab', 'data-active': i === (s.activeSeg || 0) ? '1' : '0' },
              on: s.onSeg ? { click: function () { s.onSeg(i, sg); } } : null,
            }, sg);
          })),
        h('div', { class: 'se-goos-meta' },
          h('small', { text: s.timeLeft || '' }),
          h('b', { class: 'se-goos-count', text: s.count == null ? '' : String(s.count) })),
        h('b', { class: 'se-goos-title', text: s.title || '' }),
        h('small', { class: 'se-goos-sub', text: s.sub || '' }),
        h('div', { class: 'se-goos-card', attrs: { 'data-tone': s.tone || 'green' } },
          h('i', { class: 'se-art-blob', attrs: { 'aria-hidden': 'true' } }),
          h('span', { class: 'se-goos-pill', text: s.pill || '' }),
          h('span', { class: 'se-goos-cost', text: s.cost || '' })),
        h('button', { class: 'se-cta se-cta-white', attrs: { type: 'button' }, on: s.onCta ? { click: s.onCta } : null },
          h('span', { class: 'se-cta-label', text: s.ctaLabel || '' }))
      );
    },
  };

  var RAW_COMPONENTS = {
    // base primitives
    StatChip: StatChip, Hero: Hero, Grid: Grid, CTA: CTA, TabBar: TabBar,
    // DUCK-derived (2.8.4)
    DuckTopBar: DuckTopBar, DuckTabBar: DuckTabBar, DuckHero: DuckHero, DuckDots: DuckDots, DuckProgress: DuckProgress,
    EggGrid: EggGrid, MarketTabs: MarketTabs, RarityFilter: RarityFilter, MarketCard: MarketCard, CountdownRow: CountdownRow,
    TaskRow: TaskRow, TaskGroup: TaskGroup, CollectionCard: CollectionCard, PassCard: PassCard, RaceTrack: RaceTrack, InventorySheet: InventorySheet,
  };
  // 所有组件与页面统一包一层 inertable：未传回调的按钮标记 data-inert（不留死控件）
  var COMPONENTS = {};
  var cname;
  for (cname in RAW_COMPONENTS) COMPONENTS[cname] = inertable(RAW_COMPONENTS[cname]);
  var WRAPPED_PAGES = {};
  for (cname in pages) WRAPPED_PAGES[cname] = inertable(pages[cname]);

  global.StudioUI = {
    version: '2.2.0',
    h: h,
    render: render,
    components: COMPONENTS,
    pages: WRAPPED_PAGES,
    createToasts: createToasts,
    fx: { pulse: pulse, shake: shake, floatText: floatText },
    probe: probe,
    audit: audit,
  };
})(typeof window !== 'undefined' ? window : globalThis);
