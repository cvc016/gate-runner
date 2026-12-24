// Path B：程序化 VFX 升級層（對齊 00GameDevs-VFX-Library 的分層／光暈／衝擊波語彙）
// 純 Canvas 2D + 可選輕量 WebGL2 全螢幕衝擊閃；不引入 Three.js（行動 Safari／離線／無建置更穩）
// 遊戲數值／碰撞／音效不變；品質可調：高／中／低／關
(function(root){
'use strict';
const KEY='gr_vfx_quality';
const QMAP={high:3,med:2,low:1,off:0};
const QLABEL={high:'高',med:'中',low:'低',off:'關'};
let Q=QMAP[localStorage.getItem(KEY)]!=null?localStorage.getItem(KEY):'high';
if(!(Q in QMAP)) Q='high';

let ctx=null, proj=null, getG=null, getD=()=>1;
const TEX={}; // 一次生成的程序貼圖
const overlays=[]; // 世界空間短效
const MAXO=28;
let chrom=null; // {t,dur,a,col,shift}
let glPass=null; // 可選 WebGL2 全螢幕加色閃光

function mul(n){ const q=QMAP[Q]||0; if(!q) return 0; if(q===1) return Math.max(1,Math.round(n*0.35)); if(q===2) return Math.max(1,Math.round(n*0.65)); return n; }
function can(){ return QMAP[Q]>0 && ctx && proj; }
function D(){ return getD()||1; }

// ---------- 程序貼圖（FBM 冠冕／柔光／煙／火花）----------
function fbm(x,y){ let a=0,f=1,amp=0.5; for(let i=0;i<4;i++){ a+=amp*pseudo(x*f,y*f); f*=2.05; amp*=0.5; } return a; }
function pseudo(x,y){ const s=Math.sin(x*12.9898+y*78.233)*43758.5453; return s-Math.floor(s); }
function mkCanvas(sz){ const c=document.createElement('canvas'); c.width=c.height=sz; return c; }
function bake(){
  if(TEX.ok) return;
  // soft glow
  { const c=mkCanvas(128),g=c.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);
    gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.25,'rgba(255,255,255,.85)');
    gr.addColorStop(0.55,'rgba(255,255,255,.35)'); gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr; g.fillRect(0,0,128,128); TEX.glow=c; }
  // FBM corona (火／能量外焰)
  { const c=mkCanvas(128),g=c.getContext('2d'), img=g.createImageData(128,128),d=img.data;
    for(let y=0;y<128;y++) for(let x=0;x<128;x++){
      const dx=(x-64)/64, dy=(y-64)/64, r=Math.hypot(dx,dy);
      const n=fbm(x*0.045+3.1,y*0.045+1.7);
      let a=Math.max(0,1-r)* (0.55+0.9*n);
      a*=a; if(r>0.92) a=0;
      const i=(y*128+x)*4; d[i]=255; d[i+1]=255; d[i+2]=255; d[i+3]=Math.min(255,a*255)|0;
    } g.putImageData(img,0,0); TEX.corona=c; }
  // smoke puff
  { const c=mkCanvas(96),g=c.getContext('2d'), img=g.createImageData(96,96),d=img.data;
    for(let y=0;y<96;y++) for(let x=0;x<96;x++){
      const dx=(x-48)/48, dy=(y-48)/48, r=Math.hypot(dx,dy);
      const n=fbm(x*0.07,y*0.07+9);
      let a=Math.max(0,(1-r*1.05))*(0.35+0.75*n); a=Math.pow(a,1.4);
      const i=(y*96+x)*4; d[i]=220; d[i+1]=220; d[i+2]=230; d[i+3]=Math.min(255,a*200)|0;
    } g.putImageData(img,0,0); TEX.smoke=c; }
  // spark streak
  { const c=mkCanvas(64),g=c.getContext('2d');
    const gr=g.createLinearGradient(0,32,64,32);
    gr.addColorStop(0,'rgba(255,255,255,0)'); gr.addColorStop(0.35,'rgba(255,255,255,.95)');
    gr.addColorStop(0.7,'rgba(255,255,200,.55)'); gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr; g.fillRect(0,24,64,16); TEX.spark=c; }
  // ring soft
  { const c=mkCanvas(128),g=c.getContext('2d');
    g.lineWidth=10; g.strokeStyle='#fff'; g.beginPath(); g.arc(64,64,46,0,7); g.stroke();
    g.globalCompositeOperation='destination-in';
    const gr=g.createRadialGradient(64,64,30,64,64,58);
    gr.addColorStop(0,'rgba(0,0,0,0)'); gr.addColorStop(0.55,'rgba(0,0,0,1)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(0,0,128,128); TEX.ring=c; }
  TEX.ok=1;
}

function tintDraw(tex,col,x,y,w,h,a,rot){
  if(!tex||a<=0) return;
  ctx.save(); ctx.globalAlpha=Math.min(1,a); ctx.translate(x,y); if(rot) ctx.rotate(rot);
  ctx.globalCompositeOperation='lighter';
  const key=tex._k||(tex._k={});
  let c=key[col];
  if(!c){ c=document.createElement('canvas'); c.width=tex.width; c.height=tex.height; const g=c.getContext('2d');
    g.drawImage(tex,0,0); g.globalCompositeOperation='source-in'; g.fillStyle=col; g.fillRect(0,0,c.width,c.height); key[col]=c; }
  ctx.drawImage(c,-w/2,-h/2,w,h);
  ctx.restore();
}

function pushO(o){
  if(!can()) return null;
  if(overlays.length>=MAXO) overlays.shift();
  overlays.push(o); return o;
}

function hexRgb(col){
  if(!col) return [255,255,255];
  if(col[0]==='#'){ const h=col.length===4?col.replace(/#(.)(.)(.)/,'#$1$1$2$2$3$3'):col;
    return [parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]; }
  const m=/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(col); return m?[+m[1],+m[2],+m[3]]:[255,255,255];
}

// ---------- 對外事件 ----------
function gateBurst(x,z,good,power){
  if(!can()) return; bake();
  const n=mul(good?14:10), col=good?'#7df9ff':'#ff5050', col2=good?'#ffd23f':'#ff8080';
  const big=1+(power||0)*0.15;
  pushO({k:'gate',x,z,t:0,dur:0.55,good:!!good,col,col2,big,seed:Math.random()*100});
  // 同步丟進 FX 粒子池（若存在）
  const FX=root.FX; if(!FX||!FX._vfxP) return;
  for(let i=0;i<n;i++){
    const a=Math.random()*6.28, v=0.4+Math.random()*1.2;
    FX._vfxP(good?'star':'debris', x, z, 0.4, Math.cos(a)*v*0.4, Math.sin(a)*v*5, 2+Math.random()*3, 0.45+Math.random()*0.3, good?8:6, i%2?col:col2, 8);
  }
  if(good) FX._vfxP('ring',x,z,0.2,0,0,0,0.4,0.28*big,col);
  else FX._vfxP('ring',x,z,0.2,0,0,0,0.35,0.22*big,col);
}

function hitBurst(kind,x,z,evo){
  if(!can()) return; bake();
  const m=evo?1.35:1;
  pushO({k:'hit',kind:kind||'phys',x,z,t:0,dur:0.38,m,seed:Math.random()*90});
  const FX=root.FX; if(!FX||!FX._vfxP) return;
  const cols={fireball:'#ff8a1a',ice:'#8ff0ff',lightning:'#f4ff3a',arcane:'#b44dff',poison:'#6ee03a',laser:'#ff3fb0',
    meteor:'#ff3a1e',missile:'#ff9a3c',boomerang:'#2ee69a',saw:'#d0d6de',holy:'#ffd23a',shock:'#e0b070',blackhole:'#6a3dff',gun:'#fff36b'};
  const col=cols[kind]||'#ffffff';
  const n=mul(evo?10:6);
  for(let i=0;i<n;i++){
    const a=Math.random()*6.28, v=0.5+Math.random()*1.4;
    FX._vfxP(i%3===0?'ember':'spark', x,z,0.35, Math.cos(a)*v*0.5, Math.sin(a)*v*5, 1+Math.random()*3, 0.28, 5*m, col, 7);
  }
  FX._vfxP('flash',x,z,0.35,0,0,0,0.22,42*m,col);
}

function deathBurst(x,z,col,big){
  if(!can()) return; bake();
  pushO({k:'death',x,z,t:0,dur:0.42,col:col||'#ffffff',big:big?1.7:1,seed:Math.random()*70});
  const FX=root.FX; if(!FX||!FX._vfxP) return;
  const n=mul(big?12:5);
  for(let i=0;i<n;i++){
    const a=Math.random()*6.28, v=0.6+Math.random();
    FX._vfxP(i%2?'smoke':'spark', x,z,0.3, Math.cos(a)*v*0.35, Math.sin(a)*v*4, 1+Math.random()*2, 0.4, i%2?18:5, col||'#5fae3a', 5);
  }
  FX._vfxP('ring',x,z,0.15,0,0,0,0.32,0.18*(big?1.5:1),col||'#ffffff');
}

function bossImpact(kind){
  if(!can()) return; bake();
  const map={ult:'#ff2040',slam:'#ffb347',unlock:'#9fe8ff',qte:'#ffd23f',death:'#ffffff'};
  const col=map[kind]||'#ffffff';
  impactFlash(col, kind==='death'?0.7:0.45, kind==='death'?0.55:0.32);
  pushO({k:'boss',kind:kind||'ult',x:0,z:(getG&&getG()?getG().z:0)+8,t:0,dur:kind==='death'?1.1:0.7,col,seed:Math.random()*40});
}

function impactFlash(col,a,dur){
  if(!can()) return;
  const aa=Math.min(0.55,a||0.35);
  chrom={t:0,dur:dur||0.35,a:aa,col:col||'#ffffff',shift:Math.max(2,3.2*D())};
  if(glPass&&glPass.ok) glPass.flash(col,aa*0.85,dur);
}

function shieldBurst(x,z){
  if(!can()) return; bake();
  pushO({k:'shield',x,z,t:0,dur:0.5,seed:Math.random()*50});
}

// ---------- 更新／繪製 ----------
function update(dt){
  if(chrom){ chrom.t+=dt; if(chrom.t>=chrom.dur) chrom=null; }
  for(let i=overlays.length-1;i>=0;i--){ overlays[i].t+=dt; if(overlays[i].t>=overlays[i].dur) overlays.splice(i,1); }
  if(glPass&&glPass.ok) glPass.update(dt);
}

function drawWorld(t){
  if(!can()||!overlays.length) return;
  bake();
  const d=D();
  ctx.save();
  for(const o of overlays){
    const k=Math.min(1,o.t/o.dur), fade=1-k, p=proj(o.z,o.x,0.35); if(p.d<-2) continue;
    const S=Math.max(0.35,p.s)*d;
    switch(o.k){
    case 'gate': {
      const R=(48+k*90)*S*o.big;
      tintDraw(TEX.corona,o.col,p.x,p.y-R*0.15,R*2.2,R*2.2,0.55*fade);
      tintDraw(TEX.ring,o.col2,p.x,p.y,R*1.6*(0.6+k),R*0.9*(0.6+k),0.85*fade);
      tintDraw(TEX.glow,o.good?'#ffffff':o.col,p.x,p.y-10*S,R*0.9,R*0.9,0.7*fade*(o.good?1:0.6));
      // 上升星屑／裂片
      ctx.globalCompositeOperation='lighter';
      for(let i=0;i<(QMAP[Q]>=3?10:6);i++){
        const ang=o.seed+i*0.7, rr=R*(0.2+0.6*((i*37)%10)/10)*k;
        const x=p.x+Math.cos(ang)*rr, y=p.y-k*40*S+Math.sin(ang*1.3)*rr*0.35;
        tintDraw(TEX.spark,i%2?o.col:o.col2,x,y,18*S,6*S,fade,ang);
      }
      break; }
    case 'hit': {
      const R=(36+k*70)*S*o.m;
      const col=({fireball:'#ff8a1a',ice:'#8ff0ff',lightning:'#f4ff3a',arcane:'#b44dff',poison:'#6ee03a',laser:'#ff3fb0',
        meteor:'#ff3a1e',missile:'#ff9a3c',holy:'#ffd23a',shock:'#e0b070',blackhole:'#c8a8ff'}[o.kind])||'#ffffff';
      tintDraw(TEX.corona,col,p.x,p.y,R*2,R*2,0.65*fade);
      tintDraw(TEX.glow,'#ffffff',p.x,p.y,R*0.7,R*0.7,0.8*fade);
      // 刀光弧
      ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=fade;
      ctx.strokeStyle='#ffffff'; ctx.lineWidth=Math.max(2,3.5*S); ctx.beginPath();
      ctx.arc(p.x,p.y,R*0.55,-1.4+o.seed*0.01,1.1*(1.2-k)); ctx.stroke();
      ctx.strokeStyle=col; ctx.lineWidth=Math.max(1.2,2*S); ctx.stroke();
      break; }
    case 'death': {
      const R=(30+k*80)*S*o.big;
      tintDraw(TEX.ring,o.col,p.x,p.y,R*1.8,R*1.0,0.75*fade);
      tintDraw(TEX.smoke,'#8a9a7a',p.x,p.y-8*S,R*1.4,R*1.4,0.45*fade);
      tintDraw(TEX.glow,o.col,p.x,p.y,R*0.8,R*0.8,0.55*fade);
      break; }
    case 'boss': {
      const R=(70+k*160)*S;
      tintDraw(TEX.corona,o.col,p.x,p.y-20*S,R*2.4,R*2.4,0.5*fade);
      tintDraw(TEX.ring,'#ffffff',p.x,p.y,R*(0.5+k),R*0.55*(0.5+k),0.9*fade);
      if(o.kind==='death'){
        tintDraw(TEX.ring,o.col,p.x,p.y,R*(0.2+k*1.3),R*0.7*(0.2+k*1.3),0.7*fade);
        tintDraw(TEX.glow,'#ffffff',p.x,p.y,R*0.6,R*0.6,0.85*fade);
      }
      break; }
    case 'shield': {
      const R=(40+Math.sin(o.t*18)*6)*S;
      tintDraw(TEX.ring,'#9fd0ff',p.x,p.y-20*S,R*2.2,R*2.6,0.7*fade);
      tintDraw(TEX.glow,'#cfefff',p.x,p.y-20*S,R*1.4,R*1.6,0.55*fade);
      break; }
    }
  }
  ctx.restore();
  ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over'; ctx.filter='none';
}

function drawScreen(){
  if(!can()) return;
  const W=ctx.canvas.width, H=ctx.canvas.height;
  if(chrom){
    const k=chrom.t/chrom.dur, a=chrom.a*(1-k)*(1-k*0.3), sh=chrom.shift*(1-k);
    // 色差衝擊幀（分 RGB 位移）
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=a*0.55;
    ctx.fillStyle='rgba(255,60,80,1)'; ctx.fillRect(-sh,0,W,H);
    ctx.fillStyle='rgba(60,220,255,1)'; ctx.fillRect(sh,0,W,H);
    ctx.globalAlpha=a*0.35;
    ctx.fillStyle=chrom.col; ctx.fillRect(0,0,W,H);
    // 十字高光
    ctx.globalAlpha=a*0.65;
    const cx=W*0.5, cy=H*0.42, L=Math.max(W,H)*0.55*(1-k*0.5);
    ctx.strokeStyle='#ffffff'; ctx.lineWidth=Math.max(2,3*D())*(1-k);
    ctx.beginPath(); ctx.moveTo(cx-L,cy); ctx.lineTo(cx+L,cy); ctx.moveTo(cx,cy-L*0.35); ctx.lineTo(cx,cy+L*0.35); ctx.stroke();
    ctx.restore();
  }
  if(glPass&&glPass.ok) glPass.draw();
}

// ---------- 可選 WebGL2 全螢幕加色閃（失敗則靜默）----------
function initGL(host){
  try{
    const c=document.createElement('canvas');
    c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;mix-blend-mode:screen';
    host.appendChild(c);
    const gl=c.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
    if(!gl){ host.removeChild(c); return null; }
    const vs=`#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;
    const fs=`#version 300 es
precision mediump float; uniform vec3 uCol; uniform float uA; uniform vec2 uRes; out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy/max(uRes,vec2(1.)); float d=length((uv-vec2(0.5,0.42))*vec2(1.0,1.25));
  float a=uA*smoothstep(0.75,0.0,d); o=vec4(uCol*a,a); }`;
    function sh(t,s){ const x=gl.createShader(t); gl.shaderSource(x,s); gl.compileShader(x); if(!gl.getShaderParameter(x,gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(x); return x; }
    const p=gl.createProgram(); gl.attachShader(p,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw gl.getProgramInfoLog(p);
    const buf=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(p,'a'); const uCol=gl.getUniformLocation(p,'uCol'), uA=gl.getUniformLocation(p,'uA'), uRes=gl.getUniformLocation(p,'uRes');
    let flash={a:0,t:0,dur:0.3,rgb:[1,1,1]};
    function resize(){ const r=host.getBoundingClientRect(), d=Math.min(devicePixelRatio||1,1.5); c.width=Math.max(1,r.width*d)|0; c.height=Math.max(1,r.height*d)|0; }
    resize(); addEventListener('resize',resize);
    return {
      ok:1,
      flash(col,a,dur){ const rgb=hexRgb(col); flash={a:Math.min(0.55,a||0.35),t:0,dur:dur||0.35,rgb:[rgb[0]/255,rgb[1]/255,rgb[2]/255]}; },
      update(dt){ if(flash.a>0){ flash.t+=dt; if(flash.t>=flash.dur) flash.a=0; } },
      draw(){
        if(flash.a<=0){ gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
        const a=flash.a*(1-flash.t/flash.dur);
        gl.viewport(0,0,c.width,c.height); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
        gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER,buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
        gl.uniform3fv(uCol,flash.rgb); gl.uniform1f(uA,a*0.7); gl.uniform2f(uRes,c.width,c.height); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      },
      lose(){ try{ host.removeChild(c); }catch(e){} }
    };
  }catch(e){ return null; }
}

// ---------- 品質 UI ----------
function setQuality(q){ if(!(q in QMAP)) return; Q=q; localStorage.setItem(KEY,q); if(Q==='off'){ overlays.length=0; chrom=null; } syncUI(); }
function getQuality(){ return Q; }
function cycleQuality(){ const order=['high','med','low','off']; setQuality(order[(order.indexOf(Q)+1)%order.length]); }
function syncUI(){ const b=document.getElementById('bVfx'); if(b) b.textContent='特效 '+QLABEL[Q]; }

function mountUI(){
  if(document.getElementById('bVfx')) return;
  const mute=document.getElementById('bMute');
  const b=document.createElement('button'); b.id='bVfx'; b.title='特效品質（影響粒子與衝擊閃，不改數值）';
  b.style.cssText='position:absolute;top:calc(50px + var(--safe-area-inset-top,0px));right:52px;min-width:0;padding:4px 8px;background:#0006;color:#fff;font-size:12px;font-weight:700';
  b.onclick=function(e){ e.stopPropagation(); cycleQuality(); };
  (document.getElementById('wrap')||document.body).appendChild(b);
  // 攻略頁說明
  const guide=document.getElementById('guide');
  if(guide&&!document.getElementById('vfxHelp')){
    const d=document.createElement('div'); d.id='vfxHelp'; d.style.cssText='max-width:360px;font-size:13px;opacity:.9;margin:6px 0;text-align:left';
    d.innerHTML='<b>特效品質</b>：畫面右上可切換 高／中／低／關。低階機建議「中」或「低」。WebGL 不可用時自動退回 2D。';
    const back=document.getElementById('bGuideBack'); if(back) guide.insertBefore(d,back); else guide.appendChild(d);
  }
  // 製作名單補一行
  const cred=document.getElementById('credits');
  if(cred&&!document.getElementById('vfxCred')){
    const box=cred.querySelector('div'); if(box){ const n=document.createElement('div'); n.id='vfxCred';
      n.innerHTML='<br><b>程序化特效靈感</b><br>視覺語彙參考 00GameDevs VFX Library（MIT；本專案為自製 Canvas／WebGL2 實作，未直接引入其 Three.js 模組）。詳見 THIRD_PARTY_NOTICES.md';
      box.appendChild(n); }
  }
  syncUI();
}

function init(opt){
  ctx=opt.ctx; proj=opt.proj; getG=opt.getG; if(opt.getD) getD=opt.getD;
  bake();
  const host=document.getElementById('wrap');
  if(host && Q!=='off') glPass=initGL(host);
  // 與 FX 接線：暴露粒子入口、包裝既有 API
  const FX=root.FX;
  if(FX){
    // 內部粒子入口（fx.js 會掛上 _vfxP）
    const _pop=FX.pop, _sf=FX.screenFlash, _hit=FX.hitFx, _draw=FX.draw, _upd=FX.update, _clr=FX.clear;
    FX.pop=function(x,z,col,big){ _pop(x,z,col,big); deathBurst(x,z,col,big); };
    FX.screenFlash=function(col,a){ _sf(col,a); impactFlash(col,a,0.38); };
    FX.hitFx=function(kind,x,z,evo,miss){ _hit(kind,x,z,evo,miss); if(!miss) hitBurst(kind,x,z,evo); };
    FX.update=function(dt,burstFn){ _upd(dt,burstFn); update(dt); };
    FX.draw=function(t){ _draw(t); drawWorld(t); drawScreen(); };
    FX.clear=function(){ _clr(); overlays.length=0; chrom=null; };
    FX.gateBurst=gateBurst; FX.bossImpact=bossImpact; FX.shieldBurst=shieldBurst; FX.impactFlash=impactFlash;
  }
  mountUI();
  // demo：?vfxdemo=1 自動預覽
  try{
    const u=new URLSearchParams(location.search);
    if(u.get('vfxdemo')) setTimeout(runDemo,400);
  }catch(e){}
}

function runDemo(){
  if(!can()) return;
  const G=getG&&getG(); const z=(G&&G.z)||0, x=(G&&G.x)||0;
  gateBurst(x,z+2,true,2); setTimeout(()=>gateBurst(x,z+2,false,1),500);
  setTimeout(()=>hitBurst('fireball',x,z+6,1),900);
  setTimeout(()=>hitBurst('lightning',x+0.2,z+8,0),1200);
  setTimeout(()=>hitBurst('arcane',-0.2,z+7,1),1400);
  setTimeout(()=>deathBurst(x,z+5,'#7dff6a',1),1700);
  setTimeout(()=>bossImpact('death'),2100);
  setTimeout(()=>shieldBurst(x,z+1),2600);
}

const VFXpro={init,setQuality,getQuality,cycleQuality,gateBurst,hitBurst,deathBurst,bossImpact,shieldBurst,impactFlash,update,drawWorld,drawScreen,QLABEL,get counts(){ return {overlays:overlays.length,q:Q,gl:!!(glPass&&glPass.ok)}; }};
root.VFXpro=VFXpro;
})(this);
