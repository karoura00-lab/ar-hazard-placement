/* ضع الخطر — تدريب سلامة بالواقع المعزز (WebXR hit-test) مع نسخة تفاعلية بديلة.
   مكتوب بدون أي مكتبة خارجية، وبدون أي طلب شبكة خارجي. */
'use strict';

var ROUNDS = [
  {
    id: 'cable', name: 'كابل تمديد',
    place: 'ضع كابل التمديد في المكان الذي تراه خطرًا في غرفتك.',
    q: 'ثبّتت الكابل في هذا المكان. ما الخطر الأساسي فيه؟',
    opts: [
      'لا خطر: غلاف الكابل البلاستيكي يحمي كل شيء',
      'حاجز تعثّر، وقد يُسحب الكابل من المقبس فيبقى موصّلًا بالكهرباء على الأرض',
      'يزيد إضاءة المكان فلا مشكلة'
    ],
    right: 1,
    why: 'الكابل الممدود في مسار الحركة هو أشهر سبب لسقوط التعثّر في أماكن العمل. الخطر يتضاعف إذا كان طرفه في مقبس: الكابل المقطوع أو المسحوب قد يبقى حاملًا للجهد. الحل: تثبيته على الجدار أو تمريره تحت جسر كابلات، وفصل الكهرباء قبل تحريكه.'
  },
  {
    id: 'gas', name: 'أسطوانة غاز',
    place: 'ضع أسطوانة الغاز حيث تتخيل أن أحدًا سيتركها عادة.',
    q: 'وضعت أسطوانة الغاز هنا. ما الشرط الأساسي لسلامتها؟',
    opts: [
      'تثبيتها بسلسلة أو حامل، بعيدًا عن مصادر الحرارة ومسارات العربات',
      'تركها واقفة مستندة إلى الحائط بدون تثبيت',
      'وضعها في الشمس حتى تجفّ من الرطوبة'
    ],
    right: 0,
    why: 'الأسطوانة غير المثبّتة تسقط بأي ارتطام، وسقوطها قد يضرّ الصمام فيتسرّب الغاز. التثبيت بسلسلة أو حامل، مع الإبعاد عن الحرارة والشرر ومسارات الحركة، هو الحد الأدنى للأمان.'
  },
  {
    id: 'box', name: 'صندوق على الرف',
    place: 'ضع الصندوق على الرف العلوي في المكان الذي يبدو فيه غير آمن.',
    q: 'الصندوق على الرف بهذا الشكل. أين الخطر بالضبط؟',
    opts: [
      'لا خطر ما دام الصندوق داخل الرف',
      'تجاوز الحافة يجعل مركز ثقله خارج الرف، فيسقط على من يقف تحته',
      'الخطر الوحيد أنه يمنع فتح الباب'
    ],
    right: 1,
    why: 'كل صندوق يجب أن يكون داخل حدود الرف بالكامل. الصندوق المتجاوز للحافة يكون مركز ثقله خارج سطح الرف، وأي اهتزاز أو سحب لصندوق مجاور يقلبه. القاعدة العملية: لا شيء يتجاوز الحافة، والأثقل في الرفوف السفلية.'
  }
];

var state = {
  mode: null,          // 'ar' | 'fallback'
  round: 0,
  score: 0,
  answered: false,
  placed: false,
  xr: null,
  refSpace: null,
  hitSource: null,
  reticlePose: null,
  placedPose: null,
  objects: [],         // أجزاء مجسم الخطر الحالي
  fb: { drag: false, x: 0, y: 0, zone: null, placed: false }
};

