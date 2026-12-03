/* ===========================================================================
   sfx.js — เสียงเอฟเฟกต์ทั้งหมดสร้างสดด้วย Web Audio
   (ไม่มีไฟล์เสียง ไม่มีลิขสิทธิ์ ไม่ใช่เสียง AI)

   Sfx.warm()        ปลุกระบบเสียง (เรียกตอนผู้ใช้กดอะไรสักอย่าง เบราว์เซอร์ถึงจะยอม)
   Sfx.answer(bool)  เสียงตอบถูก (true) / ผิด (false)
   Sfx.click()       เสียงคลิกสั้น ๆ
   =========================================================================== */
(function (global) {
  'use strict';

  /* ---------- เสียงถูก/ผิด: สร้างสดด้วย Web Audio (ไม่มีไฟล์เสียง ไม่มีลิขสิทธิ์ ไม่ใช่เสียง AI) ---------- */
  var audioCtx = null;
  function getAudioCtx() {
    try {
      if (!audioCtx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function tone(ctx, type, f0, f1, start, dur, vol, lowpass) {
    var osc = ctx.createOscillator(), gain = ctx.createGain(), node = osc;
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    if (f1) osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    if (lowpass) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = lowpass;
      node.connect(lp); node = lp;
    }
    node.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }
  function playSfx(right) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var t = ctx.currentTime + 0.02;
    if (right) {                           // ติ๊ง-ติ๊ง-ติ๊ง-ติ๊ง ไล่ขึ้น (C-E-G-C)
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        tone(ctx, 'triangle', f, 0, t + i * 0.085, i === 3 ? 0.45 : 0.28, 0.22);
      });
    } else {                               // บึ้ด-บึ้ด ต่ำไล่ลง
      tone(ctx, 'square', 196.0, 150.0, t, 0.26, 0.12, 1000);
      tone(ctx, 'square', 155.56, 98.0, t + 0.2, 0.4, 0.12, 1000);
    }
  }
  function playClick() {                   // เสียงคลิกสั้น ๆ "ติ๊ก"
    var ctx = getAudioCtx();
    if (!ctx) return;
    var go = function () { tone(ctx, 'sine', 1100, 520, ctx.currentTime + 0.005, 0.07, 0.16); };
    if (ctx.state === 'running') go();
    else if (ctx.resume) ctx.resume().then(go, function () {});
  }

  global.Sfx = { warm: getAudioCtx, answer: playSfx, click: playClick };
})(window);
