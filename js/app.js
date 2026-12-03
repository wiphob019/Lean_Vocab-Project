/* ===========================================================================
   app.js — ตรรกะเกม: หน้าจอ, สุ่มโจทย์, ตอบ, นับถอยหลัง, หน้าเฉลย
   ต้องโหลดหลัง: data/vocab.js (KANJI_DATA), js/sfx.js (Sfx), js/fx.js (Fx)
   =========================================================================== */
(function () {
  'use strict';

  var DATA = window.KANJI_DATA;
  var AVOID = window.KANJI_AVOID || {};   // คำ → คำอ่านอื่นที่ก็ถูกเหมือนกัน (ห้ามเอามาเป็นตัวเลือกหลอก)
  var LEVELS = [
    { id: 'N5', label: 'ง่าย' },
    { id: 'N4', label: 'ปานกลาง' },
    { id: 'N3', label: 'ยาก' }
  ];
  var ALL = 'ALL';                // โหมดรวมทุกระดับ (N5+N4+N3 ในกองเดียว)
  var ROUND_SETS = [10, 20, 30, 50];
  var COUNTDOWN_SECONDS = 10;     // นับถอยหลังหลังตอบ ก่อนไปข้อถัดไป

  var $ = function (id) { return document.getElementById(id); };
  var state = { level: null, rounds: 0, questions: [], idx: 0, score: 0, locked: false, timer: null, countStart: 0 };

  /* ---------- random (crypto-backed, falls back to Math.random) ---------- */
  function randInt(n) {
    var c = window.crypto || window.msCrypto;
    if (c && c.getRandomValues) {
      var limit = Math.floor(4294967296 / n) * n, buf = new Uint32Array(1);
      do { c.getRandomValues(buf); } while (buf[0] >= limit);
      return buf[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(a) {            // Fisher–Yates, in place
    for (var i = a.length - 1; i > 0; i--) {
      var j = randInt(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- กองคำศัพท์ของแต่ละระดับ ---------- */
  var allPool = null;
  function poolOf(id) {            // ALL = รวมทุกระดับ (ตัดคำที่ซ้ำกันข้ามระดับออก)
    if (id !== ALL) return DATA[id];
    if (!allPool) {
      var seen = {};
      allPool = [];
      LEVELS.forEach(function (lv) {
        DATA[lv.id].forEach(function (w) {
          var key = w.k + '|' + w.r;
          if (!seen[key]) { seen[key] = true; allPool.push(w); }
        });
      });
    }
    return allPool;
  }
  function lvName(id) { return id === ALL ? 'N5–N3 รวม' : id; }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // furigana only over the kanji part (okurigana stays plain) when the reading lines up
  function rubyHTML(k, r) {
    var m = k.match(/^([ぁ-ゖー]*)(.*?[一-鿿々])([ぁ-ゖー]*)$/);
    if (m && r.indexOf(m[1]) === 0 && r.lastIndexOf(m[3]) === r.length - m[3].length &&
        r.length > m[1].length + m[3].length) {
      return esc(m[1]) + '<ruby>' + esc(m[2]) + '<rt>' + esc(r.slice(m[1].length, r.length - m[3].length)) +
             '</rt></ruby>' + esc(m[3]);
    }
    return '<ruby>' + esc(k) + '<rt>' + esc(r) + '</rt></ruby>';
  }

  function show(name) {
    ['home', 'rounds', 'quiz', 'result'].forEach(function (s) { $('screen-' + s).hidden = (s !== name); });
    document.body.dataset.screen = name;   // CSS ใช้ซ่อน/แสดงปุ่มสลับธีมตามหน้า
    window.scrollTo(0, 0);
  }

  /* ---------- home ---------- */
  function renderHome() {
    stopCountdown();
    var grid = $('levelGrid');
    grid.innerHTML = '';
    var cards = LEVELS.map(function (lv) {
      return { id: lv.id, badge: lv.id, title: lv.id + ' · ' + lv.label, sub: 'คำศัพท์คันจิ ' + poolOf(lv.id).length + ' คำ' };
    });
    cards.push({ id: ALL, badge: 'ALL', title: 'รวมทุกระดับ', sub: 'N5–N3 · ' + poolOf(ALL).length + ' คำ' });
    cards.forEach(function (c, i) {
      var b = document.createElement('button');
      b.className = 'level-card';
      b.dataset.lv = c.id;                  // สีประจำระดับ (CSS)
      b.style.setProperty('--i', i);        // ลำดับการเด้งเข้า
      b.innerHTML = '<span class="badge">' + c.badge + '</span>' +
        '<span><span class="t">' + c.title + '</span><br>' +
        '<span class="s">' + c.sub + '</span></span>';
      b.addEventListener('click', function () { chooseLevel(c.id); });
      grid.appendChild(b);
    });
    show('home');
  }

  /* ---------- rounds ---------- */
  function chooseLevel(id) {
    state.level = id;
    $('roundsLevel').textContent = lvName(id);
    $('screen-rounds').dataset.lv = id;
    var grid = $('roundsGrid');
    grid.innerHTML = '';
    ROUND_SETS.forEach(function (n, i) {
      var b = document.createElement('button');
      b.className = 'round-btn';
      b.style.setProperty('--i', i);
      b.innerHTML = '<span class="n">' + n + '</span><span class="u">รอบ</span>';
      b.disabled = n > poolOf(id).length;
      b.addEventListener('click', function () { startGame(id, n); });
      grid.appendChild(b);
    });
    show('rounds');
  }

  /* ---------- build a brand-new random game every time ---------- */
  function buildQuestions(level, n) {
    var pool = poolOf(level);
    var picked = shuffle(pool.slice()).slice(0, n);
    return picked.map(function (w) {
      var skip = AVOID[w.k] || [];
      var others = shuffle(pool.filter(function (x) { return x.r !== w.r && skip.indexOf(x.r) < 0; }));
      var seen = {}, wrong = [];
      seen[w.r] = true;
      for (var i = 0; i < others.length && wrong.length < 3; i++) {
        if (!seen[others[i].r]) { seen[others[i].r] = true; wrong.push(others[i].r); }
      }
      return { word: w, options: shuffle([w.r].concat(wrong)), chosen: null };
    });
  }

  function startGame(level, n) {
    state.level = level;
    state.rounds = n;
    state.questions = buildQuestions(level, n);
    state.idx = 0;
    state.score = 0;
    $('qLevel').textContent = level;
    $('qTotal').textContent = n;
    $('screen-quiz').dataset.lv = level;
    Sfx.warm();                        // ปลุกระบบเสียงตอนกดเริ่ม (ต้องมีการกดก่อนเบราว์เซอร์ถึงจะยอมให้มีเสียง)
    show('quiz');
    renderQuestion();
  }

  /* ---------- quiz ---------- */
  function renderQuestion() {
    var q = state.questions[state.idx];
    state.locked = false;
    $('qNo').textContent = state.idx + 1;
    $('qScore').textContent = state.score;
    $('qBar').style.width = (state.idx / state.rounds * 100) + '%';
    $('qBarWrap').setAttribute('aria-valuenow', Math.round(state.idx / state.rounds * 100));
    var k = $('qKanji');
    k.textContent = q.word.k;
    k.style.setProperty('--n', q.word.k.length);
    var card = $('qCard');                // เล่นแอนิเมชันคันจิเด้งเข้าใหม่ทุกข้อ
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap');
    var th = $('qTh');
    th.textContent = q.word.th;
    th.classList.remove('show');          // ความหมายไทย+อังกฤษจะโผล่หลังตอบแล้วเท่านั้น
    var en = $('qEn');
    en.textContent = q.word.en;
    en.classList.remove('show');
    stopCountdown();
    $('feedback').className = 'feedback';
    $('fbText').textContent = '';

    var box = $('options');
    box.innerHTML = '';
    q.options.forEach(function (opt, i) {
      var b = document.createElement('button');
      b.className = 'opt';
      b.style.setProperty('--i', i);        // ช่องตอบเด้งเข้าทีละช่อง
      b.setAttribute('lang', 'ja');
      b.dataset.v = opt;
      var s = document.createElement('span');
      s.textContent = opt;
      s.style.setProperty('--n', Math.max(opt.length, 3));
      b.appendChild(s);
      b.addEventListener('click', function () { answer(opt); });
      box.appendChild(b);
    });
  }

  function mark(btn, cls, sym) {
    btn.classList.add(cls);
    var m = document.createElement('span');
    m.className = 'mark'; m.textContent = sym;
    btn.appendChild(m);
  }

  function answer(opt) {
    if (state.locked) return;
    state.locked = true;
    var q = state.questions[state.idx];
    q.chosen = opt;
    var right = opt === q.word.r;
    if (right) state.score++;
    $('qScore').textContent = state.score;

    $('qTh').classList.add('show');
    $('qEn').classList.add('show');
    Array.prototype.forEach.call($('options').children, function (b) {
      b.classList.add('locked');          // ไม่ใช้ disabled เพื่อให้แตะบล็อกเพื่อข้ามนับถอยหลังได้
      b.setAttribute('aria-disabled', 'true');
      if (b.dataset.v === q.word.r) mark(b, 'ok', '✓');
      else if (b.dataset.v === opt) mark(b, 'bad', '✗');
      else b.classList.add('dim');
    });
    $('feedback').className = 'feedback ' + (right ? 'ok' : 'bad');
    $('fbText').textContent = right ? 'ถูกต้อง!' : 'ผิด — คำตอบคือ ' + q.word.r;

    Sfx.answer(right);
    if (right) Fx.burstAt($('options').querySelector('.opt.ok'), 38);   // confetti พุ่งจากช่องที่ถูก
    startCountdown();
  }

  /* ---------- นับถอยหลังหลังตอบ ---------- */
  var RING_LEN = 100.53;                  // เส้นรอบวงของวงกลม r=16
  function nextQuestion() {
    stopCountdown();
    state.idx++;
    if (state.idx >= state.rounds) finish(); else renderQuestion();
  }
  function startCountdown() {
    stopCountdown();
    var left = COUNTDOWN_SECONDS, num = $('timerNum'), ring = $('timerRing');
    state.countStart = Date.now();
    num.textContent = left;
    $('timer').classList.remove('urgent');
    $('timer').hidden = false;
    ring.style.transition = 'none';
    ring.style.strokeDashoffset = '0';
    void ring.getBoundingClientRect();    // รีเซ็ตแอนิเมชันวงแหวน
    ring.style.transition = 'stroke-dashoffset ' + left + 's linear';
    ring.style.strokeDashoffset = String(RING_LEN);
    state.timer = setInterval(function () {
      left--;
      if (left <= 0) { nextQuestion(); return; }
      num.textContent = left;
      $('timer').classList.toggle('urgent', left <= 3);     // 3 วินาทีสุดท้ายเป็นสีแดงและเต้น
    }, 1000);
  }
  function stopCountdown() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    $('timer').hidden = true;
  }

  /* ---------- result ---------- */
  function finish() {
    stopCountdown();
    var total = state.rounds, pct = Math.round(state.score / total * 100);
    $('rScore').textContent = state.score;
    $('rTotal').textContent = total;
    $('rMeta').textContent = 'ระดับ ' + lvName(state.level) + ' · ' + total + ' รอบ · ' + pct + '%';

    var list = $('review');
    list.innerHTML = '';
    state.questions.forEach(function (q, i) {
      var w = q.word, ok = q.chosen === w.r;
      var li = document.createElement('li');
      li.className = 'item ' + (ok ? 'ok' : 'bad');
      li.style.setProperty('--i', i);       // ลำดับการเลื่อนเข้า
      li.innerHTML =
        '<span class="no">ข้อ ' + (i + 1) + '</span>' +
        '<div><div class="word" lang="ja">' + rubyHTML(w.k, w.r) + '</div>' +
        '<div class="kana" lang="ja">' + esc(w.r) + '</div></div>' +
        '<div class="mean"><div><span class="tag">EN</span>' + esc(w.en) + '</div>' +
        '<div><span class="tag">TH</span>' + esc(w.th) + '</div></div>' +
        '<div class="status">' + (ok ? '✓ ตอบถูก' : '✗ ตอบผิด · คุณตอบ: <span lang="ja">' + esc(q.chosen) + '</span>') + '</div>';
      list.appendChild(li);
    });

    // ตกแต่งหน้าผล: วงแหวนคะแนน + นับตัวเลขขึ้น + confetti ถ้าได้ตั้งแต่ 80%
    $('gaugeRing').style.strokeDashoffset = '';
    $('scoreCard').dataset.grade = pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low';
    show('result');
    Fx.countUp($('rScore'), state.score, 900);
    setTimeout(function () {
      Fx.ring($('gaugeRing'), pct);
      if (pct >= 80) Fx.rain(pct === 100 ? 170 : 110);
    }, 80);
  }

  /* ---------- ธีมสว่าง/มืด (สคริปต์ใน <head> ตั้งค่าเริ่มต้นไว้ให้แล้ว) ---------- */
  var THEME_KEY = 'leanvocab-theme';
  var THEME_COLOR = { light: '#f5f0e6', dark: '#14161c' };     // สีแถบเบราว์เซอร์บนมือถือ
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function applyTheme(t, save) {
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[t]);
    var label = t === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด';
    $('themeBtn').setAttribute('aria-label', label);
    $('themeBtn').title = label;
    if (save) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} }
  }
  $('themeBtn').addEventListener('click', function () { applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true); });
  applyTheme(currentTheme(), false);
  // ยังไม่เคยกดเลือกเอง → ตามการตั้งค่าของระบบต่อไป (เช่น เปลี่ยนเป็นมืดตอนกลางคืน)
  var sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (sysDark && sysDark.addEventListener) {
    sysDark.addEventListener('change', function (e) {
      var saved = null;
      try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
      if (!saved) applyTheme(e.matches ? 'dark' : 'light', false);
    });
  }

  /* ---------- wiring ---------- */
  $('roundsBack').addEventListener('click', renderHome);
  function skipByUser() { Sfx.click(); nextQuestion(); }
  $('timer').addEventListener('click', skipByUser);
  // ระหว่างนับถอยหลัง แตะตรงไหนของหน้าจอก็ข้ามไปข้อถัดไปได้
  document.addEventListener('click', function (e) {
    if (!state.timer || $('screen-quiz').hidden) return;
    if (Date.now() - state.countStart < 400) return;      // กันแตะซ้ำ/ดับเบิลแตะตอนกดตอบ
    if (e.target.closest && e.target.closest('#quitBtn')) return;
    skipByUser();
  });
  // เสียงคลิกปุ่มทั่วไป (ช่องตอบมีเสียงถูก/ผิดอยู่แล้ว, ปุ่มข้ามเล่นเสียงเอง)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.classList.contains('opt') || b.id === 'timer') return;
    Sfx.click();
  }, true);
  $('quitBtn').addEventListener('click', function () {
    if (window.confirm('ออกจากเกม? คะแนนรอบนี้จะหายไป')) renderHome();
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.go === 'home') renderHome();
      else chooseLevel(state.level);      // เล่นอีกครั้ง → เลือกจำนวนรอบใหม่
    });
  });

  // คันจิลอยพื้นหลัง: สุ่มตัวอักษรคันจิตัวแรกจากคำศัพท์ทั้งหมด
  var kanjiPool = [];
  Object.keys(DATA).forEach(function (lv) {
    DATA[lv].forEach(function (w) {
      var c = w.k.charAt(0);
      if (/[一-鿿]/.test(c)) kanjiPool.push(c);
    });
  });
  Fx.floatKanji($('bg'), shuffle(kanjiPool).slice(0, 14), 14);

  renderHome();
})();