function $(id) { return document.getElementById(id); }
var ui = {
  intro: $('intro'), done: $('done'), stage: $('stage'), glar: $('glar'), arUI: $('arUI'),
  hint: $('hint'), qcard: $('qcard'), qText: $('qText'), qOpts: $('qOpts'),
  qFeedback: $('qFeedback'), qNext: $('qNext'), qBadge: $('qBadge'), roundPill: $('roundPill'),
  support: $('supportNote'), btnAR: $('btn-ar'), btnFB: $('btn-fb'),
  fallback: $('fallback'), fbCanvas: $('fbCanvas'), fbText: $('fbText'), fbSwatches: $('fbSwatches'), fbBar: $('fbBar'),
  doneScore: $('doneScore'), doneTotal: $('doneTotal'), doneNote: $('doneNote')
};

function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function showFlex(el) { el.classList.add('on'); }
function hideFlex(el) { el.classList.remove('on'); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function toastMsg(msg) { ui.fbText.textContent = msg; }

/* ---------------- هندسة بسيطة + عارض WebGL مصغّر ---------------- */
var gl = null, arProg = null, U = {}, glReady = false;

function buildBox() {
  var p = [], n = [];
  var faces = [
    [[1, 0, 0], [[.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5], [.5, -.5, .5]]],
    [[-1, 0, 0], [[-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5], [-.5, -.5, -.5]]],
    [[0, 1, 0], [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5]]],
    [[0, -1, 0], [[-.5, -.5, .5], [-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5]]],
    [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]],
    [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]]
  ];
  faces.forEach(function (f) {
    var nn = f[0], v = f[1], order = [0, 1, 2, 0, 2, 3];
    order.forEach(function (i) { p.push(v[i][0], v[i][1], v[i][2]); n.push(nn[0], nn[1], nn[2]); });
  });
  return { pos: new Float32Array(p), nrm: new Float32Array(n), count: p.length / 3 };
}

function buildCylinder(seg) {
  var p = [], n = [], i;
  for (i = 0; i < seg; i++) {
    var a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    var x0 = Math.cos(a0) * .5, z0 = Math.sin(a0) * .5, x1 = Math.cos(a1) * .5, z1 = Math.sin(a1) * .5;
    var q = [[x0, -.5, z0], [x1, -.5, z1], [x1, .5, z1], [x0, .5, z0]];
    [0, 1, 2, 0, 2, 3].forEach(function (k) {
      p.push(q[k][0], q[k][1], q[k][2]);
      n.push(Math.cos(a0 + (a1 - a0) * (k % 2)), 0, Math.sin(a0 + (a1 - a0) * (k % 2)));
    });
    // caps
    [1, -1].forEach(function (s) {
      var y = s * .5;
      p.push(0, y, 0, Math.cos(a0) * .5, y, Math.sin(a0) * .5, Math.cos(a1) * .5, y, Math.sin(a1) * .5);
      for (var t = 0; t < 3; t++) n.push(0, s, 0);
    });
  }
  return { pos: new Float32Array(p), nrm: new Float32Array(n), count: p.length / 3 };
}

function buildTube(pts, r) {
  var p = [], n = [], i, j;
  var rings = pts.map(function (c) {
    var ring = [];
    for (j = 0; j < 4; j++) {
      var a = j / 4 * Math.PI * 2 + Math.PI / 4;
      ring.push([c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]);
    }
    return ring;
  });
  for (i = 0; i < rings.length - 1; i++) {
    for (j = 0; j < 4; j++) {
      var a = rings[i][j], b = rings[i][(j + 1) % 4], c2 = rings[i + 1][(j + 1) % 4], d = rings[i + 1][j];
      var nx = Math.cos(j / 4 * Math.PI * 2 + Math.PI / 4), nz = Math.sin(j / 4 * Math.PI * 2 + Math.PI / 4);
      [a, b, c2, a, c2, d].forEach(function (v) { p.push(v[0], v[1], v[2]); n.push(nx, 0, nz); });
    }
  }
  return { pos: new Float32Array(p), nrm: new Float32Array(n), count: p.length / 3 };
}

var GEO = null;
function geometries() {
  if (GEO) return GEO;
  var cablePts = [];
  for (var i = 0; i <= 16; i++) {
    var t = i / 16;
    cablePts.push([-0.55 + 1.1 * t, 0.03, Math.sin(t * 5.2) * 0.16]);
  }
  GEO = {
    box: buildBox(),
    cyl: buildCylinder(20),
    tube: buildTube(cablePts, 0.022),
    disc: buildCylinder(24)
  };
  return GEO;
}

