/* Holds a scene that was drawn for another frame size. The scene runs in an inner frame at its own size, and the browser draws that frame larger or smaller, so words stay sharp. */
(function () {
  'use strict';
  var c = JSON.parse(document.getElementById('fs-stage').textContent), box = document.createElement('div'), f = document.createElement('iframe'), bar = document.createElement('div'), marks = [];
  box.style.cssText = 'position:absolute;left:0;top:0;overflow:hidden;width:' + c.W + 'px;height:' + c.H + 'px';
  f.style.cssText = 'position:absolute;left:0;top:0;border:0;background:transparent;transform-origin:0 0;width:' + c.w + 'px;height:' + c.h + 'px;transform:translate(' + c.x + 'px,' + c.y + 'px) scale(' + c.k + ')';
  bar.style.cssText = 'position:fixed;left:0;top:' + c.H + 'px;height:8px;width:' + c.W + 'px;background:#000';
  for (var i = 0; i < 24; i++) { var b = document.createElement('i'); b.style.cssText = 'position:absolute;top:0;height:8px;width:8px;left:' + i * 8 + 'px;background:#000'; bar.appendChild(b); marks.push(b); }
  function mark(n) { var p = 0, v = n; while (v) { p ^= v & 1; v >>= 1; } for (var i = 0; i < 24; i++) marks[i].style.background = (i < 20 ? (n >> i) & 1 : i === 20 ? p : i === 21 ? !p : i === 22) ? '#fff' : '#000'; }
  var inner = function () { return f.contentWindow.__fs; };
  window.__fsReady = new Promise(function (r) { f.addEventListener('load', function () { var w = f.contentWindow; if (w.__fsReady) w.__fsReady.then(r); }); });
  window.__fs = { seek: function (t, i) { var r = inner().seek(t, i), done = function (k) { if (i != null) mark(i + 1); return k; }; return r && r.then ? r.then(done) : done(r); }, inspect: function () { return inner().inspect(); }, get errors() { return inner().errors; } };
  f.src = 'inner.html'; box.appendChild(f); document.body.appendChild(box); document.body.appendChild(bar);
})();
