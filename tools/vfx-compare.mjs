#!/usr/bin/env node
/**
 * before (main) vs after (branch) VFX screenshot compare
 * Fails if any after frame has >20% near-white pixels or >+45 mean luminance vs before.
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MAIN = '/tmp/gate-runner-main';
const OUT = '/opt/cursor/artifacts/vfx-compare';
const ART = '/opt/cursor/artifacts';
const PORT_A = 8765;
const PORT_B = 8766;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.m4a': 'audio/mp4',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function serve(root, port) {
  const server = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/') u = '/index.html';
    const fp = path.join(root, u.replace(/^\//, ''));
    if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('404'); return;
    }
    const ext = path.extname(fp).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function isNoise(msg) {
  return /EncodingError|decode audio|AudioContext|net::ERR_ABORTED/i.test(msg);
}

async function pixelStats(page, pngBuf) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let white = 0, lum = 0;
    const n = c.width * c.height;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gc = d[i + 1], b = d[i + 2];
      if (r >= 245 && gc >= 245 && b >= 245) white++;
      lum += 0.2126 * r + 0.7152 * gc + 0.0722 * b;
    }
    return { w: c.width, h: c.height, whiteRatio: white / n, meanLum: lum / n, bytes: 0 };
  }, pngBuf.toString('base64'));
}

const WAIT = {
  gate_good: 150, gate_bad: 150, fireball: 500, lightning: 230, arcane: 680,
  death: 80, boss_death: 280, shield: 170, ult: 260,
};

async function shotPage(browser, base, label, viewport, kinds, extraQuery) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('gr_tips_off', '1');
      localStorage.setItem('gr_tut_done', '1');
      localStorage.setItem('gr_vfx_quality', 'high');
    } catch (e) {}
  });
  const errors = [];
  const notFound = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('favicon')) notFound.push(`HTTP ${r.status()} ${r.url()}`);
  });

  const url = `${base}/?noanim=1&noadapt=1&shot=vfx&stage=5&army=90&z=16&freeze=60000${extraQuery || ''}`;
  // main 沒有 shot=vfx，會落到一般開局；鏡頭仍用同一組 stage/z/army，方便亮度對照
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__G && window.__G(), { timeout: 15000 });
  await page.evaluate(() => {
    try {
      localStorage.setItem('gr_tips_off', '1');
      localStorage.setItem('gr_tut_done', '1');
      localStorage.setItem('gr_vfx_quality', 'high');
    } catch (e) {}
    ['tip', 'coach', 'menu', 'levels', 'choice', 'guide'].forEach((id) => {
      const el = document.getElementById(id); if (el) el.classList.remove('on');
    });
    const tip = document.getElementById('tip'); if (tip) tip.className = '';
    const G = window.__G && window.__G();
    if (G) {
      G.frozen = true;
      // main 沒有 shot=vfx：把鏡頭鎖在同一段跑道，亮度對照才有意義
      if (!G.vfxShot) {
        G.z = 16; G.x = 0; G.army = 90; G.state = 'run';
        if (G.lv && G.lv.rows) G.lv.rows.forEach((r) => { if (r.z < G.z + 3) r.done = 1; });
        if (G.lv && G.lv.chest) G.lv.chest.hp = 0;
        G.units = G.units || [];
        if (G.units.filter((u) => !u.dead && u.z > G.z + 8).length < 6) {
          for (let i = 0; i < 12; i++) {
            G.units.push({ id: 9000 + i, z: G.z + 13 + i * 1.05, x: (i % 5 - 2) * 0.22, w: 1, type: 'zombie', hp: 40, maxHp: 40, sp: 0, ph: i * 0.4, big: 1, hitR: 0.35 });
          }
        }
        window.__vfxLock = { z: 16, x: 0, army: 90 };
        window.__vfxStep = function (sec) {
          const n = Math.max(1, Math.round((sec || 0.2) * 60));
          const lock = window.__vfxLock;
          G.frozen = false;
          for (let i = 0; i < n; i++) {
            if (typeof window.__update === 'function') window.__update(1 / 60);
            else break;
            if (lock) { G.z = lock.z; G.x = lock.x; G.army = lock.army; G.state = 'run'; }
          }
          G.frozen = true;
        };
      }
    }
  });
  await page.waitForTimeout(180);

  await page.evaluate(() => {
    if (window.__vfxTrigger && window.__vfxStep) return;
    window.__vfxTrigger = function (kind) {
      const G = window.__G && window.__G();
      const FX = window.FX;
      if (!G || !FX) return false;
      if (FX.clear) FX.clear();
      const x = G.x || 0, z = G.z || 16;
      const burst = (zz, xx, col, n) => {
        for (let i = 0; i < (n || 12); i++) {
          const a = Math.random() * 6.28, v = 0.6 + Math.random();
          G.parts.push({ z: zz, x: xx, h: 0.4, vx: Math.cos(a) * v * 0.3, vz: Math.sin(a) * v * 3, vh: 1 + Math.random() * 2, life: 0.6, col });
        }
      };
      const gateRow = (G.lv && G.lv.rows && G.lv.rows.find((r) => !r.done && r.z > z + 3)) || { z: z + 10 };
      if (kind === 'gate_good') {
        if (FX.gateBurst) FX.gateBurst(x, gateRow.z, true, 2);
        else { FX.pop(x, gateRow.z, '#7df9ff', 1); burst(gateRow.z, x, '#7df9ff', 20); FX.screenFlash('#7df9ff', 0.18); }
        return true;
      }
      if (kind === 'gate_bad') {
        if (FX.gateBurst) FX.gateBurst(x, gateRow.z, false, 1);
        else { burst(gateRow.z, x, '#ff5050', 16); FX.screenFlash('#ff5050', 0.18); }
        return true;
      }
      const foes = (G.units || []).filter((u) => !u.dead && u.z > z + 8).sort((a, b) => a.z - b.z);
      if (kind === 'fireball') {
        const tg = foes.slice(0, 2).map((u) => ({ x: u.x, z: u.z }));
        if (!tg.length) tg.push({ x, z: z + 12 }, { x: x + 0.25, z: z + 13 });
        FX.cast('fireball', { x, z: z + 1 }, tg, null, { evo: 0, lvl: 3 });
        return true;
      }
      if (kind === 'lightning') {
        const tg = foes.slice(0, 6).map((u) => ({ x: u.x, z: u.z }));
        if (!tg.length) tg.push({ x, z: z + 11 }, { x: x + 0.2, z: z + 12 });
        FX.cast('lightning', { x, z: z + 1 }, tg, null, { evo: 0, lvl: 2 });
        return true;
      }
      if (kind === 'arcane') {
        const tg = foes.slice(0, 2).map((u) => ({ x: u.x, z: u.z }));
        if (!tg.length) tg.push({ x: x - 0.2, z: z + 12 }, { x: x + 0.2, z: z + 13 });
        FX.cast('arcane', { x, z: z + 1 }, tg, null, { evo: 0, lvl: 2 });
        return true;
      }
      if (kind === 'death') {
        const dying = foes.length ? foes.slice(0, 6) : (G.units || []).filter((u) => !u.dead && u.z > z + 8).slice(0, 6);
        dying.forEach((u) => { if (!u.dead) { u.dead = 1; FX.pop(u.x, u.z, '#7dff6a', 1); } });
        if (!dying.length) { FX.pop(x, z + 12, '#7dff6a', 1); FX.pop(x + 0.2, z + 13, '#ffffff', 0); }
        return true;
      }
      if (kind === 'boss_death') {
        if (FX.bossImpact) FX.bossImpact('death');
        else FX.screenFlash('#ffb060', 0.16);
        return true;
      }
      if (kind === 'shield') {
        if (FX.shieldBurst) FX.shieldBurst(x, z + 1);
        else FX.screenFlash('#9fd0ff', 0.12);
        return true;
      }
      if (kind === 'ult') { FX.ult('storm'); return true; }
      return false;
    };
  });

  const frames = [];
  for (const kind of kinds) {
    await page.evaluate(() => {
      const tip = document.getElementById('tip'); if (tip) tip.className = '';
      const G = window.__G && window.__G();
      if (G) G.frozen = false;
      if (window.FX && FX.clear) FX.clear();
    });
    await page.evaluate((k) => window.__vfxTrigger && window.__vfxTrigger(k), kind);
    const stepped = await page.evaluate((ms) => {
      if (typeof window.__update === 'function' && window.__vfxStep) { window.__vfxStep(ms / 1000); return true; }
      // main 沒有 window.__update：手動推進 FX 與粒子，避免特效停在第 0 幀。
      const G = window.__G && window.__G();
      const FX = window.FX;
      if (!G || !FX) return false;
      const n = Math.max(1, Math.round((ms / 1000) * 60));
      const dt = 1 / 60;
      for (let i = 0; i < n; i++) {
        if (FX.update) FX.update(dt);
        if (G.parts) {
          for (let p = G.parts.length - 1; p >= 0; p--) {
            const q = G.parts[p];
            q.life = (q.life == null ? 0.6 : q.life) - dt;
            if (q.life <= 0) { G.parts.splice(p, 1); continue; }
            q.x = (q.x || 0) + (q.vx || 0) * dt;
            q.z = (q.z || 0) + (q.vz || 0) * dt;
            q.h = (q.h || 0) + (q.vh || 0) * dt;
          }
        }
        const L = window.__vfxLock;
        if (L) { G.z = L.z; G.x = L.x; G.army = L.army; G.state = 'run'; }
      }
      G.frozen = true;
      return true;
    }, WAIT[kind] || 200);
    if (!stepped) {
      await page.evaluate(() => { const G = window.__G && window.__G(); if (G) G.frozen = false; });
      await page.waitForTimeout(WAIT[kind] || 200);
    }
    await page.evaluate(() => { const G = window.__G && window.__G(); if (G) G.frozen = true; });
    await page.waitForTimeout(80);
    const file = path.join(OUT, `${label}_${viewport.width}x${viewport.height}_${kind}.png`);
    const buf = await page.screenshot({ path: file, type: 'png', timeout: 180000 });
    const stats = await pixelStats(page, buf);
    stats.bytes = buf.length;
    stats.file = file;
    stats.kind = kind;
    frames.push(stats);
  }

  const info = await page.evaluate(() => {
    const box = (id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const hit = (a, b) => !!(a && b && !(a.r < b.l || a.l > b.r || a.b < b.t || a.t > b.b));
    const icons = [...document.querySelectorAll('#abBar .ab')].map((el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
    const vfx = box('bVfx'), mute = box('bMute');
    const uiOverlap = icons.some((ic) => hit(ic, vfx) || hit(ic, mute));
    return {
      vfx: window.VFXpro ? window.VFXpro.counts : null,
      gl: window.VFXpro && window.VFXpro.glInfo ? window.VFXpro.glInfo() : null,
      fx: window.FX ? window.FX.counts : null,
      state: window.__grState && window.__grState(),
      hasVfxPro: !!window.VFXpro,
      webgl2: !!(window.VFXpro && window.VFXpro.counts && window.VFXpro.counts.webgl2Active),
      uiOverlap,
      ui: { vfx, mute, icons: icons.length },
    };
  });
  await page.close();
  const realErrors = errors.filter((e) => !isNoise(e));
  return { frames, errors: realErrors, noise: errors.filter(isNoise), notFound, info };
}

async function contactSheet(browser, title, rows, outPath) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 200 }, deviceScaleFactor: 1 });
  const cells = rows.map((row) => {
    const imgs = row.files.map((f) => {
      const b64 = fs.readFileSync(f).toString('base64');
      return `<img src="data:image/png;base64,${b64}" />`;
    }).join('');
    return `<section><h2>${row.label}</h2><div class="cap"><span>Before (main)</span><span>After (PR #1)</span></div><div class="pair">${imgs}</div></section>`;
  }).join('');
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#111;color:#fff;font-family:sans-serif}
    h1{margin:12px 16px 4px;font-size:22px}
    h2{margin:10px 16px 6px;font-size:16px;color:#ffd23f}
    .pair{display:flex;gap:8px;padding:0 12px 8px}
    .pair img{width:680px;height:auto;background:#000;border:1px solid #333}
    .cap{display:flex;gap:8px;padding:0 12px;font-size:13px;opacity:.8}
    .cap span{width:680px}
  </style></head><body>
  <h1>${title}</h1>
  ${cells}
  </body></html>`);
  await page.waitForTimeout(200);
  const h = await page.evaluate(() => document.body.scrollHeight);
  await page.setViewportSize({ width: 1400, height: Math.min(8000, h + 8) });
  await page.screenshot({ path: outPath, type: 'png', fullPage: true });
  await page.close();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(ART, { recursive: true });
  if (!fs.existsSync(path.join(MAIN, 'index.html'))) {
    console.error('Missing main archive at', MAIN);
    process.exit(1);
  }
  const sA = await serve(ROOT, PORT_A);
  const sB = await serve(MAIN, PORT_B);
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  });

  const kinds = ['gate_good', 'gate_bad', 'fireball', 'lightning', 'arcane', 'death', 'boss_death', 'shield', 'ult'];
  const viewports = [
    { width: 1280, height: 720, name: 'desktop' },
    { width: 390, height: 844, name: 'mobile' },
  ];

  const report = { before: {}, after: {}, fallback: {}, checks: [], deltaKB: null, webgl2Active: false, fail: false };
  for (const vp of viewports) {
    report.before[vp.name] = await shotPage(browser, `http://127.0.0.1:${PORT_B}`, `before_${vp.name}`, vp, kinds);
    report.after[vp.name] = await shotPage(browser, `http://127.0.0.1:${PORT_A}`, `after_${vp.name}`, vp, kinds);
  }
  // Canvas 2D fallback：關掉 WebGL2，確認無白屏
  report.fallback.desktop = await shotPage(browser, `http://127.0.0.1:${PORT_A}`, 'fallback_desktop', viewports[0], kinds, '&vfxgl=0');
  report.fallback.mobile = await shotPage(browser, `http://127.0.0.1:${PORT_A}`, 'fallback_mobile', viewports[1], kinds, '&vfxgl=0');

  report.webgl2Active = !!(report.after.desktop.info && report.after.desktop.info.webgl2) && !!(report.after.mobile.info && report.after.mobile.info.webgl2);
  report.webgl2 = {
    desktop: report.after.desktop.info && report.after.desktop.info.gl,
    mobile: report.after.mobile.info && report.after.mobile.info.gl,
    fallbackDesktop: report.fallback.desktop.info && report.fallback.desktop.info.gl,
  };

  for (const vp of viewports) {
    const beforeFrames = report.before[vp.name].frames;
    const afterFrames = report.after[vp.name].frames;
    for (let i = 0; i < kinds.length; i++) {
      const b = beforeFrames[i], a = afterFrames[i];
      const dLum = a.meanLum - b.meanLum;
      const whiteFail = a.whiteRatio > 0.20;
      const lumFail = dLum > 45;
      const row = {
        viewport: vp.name, kind: kinds[i],
        whiteRatio: +a.whiteRatio.toFixed(4),
        meanLumAfter: +a.meanLum.toFixed(2),
        meanLumBefore: +b.meanLum.toFixed(2),
        lumDelta: +dLum.toFixed(2),
        bytes: a.bytes,
        whiteFail, lumFail,
      };
      report.checks.push(row);
      if (whiteFail || lumFail) report.fail = true;
    }
  }
  for (const fb of [report.fallback.desktop, report.fallback.mobile]) {
    const vpName = fb === report.fallback.desktop ? 'desktop' : 'mobile';
    for (const f of fb.frames) {
      const before = (report.before[vpName].frames || []).find((b) => b.kind === f.kind);
      const dLum = before ? f.meanLum - before.meanLum : 0;
      const whiteFail = f.whiteRatio > 0.20;
      const lumFail = dLum > 45;
      report.checks.push({
        viewport: fb === report.fallback.desktop ? 'fallback-desktop' : 'fallback-mobile',
        kind: f.kind,
        whiteRatio: +f.whiteRatio.toFixed(4),
        meanLumAfter: +f.meanLum.toFixed(2),
        meanLumBefore: before ? +before.meanLum.toFixed(2) : null,
        lumDelta: +dLum.toFixed(2),
        bytes: f.bytes, whiteFail, lumFail,
      });
      if (whiteFail || lumFail) report.fail = true;
    }
  }

  const errAfter = [...report.after.desktop.errors, ...report.after.mobile.errors, ...report.fallback.desktop.errors, ...report.fallback.mobile.errors];
  const nf = [...report.after.desktop.notFound, ...report.after.mobile.notFound, ...report.before.desktop.notFound, ...report.before.mobile.notFound, ...report.fallback.desktop.notFound, ...report.fallback.mobile.notFound];
  report.errors = errAfter;
  report.notFound = nf;
  if (errAfter.length || nf.length) report.fail = true;
  if (!report.webgl2Active) report.fail = true;
  const fbGl = report.fallback.desktop.info && report.fallback.desktop.info.gl;
  report.fallbackWebgl2Off = !(fbGl && fbGl.webgl2Active);
  if (!report.fallbackWebgl2Off) report.fail = true;
  report.uiOverlap = !!(report.after.desktop.info && report.after.desktop.info.uiOverlap) || !!(report.after.mobile.info && report.after.mobile.info.uiOverlap);
  if (report.uiOverlap) report.fail = true;

  const afterFiles = ['js/vfx-pro.js', 'js/fx.js', 'js/game.js', 'js/bossdeath.js', 'index.html', 'web.css', 'sw.js', 'THIRD_PARTY_NOTICES.md'];
  let delta = 0;
  const sizes = {};
  for (const f of afterFiles) {
    const a = path.join(ROOT, f);
    const b = path.join(MAIN, f);
    const asz = fs.existsSync(a) ? fs.statSync(a).size : 0;
    const bsz = fs.existsSync(b) ? fs.statSync(b).size : 0;
    sizes[f] = { after: asz, before: bsz, delta: asz - bsz };
    delta += asz - bsz;
  }
  report.sizes = sizes;
  report.deltaKB = Math.round(delta / 102.4) / 10;
  if (report.deltaKB > 250) report.fail = true;

  const sheetKinds = ['fireball', 'lightning', 'arcane', 'gate_good', 'shield', 'boss_death', 'ult'];
  for (const vp of viewports) {
    const rows = sheetKinds.map((kind) => ({
      label: kind,
      files: [
        path.join(OUT, `before_${vp.name}_${vp.width}x${vp.height}_${kind}.png`),
        path.join(OUT, `after_${vp.name}_${vp.width}x${vp.height}_${kind}.png`),
      ],
    }));
    const sheet = path.join(ART, vp.name === 'desktop' ? 'compare_desktop.png' : 'compare_mobile.png');
    await contactSheet(browser, vp.name === 'desktop' ? 'Desktop 1280×720' : 'Mobile 390×844', rows, sheet);
  }

  // 使用者指定的單張 after 圖也放到 artifacts 根目錄
  for (const vp of viewports) {
    for (const kind of kinds) {
      const src = path.join(OUT, `after_${vp.name}_${vp.width}x${vp.height}_${kind}.png`);
      fs.copyFileSync(src, path.join(ART, `after_${vp.name}_${vp.width}x${vp.height}_${kind}.png`));
    }
  }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(ART, 'report.json'), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(ART, 'vfx_report.json'), JSON.stringify({
    fail: report.fail,
    deltaKB: report.deltaKB,
    webgl2Active: report.webgl2Active,
    fallbackWebgl2Off: report.fallbackWebgl2Off,
    webgl2: report.webgl2,
    checks: report.checks,
    errors: report.errors,
    notFound: report.notFound,
  }, null, 2));

  console.log(JSON.stringify({
    fail: report.fail,
    deltaKB: report.deltaKB,
    webgl2Active: report.webgl2Active,
    fallbackWebgl2Off: report.fallbackWebgl2Off,
    webgl2: report.webgl2,
    errors: report.errors,
    notFound: report.notFound,
    checks: report.checks,
  }, null, 2));

  await browser.close();
  sA.close();
  sB.close();
  if (report.fail) process.exit(2);
}

main().catch((e) => { console.error(e); process.exit(1); });
