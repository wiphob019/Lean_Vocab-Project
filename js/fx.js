/* ===========================================================================
   fx.js — เอฟเฟกต์ภาพ (ตกแต่งอย่างเดียว ไม่เกี่ยวกับตรรกะเกม)

   Fx.floatKanji(el, chars, n)  สร้างคันจิลอยจาง ๆ ในพื้นหลัง
   Fx.burstAt(el, n)            confetti พุ่งจากกลาง element (ตอนตอบถูก)
   Fx.rain(n)                   confetti โปรยจากด้านบนจอ (ตอนคะแนนสูง)
   Fx.countUp(el, to, ms)       นับตัวเลขขึ้นจาก 0
   Fx.ring(circleEl, pct)       เติมวงแหวนคะแนน (SVG circle r=52)

   ถ้าผู้ใช้ตั้งค่า "ลดการเคลื่อนไหว" ในระบบ เอฟเฟกต์ทั้งหมดจะถูกข้าม
   =========================================================================== */
(function (global) {
  'use strict';

  var reduce = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var COLORS = ['#c8452d', '#e8845f', '#d99a2b', '#f0c15a', '#2f7d57', '#6a8fd8', '#2d3a6b'];
  var RING_LEN = 326.73;                       // เส้นรอบวงของวงกลม r=52

  function rand(a, b) { return a + Math.random() * (b - a); }

  /* ---------- confetti (canvas เต็มจอ) ---------- */
  var canvas = null, g = null, W = 0, H = 0;
  var parts = [], raf = 0, lastT = 0;

  function resize() {
    var d = Math.min(global.devicePixelRatio || 1, 2);
    W = global.innerWidth; H = global.innerHeight;
    canvas.width = W * d; canvas.height = H * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'fx';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    g = canvas.getContext('2d');
    resize();
    global.addEventListener('resize', resize);
  }
  function add(x, y, vx, vy, life, gravity) {
    parts.push({
      x: x, y: y, vx: vx, vy: vy, life: life, g: gravity,
      w: rand(6, 11), h: rand(4, 7), rot: rand(0, 6.28), vr: rand(-9, 9),
      color: COLORS[(Math.random() * COLORS.length) | 0]
    });
  }
  function loop(t) {
    var dt = Math.min((t - lastT) / 1000, 0.05);
    lastT = t;
    g.clearRect(0, 0, W, H);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > H + 40) { parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.vx *= 1 - 1.1 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      g.save();
      g.globalAlpha = Math.min(1, p.life / 0.5);
      g.translate(p.x, p.y); g.rotate(p.rot);
      g.fillStyle = p.color;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (parts.length) raf = global.requestAnimationFrame(loop);
    else { raf = 0; g.clearRect(0, 0, W, H); }
  }
  function run() {
    if (raf) return;
    lastT = global.performance.now();
    raf = global.requestAnimationFrame(loop);
  }

  function burst(x, y, n) {
    if (reduce) return;
    ensureCanvas();
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + rand(-0.9, 0.9), s = rand(260, 680);
      add(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.9, 1.6), 1000);
    }
    run();
  }
  function burstAt(el, n) {
    if (!el) return;
    var r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, n || 36);
  }
  function rain(n) {
    if (reduce) return;
    ensureCanvas();
    for (var i = 0; i < n; i++) {
      add(rand(0, W), rand(-220, -10), rand(-90, 90), rand(80, 320), rand(2.2, 3.6), 380);
    }
    run();
  }

  /* ---------- นับตัวเลขขึ้น / วงแหวนคะแนน ---------- */
  function countUp(el, to, ms) {
    if (reduce || to <= 0) { el.textContent = to; return; }
    var t0 = global.performance.now();
    el.textContent = 0;
    (function step(t) {
      var k = Math.min((t - t0) / ms, 1);
      el.textContent = k >= 1 ? to : Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) global.requestAnimationFrame(step);
    })(t0);
    global.setTimeout(function () { el.textContent = to; }, ms + 250);   // กันแท็บเบื้องหลังที่ rAF หยุดทำงาน
  }
  function ring(circle, pct) {
    circle.style.strokeDashoffset = String(RING_LEN * (1 - pct / 100));
  }

  /* ---------- คันจิลอยพื้นหลัง ---------- */
  function floatKanji(box, chars, n) {
    if (reduce || !box || !chars.length) return;
    box.innerHTML = '';
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span');
      s.lang = 'ja';
      s.textContent = chars[i % chars.length];
      s.style.setProperty('--x', rand(2, 94).toFixed(1) + '%');
      s.style.setProperty('--s', Math.round(rand(44, 110)) + 'px');
      s.style.setProperty('--d', Math.round(rand(24, 48)) + 's');
      s.style.setProperty('--dl', '-' + Math.round(rand(0, 40)) + 's');   // ดีเลย์ติดลบ = เริ่มมาแล้วกลางทาง
      s.style.setProperty('--o', rand(0.035, 0.07).toFixed(3));
      s.style.setProperty('--r0', Math.round(rand(-18, 18)) + 'deg');
      s.style.setProperty('--r1', Math.round(rand(-40, 40)) + 'deg');
      box.appendChild(s);
    }
  }

  global.Fx = { floatKanji: floatKanji, burstAt: burstAt, rain: rain, countUp: countUp, ring: ring };
})(window);