/* أجزاء كل خطر: [شكل، إزاحة، قياس، لون] */
var MODELS = {
  cable: [
    ['tube', [0, 0, 0], [1, 1, 1], [0.12, 0.12, 0.13]],
    ['box', [0.56, 0.03, 0], [0.09, 0.05, 0.06], [0.16, 0.16, 0.18]]
  ],
  gas: [
    ['cyl', [0, 0.28, 0], [0.26, 0.56, 0.26], [0.85, 0.72, 0.16]],
    ['box', [0, 0.58, 0], [0.07, 0.06, 0.07], [0.55, 0.55, 0.55]]
  ],
  box: [
    ['box', [0, 0.16, 0], [0.34, 0.32, 0.3], [0.72, 0.55, 0.34]],
    ['box', [0, 0.33, 0], [0.28, 0.02, 0.24], [0.62, 0.46, 0.28]]
  ]
};

var VS_AR = [
  'attribute vec3 aPos;',
  'attribute vec3 aNrm;',
  'uniform mat4 uVP;',
  'uniform mat4 uModel;',
  'varying vec3 vN;',
  'varying vec3 vP;',
  'void main() {',
  '  vec4 wp = uModel * vec4(aPos, 1.0);',
  '  vP = wp.xyz;',
  '  vN = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNrm);',
  '  gl_Position = uVP * wp;',
  '}'
].join('\n');

var FS_AR = [
  'precision mediump float;',
  'varying vec3 vN;',
  'varying vec3 vP;',
  'uniform vec3 uColor;',
  'void main() {',
  '  vec3 L = normalize(vec3(0.45, 1.0, 0.35));',
  '  float d = max(dot(normalize(vN), L), 0.0);',
  '  vec3 c = uColor * (0.42 + 0.72 * d);',
  '  gl_FragColor = vec4(c, 1.0);',
  '}'
].join('\n');

function initGL() {
  if (glReady) return;
  gl = ui.glar.getContext('webgl', { xrCompatible: true, alpha: true, antialias: true });
  if (!gl) throw new Error('WebGL غير متاح');
  function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  arProg = gl.createProgram();
  gl.attachShader(arProg, sh(gl.VERTEX_SHADER, VS_AR));
  gl.attachShader(arProg, sh(gl.FRAGMENT_SHADER, FS_AR));
  gl.linkProgram(arProg);
  if (!gl.getProgramParameter(arProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(arProg));
  U.vp = gl.getUniformLocation(arProg, 'uVP');
  U.model = gl.getUniformLocation(arProg, 'uModel');
  U.color = gl.getUniformLocation(arProg, 'uColor');
  U.aPos = gl.getAttribLocation(arProg, 'aPos');
  U.aNrm = gl.getAttribLocation(arProg, 'aNrm');
  var g = geometries();
  ['box', 'cyl', 'tube', 'disc'].forEach(function (k) {
    g[k].bufPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, g[k].bufPos);
    gl.bufferData(gl.ARRAY_BUFFER, g[k].pos, gl.STATIC_DRAW);
    g[k].bufNrm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, g[k].bufNrm);
    gl.bufferData(gl.ARRAY_BUFFER, g[k].nrm, gl.STATIC_DRAW);
  });
  gl.enable(gl.DEPTH_TEST);
  glReady = true;
}

function mat4ScaleT(sx, sy, sz, tx, ty, tz) {
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, tx, ty, tz, 1]);
}

