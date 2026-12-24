/* Frame Studios scene runtime. Makes every scene a pure function of time so preview and export match. */
(function () {
  'use strict';
  var cfg = JSON.parse(document.getElementById('fs-config').textContent);
  var nativeRAF = window.requestAnimationFrame.bind(window), nativeNow = performance.now.bind(performance), nativeTimeout = window.setTimeout.bind(window);
  var now = 0, errors = [], hooks = [], rafq = [], rafId = 1, ready = false, EPOCH = 1767225600000;
  function mul(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var err = function (m, kind) { m = String(m && m.message ? m.message : m).slice(0, 400); if (errors.length < 30 && !errors.some(function (e) { return e.text === m; })) errors.push({ kind: kind || 'error', text: m }); };
  window.addEventListener('error', function (e) { if (e.target && e.target !== window && (e.target.src || e.target.href)) err('Could not load ' + (e.target.src || e.target.href).slice(0, 200), 'asset'); else err((e.message || 'Error') + (e.lineno ? ' (line ' + e.lineno + ')' : '')); }, true);
  window.addEventListener('unhandledrejection', function (e) { err(e.reason || 'Promise rejected'); });
  document.addEventListener('securitypolicyviolation', function (e) { err('Blocked: scenes cannot use the internet (' + e.blockedURI + ')', 'blocked'); });
  var ce = console.error.bind(console); console.error = function () { err([].slice.call(arguments).join(' ')); ce.apply(null, arguments); };
  Math.random = mul(cfg.seed || 7);
  var RealDate = Date;
  window.Date = new Proxy(RealDate, { construct: function (T, a) { return a.length ? Reflect.construct(T, a) : new T(EPOCH + now * 1000); }, get: function (T, k) { if (k === 'now') return function () { return Math.round(EPOCH + now * 1000); }; var v = T[k]; return typeof v === 'function' ? v.bind(T) : v; }, apply: function () { return new RealDate(EPOCH + now * 1000).toString(); } });
  performance.now = function () { return now * 1000; };
  window.requestAnimationFrame = function (f) { rafq.push([rafId, f]); return rafId++; };
  window.cancelAnimationFrame = function (id) { rafq = rafq.filter(function (r) { return r[0] !== id; }); };
  window.setInterval = function () { err('setInterval is ignored: drive motion from the timeline', 'warn'); return 0; };
  window.__timelines = {};
  ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker'].forEach(function (k) { try { delete window[k]; window[k] = undefined; } catch (e) { } });

  var vars = cfg.vars || {};
  var root = document.documentElement;
  Object.keys(vars).forEach(function (k) { var v = vars[k]; if (typeof v === 'string' || typeof v === 'number') root.style.setProperty('--' + k, String(v)); });
  (cfg.brandColors || []).forEach(function (c) { root.style.setProperty('--brand-' + c.role, c.hex); });
  function bind() {
    document.querySelectorAll('[data-var-text]').forEach(function (e) { var v = vars[e.getAttribute('data-var-text')]; if (v != null) e.textContent = Array.isArray(v) ? v.join('\n') : v; });
    document.querySelectorAll('[data-var-src]').forEach(function (e) { var v = vars[e.getAttribute('data-var-src')]; if (v) e.setAttribute('src', FS.asset(v)); });
  }
  var FS = window.FS = {
    vars: vars, width: cfg.width, height: cfg.height, fps: cfg.fps, duration: cfg.duration, brand: cfg.brand || null, u: Math.min(cfg.width, cfg.height) / 100, portrait: cfg.height > cfg.width,
    asset: function (id) { return !id ? '' : /^(data:|studio:|blob:)/.test(id) ? id : cfg.assetBase + encodeURIComponent(id); },
    onSeek: function (f) { hooks.push(f); }, rand: function (s) { return mul((s || 1) * 7919); },
    noise: function (x, s) { s = s || 0; var i = Math.floor(x), f = x - i, h = function (n) { var v = Math.sin((n + s * 57.31) * 127.1) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; }; f = f * f * (3 - 2 * f); return h(i) + (h(i + 1) - h(i)) * f; },
    split: function (el, by) {
      var text = el.textContent, out = []; el.textContent = ''; el.setAttribute('aria-label', text);
      text.split(/(\s+)/).forEach(function (w) {
        if (!w) return; if (/^\s+$/.test(w)) { el.appendChild(document.createTextNode(' ')); return; }
        var o = document.createElement('span'); o.style.cssText = 'display:inline-block;white-space:nowrap;'; el.appendChild(o);
        if (by === 'chars') Array.from(w).forEach(function (ch) { var c = document.createElement('span'); c.style.cssText = 'display:inline-block;'; c.textContent = ch; o.appendChild(c); out.push(c); });
        else if (by === 'mask') { o.style.cssText += 'overflow:hidden;vertical-align:top;padding:.08em .04em .16em;margin:-.08em -.04em -.16em;'; var m = document.createElement('span'); m.style.cssText = 'display:inline-block;will-change:transform;'; m.textContent = w; o.appendChild(m); out.push(m); }
        else { o.textContent = w; out.push(o); }
      }); return out;
    },
    fit: function (el, maxW, maxH, max, min) { /* a hyphenated word is animated as one piece, so it must be measured as one: U+2060 stops a line break after the hyphen */ var tw = document.createTreeWalker(el, 4), tn; while ((tn = tw.nextNode())) { var ht = tn.nodeValue.replace(/([^\s\-\u2060])-(?=[^\s\-\u2060])/g, '$1-\u2060'); if (ht !== tn.nodeValue) tn.nodeValue = ht; } var lo = min || 8, hi = max || 400; for (var i = 0; i < 14; i++) { var m = (lo + hi) / 2; el.style.fontSize = m + 'px'; if (el.scrollWidth > maxW + 1 || el.scrollHeight > maxH + 1) hi = m; else lo = m; } el.style.fontSize = Math.floor(lo * 10) / 10 + 'px'; return lo; },
    count: function (tl, el, to, o, at) { o = o || {}; var s = { v: o.from || 0 }; var f = function () { el.textContent = (o.prefix || '') + s.v.toLocaleString('en-US', { minimumFractionDigits: o.decimals || 0, maximumFractionDigits: o.decimals || 0 }) + (o.suffix || ''); }; f(); tl.to(s, { v: to, duration: o.duration || 1.4, ease: o.ease || 'power3.out', onUpdate: f }, at); return tl; },
  };
  function clips(t) { document.querySelectorAll('.clip[data-start]').forEach(function (e) { var s = +e.dataset.start || 0, d = +e.dataset.duration || 1e9; e.style.visibility = t >= s && t < s + d ? '' : 'hidden'; }); }
  function drawMark(f) { var k = marks; if (!k) return; for (var i = 0; i < 24; i++) { var on = i < 20 ? (f >> i) & 1 : i === 20 ? parity(f) : i === 21 ? !parity(f) : i === 22; k[i].style.background = on ? '#fff' : '#000'; } }
  function parity(f) { var p = 0; while (f) { p ^= f & 1; f >>= 1; } return !!p; }
  var marks = null;
  if (cfg.capture) {
    var m = document.createElement('div'); m.style.cssText = 'position:fixed;left:0;top:' + cfg.height + 'px;height:8px;width:' + cfg.width + 'px;background:#000;z-index:2147483647'; marks = [];
    for (var i = 0; i < 24; i++) { var b = document.createElement('i'); b.style.cssText = 'position:absolute;top:0;height:8px;width:8px;left:' + i * 8 + 'px;background:#000'; m.appendChild(b); marks.push(b); }
    document.documentElement.appendChild(m);
  }
  function seek(t, frame) {
    now = Math.max(0, Math.min(cfg.duration, t));
    var k; for (k in window.__timelines) { try { window.__timelines[k].seek(now, false); } catch (e) { err(e); } }
    var q = rafq; rafq = []; q.forEach(function (r) { try { r[1](now * 1000); } catch (e) { err(e); } });
    var key = null; hooks.forEach(function (f) { try { var r = f(now); if (typeof r === 'string') key = r; } catch (e) { err(e); } });
    clips(now);
    document.getAnimations().forEach(function (a) { try { a.pause(); a.currentTime = now * 1000; } catch (e) { } });
    var vids = [].slice.call(document.querySelectorAll('video')).filter(function (v) { return v.readyState > 0; }), waits = vids.map(function (v) { var s = (+v.dataset.in || 0) + now - (+v.dataset.start || 0); if (Math.abs(v.currentTime - s) < 0.004) return null; return new Promise(function (r) { v.addEventListener('seeked', r, { once: true }); v.currentTime = Math.max(0, s); nativeTimeout(r, 800); }); }).filter(Boolean);
    var fin = function () { if (frame != null) drawMark(frame + 1); return key; };
    return waits.length ? Promise.all(waits).then(fin) : fin();
  }
  function inspect() {
    var W = cfg.width, H = cfg.height, out = [], seen = 0, stage = document.getElementById('stage');
    var walk = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT), n, done = new Set();
    while ((n = walk.nextNode())) {
      var e = n.parentElement; if (!n.textContent.trim() || done.has(e) || /^(SCRIPT|STYLE)$/.test(e.tagName)) continue; done.add(e);
      if (e.closest('[data-allow-overflow],[data-layout-allow-overflow],[aria-hidden=true]')) continue;
      var r = document.createRange(); r.selectNodeContents(n); var b = r.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue;
      var op = 1, x = e, vis = true; while (x && x !== stage) { var s = getComputedStyle(x); op *= +s.opacity; if (s.visibility === 'hidden' || s.display === 'none') vis = false; x = x.parentElement; }
      if (!vis || op < 0.35) continue; seen++;
      var over = Math.max(-b.left, -b.top, b.right - W, b.bottom - H); var name = n.textContent.trim().slice(0, 40);
      if (over > Math.min(W, H) * 0.012 && b.right > 0 && b.left < W && b.bottom > 0 && b.top < H) out.push('Text "' + name + '" runs ' + Math.round(over) + 'px off the frame');
      if (b.height / Math.max(1, Math.round(b.height / (parseFloat(getComputedStyle(e).lineHeight) || b.height))) < Math.min(W, H) * 0.016) out.push('Text "' + name + '" is too small to read');
    }
    return { text: seen, issues: out.slice(0, 8) };
  }
  function finish() {
    if (ready) return Promise.resolve(info());
    bind();
    var imgs = [].slice.call(document.images); imgs.forEach(function (i) { i.decoding = 'sync'; });
    var W = function (ms) { return new Promise(function (r) { nativeTimeout(r, ms); }); };
    var fonts = document.fonts ? Promise.race([document.fonts.ready, W(4000)]) : Promise.resolve();
    var media = Promise.all(imgs.map(function (i) { return i.decode ? Promise.race([i.decode().catch(function () { }), W(4000)]) : null; }).concat([].map.call(document.querySelectorAll('video'), function (v) { v.muted = true; v.preload = 'auto'; return v.readyState >= 2 ? null : Promise.race([new Promise(function (r) { v.addEventListener('loadeddata', r, { once: true }); }), W(5000)]); })));
    return Promise.all([fonts, media, window.__fsWait || null]).then(function () {
      if (window.gsap) { gsap.ticker.lagSmoothing(0); if (!Object.keys(window.__timelines).length && gsap.globalTimeline.getChildren(false).length) { var r = gsap.exportRoot(); r.pause(); window.__timelines.main = r; } }
      Object.keys(window.__timelines).forEach(function (k) { var tl = window.__timelines[k]; try { tl.pause(); tl.seek(Math.min(cfg.duration, tl.duration() || cfg.duration), false); tl.seek(0, false); } catch (e) { err(e); } });
      ready = true; seek(0, null); return info();
    });
  }
  function info() { var d = 0; Object.keys(window.__timelines).forEach(function (k) { d = Math.max(d, window.__timelines[k].duration ? window.__timelines[k].duration() : 0); }); return { ready: true, timelineDuration: d, timelines: Object.keys(window.__timelines).length, hooks: hooks.length, errors: errors }; }
  var okReady; window.__fsReady = new Promise(function (r) { okReady = r; });
  window.__fs = { seek: seek, finish: finish, info: info, inspect: inspect, errors: errors };
  function mount() {
    var tpl = document.getElementById('fs-scene'), stage = document.getElementById('stage');
    ['addEventListener'].forEach(function (k) { [window, document].forEach(function (o) { var n = o[k].bind(o); o[k] = function (t, f, x) { if ((t === 'load' || t === 'DOMContentLoaded') && typeof f === 'function') { try { f.call(o, new Event(t)); } catch (e) { err(e); } return; } return n(t, f, x); }; }); });
    var frag = tpl.content, scripts = [].slice.call(frag.querySelectorAll('script')).filter(function (x) { return !x.type || /javascript|module/.test(x.type); });
    var marksAt = scripts.map(function (x) { var c = document.createComment('s'); x.replaceWith(c); return c; });
    stage.appendChild(frag); bind();
    scripts.forEach(function (x, i) { if (x.src) { if (!/^studio:/.test(x.src)) err('Scene tried to load an outside script', 'blocked'); return; } var n = document.createElement('script'); n.textContent = x.textContent + '\n//# sourceURL=scene-script-' + (i + 1); marksAt[i].replaceWith(n); });
    if (typeof window.onload === 'function') { try { window.onload(new Event('load')); } catch (e) { err(e); } }
  }
  window.addEventListener('load', function () {
    var tp = document.getElementById('fs-scene'), seen = {}, chars = 'Aa0'; ((tp ? tp.innerHTML : '') + JSON.stringify(cfg.vars || {})).split('').forEach(function (ch) { if (!seen[ch] && ch > ' ') { seen[ch] = 1; if (chars.length < 1500) chars += ch; } }); // every letter used, so accents and late words are ready before the first frame
    var fl = (cfg.fonts || []).map(function (f) { return document.fonts.load(f, chars).catch(function () { }); });
    Promise.race([Promise.all(fl), new Promise(function (r) { nativeTimeout(r, 5000); })]).then(function () { if (!cfg.capture) return; var n = 0; return new Promise(function (r) { (function w() { if (window.innerWidth === cfg.width || n++ > 200) r(); else nativeTimeout(w, 10); })(); }); }).then(function () { mount(); return finish(); }).then(function (i) { okReady(JSON.parse(JSON.stringify(i))); if (window.parent !== window) window.parent.postMessage({ fs: 'ready', id: cfg.id, info: JSON.parse(JSON.stringify(i)) }, '*'); });
  });
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data) return; var d = e.data;
    if (d.fs === 'seek' && ready) seek(d.t, null);
  });
  void nativeRAF; void nativeNow;
})();
