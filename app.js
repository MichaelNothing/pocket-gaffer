{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- data ---------- */
const BODIES = [
  ['ARRI ALEXA 35', [['4.6K 3:2 Open Gate', 27.99, 19.22], ['4.6K 16:9', 27.99, 15.75], ['4K 16:9', 24.88, 14.0]]],
  ['ARRI ALEXA Mini LF', [['4.5K LF Open Gate', 36.7, 25.54], ['4.5K LF 2.39:1', 36.7, 15.31], ['UHD 16:9', 31.68, 17.82]]],
  ['ARRI ALEXA Mini', [['3.4K Open Gate', 28.25, 18.17], ['3.2K 16:9', 26.4, 14.85], ['2.8K / HD 16:9', 23.76, 13.37]]],
  ['RED V-RAPTOR 8K VV', [['8K 17:9', 40.96, 21.6], ['6K S35 17:9', 30.72, 16.2]]],
  ['RED KOMODO 6K', [['6K 17:9', 27.03, 14.26], ['4K 17:9', 18.02, 9.5]]],
  ['Sony FX6 / FX3 / A7S III', [['Full frame 16:9', 35.6, 20.03], ['Super 35 crop 16:9', 23.4, 13.16]]],
  ['Sony FX9', [['6K Full frame 17:9', 35.7, 18.8], ['5K S35 17:9', 25.1, 13.2]]],
  ['Sony FX30', [['Super 35 16:9', 23.3, 13.1]]],
  ['Canon C70 / C300 III', [['Super 35 DCI 4K', 26.2, 13.8]]],
  ['Blackmagic Pocket 6K', [['6K 16:9', 23.1, 12.99], ['6K 2.4:1', 23.1, 9.63]]],
  ['Blackmagic Pocket 4K', [['4K DCI', 18.96, 10.0]]],
  ['Blackmagic full frame 6K', [['6K 3:2 Open Gate', 36, 24], ['6K 17:9', 36, 19]]],
  ['Micro Four Thirds (GH6, drones)', [['4:3 Open Gate', 17.3, 13], ['16:9', 17.3, 9.73]]],
  ['Full frame stills', [['3:2', 36, 24]]],
  ['Super 35 film', [['4-perf', 24.89, 18.66], ['3-perf', 24.89, 13.87]]],
  ['Super 16 film', [['Super 16', 12.52, 7.41]]]
];
const FOCALS = [8, 10, 12, 14, 16, 18, 21, 24, 25, 27, 28, 32, 35, 40, 50, 65, 75, 85, 100, 135, 150, 200, 300];
const SQUEEZE = [1, 1.25, 1.33, 1.5, 1.65, 1.8, 2];
const RATIOS = [['Full sensor', 0], ['2.39:1', 2.39], ['2:1', 2], ['1.85:1', 1.85], ['16:9', 16 / 9], ['4:3', 4 / 3], ['4:5 social', 0.8], ['9:16 vertical', 9 / 16]];
const REFS = [[2700, 'Household tungsten'], [3200, 'Tungsten / LED at 3200K'], [4300, 'LED at 4300K'], [5600, 'Daylight / LED at 5600K'], [6500, 'Overcast sky']];
const TARGETS = [3200, 4300, 5600];
const LOCK = '<svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><rect x="1" y="8" width="14" height="10" rx="2" fill="currentColor"/><path d="M4 8V5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const UNLOCK = '<svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><rect x="1" y="8" width="14" height="10" rx="2" fill="currentColor"/><path d="M4 8V5a4 4 0 0 1 7.5-2" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

/* ---------- state ---------- */
const defaults = {
  mode: 'colour', ev: 7, evSource: '', spot: false,
  c: { refK: 5600, targetK: 5600, manualK: 3200 },
  m: { iso: 800, t: 2.8, angle: 180, fps: 23.976, nd: 0, comp: 0, fastT: 1.4, phoneF: 1.78, locks: { iso: true, t: false, angle: true, nd: false } },
  f: { body: 0, mode: 0, focal: 35, squeeze: 1, ratio: 1, phone: {} },
  camId: ''
};
let S = JSON.parse(JSON.stringify(defaults));
const merge = saved => { if (saved && typeof saved === 'object') S = { ...S, ...saved, c: { ...S.c, ...saved.c }, m: { ...S.m, ...saved.m, locks: { ...S.m.locks, ...(saved.m || {}).locks } }, f: { ...S.f, ...saved.f } }; };
try { merge(JSON.parse(localStorage.getItem('pocketGafferWeb') || 'null')); } catch (e) {}
const save = () => { try { localStorage.setItem('pocketGafferWeb', JSON.stringify(S)); } catch (e) {} };

// Live, not saved
const cam = { stream: null, track: null, caps: {}, label: '', devices: [], wbLock: false, wbLocked: false, expLive: false, state: 'off', error: '' };
let cal = null;          // { gains, refK } valid only while the white balance stays locked
let reading = null;      // { kelvin, tint, y, clip }
let held = false;
let photo = null, photoF35 = 26;
let spotDelta = null;    // stops, centre vs frame
let liveEV = null;       // from browsers that report exposure time and ISO

/* ---------- formatting ---------- */
const fT = t => t < 10 ? 'T' + t.toFixed(1) : 'T' + Math.round(t);
const fFps = f => Math.abs(f - Math.round(f)) < 0.001 ? String(f) : f.toFixed(2);
const fAngle = a => (Math.abs(a - Math.round(a)) < 0.01 ? Math.round(a) : a.toFixed(1)) + '°';
const fShutter = s => s >= 0.5 ? s.toFixed(1) + 's' : '1/' + Math.round(1 / s);
const fND = d => d < 0.05 ? 'No ND' : 'ND ' + d.toFixed(1);
const fK = k => (Math.round(k / 50) * 50).toLocaleString('en-US') + 'K';
const fTint = t => Math.abs(t) < 0.05 ? '0.0' : (t > 0 ? 'G ' : 'M ') + Math.abs(t).toFixed(1);
const signed = v => { const t = Math.round(v * 10) / 10; return t === 0 ? '0' : (t > 0 ? '+' : '−') + Math.abs(t).toFixed(1); };

/* ---------- camera ---------- */
const vid = $('vid');
function phoneMM() {
  const saved = S.f.phone[cam.label];
  if (saved) return saved;
  if (/ultra/i.test(cam.label)) return 13;
  if (/tele/i.test(cam.label)) return 120;
  return 24;
}
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { cam.state = 'unavailable'; cam.error = 'This browser has no camera access for web pages.'; return render(); }
  stopCamera(true);
  cam.state = 'starting'; render();
  const video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  if (S.camId) video.deviceId = { exact: S.camId }; else video.facingMode = { ideal: 'environment' };
  try {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
    catch (e) {
      if (e.name === 'OverconstrainedError' || (e.name === 'NotFoundError' && S.camId)) { S.camId = ''; delete video.deviceId; video.facingMode = { ideal: 'environment' }; stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
      else throw e;
    }
    cam.stream = stream; cam.track = stream.getVideoTracks()[0];
    cam.label = cam.track.label || 'Camera';
    cam.caps = cam.track.getCapabilities ? cam.track.getCapabilities() : {};
    const wb = cam.caps.whiteBalanceMode || [];
    cam.wbLock = Array.isArray(wb) && wb.includes('manual');
    cam.wbLocked = false; cal = null; reading = null; held = false;
    const set = cam.track.getSettings ? cam.track.getSettings() : {};
    cam.expLive = typeof set.exposureTime === 'number' && typeof set.iso === 'number';
    vid.srcObject = stream;
    await vid.play().catch(() => {});
    try {
      cam.devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.label && !/front|facetime|user/i.test(d.label));
    } catch (e) { cam.devices = []; }
    cam.state = 'on'; cam.error = '';
    photo = null;
    cam.track.addEventListener('ended', () => { stopCamera(); });
  } catch (e) {
    cam.state = 'unavailable';
    cam.error = e.name === 'NotAllowedError'
      ? 'The camera is blocked for this page. Inside the Claude app it can’t run, so open the link in Safari. In Safari, tap Allow, or tap aA in the address bar, then Website Settings, then Camera.'
      : e.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera didn’t start (' + esc(e.name || 'error') + ').';
  }
  render();
}
function stopCamera(quiet) {
  if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
  cam.stream = null; cam.track = null; cam.wbLocked = false; cal = null; reading = null; liveEV = null;
  vid.srcObject = null;
  if (cam.state === 'on' || cam.state === 'starting') cam.state = 'off';
  if (!quiet) render();
}
async function setWB(mode) {
  if (!cam.track) return false;
  try { await cam.track.applyConstraints({ whiteBalanceMode: mode }); }
  catch (e) {
    try { await cam.track.applyConstraints({ advanced: [{ whiteBalanceMode: mode }] }); } catch (e2) { return false; }
  }
  return true;
}