function mul4(a, b) {
  var o = new Float32Array(16);
  for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
    var s = 0;
    for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

function drawMesh(geo, model, vp, color) {
  gl.uniformMatrix4fv(U.model, false, model);
  gl.uniform3fv(U.color, color);
  gl.bindBuffer(gl.ARRAY_BUFFER, geo.bufPos);
  gl.enableVertexAttribArray(U.aPos);
  gl.vertexAttribPointer(U.aPos, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, geo.bufNrm);
  gl.enableVertexAttribArray(U.aNrm);
  gl.vertexAttribPointer(U.aNrm, 3, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, geo.count);
}

function drawScene(vp, baseMatrix, roundIdx, showReticle) {
  var g = geometries();
  gl.useProgram(arProg);
  gl.uniformMatrix4fv(U.vp, false, vp);
  if (showReticle && state.reticlePose) {
    var rm = mul4(state.reticlePose, mat4ScaleT(0.22, 0.004, 0.22, 0, 0.002, 0));
    drawMesh(g.disc, rm, vp, [0.98, 0.78, 0.2]);
  }
  if (baseMatrix) {
    MODELS[ROUNDS[roundIdx].id].forEach(function (part) {
      var m = mul4(baseMatrix, mat4ScaleT(part[2][0], part[2][1], part[2][2], part[1][0], part[1][1], part[1][2]));
      drawMesh(g[part[0]], m, vp, part[3]);
    });
  }
}

/* ---------------- جلسة الواقع المعزز ---------------- */
function startAR() {
  initGL();
  navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['dom-overlay', 'local-floor', 'anchors'],
    domOverlay: { root: ui.arUI }
  }).then(function (session) {
    state.mode = 'ar';
    state.xr = session;
    session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
    return Promise.all([
      session.requestReferenceSpace('local'),
      session.requestReferenceSpace('viewer')
    ]).then(function (spaces) {
      state.refSpace = spaces[0];
      return session.requestHitTestSource({ space: spaces[1] });
    }).then(function (src) {
      state.hitSource = src;
      session.addEventListener('select', onSelect);
      session.addEventListener('end', function () {
        state.xr = null; state.reticlePose = null;
      });
      session.requestAnimationFrame(xrLoop);
      hide(ui.intro);
      startRound();
    });
  }).catch(function (err) {
    ui.support.textContent = 'تعذّر بدء جلسة الواقع المعزز: ' + (err && err.message ? err.message : 'سبب غير معروف') +
      '. يمكنك استخدام النسخة التفاعلية بالأسفل، وهي نفس التمارين بدون كاميرا.';
    show(ui.btnFB);
  });
}

function xrLoop(time, frame) {
  var session = state.xr;
  if (!session) return;
  var pose = frame.getViewerPose(state.refSpace);
  if (state.hitSource && !state.placed) {
    var hits = frame.getHitTestResults(state.hitSource);
    state.reticlePose = hits.length ? hits[0].getPose(state.refSpace).transform.matrix : null;
  }
  var layer = session.renderState.baseLayer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (pose) {
    for (var i = 0; i < pose.views.length; i++) {
      var v = pose.views[i];
      var vp = layer.getViewport(v);
      gl.viewport(vp.x, vp.y, vp.width, vp.height);
      var vpm = mul4(v.projectionMatrix, v.transform.inverse.matrix);
      drawScene(vpm, state.placedPose, state.round, !state.placed);
    }
  }
  session.requestAnimationFrame(xrLoop);
}

function onSelect() {
  if (state.placed || state.answered) return;
  if (!state.reticlePose) {
    showHint('لم أجد سطحًا بعد. حرّك الهاتف ببطء على الأرض حتى تظهر الدائرة الصفراء.');
    return;
  }
  state.placedPose = state.reticlePose.slice();
  state.placed = true;
  hide(ui.hint);
  askQuestion();
}

function showHint(text) {
  ui.hint.textContent = text;
  show(ui.hint);
}

