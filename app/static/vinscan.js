/* Read a VIN from a photo, on the phone itself.
 *
 *  1. If the photo has a barcode (many door-pillar stickers do), read that: instant, no download.
 *  2. Otherwise read the printed text with Tesseract (loaded from /static/ocr/v5 the first
 *     time someone scans, about 7 MB, then kept by the phone).
 *  3. Pick the 17-character run that looks most like a real VIN, using the VIN check digit
 *     to choose between candidates and to fix one misread character (5/S, 8/B, 0/D…).
 *     Japanese chassis numbers (NZE121-1234567) are found too.
 *
 *  window.SAZVinScan.scan(file, onProgress) -> Promise<{ value, kind, via, checked, fixed, text }>
 *  value is null when nothing was found.
 */
(function (root) {
  'use strict';

  var OCR = '/static/ocr/v5';
  var TRANSLIT = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
    S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  var WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  // Characters a camera mixes up. I, O and Q are never used in a VIN.
  var LOOKALIKE = { '0': 'D', D: '0', '5': 'S', S: '5', '8': 'B', B: '8', '2': 'Z', Z: '2', '6': 'G', G: '6',
    '1': 'L', L: '1', '7': 'T', T: '7', '4': 'A', A: '4' };
  var YEAR = 'ABCDEFGHJKLMNPRSTVWXY123456789';

  function value(c) { return /\d/.test(c) ? Number(c) : TRANSLIT[c]; }
  function checkDigit(vin) {
    var t = 0;
    for (var i = 0; i < 17; i++) { var v = value(vin[i]); if (v === undefined) return null; t += v * WEIGHTS[i]; }
    var r = t % 11;
    return r === 10 ? 'X' : String(r);
  }
  function checkOk(vin) { return checkDigit(vin) === vin[8]; }

  // Words from the rest of a door sticker that must never end up inside a VIN.
  var STICKER_WORDS = /KG|LB|GVWR|GAWR|PSI|KPA|MFD|FRT|DATE|TYPE|PASS/;

  function score(vin, exact, single, labelled) {
    var s = 0;
    if (single) s += 3;              // printed as one word
    if (labelled) s += 5;            // on the line that says "VIN"
    if (STICKER_WORDS.test(vin)) s -= 8;
    s -= 2 * (vin.slice(11).match(/[A-Z]/g) || []).length;  // serial numbers are digits
    if (checkOk(vin)) s += 6;
    if (exact) s += 2;
    if (YEAR.indexOf(vin[9]) >= 0) s += 1;
    if (/^[1-5JKLMNRSTUVWXYZ9]/.test(vin)) s += 1;   // real world-manufacturer prefixes
    if (/\d{4}$/.test(vin)) s += 2;                   // serial numbers end in digits
    if (/^\d+$/.test(vin) || /^[A-Z]+$/.test(vin)) s -= 6;
    return s;
  }

  // One character swapped for its look-alike that makes the check digit add up.
  // Only used when exactly one swap works, so we never guess between two answers.
  function repair(vin) {
    var found = [];
    for (var i = 0; i < 17; i++) {
      var alt = LOOKALIKE[vin[i]];
      if (!alt) continue;
      var v = vin.slice(0, i) + alt + vin.slice(i + 1);
      if (checkOk(v)) found.push(v);
    }
    return found.length === 1 ? found[0] : null;
  }

  function extract(text) {
    var up = String(text || '').toUpperCase().replace(/[IÌÍ|!]/g, '1').replace(/[OQØ]/g, '0');
    var cands = {};
    var labelled = false;
    function add(v, exact, single) {
      var s = score(v, exact, single, labelled);
      var c = cands[v];
      if (c) { c.hits++; if (s > c.base) { c.base = s; c.exact = exact; c.single = single; } c.score = c.base + Math.min(3, c.hits - 1); return; }
      cands[v] = { vin: v, score: s, base: s, hits: 1, exact: exact, single: single };
    }
    // Stickers print VINs whole, between asterisks, or in groups ("1HG CM826 33A004352").
    // Join neighbouring words on the same line only when together they make exactly 17.
    up.split(/\n+/).forEach(function (line) {
      labelled = /\bV[1I]N\b|CHASS[1I]S|FRAME/.test(line);
      var words = line.split(/[\s*.:_'"`,;]+/).map(function (w) { return w.replace(/-/g, ''); }).filter(Boolean);
      for (var a = 0; a < words.length; a++) {
        var joined = '';
        for (var b = a; b < words.length && joined.length < 17; b++) {
          joined += words[b];
          if (!/^[A-HJ-NPR-Z0-9]+$/.test(joined)) break;
          // Words joined together must pass the check digit, or we'd invent VINs out of sentences.
          if (joined.length === 17 && (b === a || checkOk(joined))) add(joined, true, b === a);
        }
        // A word longer than 17: the VIN with stray marks stuck to it.
        var w = words[a];
        if (w.length > 17 && w.length <= 21) {
          (w.match(/[A-HJ-NPR-Z0-9]{17,}/g) || []).forEach(function (run) {
            for (var i = 0; i + 17 <= run.length; i++) add(run.substr(i, 17), false, true);
          });
        }
      }
    });
    var list = Object.keys(cands).map(function (k) { return cands[k]; }).sort(function (a, b) { return b.score - a.score; });
    var best = list[0];
    if (best && !checkOk(best.vin)) {
      // Try fixing one misread character in the top few candidates.
      for (var j = 0; j < Math.min(list.length, 4); j++) {
        // Only North American VINs (starting 1-5) must pass the check digit; others may not,
        // so a failed check there is not a sign of a misread.
        if (!/^[1-5]/.test(list[j].vin) || !list[j].single || !list[j].exact || list[j].score < 1) continue;
        var fixed = repair(list[j].vin);
        if (fixed) return { value: fixed, kind: 'vin', checked: true, fixed: true };
      }
    }
    if (best && best.score >= 3 && (checkOk(best.vin) || /\d{4}$/.test(best.vin))) return { value: best.vin, kind: 'vin', checked: checkOk(best.vin), fixed: false };

    // Japanese-market chassis (frame) number, e.g. NZE121-3012345
    var m = up.match(/\b([A-Z]{2,5}\d{1,3}[A-Z]?)(?:\s*[-–—]\s*|\s+)(\d{6,7})\b/);
    if (m && /\d/.test(m[1])) return { value: m[1] + '-' + m[2], kind: 'chassis', checked: false, fixed: false };
    return { value: null, kind: null, checked: false, fixed: false };
  }

  // ---- image handling ----
  function loadImage(file) {
    if (root.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); });
    }
    return new Promise(function (ok, bad) {
      var img = new Image(); img.onload = function () { ok(img); }; img.onerror = bad;
      img.src = URL.createObjectURL(file);
    });
  }

  // Grey, contrast-stretched copy. A whole photo is read at up to 2000 px on the long side;
  // a cropped strip (from the camera's guide box) is enlarged to 1400 px wide.
  function prepare(img, rotate, local, crop) {
    var sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (crop) { sx = crop.x; sy = crop.y; sw = crop.w; sh = crop.h; }
    var k = crop ? Math.min(3, 1400 / sw) : Math.min(1, 2000 / Math.max(sw, sh));
    var w = Math.round(sw * k), h = Math.round(sh * k);
    var c = document.createElement('canvas');
    c.width = rotate ? h : w; c.height = rotate ? w : h;
    var x = c.getContext('2d', { willReadFrequently: true });
    if (rotate) { x.translate(h, 0); x.rotate(Math.PI / 2); }
    x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    var d = x.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Uint32Array(256), n = p.length / 4;
    for (var i = 0; i < p.length; i += 4) { var g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = g; hist[g]++; }
    var lo = 0, hi = 255, acc = 0;
    while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++;
    acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
    var span = Math.max(1, hi - lo);
    for (i = 0; i < p.length; i += 4) { var v = Math.max(0, Math.min(255, (p[i] - lo) * 255 / span)); p[i] = p[i + 1] = p[i + 2] = v; }
    if (local) evenOut(p, c.width, c.height);
    x.putImageData(d, 0, 0);
    return c;
  }

  // Even out glare and shadow: compare each pixel with the average of its neighbourhood,
  // so text stays readable where sunlight hits half the plate.
  function evenOut(p, w, h) {
    var r = Math.max(8, Math.round(Math.min(w, h) / 25)), W = w + 1;
    var sum = new Float64Array(W * (h + 1));
    for (var y = 0; y < h; y++) {
      var row = 0;
      for (var x = 0; x < w; x++) { row += p[(y * w + x) * 4]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
    }
    var out = new Uint8ClampedArray(w * h);
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        var mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
        out[y * w + x] = 170 + (p[(y * w + x) * 4] - mean) * 3;
      }
    }
    for (var i = 0, n = w * h; i < n; i++) p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = out[i];
  }

  function readBarcode(img) {
    if (!('BarcodeDetector' in root)) return Promise.resolve(null);
    var want = ['code_39', 'code_128', 'data_matrix', 'qr_code', 'pdf417'];
    return root.BarcodeDetector.getSupportedFormats().then(function (ok) {
      var formats = want.filter(function (f) { return ok.indexOf(f) >= 0; });
      if (!formats.length) return null;
      return new root.BarcodeDetector({ formats: formats }).detect(img).then(function (codes) {
        for (var i = 0; i < codes.length; i++) {
          var r = extract(codes[i].rawValue);
          if (r.value && r.kind === 'vin') { r.via = 'barcode'; r.text = codes[i].rawValue; return r; }
        }
        return null;
      });
    }).catch(function () { return null; });
  }

  var workerPromise = null;
  function loadScript(src) {
    return new Promise(function (ok, bad) {
      if (root.Tesseract) return ok();
      var s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = function () { bad(new Error('Could not load the VIN reader. Check your connection.')); };
      document.head.appendChild(s);
    });
  }
  function getWorker(onProgress) {
    if (workerPromise) return workerPromise;
    workerPromise = loadScript(OCR + '/tesseract.min.js').then(function () {
      return root.Tesseract.createWorker('eng', 1, {
        workerPath: OCR + '/worker.min.js', corePath: OCR, langPath: OCR, gzip: true, workerBlobURL: false,
        logger: function (m) {
          if (!onProgress || !m) return;
          if (/loading|initializ/.test(m.status || '')) onProgress('Getting the VIN reader ready (first time only)…', m.progress);
          else if (m.status === 'recognizing text') onProgress('Reading the photo…', m.progress);
        }
      });
    }).then(function (w) {
      return w.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789-*',
        preserve_interword_spaces: '1'
      }).then(function () { return w; });
    }).catch(function (e) { workerPromise = null; throw e; });
    return workerPromise;
  }

  function readText(worker, canvas, psm) {
    return worker.setParameters({ tessedit_pageseg_mode: psm }).then(function () { return worker.recognize(canvas); })
      .then(function (r) { return (r && r.data && r.data.text) || ''; });
  }

  // ---- AI reader on the server (Gemini): far better than on-phone OCR on real plates ----
  var aiState = null; // null = unknown, true/false once asked
  function aiAvailable() {
    if (aiState !== null) return Promise.resolve(aiState);
    return fetch('/api/identify/vin/status').then(function (r) { return r.ok ? r.json() : { available: false }; })
      .then(function (d) { aiState = !!d.available; return aiState; }).catch(function () { return false; });
  }
  // Shrink to at most 1600 px and JPEG, so it uploads quickly on mobile data.
  function toJpeg(img) {
    var w = img.width || img.videoWidth, h = img.height || img.videoHeight, k = Math.min(1, 1600 / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/jpeg', 0.85); });
  }
  function aiRead(img, onProgress) {
    return aiAvailable().then(function (on) {
      if (!on) return null;
      onProgress && onProgress('Reading the VIN…');
      return toJpeg(img).then(function (blob) {
        if (!blob) return null;
        var fd = new FormData(); fd.append('file', blob, 'vin.jpg');
        var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var t = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
        return fetch('/api/identify/vin', { method: 'POST', body: fd, signal: ctl ? ctl.signal : undefined })
          .then(function (r) { clearTimeout(t); return r.ok ? r.json() : null; })
          .then(function (d) {
            var r = d && d.result;
            if (!r || !r.value) return null;
            r.via = 'ai'; r.fixed = false; r.text = d.unclear || '';
            return r;
          }).catch(function () { clearTimeout(t); return null; });
      });
    });
  }

  // input: a photo File/Blob, or a canvas. opts.crop reads just that strip; opts.quick does one fast try.
  // Full reads ask the AI reader first (if switched on), then fall back to reading on the phone.
  function scan(input, onProgress, opts) {
    onProgress = onProgress || function () {};
    opts = opts || {};
    var img, own = false;
    onProgress('Opening the photo…');
    var load = (typeof Blob !== 'undefined' && input instanceof Blob)
      ? loadImage(input).then(function (i) { own = true; return i; }) : Promise.resolve(input);
    return load.then(function (i) {
      img = i;
      if (opts.quick) return null;
      onProgress('Looking for a barcode…');
      return readBarcode(img);
    }).then(function (hit) {
      if (hit) return hit;
      if (opts.quick || opts.noAi) return null;
      return aiRead(img, onProgress);
    }).then(function (hit) {
      if (hit) return hit;
      var all = '';
      // [turned sideways, page layout, even out glare]
      var passes = opts.crop
        ? (opts.quick ? [[false, '7', true]] : [[false, '7', true], [false, '7', false], [false, '6', true]])
        : [[false, '11', false], [false, '6', false], [false, '11', true], [false, '6', true], [true, '11', true]];
      return getWorker(onProgress).then(function (worker) {
        function next(k) {
          if (k >= passes.length) { var r = extract(all); r.via = 'text'; r.text = all.trim(); if (root.SAZ_DEBUG) console.warn('OCR: ' + all); return r; }
          return readText(worker, prepare(img, passes[k][0], passes[k][2], opts.crop), passes[k][1]).then(function (t) {
            all += '\n' + t;
            var r = extract(t);
            if (r.value && (r.kind === 'chassis' || r.checked)) { r.via = 'text'; r.text = t.trim(); return r; }
            return next(k + 1);
          });
        }
        return next(0);
      });
    }).finally(function () { if (own && img && img.close) img.close(); });
  }

  // ---- Live camera with a guide box ----
  var CSS = '.vs-cam{position:fixed;inset:0;z-index:1000;background:#000;color:#fff;font-family:inherit;display:flex;flex-direction:column}' +
    '.vs-cam video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '.vs-box{position:absolute;left:6%;right:6%;top:38%;height:0;padding-bottom:17%;border-radius:12px;box-shadow:0 0 0 100vmax rgba(0,0,0,.58);outline:3px solid #e8b23a;outline-offset:0}' +
    '.vs-box.ok{outline-color:#3ecf8e}' +
    '.vs-top{position:relative;padding:calc(14px + env(safe-area-inset-top)) 16px 0;display:flex;justify-content:space-between;align-items:center;gap:12px}' +
    '.vs-top b{font-size:17px}.vs-x{background:rgba(255,255,255,.16);color:#fff;border:0;border-radius:99px;width:44px;height:44px;font-size:24px;cursor:pointer}' +
    '.vs-help{position:absolute;left:6%;right:6%;top:calc(38% - 64px);text-align:center;font-size:15px;line-height:1.35;text-shadow:0 1px 3px #000}' +
    '.vs-read{position:absolute;left:6%;right:6%;top:calc(38% + 17vw + 18px);text-align:center;font-size:15px;min-height:22px;text-shadow:0 1px 3px #000}' +
    '.vs-read b{letter-spacing:.08em;font-size:18px}' +
    '.vs-bottom{position:absolute;left:0;right:0;bottom:0;padding:16px 16px calc(20px + env(safe-area-inset-bottom));display:flex;align-items:center;justify-content:center;gap:18px}' +
    '.vs-shot{width:74px;height:74px;border-radius:50%;border:5px solid #fff;background:#e8b23a;cursor:pointer}' +
    '.vs-shot:disabled{opacity:.5}' +
    '.vs-shot.pulse{animation:vs-p 1.2s ease-in-out infinite}@keyframes vs-p{50%{box-shadow:0 0 0 12px rgba(232,178,58,.35)}}' +
    '.vs-side{min-width:96px;background:rgba(255,255,255,.16);color:#fff;border:0;border-radius:12px;padding:10px 12px;font:600 14px inherit;cursor:pointer;text-align:center}' +
    '.vs-right{display:flex;flex-direction:column;gap:8px;min-width:96px}' +
    '.vs-use{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(120px + env(safe-area-inset-bottom));max-width:92%;background:#fff;color:#14262a;border:0;border-radius:14px;padding:12px 16px;font:700 15px inherit;box-shadow:0 6px 20px rgba(0,0,0,.4);cursor:pointer}' +
    '.vs-use b{display:block;letter-spacing:.08em;font-size:18px;margin-top:2px}' +
    '.vs-side input{display:none}.vs-err{position:relative;margin:auto 20px;text-align:center;font-size:16px;line-height:1.5}' +
    '.vs-err .vs-side{display:inline-block;margin-top:14px;background:#e8b23a;color:#14262a;font-weight:800}' +
    '@media (min-width:700px){.vs-box{left:20%;right:20%;padding-bottom:12%}.vs-help,.vs-read{left:20%;right:20%}.vs-read{top:calc(38% + 12vw + 18px)}}';

  function openCamera(onResult, onPhotoFallback) {
    if (!document.getElementById('vs-css')) {
      var st = document.createElement('style'); st.id = 'vs-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var el = document.createElement('div');
    el.className = 'vs-cam'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Scan the VIN');
    el.innerHTML = '<video playsinline muted autoplay></video><div class="vs-box"></div>' +
      '<div class="vs-top"><b>Scan the VIN</b><button type="button" class="vs-x" aria-label="Close">×</button></div>' +
      '<div class="vs-help">Fit the VIN inside the box, filling it side to side.<br>Door-pillar sticker barcodes read fastest.</div>' +
      '<div class="vs-read" aria-live="polite"></div>' +
      '<button type="button" class="vs-use" hidden></button>' +
      '<div class="vs-bottom"><label class="vs-side">Use a photo<input type="file" accept="image/*"></label>' +
      '<button type="button" class="vs-shot" aria-label="Read the VIN now"></button>' +
      '<div class="vs-right"><button type="button" class="vs-side vs-zoom" hidden>Zoom 1×</button>' +
      '<button type="button" class="vs-side vs-torch" style="visibility:hidden" aria-hidden="true">Light on</button></div></div>';
    document.body.appendChild(el);
    var prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    var video = el.querySelector('video'), box = el.querySelector('.vs-box'), read = el.querySelector('.vs-read'), shot = el.querySelector('.vs-shot');
    var stream = null, track = null, closed = false, busy = false, timer = null, torchOn = false, seen = {};
    var reads = [], useBtn = el.querySelector('.vs-use'), offered = null;

    function close() {
      if (closed) return; closed = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      el.remove();
    }
    function done(r) { if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {} box.classList.add('ok'); setTimeout(function () { close(); onResult(r); }, 250); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    el.querySelector('.vs-x').addEventListener('click', close);
    el.querySelector('.vs-side input').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      close(); if (onPhotoFallback) onPhotoFallback(f);
    });

    // The part of the video frame that sits under the guide box (with a little margin).
    function grab() {
      var vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return null;
      var er = video.getBoundingClientRect(), br = box.getBoundingClientRect();
      var k = Math.max(er.width / vw, er.height / vh), ox = (er.width - vw * k) / 2, oy = (er.height - vh * k) / 2;
      var mx = br.width * 0.04, my = br.height * 0.25;
      var x = Math.max(0, (br.left - er.left - mx - ox) / k), y = Math.max(0, (br.top - er.top - my - oy) / k);
      var w = Math.min(vw - x, (br.width + 2 * mx) / k), h = Math.min(vh - y, (br.height + 2 * my) / k);
      var c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
      c.getContext('2d').drawImage(video, x, y, w, h, 0, 0, c.width, c.height);
      return c;
    }
    // Camera reads of a real plate are noisy. Vote letter by letter over the last few reads,
    // and always let the person take the best guess (they can fix a letter afterwards).
    function consensus() {
      var recent = reads.slice(-7);
      if (recent.length < 3) return null;
      var vin = '';
      for (var i = 0; i < 17; i++) {
        var count = {}, best = '', n = 0;
        recent.forEach(function (v) { var c = v[i]; count[c] = (count[c] || 0) + 1; if (count[c] > n) { n = count[c]; best = c; } });
        if (n < 2) return null;
        vin += best;
      }
      return vin;
    }
    function offer(r) {
      if (!r || !r.value) return;
      offered = r;
      useBtn.innerHTML = 'Use this VIN<b>' + r.value.replace(/[<>&]/g, '') + '</b>';
      useBtn.hidden = false;
    }
    useBtn.addEventListener('click', function () { if (offered) done(offered); });
    function grabFull() {
      var vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return null;
      var c = document.createElement('canvas'); c.width = vw; c.height = vh;
      c.getContext('2d').drawImage(video, 0, 0);
      return c;
    }
    // The guide box as fractions of the video frame, to crop a full-resolution photo the same way.
    function boxFraction() {
      var vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) return null;
      var er = video.getBoundingClientRect(), br = box.getBoundingClientRect();
      var k = Math.max(er.width / vw, er.height / vh), ox = (er.width - vw * k) / 2, oy = (er.height - vh * k) / 2;
      var mx = br.width * 0.04, my = br.height * 0.25;
      var x = Math.max(0, (br.left - er.left - mx - ox) / k / vw), y = Math.max(0, (br.top - er.top - my - oy) / k / vh);
      var w = Math.min(1 - x, (br.width + 2 * mx) / k / vw), h = Math.min(1 - y, (br.height + 2 * my) / k / vh);
      return { x: x, y: y, w: w, h: h };
    }
    function takePhoto() {
      // A full-resolution still (often 4x the video's pixels) reads far better than a video frame.
      if (!track || typeof root.ImageCapture === 'undefined') return Promise.resolve(null);
      try { return new root.ImageCapture(track).takePhoto().then(function (b) { return loadImage(b); }).catch(function () { return null; }); }
      catch (e) { return Promise.resolve(null); }
    }
    function cropOf(img, f) {
      var c = document.createElement('canvas');
      var sx = Math.round(f.x * img.width), sy = Math.round(f.y * img.height);
      c.width = Math.max(1, Math.round(f.w * img.width)); c.height = Math.max(1, Math.round(f.h * img.height));
      c.getContext('2d').drawImage(img, sx, sy, c.width, c.height, 0, 0, c.width, c.height);
      return c;
    }
    function fullAttempt() {
      if (closed) return Promise.resolve(null);
      busy = true;
      read.textContent = 'Taking a sharp photo…';
      var f = boxFraction();
      return takePhoto().then(function (photo) {
        var src = photo || grabFull();
        if (!src) return { value: null };
        var strip = f ? cropOf(src, f) : src;
        var progress = function (msg) { read.textContent = msg; };
        // The strip under the box first, then the whole photo (barcode, sticker, wider layouts).
        return aiRead(src, progress).then(function (r) {
          if (r) return r;
          return scan(strip, progress, { crop: { x: 0, y: 0, w: strip.width, h: strip.height }, noAi: true });
        }).then(function (r) {
          if (r.value) return r;
          return scan(src, progress, { noAi: true });
        }).finally(function () { if (photo && photo.close) photo.close(); });
      }).then(function (r) {
        busy = false;
        if (closed) return null;
        // Sure reads go straight through; anything else is offered so the person can check it.
        if (r && r.value && (r.checked || r.via === 'barcode' || r.via === 'ai' || r.kind === 'chassis')) { done(r); return r; }
        if (r && r.value) {
          if (r.kind === 'vin' && r.value.length === 17) reads.push(r.value);
          offer(r);
          read.textContent = 'Is the VIN below right? Tap it to use it, or hold steady and try again.';
          return r;
        }
        var guess = consensus();
        if (guess) offer({ value: guess, kind: 'vin', checked: checkOk(guess), via: 'text' });
        read.textContent = 'Couldn’t read it. Get closer so the VIN fills the box, keep it sharp, avoid glare.';
        return r;
      }).catch(function (e) { busy = false; read.textContent = (e && e.message) || 'Something went wrong. Try again.'; return null; });
    }

    function attempt(full) {
      if (full) return fullAttempt();
      if (closed || busy) return Promise.resolve(null);
      var c = grab(); if (!c) return Promise.resolve(null);
      busy = true;
      var frame = grabFull();
      return (frame ? readBarcode(frame) : Promise.resolve(null)).then(function (hit) {
        if (hit) return hit;
        return scan(c, function (msg) { if (!read.textContent) read.textContent = msg; },
          { crop: { x: 0, y: 0, w: c.width, h: c.height }, quick: true });
      })
        .then(function (r) {
          busy = false;
          if (closed) return null;
          if (r.value) {
            seen[r.value] = (seen[r.value] || 0) + 1;
            // Accept straight away for a barcode, a check digit that adds up, or the same read twice.
            if (r.via === 'barcode' || r.checked || r.kind === 'chassis' || seen[r.value] >= 2) { done(r); return r; }
            if (r.kind === 'vin' && r.value.length === 17) reads.push(r.value);
            var agreed = consensus();
            if (agreed && (checkOk(agreed) || seen[agreed])) { done({ value: agreed, kind: 'vin', checked: checkOk(agreed), via: 'text' }); return r; }
            offer(agreed ? { value: agreed, kind: 'vin', checked: checkOk(agreed), via: 'text' } : r);
            read.textContent = 'Reading… hold steady, or tap the VIN below if it’s right.';
          } else if (!/Reading…/.test(read.textContent)) read.textContent = 'Looking for the VIN…';
          return r;
        }).catch(function (e) { busy = false; read.textContent = (e && e.message) || 'Something went wrong. Try again.'; return null; });
    }
    var manual = false;
    function schedule(ms) { clearTimeout(timer); if (!closed) timer = setTimeout(loop, ms); }
    var started = Date.now();
    function loop() {
      if (closed || manual) return;
      if (Date.now() - started > 6000 && !offered) { read.textContent = 'Tap the round button to read it.'; shot.classList.add('pulse'); }
      attempt(false).then(function () { if (!manual) schedule(700); });
    }
    shot.addEventListener('click', function () {
      shot.disabled = true; manual = true; clearTimeout(timer);
      var go = function () {
        if (busy) return setTimeout(go, 150);
        attempt(true).then(function () { shot.disabled = false; manual = false; schedule(2500); });
      };
      go();
    });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { cameraFailed(); return { close: close }; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function (s) {
        if (closed) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
        stream = s; video.srcObject = s;
        track = s.getVideoTracks()[0];
        var caps = track.getCapabilities ? track.getCapabilities() : {};
        if (caps.zoom && caps.zoom.max >= 2) {
          // Zoom lets people stay far enough back for the camera to focus on a small plate.
          var zb = el.querySelector('.vs-zoom'), levels = [1, 2, 3].filter(function (z) { return z >= (caps.zoom.min || 1) && z <= caps.zoom.max; }), zi = 0;
          zb.hidden = false;
          zb.addEventListener('click', function () {
            zi = (zi + 1) % levels.length;
            track.applyConstraints({ advanced: [{ zoom: levels[zi] }] }).then(function () { zb.textContent = 'Zoom ' + levels[zi] + '×'; reads = []; }).catch(function () {});
          });
        }
        if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {});
        if (caps.torch) {
          var tb = el.querySelector('.vs-torch'); tb.style.visibility = ''; tb.removeAttribute('aria-hidden');
          tb.addEventListener('click', function () {
            torchOn = !torchOn;
            track.applyConstraints({ advanced: [{ torch: torchOn }] }).then(function () { tb.textContent = torchOn ? 'Light off' : 'Light on'; }).catch(function () {});
          });
        }
        // Start the reader download while the person lines up the VIN.
        getWorker(function (msg, p) { if (!busy && /ready/.test(msg)) read.textContent = msg + (typeof p === 'number' && p > 0 ? ' ' + Math.round(p * 100) + '%' : ''); })
          .then(function () { if (!closed) { read.textContent = 'Looking for the VIN…'; loop(); } })
          .catch(function (e) { read.textContent = e.message; });
      })
      .catch(cameraFailed);
    function cameraFailed() {
      if (closed) return;
      el.querySelector('.vs-box').remove(); el.querySelector('.vs-help').remove(); el.querySelector('.vs-bottom').remove(); read.remove();
      var m = document.createElement('div'); m.className = 'vs-err';
      m.innerHTML = 'We can’t open the camera here. Allow camera access for this site, or take a photo of the VIN instead.<br>' +
        '<label class="vs-side">Take a photo<input type="file" accept="image/*" capture="environment"></label>';
      el.appendChild(m);
      m.querySelector('input').addEventListener('change', function (e) {
        var f = e.target.files && e.target.files[0]; if (!f) return;
        close(); if (onPhotoFallback) onPhotoFallback(f);
      });
    }
    return { close: close };
  }

  var api = { scan: scan, aiRead: aiRead, openCamera: openCamera, extract: extract, checkDigit: checkDigit, _prepare: prepare, _load: loadImage };
  root.SAZVinScan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