/* ---------- sampling ---------- */
const smp = document.createElement('canvas');
const sg = smp.getContext('2d', { willReadFrequently: true });
function sourceSize() {
  if (cam.state === 'on' && vid.videoWidth) return [vid.videoWidth, vid.videoHeight];
  if (photo) return [photo.naturalWidth, photo.naturalHeight];
  return null;
}
// Mean linear RGB of the centre circle and of the whole frame
function sample(src) {
  const sz = sourceSize(); if (!sz) return null;
  const w = 120, h = Math.max(1, Math.round(120 * sz[1] / sz[0]));
  smp.width = w; smp.height = h;
  sg.drawImage(src, 0, 0, w, h);
  let d;
  try { d = sg.getImageData(0, 0, w, h).data; } catch (e) { return null; }
  const r = Math.min(w, h) * 0.09, cx = w / 2, cy = h / 2;
  const c = [0, 0, 0], a = [0, 0, 0]; let nc = 0, na = 0, clip = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const lr = Colour.lin(d[i]), lg = Colour.lin(d[i + 1]), lb = Colour.lin(d[i + 2]);
    a[0] += lr; a[1] += lg; a[2] += lb; na++;
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
      c[0] += lr; c[1] += lg; c[2] += lb; nc++;
      if (d[i] > 250 || d[i + 1] > 250 || d[i + 2] > 250) clip = true;
    }
  }
  const centre = c.map(v => v / Math.max(nc, 1)), all = a.map(v => v / na);
  const Y = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return { centre, all, yc: Y(centre), ya: Y(all), clip };
}
let lastSample = 0;
function tick(now) {
  if (cam.state === 'on') {
    draw();
    if (now - lastSample > 220) {
      lastSample = now;
      const s = sample(vid);
      if (s) {
        spotDelta = s.ya > 1e-4 && s.yc > 1e-4 ? Math.log2(s.yc / s.ya) : null;
        if (cal && !held) {
          const r = Colour.read(s.centre, cal.gains);
          if (r) {
            const t = r.duv * 1000;
            reading = reading && Math.abs(reading.kelvin - r.kelvin) < 1500
              ? { kelvin: 1e6 / (0.7 * 1e6 / reading.kelvin + 0.3 * 1e6 / r.kelvin), tint: 0.7 * reading.tint + 0.3 * t, y: s.yc, clip: s.clip }
              : { kelvin: r.kelvin, tint: t, y: s.yc, clip: s.clip };
          }
        }
        if (cam.expLive) {
          const st = cam.track.getSettings();
          // exposureTime is in 100 µs units in the Image Capture spec
          if (st.exposureTime > 0 && st.iso > 0) liveEV = Math.log2(S.m.phoneF ** 2 / (st.exposureTime / 1e4)) - Math.log2(st.iso / 100) + (st.exposureCompensation || 0);
        }
        renderLive();
      }
    }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* ---------- EXIF (JPEG) ---------- */
function readExif(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  let o = 2;
  while (o < v.byteLength - 4) {
    const marker = v.getUint16(o), len = v.getUint16(o + 2);
    if (marker === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = v.getUint16(t) === 0x4949;
      const u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le), s32 = p => v.getInt32(p, le);
      const out = {};
      const readIFD = start => {
        const n = u16(start);
        for (let i = 0; i < n; i++) {
          const e = start + 2 + i * 12, tag = u16(e), type = u16(e + 2), val = e + 8;
          const rat = () => { const p = t + u32(val); return u32(p) / u32(p + 4); };
          const srat = () => { const p = t + u32(val); return s32(p) / s32(p + 4); };
          const num = () => type === 3 ? u16(val) : u32(val);
          if (tag === 0x8769) out.exif = t + u32(val);
          if (tag === 0x829A) out.time = rat();
          if (tag === 0x829D) out.fnum = rat();
          if (tag === 0x8827) out.iso = num();
          if (tag === 0x9204) out.bias = srat();
          if (tag === 0xA405) out.f35 = num();
        }
      };
      readIFD(t + u32(t + 4));
      if (out.exif) readIFD(out.exif);
      return out;
    }
    if ((marker & 0xFF00) !== 0xFF00) break;
    o += 2 + len;
  }
  return null;
}
let resumeAfterPhoto = false;
$('photoLbl').addEventListener('click', () => { resumeAfterPhoto = cam.state === 'on'; if (resumeAfterPhoto) stopCamera(); });
$('photo').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) { if (resumeAfterPhoto) startCamera(); return; }
  let ex = null;
  try { ex = readExif(await file.arrayBuffer()); } catch (e) { ex = null; }
  const img = new Image();
  img.onload = () => {
    photo = img;
    photoF35 = ex && ex.f35 ? ex.f35 : 26;
    if (ex && ex.time && ex.fnum && ex.iso) {
      S.ev = Math.log2(ex.fnum * ex.fnum / ex.time) - Math.log2(ex.iso / 100) + (ex.bias || 0);
      S.evSource = `Read from your photo: f/${ex.fnum.toFixed(2)}, ${fShutter(ex.time)}, ISO ${ex.iso}`;
    } else {
      S.evSource = 'That photo had no exposure settings saved in it, so the scene is set by hand.';
    }
    const s = sample(photo);
    spotDelta = s && s.ya > 1e-4 && s.yc > 1e-4 ? Math.log2(s.yc / s.ya) : null;
    save(); render();
  };
  img.src = URL.createObjectURL(file);
});