/* ---------------- الأسئلة ---------------- */
function startRound() {
  var r = ROUNDS[state.round];
  state.answered = false;
  state.placed = false;
  state.placedPose = null;
  state.reticlePose = null;
  hide(ui.qcard);
  hide(ui.qNext);
  hide(ui.qFeedback);
  ui.fbBar.style.visibility = '';
  ui.qOpts.innerHTML = '';
  ui.roundPill.textContent = 'الخطر ' + (state.round + 1) + ' من ' + ROUNDS.length + ' — ' + r.name;
  show(ui.roundPill);
  if (state.mode === 'ar') showHint('وجّه الكاميرا نحو الأرض حتى تظهر الدائرة، ثم اضغط على الشاشة لتثبيت: ' + r.name + '.');
  else resetFallbackToken(r);
}

function askQuestion(zoneNote) {
  var r = ROUNDS[state.round];
  ui.qText.textContent = r.q;
  ui.qOpts.innerHTML = '';
  ui.qFeedback.classList.add('hidden');
  hide(ui.qNext);
  r.opts.forEach(function (text, i) {
    var b = document.createElement('button');
    b.className = 'opt'; b.type = 'button'; b.textContent = text;
    b.dataset.i = String(i);
    b.addEventListener('click', function () { answer(i, b, zoneNote); });
    ui.qOpts.appendChild(b);
  });
  show(ui.qcard);
  ui.fbBar.style.visibility = 'hidden';
}

function answer(i, btn, zoneNote) {
  var r = ROUNDS[state.round];
  if (state.answered) return;
  if (i === r.right) {
    state.answered = true;
    state.score += 1;
    btn.classList.add('correct');
    Array.prototype.forEach.call(ui.qOpts.children, function (b) { b.disabled = true; });
    ui.qFeedback.innerHTML = '';
    if (zoneNote) {
      var span = document.createElement('b');
      span.textContent = zoneNote + ' ';
      ui.qFeedback.appendChild(span);
    }
    ui.qFeedback.appendChild(document.createTextNode(r.why));
    ui.qFeedback.classList.remove('hidden');
    ui.qNext.textContent = state.round === ROUNDS.length - 1 ? 'إنهاء التدريب' : 'الخطر التالي';
    show(ui.qNext);
  } else {
    btn.classList.add('wrong');
    btn.disabled = true;
    ui.qFeedback.textContent = 'ليست الإجابة الأدق. جرّب خيارًا آخر، وفكّر فيمن يمشي في هذا المكان كل يوم.';
    ui.qFeedback.classList.remove('hidden');
  }
}

ui.qNext.addEventListener('click', function () {
  state.round += 1;
  if (state.round >= ROUNDS.length) finish();
  else startRound();
});

function finish() {
  hide(ui.qcard); hide(ui.hint); hide(ui.roundPill);
  ui.doneScore.textContent = String(state.score);
  ui.doneTotal.textContent = String(ROUNDS.length);
  ui.doneNote.textContent = state.mode === 'ar'
    ? 'أنهيت التمارين بالواقع المعزز. جرّب وضع الخطر في مكان مختلف في المرة القادمة ولاحظ كيف يتغيّر تقييمك للمكان.'
    : 'أنهيت التمارين بالنسخة التفاعلية. افتح الصفحة على هاتف أندرويد يدعم ARCore لتجربة الواقع المعزز بالكاميرا.';
  show(ui.done);
  if (state.xr) state.xr.end();
}

function restart() {
  state.round = 0; state.score = 0;
  hide(ui.done); hide(ui.qcard); hide(ui.hint); hide(ui.roundPill);
  if (state.mode === 'ar' && !state.xr) { startAR(); return; }
  if (state.mode === 'fallback') { startRound(); return; }
  show(ui.intro);
}

/* ---------------- النسخة التفاعلية البديلة (بدون كاميرا) ---------------- */
var fb = { ctx: null, floor: null, tray: null, dpr: 1 };

