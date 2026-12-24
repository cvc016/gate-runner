#!/usr/bin/env node
/**
 * before (main archive) vs after (current branch) VFX screenshot compare
 * Usage: node tools/vfx-compare.mjs
 * Serves /tmp/gate-runner-main and /workspace on two ports, drives Playwright.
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
const PORT_A = 8765; // after (branch)
const PORT_B = 8766; // before (main)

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

async function shotPage(browser, base, label, viewport, kinds) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('favicon')) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });

  // Prefer branch shot=vfx; main falls back to run freeze + injected triggers
  const hasVfxShot = label.startsWith('after');
  const url = hasVfxShot
    ? `${base}/?noanim=1&shot=vfx&stage=5&army=90&z=16&freeze=12000`
    : `${base}/?noanim=1&shot=horde&stage=5&army=90&wave=1&freeze=12000`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(600);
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
  });
  await page.waitForTimeout(250);

  // Universal trigger (works on main FX-only and branch VFXpro)
  await page.evaluate(() => {
    window.__vfxTrigger = function (kind) {
      const G = window.__G && window.__G();
      const FX = window.FX;
      if (!G || !FX) return false;
      const x = G.x || 0, z = G.z || 16;
      const burst = (zz, xx, col, n) => {
        for (let i = 0; i < (n || 12); i++) {
          const a = Math.random() * 6.28, v = 0.6 + Math.random();
          G.parts.push({ z: zz, x: xx, h: 0.4, vx: Math.cos(a) * v * 0.3, vz: Math.sin(a) * v * 3, vh: 1 + Math.random() * 2, life: 0.6, col });
        }
      };
      if (kind === 'gate_good') {
        if (FX.gateBurst) FX.gateBurst(x, z + 2, true, 2);
        else { FX.pop(x, z + 2, '#7df9ff', 1); burst(z + 2, x, '#7df9ff', 20); FX.screenFlash('#7df9ff', 0.25); }
        return true;
      }
      if (kind === 'gate_bad') {
        if (FX.gateBurst) FX.gateBurst(x, z + 2, false, 1);
        else { burst(z + 2, x, '#ff5050', 16); FX.screenFlash('#ff5050', 0.25); }
        return true;
      }
      if (kind === 'fireball') { FX.cast('fireball', { x, z: z + 1 }, [{ x, z: z + 10 }, { x: x + 0.25, z: z + 9 }], null, { evo: 1, lvl: 3 }); return true; }
      if (kind === 'lightning') {
        const tg = (G.units || []).filter((u) => !u.dead).slice(0, 8).map((u) => ({ x: u.x, z: u.z }));
        if (!tg.length) tg.push({ x, z: z + 8 }, { x: x + 0.2, z: z + 10 });
        FX.cast('lightning', { x, z: z + 1 }, tg, null, { evo: 0, lvl: 2 }); return true;
      }
      if (kind === 'arcane') { FX.cast('arcane', { x, z: z + 1 }, [{ x: x - 0.2, z: z + 9 }, { x: x + 0.2, z: z + 11 }], null, { evo: 1, lvl: 2 }); return true; }
      if (kind === 'death') {
        (G.units || []).slice(0, 6).forEach((u) => { if (!u.dead) { u.dead = 1; FX.pop(u.x, u.z, '#7dff6a', 1); } });
        if (!G.units || !G.units.length) { FX.pop(x, z + 6, '#7dff6a', 1); FX.pop(x + 0.2, z + 7, '#ffffff', 0); }
        return true;
      }
      if (kind === 'boss_death') {
        if (FX.bossImpact) FX.bossImpact('death');
        FX.screenFlash('#ffffff', 0.7);
        if (FX.ult) FX.ult('meteor');
        return true;
      }
      if (kind === 'shield') {
        if (FX.shieldBurst) FX.shieldBurst(x, z + 1);
        else FX.screenFlash('#9fd0ff', 0.35);
        return true;
      }
      if (kind === 'ult') { FX.ult('storm'); FX.screenFlash('#f4ff3a', 0.5); return true; }
      return false;
    };
    // unfreeze briefly so FX.update advances
    const G = window.__G && window.__G();
    if (G) G.frozen = false;
  });

  // Freeze camera for stable compare frames
  await page.evaluate(() => { const G = window.__G && window.__G(); if (G) { G.frozen = true; G.z = G.z || 16; } });

  const waitFor = {
    gate_good: 140, gate_bad: 140, fireball: 520, lightning: 220, arcane: 350,
    death: 160, boss_death: 120, shield: 160, ult: 280,
  };
  const results = [];
  for (const kind of kinds) {
    await page.evaluate(() => { const G = window.__G && window.__G(); if (G) G.frozen = false; });
    await page.evaluate((k) => window.__vfxTrigger && window.__vfxTrigger(k), kind);
    await page.waitForTimeout(waitFor[kind] || 200);
    await page.evaluate(() => { const G = window.__G && window.__G(); if (G) G.frozen = true; });
    const file = path.join(OUT, `${label}_${viewport.width}x${viewport.height}_${kind}.png`);
    await page.screenshot({ path: file, type: 'png' });
    results.push(file);
    await page.waitForTimeout(300);
  }

  const info = await page.evaluate(() => ({
    vfx: window.VFXpro ? window.VFXpro.counts : null,
    fx: window.FX ? window.FX.counts : null,
    state: window.__grState && window.__grState(),
    hasVfxPro: !!window.VFXpro,
  }));
  await page.close();
  return { files: results, errors, info };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  if (!fs.existsSync(path.join(MAIN, 'index.html'))) {
    console.error('Missing main archive at', MAIN, '— run: git archive main | tar -C /tmp/gate-runner-main -xf -');
    process.exit(1);
  }
  const sA = await serve(ROOT, PORT_A);
  const sB = await serve(MAIN, PORT_B);
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

  const kinds = ['gate_good', 'gate_bad', 'fireball', 'lightning', 'arcane', 'death', 'boss_death', 'shield', 'ult'];
  const viewports = [
    { width: 1280, height: 720, name: 'desktop' },
    { width: 390, height: 844, name: 'mobile' },
  ];

  const report = { before: {}, after: {}, deltaKB: null };
  for (const vp of viewports) {
    report.before[vp.name] = await shotPage(browser, `http://127.0.0.1:${PORT_B}`, `before_${vp.name}`, vp, kinds);
    report.after[vp.name] = await shotPage(browser, `http://127.0.0.1:${PORT_A}`, `after_${vp.name}`, vp, kinds);
  }

  // size delta
  const afterFiles = ['js/vfx-pro.js', 'js/fx.js', 'js/game.js', 'index.html', 'sw.js', 'THIRD_PARTY_NOTICES.md'];
  let delta = 0;
  for (const f of afterFiles) {
    const a = path.join(ROOT, f);
    const b = path.join(MAIN, f);
    const asz = fs.existsSync(a) ? fs.statSync(a).size : 0;
    const bsz = fs.existsSync(b) ? fs.statSync(b).size : 0;
    delta += asz - bsz;
  }
  report.deltaKB = Math.round(delta / 102.4) / 10;

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    out: OUT,
    deltaKB: report.deltaKB,
    beforeErrors: Object.fromEntries(Object.entries(report.before).map(([k, v]) => [k, v.errors])),
    afterErrors: Object.fromEntries(Object.entries(report.after).map(([k, v]) => [k, v.errors])),
    afterInfo: Object.fromEntries(Object.entries(report.after).map(([k, v]) => [k, v.info])),
    files: fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).length,
  }, null, 2));

  await browser.close();
  sA.close(); sB.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