/* ---------- frame maths ---------- */
function frameInfo() {
  const b = BODIES[S.f.body] || BODIES[0];
  const m = b[1][Math.min(S.f.mode, b[1].length - 1)];
  const w = m[1] * S.f.squeeze, h = m[2];
  return { b, m, w, h, aspect: w / h, tw: w / (2 * S.f.focal), th: h / (2 * S.f.focal), ff: S.f.focal * 36 / w };
}
// tan of the half angle across the source's width and height
function sourceTan(W, H) {
  const long = Math.max(W, H), short = Math.min(W, H);
  let tl;
  if (cam.state === 'on') tl = 17.306 / phoneMM();           // 4:3 sensor, video keeps its full width
  else { const a = long / short; tl = 21.633 / photoF35 * a / Math.hypot(a, 1); }
  const ts = tl * short / long;
  return W >= H ? [tl, ts] : [ts, tl];
}

/* ---------- drawing ---------- */
const cv = $('cv');
let frameState = { overflow: false, z: 1, portrait: false };
function draw() {
  const src = cam.state === 'on' ? vid : photo;
  const sz = sourceSize();
  if (!src || !sz) return;
  const [sw, sh] = sz;
  const a = sw / sh;
  const box = $('vf').clientWidth || 360;
  const wide = window.innerWidth > window.innerHeight && window.innerHeight < 600;
  const maxH = Math.max(220, window.innerHeight * (wide ? 0.82 : 0.58));
  const cssW = Math.min(box, maxH * a), cssH = cssW / a;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px'; }
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2;

  if (S.mode === 'frame') {
    const fi = frameInfo();
    const [tx, ty] = sourceTan(sw, sh);
    let z = 0.92 * Math.min(tx / fi.tw, ty / fi.th);
    const overflow = z < 1;
    if (overflow) z = 1;
    const dw = W * z, dh = H * z;
    g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const px = (W / 2) * z / tx;
    const sw2 = fi.tw * px * 2, sh2 = fi.th * px * 2;
    const r = RATIOS[S.f.ratio][1] || fi.aspect;
    const fw = r >= fi.aspect ? sw2 : sh2 * r, fh = r >= fi.aspect ? sw2 / r : sh2;
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath(); g.rect(0, 0, W, H); g.rect(cx - fw / 2, cy - fh / 2, fw, fh); g.fill('evenodd');
    if (RATIOS[S.f.ratio][1]) { g.save(); g.setLineDash([4 * dpr, 4 * dpr]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = dpr; g.strokeRect(cx - sw2 / 2, cy - sh2 / 2, sw2, sh2); g.restore(); }
    g.strokeStyle = '#ff6a30'; g.lineWidth = 2 * dpr;
    g.strokeRect(cx - fw / 2, cy - fh / 2, fw, fh);
    g.lineWidth = dpr; g.beginPath(); g.moveTo(cx - 10 * dpr, cy); g.lineTo(cx + 10 * dpr, cy); g.moveTo(cx, cy - 10 * dpr); g.lineTo(cx, cy + 10 * dpr); g.stroke();
    const was = frameState.overflow;
    frameState = { overflow, z, portrait: H > W };
    if (was !== overflow) renderLive();
    return;
  }
  g.drawImage(src, 0, 0, W, H);
  const r = Math.min(W, H) * 0.09;
  g.strokeStyle = cal && S.mode === 'colour' ? '#6bdb8f' : '#ff6a30'; g.lineWidth = 2 * dpr;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(cx, cy, 2 * dpr, 0, Math.PI * 2); g.fill();
}

/* ---------- colour panel ---------- */
function colourLive() {
  const target = S.c.targetK;
  if (cam.state !== 'on') {
    const k = S.c.manualK, gel = Colour.gelFor(k, target);
    return `
      <p class="note">${cam.state === 'unavailable' ? esc(cam.error) : 'Start the camera to read a light from a grey card.'}</p>
      <div class="step"><b>Gel helper</b>
        <div class="row" style="align-items:baseline"><div class="big" style="font-size:44px;flex:1">${fK(k)}</div></div>
        <p class="note">${gel ? `To bring ${fK(k)} to ${fK(target)}, add <b style="color:var(--ink)">${gel.name}</b> on the light.` : `${fK(k)} already matches ${fK(target)}.`}</p>
      </div>`;
  }
  if (!cam.wbLock) {
    return `<p class="warn">This browser can’t hold the camera’s white balance still, so it can’t read Kelvin.</p>
      <p class="note">On iPhone, open this page in Safari on iOS 17.4 or later. Frame and Meter still work here.</p>`;
  }
  if (!cal) {
    return `
      <div class="step">
        <b>Set a reference first</b>
        <p class="note">The phone keeps changing its own white balance, so I lock it under a light you know. Put a grey card or white paper in the centre circle, lit only by that light, then tap Set reference.</p>
        <label class="note" for="refK">The light on the card now</label>
        <select id="refK">${REFS.map(r => `<option value="${r[0]}" ${r[0] === S.c.refK ? 'selected' : ''}>${fK(r[0])}  ${r[1]}</option>`).join('')}</select>
        <button class="btn primary" type="button" data-act="ref">Set reference</button>
      </div>`;
  }
  if (!reading) return '<p class="note">Reading…</p>';
  const mired = k => 1e6 / k;
  const pos = (mired(2000) - mired(Math.min(Math.max(reading.kelvin, 2000), 10000))) / (mired(2000) - mired(10000)) * 100;
  const gel = Colour.gelFor(reading.kelvin, target), tg = Colour.tintGel(reading.tint);
  const dark = reading.y < 0.03;
  return `
    <div class="row" style="align-items:baseline"><div class="big" style="flex:1">${fK(reading.kelvin)}</div>
      <div style="text-align:right"><div class="note">Tint</div><div style="font:600 24px Archivo;font-variant-numeric:tabular-nums">${fTint(reading.tint)}</div></div></div>
    <div class="scale"><i style="left:${pos}%"></i></div>
    <div class="ticks"><span>2000</span><span>3200</span><span>4300</span><span>5600</span><span>10000</span></div>
    ${reading.clip ? '<p class="warn">The card is too bright and clipping. Move back or angle it.</p>' : dark ? '<p class="warn">The card is too dark to read well.</p>' : ''}
    <p class="note">${held ? 'Held. ' : ''}Set your camera to <b style="color:var(--ink)">${fK(reading.kelvin)}</b>, tint ${fTint(reading.tint)}. ${gel ? `To match ${fK(target)}, add ${gel.name}` : `Matches ${fK(target)}`}${tg ? ` and ${tg}.` : '.'}</p>`;
}
function colourControls() {
  const tgt = `<label class="note">Match to<select id="targetK">${TARGETS.map(k => `<option value="${k}" ${k === S.c.targetK ? 'selected' : ''}>${fK(k)}</option>`).join('')}</select></label>`;
  if (cam.state !== 'on') return `<label class="note" for="manK">A light’s Kelvin</label><input id="manK" type="range" min="2000" max="10000" step="50" value="${S.c.manualK}"><div class="grid2">${tgt}</div>`;
  if (!cal) return '';
  return `<div class="bar"><button class="btn" type="button" data-act="hold">${held ? 'Release' : 'Hold reading'}</button><button class="btn" type="button" data-act="unref">New reference</button></div>
    <div class="grid2">${tgt}<div class="note" style="align-self:end">Reference: ${fK(cal.refK)}</div></div>
    <p class="note"><span class="est">Estimate</span> Good for comparing lights and choosing gels, often within a couple of hundred Kelvin. A real colour meter is more exact.</p>`;
}

/* ---------- meter panel ---------- */
function sceneEV() {
  const base = liveEV != null ? liveEV : S.ev;
  return S.spot && spotDelta != null ? base + spotDelta : base;
}
function meterLive() {
  const m = S.m;
  const ev = sceneEV();
  const res = Gaffer.solve(ev - m.comp, { iso: m.iso, t: m.t, angle: m.angle, fps: m.fps, nd: m.nd }, m.locks, m.fastT, 22);
  const s = res.settings, o = res.residual;
  const ok = Math.abs(o) < 1 / 6;
  const msg = ok ? '<p class="good">Correct exposure</p>'
    : `<p class="warn">${Math.abs(o).toFixed(1)} stops ${o > 0 ? 'over. Not enough ND or stop range' : 'under. Not enough light for these limits'}</p>`;
  const pos = (Math.min(Math.max(o, -3), 3) + 3) / 6 * 100;
  const row = (key, lab, val, auto) => `
    <div class="row">
      ${key === 'fps' ? '<span style="width:40px;flex:none"></span>' : `<button type="button" class="icon lock ${m.locks[key] ? '' : 'open'}" data-lock="${key}" aria-label="${m.locks[key] ? 'Unlock' : 'Lock'} ${lab}">${m.locks[key] ? LOCK : UNLOCK}</button>`}
      <span class="lab">${lab}</span>
      <span class="val ${auto ? 'auto' : ''}">${val}${auto ? '<small>solved</small>' : ''}</span>
      <button type="button" class="icon" data-step="${key}" data-by="-1" aria-label="Lower ${lab}">−</button>
      <button type="button" class="icon" data-step="${key}" data-by="1" aria-label="Raise ${lab}">+</button>
    </div>`;
  const src = liveEV != null ? 'Live from the camera’s own exposure.' : S.evSource || 'Set by hand. Take a photo to read it from the scene.';
  const spotLine = S.spot ? (spotDelta != null ? `Centre is ${signed(spotDelta)} stops against the whole frame. <span class="est">Estimate</span>` : 'Spot needs the camera or a photo.') : '';
  return `
    <div><div class="note">Scene ${liveEV != null || /photo:/.test(S.evSource) ? '<span class="real">Measured</span>' : ''}</div><div class="big" style="font-size:40px">EV ${ev.toFixed(1)}</div>
      <p class="note">${esc(src)}</p>${spotLine ? `<p class="note">${spotLine}</p>` : ''}</div>
    <div class="needle">${[-3, -2, -1, 0, 1, 2, 3].map(i => `<span style="left:${(i + 3) / 6 * 100}%;${i === 0 ? 'height:16px;background:var(--ink)' : ''}"></span>`).join('')}<b style="left:${pos}%;${ok ? 'background:var(--good)' : ''}"></b></div>
    <div class="ticks"><span>−3</span><span>0</span><span>+3</span></div>
    ${msg}
    <div>
      ${row('iso', 'ISO', s.iso, !m.locks.iso)}
      ${row('t', 'T-stop', fT(s.t), !m.locks.t)}
      ${row('angle', 'Shutter', fAngle(s.angle) + '  ' + fShutter(s.angle / 360 / s.fps), !m.locks.angle)}
      ${row('nd', 'ND', fND(s.nd), !m.locks.nd)}
      ${row('fps', 'FPS', fFps(m.fps), false)}
    </div>`;
}
function meterControls() {
  const m = S.m;
  return `
    <div class="seg" role="group" aria-label="Metering"><button type="button" data-spot="0" aria-pressed="${!S.spot}">Average</button><button type="button" data-spot="1" aria-pressed="${S.spot}">Centre spot</button></div>
    ${liveEV == null ? `<label class="note" for="evSlide">Scene brightness by hand (EV at ISO 100)</label>
    <input id="evSlide" type="range" min="-2" max="20" step="0.1" value="${S.ev}">` : ''}
    <div class="grid2">
      <label class="note">Exposure comp
        <select id="comp">${[-2, -1.67, -1.33, -1, -0.67, -0.33, 0, 0.33, 0.67, 1, 1.33, 1.67, 2].map(c => `<option value="${c}" ${Math.abs(c - m.comp) < 0.01 ? 'selected' : ''}>${signed(c)}</option>`).join('')}</select></label>
      <label class="note">Fastest lens
        <select id="fastT">${Gaffer.T.filter(t => t <= 4).map(t => `<option value="${t}" ${t === m.fastT ? 'selected' : ''}>${fT(t)}</option>`).join('')}</select></label>
    </div>
    <p class="note">Tap “Take a photo” to read the scene. The phone saves its exposure in the photo, and the meter works from that.</p>`;
}

/* ---------- frame panel ---------- */
function frameLive() {
  const fi = frameInfo();
  const deg = t => (2 * Math.atan(t) * 180 / Math.PI).toFixed(1);
  const src = cam.state === 'on' || photo;
  return `
    <div class="row"><div class="big" style="flex:1;font-size:44px">${S.f.focal} mm${S.f.squeeze > 1 ? ` <span style="font-size:16px;color:var(--accent)">${S.f.squeeze}x ana</span>` : ''}</div>
      <button type="button" class="icon" data-focal="-1" aria-label="Shorter lens">−</button><button type="button" class="icon" data-focal="1" aria-label="Longer lens">+</button></div>
    <p class="note">${deg(fi.tw)}° wide, ${deg(fi.th)}° tall. Like ${Math.round(fi.ff)} mm on full frame.</p>
    ${!src ? '<p class="note">Start the camera, or take a photo, to see the frame.</p>' : ''}
    ${src && frameState.overflow && frameState.portrait && fi.aspect > 1 ? '<p class="warn">Turn the phone sideways to see the whole frame.</p>' : ''}
    ${src && frameState.overflow && !(frameState.portrait && fi.aspect > 1) ? `<p class="warn">This lens sees wider than ${cam.state === 'on' ? 'this phone camera' : 'the photo'}, so the frame runs off the edge.${cam.state === 'on' && cam.devices.length > 1 ? ' Try the ultra wide camera.' : ''}</p>` : ''}
    ${src && frameState.portrait && fi.aspect > 1 && !frameState.overflow ? '<p class="note">Turn the phone sideways for a bigger frame.</p>' : ''}`;
}
function frameControls() {
  const fi = frameInfo();
  const opt = (arr, sel, label) => arr.map((x, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
  return `
    <div class="grid2">
      <select id="fBody" aria-label="Camera body">${opt(BODIES, S.f.body, b => b[0])}</select>
      <select id="fMode" aria-label="Sensor mode">${opt(fi.b[1], Math.min(S.f.mode, fi.b[1].length - 1), m => m[0])}</select>
      <select id="fRatio" aria-label="Frame lines">${opt(RATIOS, S.f.ratio, r => r[0])}</select>
      <select id="fSq" aria-label="Anamorphic squeeze">${opt(SQUEEZE, SQUEEZE.indexOf(S.f.squeeze), s => s === 1 ? 'Spherical' : s + 'x anamorphic')}</select>
      <label class="note">Lens (mm)<input id="fFocal" type="number" inputmode="decimal" min="4" max="1200" step="1" value="${S.f.focal}"></label>
      <label class="note">Common lenses<select id="fPick"><option value="">Pick…</option>${FOCALS.map(f => `<option value="${f}">${f} mm</option>`).join('')}</select></label>
    </div>
    ${cam.state === 'on' ? `<details><summary>Phone lens: ${phoneMM()} mm equivalent</summary>
      <p class="note" style="margin-top:8px">If the frame looks slightly off against a real camera, set the phone camera’s 35 mm equivalent here. iPhone main camera is about 24, ultra wide about 13.</p>
      <input id="phoneMM" type="number" inputmode="decimal" min="8" max="300" step="0.5" value="${phoneMM()}" aria-label="Phone lens equivalent"></details>` : ''}`;
}

/* ---------- render ---------- */
function render() {
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === S.mode)));
  const on = cam.state === 'on';
  const pill = $('camPill');
  pill.textContent = on ? (cam.wbLocked ? 'Live · WB locked' : 'Live') : cam.state === 'starting' ? 'Starting…' : photo ? 'Photo' : 'Camera off';
  pill.className = 'pill' + (on ? ' on' : '');
  const showCanvas = on || !!photo;
  $('ph').hidden = showCanvas; cv.hidden = !showCanvas;
  $('phText').textContent = cam.state === 'unavailable' ? cam.error : 'Start the back camera to read colour, meter the scene and preview your frame.';
  $('startBtn').textContent = cam.state === 'unavailable' ? 'Try again' : cam.state === 'starting' ? 'Starting…' : 'Start camera';
  const cb = $('camBtn');
  cb.hidden = !(on || photo);
  cb.textContent = on ? 'Stop camera' : 'Live camera';
  const sel = $('camSel');
  sel.hidden = !(on && cam.devices.length > 1);
  if (!sel.hidden) sel.innerHTML = cam.devices.map(d => `<option value="${esc(d.deviceId)}" ${d.label === cam.label ? 'selected' : ''}>${esc(d.label)}</option>`).join('');
  const tag = $('vfTag');
  tag.hidden = !showCanvas;
  tag.textContent = on ? (S.mode === 'colour' ? (cal ? 'Card in the circle' : 'Grey card in the circle') : S.mode === 'meter' ? 'Live' : cam.label) : 'Your photo';
  const controls = S.mode === 'colour' ? colourControls() : S.mode === 'meter' ? meterControls() : frameControls();
  $('panel').innerHTML = '<div id="live" style="display:grid;gap:12px"></div>' + controls;
  renderLive();
  draw();
}
let lastLive = '';
function renderLive() {
  const el = $('live'); if (!el) return;
  const html = S.mode === 'colour' ? colourLive() : S.mode === 'meter' ? meterLive() : frameLive();
  if (html !== lastLive) { el.innerHTML = html; lastLive = html; }
  const rd = $('vfRead');
  const show = cam.state === 'on' && S.mode === 'colour' && cal && reading;
  rd.hidden = !show;
  if (show) rd.textContent = fK(reading.kelvin) + '  ' + fTint(reading.tint);
}