function fbResize() {
  var c = ui.fbCanvas;
  fb.dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = c.clientWidth || window.innerWidth;
  var h = c.clientHeight || Math.max(240, window.innerHeight - 120);
  c.width = Math.floor(w * fb.dpr);
  c.height = Math.floor(h * fb.dpr);
  var W = w, H = h;
  fb.floor = { x: W * 0.06, y: H * 0.10, w: W * 0.88, h: H * 0.62 };
  fb.tray = { x: W * 0.5, y: H * 0.86, r: Math.min(46, W * 0.09) };
  if (!state.fb.placed && !state.fb.drag) { state.fb.x = fb.tray.x; state.fb.y = fb.tray.y; }
  fbDraw();
}

function zoneOf(x) {
  var f = fb.floor;
  var t = (x - f.x) / f.w;
  if (t < 0.34) return 'قرب المخرج';
  if (t < 0.68) return 'ممر الحركة';
  return 'منطقة التخزين';
}

function fbDraw() {
  var ctx = fb.ctx, f = fb.floor;
  if (!ctx || !f) return;
  var W = ui.fbCanvas.width / fb.dpr, H = ui.fbCanvas.height / fb.dpr;
  ctx.setTransform(fb.dpr, 0, 0, fb.dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  // الأرض
  var grad = ctx.createLinearGradient(0, f.y, 0, f.y + f.h);
  grad.addColorStop(0, '#2b3440'); grad.addColorStop(1, '#1b2430');
  ctx.fillStyle = grad;
  ctx.fillRect(f.x, f.y, f.w, f.h);
  ctx.strokeStyle = 'rgba(255,255,255,.08)';
  ctx.lineWidth = 1;
  for (var i = 0; i <= 8; i++) {
    var gx = f.x + f.w * i / 8;
    ctx.beginPath(); ctx.moveTo(gx, f.y); ctx.lineTo(gx, f.y + f.h); ctx.stroke();
  }
  for (var j = 0; j <= 5; j++) {
    var gy = f.y + f.h * j / 5;
    ctx.beginPath(); ctx.moveTo(f.x, gy); ctx.lineTo(f.x + f.w, gy); ctx.stroke();
  }
  // مناطق
  ctx.strokeStyle = 'rgba(251,191,36,.35)';
  ctx.setLineDash([8, 8]);
  [0.34, 0.68].forEach(function (t) {
    ctx.beginPath(); ctx.moveTo(f.x + f.w * t, f.y); ctx.lineTo(f.x + f.w * t, f.y + f.h); ctx.stroke();
  });
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(226,236,246,.6)';
  ctx.font = '13px Tahoma, sans-serif';
  ctx.fillText('قرب المخرج', f.x + f.w * 0.17, f.y + 20);
  ctx.fillText('ممر الحركة', f.x + f.w * 0.51, f.y + 20);
  ctx.fillText('منطقة التخزين', f.x + f.w * 0.84, f.y + 20);

  // صينية السحب
  if (!state.fb.placed) {
    ctx.beginPath();
    ctx.arc(fb.tray.x, fb.tray.y, fb.tray.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56,189,248,.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,189,248,.5)';
    ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    if (!state.fb.drag) {
      ctx.fillStyle = 'rgba(226,236,246,.75)';
      ctx.font = '12px Tahoma, sans-serif';
      ctx.fillText('اسحب من هنا', fb.tray.x, fb.tray.y + fb.tray.r + 18);
    }
  }
  drawToken(ctx, state.fb.x, state.fb.y);
}

function drawToken(ctx, x, y) {
  var id = ROUNDS[state.round].id;
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 12;
  if (id === 'cable') {
    ctx.strokeStyle = '#2b2b2f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath();
    for (var i = 0; i <= 24; i++) {
      var t = i / 24, px = -40 + 80 * t, py = Math.sin(t * 6.3) * 12;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = '#3a3a40'; ctx.fillRect(38, -6, 10, 12);
  } else if (id === 'gas') {
    ctx.fillStyle = '#d8b62a';
    ctx.beginPath(); ctx.roundRect(-16, -34, 32, 64, 10); ctx.fill();
    ctx.fillStyle = '#8c8c8c'; ctx.fillRect(-6, -42, 12, 10);
  } else {
    ctx.fillStyle = '#b98a52';
    ctx.fillRect(-20, -18, 40, 36);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(20, -6); ctx.stroke();
  }
  ctx.restore();
}

function fbPoint(e) {
  var r = ui.fbCanvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

ui.fbCanvas.addEventListener('pointerdown', function (e) {
  if (state.fb.placed) return;
  var p = fbPoint(e);
  if (Math.hypot(p.x - state.fb.x, p.y - state.fb.y) < Math.max(50, fb.tray.r + 12)) {
    state.fb.drag = true;
    state.fb.x = p.x; state.fb.y = p.y;
    ui.fbCanvas.setPointerCapture(e.pointerId);
    fbDraw();
  }
});
ui.fbCanvas.addEventListener('pointermove', function (e) {
  if (!state.fb.drag) return;
  var p = fbPoint(e);
  state.fb.x = p.x; state.fb.y = p.y;
  fbDraw();
});
function fbDrop(e) {
  if (!state.fb.drag) return;
  state.fb.drag = false;
  var p = fbPoint(e), f = fb.floor;
  if (p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h) {
    state.fb.placed = true;
    state.fb.x = clamp(p.x, f.x + 20, f.x + f.w - 20);
    state.fb.y = clamp(p.y, f.y + 30, f.y + f.h - 20);
    fbDraw();
    askQuestion('وضعته في ' + zoneOf(p.x) + '.');
  } else {
    state.fb.x = fb.tray.x; state.fb.y = fb.tray.y;
    fbDraw();
    toastMsg('أنزل الخطر داخل حدود الورشة (الإطار المربّع).');
  }
}
ui.fbCanvas.addEventListener('pointerup', fbDrop);
ui.fbCanvas.addEventListener('pointercancel', fbDrop);

function resetFallbackToken() {
  state.fb.placed = false;
  state.fb.drag = false;
  state.fb.x = fb.tray.x; state.fb.y = fb.tray.y;
  toastMsg('اسحب ' + ROUNDS[state.round].name + ' إلى مكان في الورشة، ثم أجب عن السؤال.');
  fbDraw();
}

function startFallback() {
  state.mode = 'fallback';
  hide(ui.intro); hide(ui.done);
  ui.fallback.classList.add('on');
  fb.ctx = ui.fbCanvas.getContext('2d');
  if (!fb.ctx.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r);
      this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r);
      this.arcTo(x, y, x + w, y, r); this.closePath(); return this;
    };
  }
  fbResize();
  startRound();
}