/* ---------- events ---------- */
$('startBtn').addEventListener('click', startCamera);
$('camBtn').addEventListener('click', () => cam.state === 'on' ? stopCamera() : startCamera());
$('camSel').addEventListener('change', e => { S.camId = e.target.value; save(); startCamera(); });
$('modes').addEventListener('click', e => { const m = e.target.dataset.m; if (m) { S.mode = m; save(); lastLive = ''; render(); } });
const panel = $('panel');
panel.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'evSlide') { S.ev = +t.value; S.evSource = ''; }
  if (t.id === 'manK') S.c.manualK = +t.value;
  if (t.id === 'fFocal' && +t.value >= 4 && +t.value <= 1200) { S.f.focal = Math.round(+t.value * 10) / 10; }
  if (t.id === 'phoneMM' && +t.value >= 8 && +t.value <= 300) { S.f.phone[cam.label] = +t.value; }
  save(); renderLive(); if (!cam.stream) draw();
});
panel.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'comp') S.m.comp = +t.value;
  if (t.id === 'fastT') S.m.fastT = +t.value;
  if (t.id === 'refK') S.c.refK = +t.value;
  if (t.id === 'targetK') S.c.targetK = +t.value;
  if (t.id === 'fBody') { S.f.body = +t.value; S.f.mode = 0; }
  if (t.id === 'fMode') S.f.mode = +t.value;
  if (t.id === 'fRatio') S.f.ratio = +t.value;
  if (t.id === 'fSq') S.f.squeeze = SQUEEZE[+t.value];
  if (t.id === 'fPick' && t.value) S.f.focal = +t.value;
  if (t.tagName === 'SELECT') { save(); render(); }
  if (t.id === 'phoneMM') render();
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const m = S.m;
  if (b.dataset.act === 'ref') {
    b.disabled = true; b.textContent = 'Locking…';
    // Let auto white balance settle on the card, then lock it and measure the card
    const ok = await setWB('manual');
    if (!ok) { cam.wbLock = false; render(); return; }
    cam.wbLocked = true;
    await new Promise(r => setTimeout(r, 700));
    const acc = [0, 0, 0]; let n = 0;
    for (let i = 0; i < 6; i++) { const s = sample(vid); if (s) { s.centre.forEach((v, j) => acc[j] += v); n++; } await new Promise(r => setTimeout(r, 80)); }
    if (n) cal = { gains: Colour.calibrate(acc.map(v => v / n), S.c.refK), refK: S.c.refK };
    reading = null; held = false; render(); return;
  }
  if (b.dataset.act === 'unref') { await setWB('continuous'); cam.wbLocked = false; cal = null; reading = null; held = false; render(); return; }
  if (b.dataset.act === 'hold') { held = !held; render(); return; }
  if (b.dataset.spot) { S.spot = b.dataset.spot === '1'; }
  if (b.dataset.lock) { m.locks[b.dataset.lock] = !m.locks[b.dataset.lock]; }
  if (b.dataset.step) {
    const k = b.dataset.step, by = +b.dataset.by;
    const solved = Gaffer.solve(sceneEV() - m.comp, { iso: m.iso, t: m.t, angle: m.angle, fps: m.fps, nd: m.nd }, m.locks, m.fastT, 22).settings;
    const lists = { iso: Gaffer.ISO, t: Gaffer.T, angle: Gaffer.ANGLE, nd: Gaffer.ND, fps: Gaffer.FPS };
    m[k] = Gaffer.step(lists[k], k === 'fps' ? m.fps : solved[k], by);
    if (k !== 'fps') m.locks[k] = true;   // setting a value by hand locks it
  }
  if (b.dataset.focal) { S.f.focal = Gaffer.step(FOCALS, S.f.focal, +b.dataset.focal); }
  save(); render();
});
window.addEventListener('pagehide', () => stopCamera(true));
new ResizeObserver(() => draw()).observe($('vf'));

const hot = window.claude?.hot;
hot?.snapshot(() => S);
const boot = data => { if (data && data.mode) merge(data); render(); };
hot?.ready ? hot.ready(boot) : boot(hot?.data);
}