/* ---------------- التهيئة ---------------- */
function checkAR() {
  if (!navigator.xr) {
    ui.support.textContent = 'هذا المتصفح لا يوفّر WebXR، لذا لا يمكن تشغيل الواقع المعزز بالكاميرا. النسخة التفاعلية بالأسفل تعمل على كل المتصفحات، وهي نفس التمارين والأسئلة.';
    return;
  }
  navigator.xr.isSessionSupported('immersive-ar').then(function (ok) {
    if (ok) {
      show(ui.btnAR);
      ui.support.textContent = 'جهازك يدعم الواقع المعزز (WebXR). سيُطلب منك السماح بالكاميرا عند البدء.';
    } else {
      ui.support.textContent = 'المتصفح يوفّر WebXR لكنه لا يدعم جلسة واقع معزز على هذا الجهاز (شائع على iPhone ونظام iOS). استخدم النسخة التفاعلية، أو افتح الصفحة على هاتف أندرويد يدعم ARCore.';
    }
  }).catch(function () {
    ui.support.textContent = 'تعذّر التحقق من دعم الواقع المعزز على هذا الجهاز. النسخة التفاعلية تعمل دائمًا.';
  });
}

ui.btnAR.addEventListener('click', startAR);
ui.btnFB.addEventListener('click', startFallback);
$('btn-restart').addEventListener('click', restart);
window.addEventListener('resize', function () {
  if (state.mode === 'fallback') fbResize();
});

checkAR();
