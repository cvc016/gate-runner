// 程序化 VFX：透明 WebGL2 GLSL overlay（FBM 火焰、極座標電漿、SDF 衝擊環、ACES）
// 技法改編自 MIT 授權 00GameDevs-VFX-Library 的 flame erosion / heatedRock / FBM，未引入 Three.js runtime。
// WebGL2 失敗或 context lost → Canvas 2D。全螢幕閃光峰值 alpha ≤ 0.22，同時只保留一發。
(function(root){
'use strict';
const KEY='gr_vfx_quality';
const QMAP={high:3,med:2,low:1,off:0};
const QLABEL={high:'高',med:'中',low:'低',off:'關'};
const FLASH_CAP=0.22;
let Q=localStorage.getItem(KEY); if(!(Q in QMAP)) Q='high';

let ctx=null, proj=null, getG=null, getD=()=>1;
const FXS=[]; const MAXFX=12;
  const SPARKS=[]; const MAXSP=40;
let flash=null;
let glx=null, useGL=true, clock=0, lastHit={};

function qn(){ return QMAP[Q]||0; }
function can(){ return qn()>0 && ctx && proj; }
function D(){ return Math.min(2, getD()||1); }
function hexRgb(col){
  if(!col) return [1,0.72,0.32];
  if(col[0]==='#'){ let h=col.length===4?('#'+col[1]+col[1]+col[2]+col[2]+col[3]+col[3]):col;
    return [parseInt(h.slice(1,3),16)/255, parseInt(h.slice(3,5),16)/255, parseInt(h.slice(5,7),16)/255]; }
  const m=/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(col); return m?[m[1]/255,m[2]/255,m[3]/255]:[1,0.72,0.32];
}
function push(o){
  if(!can()) return null;
  if(FXS.length>=MAXFX) FXS.shift();
  FXS.push(o); return o;
}
function spark(x,z,h,col,n,spd){
  if(!can()) return;
  const c=col||[1,0.55,0.12]; n=Math.min(n||6, qn()===1?4:qn()===2?7:n||6);
  for(let i=0;i<n && SPARKS.length<MAXSP;i++){
    const a=Math.random()*6.283, v=(spd||1)*(0.45+Math.random());
    SPARKS.push({x,z,h:h||0.35,vx:Math.cos(a)*v*0.34,vz:Math.sin(a)*v*2.8,vh:1.8+Math.random()*3.0,life:0.28+Math.random()*0.26,max:0.54,col:c,sz:1.4+Math.random()*1.8});
  }
}

const T={fire:1,bolt:2,arcane:3,gateG:4,gateB:5,shield:6,death:7,boss:8,ult:9,hit:10};

function gateBurst(x,z,good,power){
  if(!can()) return;
  const G=getG&&getG();
  let half=0.48;
  if(G&&G.lv&&G.lv.rows){
    const row=G.lv.rows.find(r=>Math.abs((r.z||0)-z)<0.8);
    const n=row&&row.gates?row.gates.length:2;
    half=1/Math.max(1,n);
  }
  const p=proj(z,x,0.42), p2=proj(z,x+half,0.42);
  const gw=Math.max(36, Math.abs(p2.x-p.x));
  push({ty:good?T.gateG:T.gateB,x,z,h:0.42,t:0,dur:0.52,seed:Math.random()*40,pow:1+(power||0)*0.05,r:Math.max(78, gw*1.35),gw,col:good?[0.08,0.92,0.58]:[0.95,0.14,0.16]});
  spark(x,z,0.32,good?[0.28,1,0.74]:[1,0.28,0.18], good?12:10, 1.2);
}
function hitBurst(kind,x,z,evo){
  if(!can()) return;
  const key=kind+'|'+x.toFixed(2)+'|'+z.toFixed(2);
  const now=clock; if(lastHit[key]!=null && now-lastHit[key]<0.05) return; lastHit[key]=now;
  if(kind==='fireball'){
    push({ty:T.fire,x,z,h:0.46,t:0,dur:0.74,seed:Math.random()*50,pow:evo?1.04:1,r:72,col:[1,0.42,0.04],impact:1});
    spark(x,z,0.46,[1,0.58,0.1],16,2.6);
  } else if(kind==='lightning'){
    push({ty:T.bolt,x,z,h:0.42,t:0,dur:0.34,seed:Math.random()*50,pow:1,r:46,col:[0.55,0.92,1]});
    spark(x,z,0.4,[0.55,0.9,1],12,2.6);
  } else if(kind==='arcane'){
    push({ty:T.arcane,x,z,h:0.44,t:0,dur:0.88,seed:Math.random()*50,pow:evo?1.05:1,r:86,col:[0.72,0.1,0.95]});
    spark(x,z,0.42,[0.92,0.42,1],16,1.7);
  } else {
    push({ty:T.hit,x,z,h:0.32,t:0,dur:0.28,seed:Math.random()*20,pow:1,r:42,col:[1,0.82,0.4]});
  }
}
function deathBurst(x,z,col,big){
  if(!can()) return;
  push({ty:T.death,x,z,h:0.4,t:0,dur:0.42,seed:Math.random()*30,pow:big?1.04:1,r:big?54:46,col:[1,0.82,0.38]});
  spark(x,z,0.36,[1,0.74,0.28], big?10:7, 1.8);
}
function bossImpact(kind){
  if(!can()) return;
  const G=getG&&getG();
  const z=G&&G.lv&&G.lv.boss?G.lv.boss.z:((G&&G.z)||0)+12;
  const warm=kind==='ult'?[1,0.32,0.16]:[1,0.5,0.12];
  push({ty:T.boss,x:0,z,h:0.62,t:0,dur:kind==='death'?1.08:0.64,seed:Math.random()*20,pow:kind==='death'?1.06:1,r:kind==='death'?172:124,col:warm,ca:1});
  spark(0,z,0.78,[1,0.58,0.12],22,3.6);
  impactFlash(kind==='ult'?'#ff7048':'#ffb060', 0.14, 0.16);
}
function shieldBurst(x,z){
  if(!can()) return;
  push({ty:T.shield,x,z,h:0.38,t:0,dur:0.82,seed:1,pow:1,r:86,col:[0.16,0.84,1]});
}
function ultBurst(kind){
  if(!can()) return;
  const G=getG&&getG();
  const col=kind==='meteor'?[1,0.42,0.12]:kind==='storm'?[0.42,0.82,1]:kind==='blizzard'?[0.62,0.9,1]:[1,0.78,0.28];
  push({ty:T.ult,x:(G&&G.x)||0,z:((G&&G.z)||0)+10,h:0.05,t:0,dur:0.98,seed:Math.random()*10,pow:1.06,r:252,col,ca:1});
  impactFlash(kind==='storm'?'#7ec8ff':kind==='meteor'?'#ffb060':'#ffe08a', 0.12, 0.16);
}
function impactFlash(col,a,dur){
  const aa=Math.min(FLASH_CAP, Math.max(0, a==null?0.14:a));
  const FX=root.FX;
  if(FX && FX.screenFlash && FX._vfxHooked){ FX.screenFlash(col, aa); if(flash) flash.dur=Math.min(0.2, dur||0.16); return; }
  if(!can()) return;
  flash={col:col||'#ffd0a0', a:aa, t:0, dur:Math.min(0.2, dur||0.16)};
}

function update(dt){
  clock+=dt;
  if(flash){ flash.t+=dt; if(flash.t>=flash.dur) flash=null; }
  for(let i=FXS.length-1;i>=0;i--){ FXS[i].t+=dt; if(FXS[i].t>=FXS[i].dur) FXS.splice(i,1); }
  for(let i=SPARKS.length-1;i>=0;i--){
    const p=SPARKS[i]; p.life-=dt;
    if(p.life<=0){ SPARKS.splice(i,1); continue; }
    p.x+=p.vx*dt; p.z+=p.vz*dt; p.h+=p.vh*dt; p.vh-=6*dt; if(p.h<0){ p.h=0; p.vh*=-0.28; }
  }
}
function screenOf(o){ return proj(o.z, o.x, o.h||0.3); }

function liveFires(){
  const out=[];
  const FX=root.FX; if(!FX||!FX.effects||!can()) return out;
  for(const e of FX.effects){
    if(e.type!=='fireball' || e.done) continue;
    const k=Math.min(1, e.t/Math.max(0.01, e.dur*e.hitAt));
    for(const g of (e.tg||[]).slice(0,3)){
      const x=e.x+(g.x-e.x)*k, z=e.z+(g.z-e.z)*k, h=0.32+Math.sin(k*Math.PI)*0.72;
      out.push({ty:T.fire,x,z,h,t:e.t,dur:e.dur,seed:e.seed,pow:e.evo?1.04:1,r:34,col:[1,0.44,0.06],fly:1});
    }
  }
  return out;
}
function liveOrbs(){
  const out=[];
  const FX=root.FX; if(!FX||!FX.effects||!can()) return out;
  for(const e of FX.effects){
    if(e.type!=='arcane' || e.done) continue;
    const k=Math.min(1, e.t/Math.max(0.01, e.dur*e.hitAt));
    (e.tg||[]).slice(0,3).forEach((g,j)=>{
      const side=(j%2?1:-1)*(0.55+j*0.08);
      const x=e.x+(g.x-e.x)*k+Math.sin(k*Math.PI)*side*0.5;
      const z=e.z+(g.z-e.z)*k;
      out.push({ty:T.arcane,x,z,h:0.4+Math.sin(k*Math.PI)*0.55,t:e.t,dur:e.dur,seed:e.seed+j,pow:0.72,r:36,col:[0.72,0.16,0.98],fly:1});
    });
  }
  return out;
}

const VS=`#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

const FS=`#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform int uN;
uniform int uOct;
uniform vec4 uA[12];
uniform vec4 uB[12];
uniform vec3 uC[12];
uniform vec3 uFlashCol;
uniform float uFlashA;
uniform sampler2D uScene;
uniform float uCA;
uniform vec2 uCAPos;
uniform float uCARad;
out vec4 o;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
vec3 permute(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C=vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i=floor(v+dot(v, C.yy));
  vec2 x0=v-i+dot(i, C.xx);
  vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
  vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1;
  i=mod(i, 289.0);
  vec3 p=permute(permute(i.y+vec3(0.0, i1.y, 1.0))+i.x+vec3(0.0, i1.x, 1.0));
  vec3 m=max(0.5-vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m=m*m; m=m*m;
  vec3 x=2.0*fract(p*C.www)-1.0;
  vec3 h=abs(x)-0.5;
  vec3 ox=floor(x+0.5);
  vec3 a0=x-ox;
  m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
  vec3 g;
  g.x=a0.x*x0.x+h.x*x0.y;
  g.yz=a0.yz*x12.xz+h.yz*x12.yw;
  return 130.0*dot(m, g);
}
float fbm(vec2 p){
  float v=0.0, a=0.5;
  for(int i=0;i<4;i++){ if(i>=uOct) break; v+=a*snoise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; }
  return v*0.5+0.5;
}
// 改編 00GameDevs flame erosion：沿流向扭曲，再用寬／細噪聲侵蝕輪廓
vec3 flameErosion(vec2 uv, float t, float seed){
  vec2 p=vec2(uv.x+uv.y*0.55, uv.y);
  float warp=noise(p*vec2(3.2,2.6)+vec2(seed, t*-0.34));
  p.x+=(warp-0.5)*0.62;
  float broad=fbm(p*vec2(3.3,2.0)+vec2(seed*3.7, -t*1.05));
  float fine=noise(p*vec2(9.2,4.8)+vec2(seed*7.1, -t*1.55));
  float erosion=broad*0.7+fine*0.3;
  float interior=1.0-abs(uv.x*2.0-1.0);
  float shape=interior-(1.0-erosion)*0.58;
  float mask=smoothstep(-0.03, 0.1, shape);
  float heat=clamp(shape*0.85+broad*0.32, 0.0, 1.0);
  return vec3(mask, heat, erosion);
}
vec3 heatedRock(float heat, float seed){
  // 改編 starfire heatedRock／fireColor：熱噪聲推高飽和，峰值停在琥珀／金，不爬到近白。
  float thermal=noise(vec2(heat*6.0+seed, heat*3.1-seed));
  float hot=clamp(heat*(0.55+0.45*thermal), 0.0, 1.0);
  vec3 red=mix(vec3(0.42,0.012,0.003), vec3(1.0,0.18,0.004), smoothstep(0.08,0.42,hot));
  vec3 org=mix(red, vec3(1.0,0.46,0.02), smoothstep(0.38,0.68,hot));
  return mix(org, vec3(1.0,0.82,0.08), smoothstep(0.64,0.96,hot));
}
vec3 flameColor(float heat){ return heatedRock(heat, 0.0); }
vec3 aces(vec3 x){
  return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0);
}
float sdRing(float r, float rad, float w){ return abs(r-rad)-w; }
float hexDist(vec2 p){
  p=abs(p);
  return max(dot(p, vec2(0.8660254, 0.5)), p.y);
}
float sdBox(vec2 p, vec2 b){
  vec2 d=abs(p)-b;
  return length(max(d,0.0))+min(max(d.x,d.y),0.0);
}
float seedSafe(float v){ return v; }

float flameTongue(vec2 q, float seed, float t, float xoff, float tall, float wide){
  // 改編 flameMagicBolt 舌焰：軸向收尖、FBM 撕邊，邊緣保持半透明。
  float h=q.y/max(tall,0.001);
  if(h<-0.08 || h>1.18) return 0.0;
  float n=fbm(vec2((q.x-xoff)*5.6+seed, q.y*3.4-t*1.85));
  float fine=noise(vec2((q.x-xoff)*12.0+seed*1.7, q.y*6.4-t*2.3));
  float width=wide*(1.0-pow(clamp(h,0.0,1.0), 1.28))*(0.55+0.55*n+0.2*fine);
  float sway=(n-0.5)*wide*0.7+(fine-0.5)*wide*0.28;
  float across=abs(q.x-xoff+sway);
  float edge=1.0-smoothstep(width*0.12, width*1.05, across);
  float root=smoothstep(-0.06, 0.08, h);
  float tip=1.0-smoothstep(0.42, 1.05, h);
  float tear=smoothstep(0.22, 0.7, n*0.72+fine*0.38);
  return edge*root*tip*mix(0.35, 1.0, tear);
}

vec4 fireball(vec2 p, float rad, float age, float seed, float fade, float fly){
  // 改編 flameMagicBolt：Cartesian domain-warp FBM 撕邊，核心停在琥珀金，殭屍剪影可讀。
  vec2 q=vec2(p.x, -p.y)/max(rad,1.0);
  float t=uTime*1.9+seed;
  vec2 warp=vec2(
    fbm(q*2.1+vec2(seed, -t*0.72)),
    fbm(q*2.1+vec2(seed+5.2, t*0.46))
  )-0.5;
  vec2 w=q+warp*(fly>0.5?0.34:0.62);
  float tall=fly>0.5?1.12:1.78;
  float wide=fly>0.5?0.16:0.175;
  float wispN=fbm((w+warp*0.7)*2.55+vec2(seed*0.2, -t*0.9));
  float fine=fbm(w*5.1+vec2(seed, -t*1.45));
  float radial=length(vec2(w.x*1.18, (w.y-0.12)*0.7));
  float mask=(1.0-smoothstep(0.12, 0.98, radial+(wispN-0.46)*0.62));
  float erode=smoothstep(0.22+age*0.28, 0.62+age*0.18, wispN+(1.0-radial)*0.28);
  float plume=mask*erode*smoothstep(-0.08, 0.06, w.y)*smoothstep(tall+0.1, 0.16, w.y);
  float flame=0.0;
  flame=max(flame, flameTongue(w, seed, t, -0.1, tall*0.98, wide));
  flame=max(flame, flameTongue(w, seed+2.4, t, 0.02, tall, wide*1.08));
  flame=max(flame, flameTongue(w, seed+4.8, t, 0.16, tall*0.82, wide*0.86));
  if(fly<0.5){
    flame=max(flame, flameTongue(w, seed+7.1, t, -0.24, tall*0.64, wide*0.72));
    flame=max(flame, flameTongue(w, seed+9.0, t, 0.26, tall*0.56, wide*0.66));
  }
  float body=max(plume*0.28, flame);
  body*=1.0-smoothstep(0.34, 0.98, age)*0.22;
  float coreR=fly>0.5?0.12:0.18;
  float core=smoothstep(coreR, 0.0, length((w-vec2(0.0,0.02))*vec2(1.25,1.35)));
  float heat=clamp(core*1.45+body*(0.62+0.38*wispN)+fine*body*0.18, 0.0, 1.0);
  vec3 col=heatedRock(heat, seed);
  col=mix(col, vec3(1.0,0.9,0.22), core*0.92);
  col=mix(vec3(1.0,0.28,0.02), col, smoothstep(0.04, 0.2, heat));
  float sparks=0.0;
  int sc=fly>0.5?7:16;
  for(int i=0;i<16;i++){
    if(i>=sc) break;
    float fi=float(i);
    float sa=seed+fi*0.41+age*8.4;
    float dist=(0.12+age*(fly>0.5?0.32:0.78))*(0.25+0.75*hash(vec2(fi,seed)));
    vec2 sp=vec2(cos(sa)*1.15, abs(sin(sa))*1.35+0.08)*dist;
    float sz=0.022+0.018*hash(vec2(fi,seed+2.0));
    sparks+=smoothstep(sz, 0.0, length(w-sp));
  }
  col=mix(col, vec3(1.0,0.76,0.14), clamp(sparks,0.0,1.0));
  float scorch=0.0;
  if(fly<0.5){
    float rr=length(vec2(q.x, q.y*2.5));
    float crack=1.0-abs(fbm(q*6.4+seed)*2.0-1.0);
    scorch=smoothstep(0.32, 0.04, rr)*(1.0-age*0.45)*(0.08+0.12*pow(crack, 3.0));
  }
  float glow=exp(-length(w)*4.2)*0.16*(body+core);
  // 舌焰為主、團塊為輔，命中點仍看得到敵人輪廓。
  float a=(body*smoothstep(0.1, 0.32, heat)*1.35+plume*0.04+core*1.35+sparks*1.2+scorch*0.18+glow)*fade;
  if(fly>0.5) a*=0.9;
  col=mix(col, vec3(0.28,0.06,0.01), scorch*0.55);
  return vec4(col, clamp(a,0.0,0.84));
}

vec4 shock(vec2 p, float rad, float age, float fade, vec3 tint, float thick){
  float r=length(p);
  float ringR=rad*(0.18+age*1.02);
  float d=sdRing(r, ringR, thick*(1.0-age*0.4));
  float ring=1.0-smoothstep(0.0, thick*1.4, max(d,0.0));
  float glow=exp(-max(d,0.0)*0.16)*0.18;
  return vec4(tint, clamp((ring*0.8+glow)*fade, 0.0, 0.62));
}

vec4 boltHit(vec2 p, float rad, float age, float seed, float fade){
  float r=length(p);
  float rr=r/max(rad,1.0);
  float core=smoothstep(0.045, 0.0, rr)*(1.0-age*0.45);
  float ang=atan(p.y,p.x);
  float jag=0.0;
  for(int i=0;i<8;i++){
    float fi=float(i);
    float a=seed+fi*0.78+uTime*16.0;
    float beam=abs(sin(ang-a));
    float jagN=noise(vec2(ang*8.0+fi, rr*18.0-uTime*12.0));
    float kink=smoothstep(0.028, 0.0, beam+(jagN-0.5)*0.05);
    jag+=kink*smoothstep(0.92, 0.04, rr)*(0.4+0.6*jagN)*(1.0-age*0.7);
  }
  float glow=exp(-rr*11.0)*0.2;
  float aura=exp(-rr*6.2)*0.08;
  vec3 col=mix(vec3(0.38,0.12,0.95), vec3(0.18,0.9,1.0), glow+core*0.4+jag*0.3);
  col=mix(col, vec3(0.86,0.97,1.0), core*0.8);
  float sparks=0.0;
  for(int i=0;i<14;i++){
    float fi=float(i);
    float sa=seed+fi*0.46+age*13.0;
    vec2 sp=vec2(cos(sa), sin(sa))*rad*(0.12+age*0.7)*(0.35+0.65*hash(vec2(fi,seed)));
    sparks+=smoothstep(rad*0.02, 0.0, length(p-sp));
  }
  float a=(core*0.82+jag*0.78+glow*0.28+aura+sparks*1.05)*fade;
  return vec4(col, clamp(a,0.0,0.8));
}

vec4 arcane(vec2 p, float rad, float age, float seed, float fade, float fly){
  vec2 q=p/max(rad,1.0);
  float spin=uTime*(fly>0.5?5.2:3.6)+seed;
  vec2 warp=vec2(fbm(q*2.4+vec2(seed, spin*0.2)), fbm(q*2.4+vec2(seed+3.4, -spin*0.16)))-0.5;
  vec2 w=q+warp*0.22;
  float wr=length(w);
  float ang=atan(w.y, w.x);
  float n=fbm(w*3.6+vec2(spin*0.24, -uTime*0.9));
  float fine=fbm(w*6.4+vec2(-spin*0.32, uTime*0.6));
  // 渦流只留撕開的緞帶，中心鏤空，殭屍剪影才看得到。
  float swirl=ang*3.0-spin*1.45+wr*8.2+(n-0.5)*2.4;
  float band=0.5+0.5*sin(swirl);
  float vortex=smoothstep(0.7, 0.98, band)*smoothstep(0.98, 0.22, wr)*smoothstep(0.16, 0.3, wr);
  vortex*=0.42+0.4*fine;
  float ringR=0.58+0.025*sin(spin)+(n-0.5)*0.04;
  float ring=1.0-smoothstep(0.0, 0.038, abs(wr-ringR));
  float ring2=1.0-smoothstep(0.0, 0.03, abs(wr-(0.36+0.018*sin(spin*1.4))));
  float rune=0.0;
  for(int i=0;i<8;i++){
    float fi=float(i);
    float a0=fi*0.785+spin*0.5;
    float da=abs(atan(sin(ang-a0), cos(ang-a0)));
    rune+=smoothstep(0.09, 0.0, da)*smoothstep(0.04, 0.0, abs(wr-0.6));
    rune+=smoothstep(0.05, 0.0, abs(wr-0.6))*smoothstep(0.035, 0.0, abs(da-0.18))*0.35;
  }
  rune=clamp(rune, 0.0, 1.0);
  float pulse=0.86+0.14*sin(uTime*16.0+seed);
  float core=smoothstep(fly>0.5?0.12:0.13, 0.0, wr)*pulse;
  float halo=exp(-wr*4.4)*0.08;
  float shards=0.0;
  if(fly<0.5){
    for(int i=0;i<12;i++){
      float fi=float(i);
      float sa=seed+fi*0.55+age*3.6+spin*0.12;
      vec2 sp=vec2(cos(sa), sin(sa)*0.76)*(0.3+age*0.62);
      vec2 d=q-sp;
      shards+=smoothstep(0.055, 0.0, abs(d.x)*2.1+abs(d.y)*0.55);
    }
  }
  float plasma=smoothstep(0.7, 0.28, wr)*smoothstep(0.58, 0.9, n)*0.1*smoothstep(0.1, 0.24, wr);
  vec3 col=mix(vec3(0.34,0.02,0.62), vec3(0.7,0.05,1.0), vortex+ring*0.5+ring2*0.35);
  col=mix(col, vec3(1.0,0.12,0.78), vortex*0.78+plasma);
  col=mix(col, vec3(1.0,0.62,0.98), core*0.9);
  col=mix(col, vec3(1.0,0.86,1.0), rune*0.95+ring*0.45);
  col=mix(col, vec3(0.98,0.7,1.0), clamp(shards,0.0,1.0));
  float a=(vortex*0.95+ring*1.9+ring2*1.35+rune*1.7+core*0.85+halo*0.08+shards*1.55+plasma*0.28)*fade;
  if(fly>0.5) a*=0.84;
  return vec4(col, clamp(a,0.0,0.82));
}

vec4 gateFx(vec2 p, float rad, float age, float fade, bool good, float wide){
  float w=max(wide*0.52, rad*0.34);
  float h=max(rad*0.2, 12.0);
  float d=sdBox(p, vec2(w, h));
  float flow=fbm(vec2(p.x*0.06+uTime*(good?2.2:-1.8), p.y*0.06-uTime*2.5));
  // 細邊貼閘門，衝擊波沿邊緣外擴，不做成虛線選取圈。
  float rim=1.0-smoothstep(0.0, 1.6, abs(d));
  float rimCore=1.0-smoothstep(0.0, 0.7, abs(d));
  float waveR=4.0+age*min(rad*0.78, 64.0);
  float waveN=fbm(vec2(p.x*0.05+uTime*1.6, p.y*0.055-age*2.2));
  float wave=(1.0-smoothstep(0.0, 2.2, abs(d-waveR-(waveN-0.5)*4.0)))*(1.0-age*0.22);
  float shards=0.0;
  float rays=0.0;
  for(int i=0;i<16;i++){
    float fi=float(i);
    float side=fi<8.0?1.0:-1.0;
    float along=(mod(fi,8.0)-3.5)*0.18;
    vec2 origin=abs(p.x)>abs(p.y)*(w/max(h,1.0)) ? vec2(side*w, along*h) : vec2(along*w, side*h);
    vec2 dir=normalize(origin+vec2(0.001));
    float travel=8.0+age*(good?42.0:48.0)+fi*1.2;
    vec2 sp=origin+dir*travel;
    shards+=smoothstep(good?6.5:8.0, 0.0, length(p-sp))*(0.78+0.22*flow);
    float alongRay=dot(p-origin, dir);
    float perp=length((p-origin)-dir*alongRay);
    float jag=1.0+0.45*sin(alongRay*0.28+fi+uTime*7.0);
    float rayLen=good?22.0+age*28.0:26.0+age*32.0;
    rays+=smoothstep(1.7*jag, 0.0, perp)*smoothstep(1.0, 4.0, alongRay)*smoothstep(rayLen, 4.0, alongRay);
  }
  float shimmer=(0.45+0.55*flow)*rim;
  float glow=exp(-max(d,0.0)*0.07)*0.28*smoothstep(0.3, 4.0, d);
  float outside=smoothstep(-0.15, 1.8, d);
  vec3 col=good? mix(vec3(0.02,0.82,0.54), vec3(0.46,1.0,0.86), rimCore*0.5+wave*0.85+rays*0.55)
               : mix(vec3(0.94,0.06,0.04), vec3(1.0,0.48,0.12), rimCore*0.5+wave*0.8+shards*0.62);
  float a=(rim*1.15+rimCore*1.05+wave*1.55+shards*1.55+rays*1.4+shimmer*0.48+glow)*fade*max(outside, rimCore*0.85);
  return vec4(col, clamp(a,0.0,0.86));
}

vec4 shieldFx(vec2 p, float rad, float age, float fade){
  vec2 e=p/vec2(rad, rad*1.02);
  float hd=hexDist(e);
  float pulse=0.014*sin(uTime*6.0);
  float rim=1.0-smoothstep(0.0, 0.036, abs(hd-(0.94+pulse)));
  float glow=exp(-abs(hd-(0.94+pulse))*18.0)*0.72;
  float cells=smoothstep(0.045, 0.0, abs(fract(hd*9.0+uTime*0.5)-0.5)-0.44)*smoothstep(0.96, 0.7, hd)*0.36;
  float arc=1.0-smoothstep(0.0, 0.02, abs(length(e)-(0.66+0.016*sin(uTime*4.8+atan(e.y,e.x)*3.0))));
  float fill=smoothstep(0.92, 0.55, hd)*0.045;
  float n=fbm(e*3.6+vec2(uTime*0.55, -uTime*0.38));
  vec3 col=mix(vec3(0.04,0.76,1.0), vec3(0.74,0.98,1.0), rim*0.92+n*0.08);
  float a=(rim*1.85+glow*1.28+arc*0.9+cells+fill)*fade;
  return vec4(col, clamp(a,0.0,0.78));
}

vec4 deathFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  float r=length(p);
  float rr=r/max(rad,1.0);
  float core=smoothstep(0.2, 0.0, rr)*(1.0-age*0.28);
  float pop=smoothstep(0.5, 0.05, rr)*(1.0-age*0.62);
  float ring=1.0-smoothstep(0.0, 0.028, abs(rr-(0.18+age*0.95)));
  vec2 sp=vec2(p.x*0.9, p.y+age*rad*1.55);
  float smokeN=fbm(sp/max(rad,1.0)*3.8+vec2(seed, age*2.0));
  float smoke=smoothstep(0.38, 0.78, smokeN)*smoothstep(1.1, 0.06, length(sp)/max(rad,1.0))*smoothstep(0.02, 0.14, age);
  float ember=0.0;
  for(int i=0;i<14;i++){
    float fi=float(i);
    float sa=seed+fi*0.48+age*8.0;
    vec2 ep=vec2(cos(sa), sin(sa)*0.58-age*1.35)*rad*(0.08+age*0.95)*(0.3+0.7*hash(vec2(fi,seed)));
    ember+=smoothstep(rad*0.04, 0.0, length(p-ep));
  }
  vec3 col=mix(vec3(1.0,0.86,0.42), tint, 0.18);
  col=mix(col, vec3(1.0,0.96,0.78), core);
  col=mix(col, vec3(1.0,0.78,0.28), ring*0.85+pop*0.25);
  col=mix(col, vec3(0.28,0.26,0.24), smoke*0.78);
  col=mix(col, vec3(1.0,0.7,0.22), clamp(ember,0.0,1.0));
  // 中心鏤空，死亡剪影保持可讀；只留短促爆點、煙與餘燼。
  float hole=smoothstep(0.0, 0.12, rr);
  float a=(core*0.85*hole+pop*0.62*hole+ring*1.45+smoke*0.7+ember*1.7)*fade;
  return vec4(col, clamp(a,0.0,0.78));
}

vec4 bossFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  vec2 q=p/max(rad,1.0);
  float r=length(p);
  float ringR=rad*(0.14+age*1.05);
  float ringN=fbm(vec2(atan(p.y,p.x)*2.2+seed, age*2.0));
  float ring=1.0-smoothstep(0.0, 3.6, abs(r-ringR-(ringN-0.5)*5.0));
  float ring2=1.0-smoothstep(0.0, 2.4, abs(r-ringR*0.62));
  float glowR=exp(-abs(r-ringR)*0.03)*0.32;
  float spokes=0.0;
  float bang=atan(p.y,p.x);
  for(int i=0;i<10;i++){
    float fi=float(i);
    float a0=seed+fi*0.628+age*0.4;
    float da=abs(atan(sin(bang-a0), cos(bang-a0)));
    float jag=0.7+0.3*noise(vec2(fi, r*0.04-age*3.0));
    spokes+=smoothstep(0.08*jag, 0.0, da)*smoothstep(ringR*1.15, ringR*0.2, r)*smoothstep(8.0, 28.0, r);
  }
  vec2 warp=vec2(fbm(q*2.15+vec2(seed, -age*1.3-uTime*0.4)), fbm(q*2.15+vec2(seed+4.1, uTime*0.32)))-0.5;
  vec2 w=q+warp*0.48;
  float n=fbm(w*2.7+vec2(seed, -age*1.7));
  float fine=fbm(w*5.2+vec2(seed*0.4, -age*2.2));
  float radial=length(w*vec2(0.98,1.05));
  float mask=1.0-smoothstep(0.16, 1.02, radial+(n-0.45)*0.55);
  float erode=smoothstep(0.2+age*0.22, 0.58+age*0.16, n+(1.0-radial)*0.3);
  float fire=mask*erode*(0.7+0.3*fine);
  fire*=1.0-smoothstep(0.12, 0.96, age)*0.16;
  float core=smoothstep(0.22, 0.0, length(w))*(1.0-age*0.18);
  // 中心半透明，Boss 區與名稱仍可讀。
  float hole=smoothstep(0.04, 0.2, length(w));
  vec2 sp=vec2(p.x*0.84, p.y+age*rad*1.55);
  float ashN=fbm(sp/max(rad,1.0)*2.6+vec2(seed, age*1.5));
  float ash=smoothstep(0.42, 0.78, ashN)*smoothstep(1.35, 0.08, length(sp)/max(rad,1.0))*smoothstep(0.06, 0.24, age);
  float ember=0.0;
  for(int i=0;i<16;i++){
    float fi=float(i);
    float sa=seed+fi*0.4+age*5.8;
    vec2 ep=vec2(cos(sa), sin(sa)*0.6-age*1.05)*rad*(0.1+age*1.02)*(0.28+0.72*hash(vec2(fi,seed)));
    ember+=smoothstep(rad*0.024, 0.0, length(p-ep));
  }
  float heat=clamp(fire*1.35+core*1.22, 0.0, 1.0);
  vec3 col=heatedRock(max(heat, 0.28*fire), seed);
  col=mix(col, vec3(1.0,0.86,0.16), core*0.88);
  col=mix(col, tint, 0.02);
  col=mix(col, vec3(1.0,0.74,0.1), ring*0.98+ring2*0.5+spokes*0.6);
  col=mix(col, vec3(0.28,0.2,0.16), ash*0.62);
  col=mix(col, vec3(1.0,0.76,0.12), clamp(ember,0.0,1.0));
  float a=(ring*1.75+ring2*0.75+glowR*0.4+spokes*0.8+fire*smoothstep(0.06,0.24,heat)*1.22*mix(0.48,1.0,hole)+core*0.55*hole+ash*0.36+ember*1.6)*fade;
  return vec4(col, clamp(a,0.0,0.84));
}

vec4 ultFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  // 地面新星：噪聲扭轉的能量緞帶 + 厚衝擊環，避免等分扇形貼紙。
  vec2 gnd=vec2(p.x, p.y*2.05);
  float r=length(gnd);
  float ang=atan(gnd.y, gnd.x);
  float rr=r/max(rad,1.0);
  float n=fbm(vec2(ang*2.3+seed, rr*4.0-uTime*1.7));
  float n2=fbm(vec2(ang*5.1-seed, rr*7.2+uTime*0.8));
  float warp=ang+(n-0.5)*0.7+(n2-0.5)*0.28;
  float streak=pow(abs(sin(warp*7.0+n*2.4)), 6.5)*smoothstep(1.08, 0.04, rr)*(0.62+0.38*n2);
  float ribbon=0.0;
  float sweepAng=age*4.2+seed;
  for(int i=0;i<7;i++){
    float fi=float(i);
    float target=sweepAng+fi*0.9+rr*(2.1+0.4*n)+(n-0.5)*0.55;
    float d2=abs(atan(sin(ang-target), cos(ang-target)));
    float w=0.07+0.05*n2;
    ribbon=max(ribbon, smoothstep(w, 0.014, d2)*smoothstep(1.02, 0.05, rr)*(0.7+0.3*n));
  }
  float ringR=rad*(0.12+age*1.1);
  float edge=fbm(vec2(ang*3.0+seed, age*2.4));
  float ring=1.0-smoothstep(0.0, 7.2, abs(r-ringR-(edge-0.5)*8.0));
  float ring2=1.0-smoothstep(0.0, 4.6, abs(length(vec2(p.x, p.y*2.35))-ringR*0.72));
  float glowR=exp(-abs(r-ringR)*0.028)*0.34;
  float disc=smoothstep(0.98, 0.12, rr)*smoothstep(0.02, 0.1, rr);
  float plasma=smoothstep(0.4, 0.82, n)*disc*(0.45+0.55*n2);
  float sweep=smoothstep(0.22, 0.0, abs(atan(sin(ang-sweepAng), cos(ang-sweepAng))))*smoothstep(1.0, 0.06, rr);
  float core=smoothstep(0.1, 0.0, rr)*(1.0-age*0.4);
  vec3 col=mix(vec3(0.05,0.22,0.95), vec3(0.1,0.92,1.0), streak*0.9+ribbon*0.45+plasma*0.35);
  col=mix(col, vec3(0.72,0.18,1.0), ribbon*0.75+plasma*0.55+streak*0.25);
  col=mix(col, tint, 0.02);
  col=mix(col, vec3(0.25,0.98,1.0), ring*1.0+ring2*0.85+sweep*0.6);
  col=mix(col, vec3(0.7,0.98,1.0), core*0.4);
  float a=(disc*0.34+streak*1.55+ribbon*1.7+ring*1.85+ring2*1.2+glowR*0.5+plasma*0.7+sweep*1.1+core*0.4)*fade;
  return vec4(col, clamp(a,0.0,0.86));
}

void main(){
  vec2 frag=gl_FragCoord.xy;
  frag.y=uRes.y-frag.y;
  vec3 acc=vec3(0.0);
  float alpha=0.0;
  for(int i=0;i<12;i++){
    if(i>=uN) break;
    vec2 c=uA[i].xy; float rad=uA[i].z; float ty=uA[i].w;
    float age=uB[i].x; float seed=uB[i].y; float fade=uB[i].w; float fly=uB[i].z;
    vec2 p=frag-c;
    float lim=rad*rad*((ty>7.5 && ty<8.5)?3.4:(ty>8.5 && ty<9.5)?2.8:2.6);
    if(dot(p,p)>lim) continue;
    vec4 e=vec4(0.0);
    if(ty<1.5) e=fireball(p, rad, age, seed, fade, fly);
    else if(ty<2.5) e=boltHit(p, rad, age, seed, fade);
    else if(ty<3.5) e=arcane(p, rad, age, seed, fade, fly);
    else if(ty<4.5) e=gateFx(p, rad, age, fade, true, fly);
    else if(ty<5.5) e=gateFx(p, rad, age, fade, false, fly);
    else if(ty<6.5) e=shieldFx(p, rad, age, fade);
    else if(ty<7.5) e=deathFx(p, rad, age, seed, fade, uC[i]);
    else if(ty<8.5) e=bossFx(p, rad, age, seed, fade, uC[i]);
    else if(ty<9.5) e=ultFx(p, rad, age, seed, fade, uC[i]);
    else e=shock(p, rad*0.6, age, fade, uC[i], 4.0);
    acc+=e.rgb*e.a;
    alpha=1.0-(1.0-alpha)*(1.0-e.a);
  }
  if(uCA>0.01){
    float d=length(frag-uCAPos);
    float m=smoothstep(uCARad, uCARad*0.18, d)*uCA;
    if(m>0.01){
      vec2 uv=vec2(frag.x/uRes.x, 1.0-frag.y/uRes.y);
      vec2 dir=normalize(frag-uCAPos+vec2(0.001));
      vec2 off=dir*(2.0*m)/uRes;
      vec3 base=texture(uScene, uv).rgb;
      vec3 split=vec3(texture(uScene, uv+off).r, base.g, texture(uScene, uv-off).b);
      acc+=(split-base)*m*0.65;
      alpha=max(alpha, m*0.16);
    }
  }
  if(uFlashA>0.001){
    vec2 uv=frag/uRes;
    float edge=smoothstep(0.22, 0.94, length((uv-vec2(0.5,0.48))*vec2(1.05,1.15)));
    float fa=min(uFlashA, 0.22)*edge;
    acc+=uFlashCol*fa;
    alpha=max(alpha, fa);
  }
  float a=clamp(alpha, 0.0, 0.9);
  vec3 straight=acc/max(a, 1e-4);
  // LDR 色直接保留飽和；只有疊加超過 1 才走 ACES，避免火／電被壓成灰泥。
  float peak=max(max(straight.r, straight.g), straight.b);
  vec3 mapped=peak>1.0 ? aces(straight) : straight;
  float lum=dot(mapped, vec3(0.2126,0.7152,0.0722));
  if(lum>0.86){
    vec3 hue=mapped/max(max(mapped.r, mapped.g), max(mapped.b, 1e-4));
    mapped=mix(mapped, hue*0.84, smoothstep(0.86, 0.98, lum)*0.9);
  }
  o=vec4(mapped*a, a);
}`

const BVS=`#version 300 es
in vec2 a; in float s; uniform vec2 uRes; out float vS;
void main(){ vS=s; vec2 z=a/uRes*2.0-1.0; gl_Position=vec4(z.x, -z.y, 0.0, 1.0); }`;
const BFS=`#version 300 es
precision mediump float; in float vS; uniform vec3 uCol; uniform float uA; out vec4 o;
void main(){
  float edge=abs(vS);
  float core=1.0-smoothstep(0.0, 0.22, edge);
  float inner=pow(clamp(1.0-edge, 0.0, 1.0), 1.85);
  float aura=pow(clamp(1.0-edge, 0.0, 1.0), 3.1);
  vec3 col=mix(vec3(0.32,0.14,0.98), uCol, inner);
  col=mix(col, vec3(0.92,0.98,1.0), core);
  float a=uA*clamp(inner*0.9+aura*0.42, 0.0, 1.0)*smoothstep(1.0, 0.78, edge);
  o=vec4(col*a, a);
}`;
const PVS=`#version 300 es
in vec2 a; in float s; in vec3 c; uniform vec2 uRes; out vec3 vC; out float vA;
void main(){ vC=c; vA=s; vec2 z=a/uRes*2.0-1.0; gl_Position=vec4(z.x,-z.y,0.0,1.0); gl_PointSize=4.5+s*6.5; }`;
const PFS=`#version 300 es
precision mediump float; in vec3 vC; in float vA; out vec4 o;
void main(){ vec2 p=gl_PointCoord*2.0-1.0; float d=dot(p,p); if(d>1.0) discard; float a=vA*(1.0-d)*(1.0-d); o=vec4(vC*a, a); }`;

function compile(gl, type, src){
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)||'shader');
  return s;
}
function program(gl, vs, fs){
  const p=gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)||'link');
  return p;
}

function boltMesh(bolts, scale){
  const pos=[], side=[];
  const sc=scale||1;
  for(const b of bolts){
    const pts=b.pts, n=pts.length/2; if(n<2) continue;
    const w=(b.w||3.2)*sc;
    for(let i=0;i<n-1;i++){
      const x0=pts[i*2], y0=pts[i*2+1], x1=pts[i*2+2], y1=pts[i*2+3];
      let dx=x1-x0, dy=y1-y0; const L=Math.hypot(dx,dy)||1; dx/=L; dy/=L;
      const nx=-dy*w, ny=dx*w;
      const quad=[[x0+nx,y0+ny,1],[x0-nx,y0-ny,-1],[x1+nx,y1+ny,1],[x1+nx,y1+ny,1],[x0-nx,y0-ny,-1],[x1-nx,y1-ny,-1]];
      for(const v of quad){ pos.push(v[0],v[1]); side.push(v[2]); }
    }
  }
  return {pos:new Float32Array(pos), side:new Float32Array(side), count:side.length};
}

function jagBolt(ax,ay,bx,by,seed,n,amp){
  // 中點折線：用雜湊位移做出銳角折線，避免正弦平滑成色帶。
  const pts=[ax,ay];
  const dx=bx-ax, dy=by-ay, L=Math.hypot(dx,dy)||1;
  const nx=-dy/L, ny=dx/L;
  const flick=Math.floor(clock*18);
  for(let j=1;j<n;j++){
    const k=j/n;
    const h=Math.sin(seed*12.9898+j*78.233+flick*19.17)*43758.5453;
    const r=(h-Math.floor(h))*2-1;
    const h2=Math.sin(seed*4.17+j*31.7+flick*7.3)*23421.631;
    const r2=(h2-Math.floor(h2))*2-1;
    const fall=Math.sin(k*Math.PI);
    const off=r*amp*fall*(j%2?1:0.62);
    pts.push(ax+dx*k+nx*off+r2*amp*0.18*fall, ay+dy*k+ny*off);
  }
  pts.push(bx,by);
  return pts;
}

function collectBolts(){
  const bolts=[];
  const FX=root.FX; if(!FX) return bolts;
  if(FX.effects){
    for(const e of FX.effects){
      if(e.type!=='lightning') continue;
      const fade=e.done? Math.max(0, 1-(e.t-e.dur*e.hitAt)/0.2) : 1;
      if(fade<=0.02) continue;
      const a=proj(e.z, e.x, 0.4);
      let prev=a;
      const targets=(e.tg||[]).slice(0,8);
      for(let ti=0; ti<targets.length; ti++){
        const g=targets[ti];
        const b=proj(g.z, g.x, 0.48);
        const pts=jagBolt(prev.x, prev.y, b.x, b.y, e.seed+ti*3.1, 20, 18*D());
        bolts.push({pts, fade, w:Math.max(1.6, 2.2*D())});
        if(qn()>=2){
          const mid=10, mx=pts[mid*2], my=pts[mid*2+1];
          const bx=mx+Math.cos(e.seed+ti)*46*D(), by=my+Math.sin(e.seed*1.7+ti)*28*D();
          bolts.push({pts:jagBolt(mx,my,bx,by,e.seed+ti+9,10,11*D()), fade:fade*0.8, w:Math.max(1.3, 1.8*D())});
        }
        prev=b;
      }
    }
  }
  const ults=FX.ultList||[];
  for(const u of ults){
    if(u.k!=='storm' || u.t>=u.dur) continue;
    const fade=Math.min(1,u.t*6)*Math.min(1,(u.dur-u.t)*2.4);
    const G=getG&&getG();
    const foes=((G&&G.units)||[]).filter(z=>!z.dead).slice(0,5);
    for(let j=0;j<5;j++){
      const tg=foes[j]||{x:(j-2)*0.18, z:((G&&G.z)||16)+11};
      const top=proj(tg.z+1.2, tg.x+(j%2?0.08:-0.06), 5.4);
      const bot=proj(tg.z, tg.x, 0.25);
      bolts.push({pts:jagBolt(top.x, top.y, bot.x, bot.y, u.seed+j*4.2, 22, 14*D()), fade, w:Math.max(1.7, 2.3*D())});
      if(qn()>=2){
        const mid=10, pts=bolts[bolts.length-1].pts;
        const mx=pts[mid*2], my=pts[mid*2+1];
        bolts.push({pts:jagBolt(mx,my, mx+Math.cos(u.seed+j)*36*D(), my+24*D(), u.seed+j+3, 10, 10*D()), fade:fade*0.76, w:Math.max(1.3, 1.8*D())});
      }
    }
  }
  return bolts;
}

function radiusOf(o, p){
  if(o.ty===T.shield){
    const G=getG&&getG();
    const army=Math.max(8, (G&&G.army)||40);
    const sc=Math.max(0.55, p.s||1);
    return Math.min(92*D(), Math.max(46*D(), (34+Math.sqrt(army)*3.6)*sc*D()));
  }
  let rad=(o.r||60)*Math.max(0.42, p.s)*D()*(o.pow||1);
  const vw=ctx&&ctx.canvas? ctx.canvas.width/Math.max(1,D()) : 1280;
  const fit=Math.max(0.62, Math.min(1, vw/980));
  const minR=o.ty===T.boss?158:o.ty===T.ult?214:o.ty===T.gateG||o.ty===T.gateB?78:o.ty===T.fire?(o.fly?36:70):o.ty===T.arcane?(o.fly?32:74):o.ty===T.bolt?44:o.ty===T.death?46:28;
  return Math.max(rad, minR*D()*fit*(o.fly?0.72:1));
}

function initGL(host){
  const c=document.createElement('canvas');
  c.id='vfxGL';
  c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
  if(ctx&&ctx.canvas){ ctx.canvas.style.position='relative'; ctx.canvas.style.zIndex='0'; }
  host.appendChild(c);
  const gl=c.getContext('webgl2',{alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false, preserveDrawingBuffer:true, powerPreference:'low-power'});
  if(!gl){ host.removeChild(c); return null; }
  let prog, boltProg, ptProg, lost=false, renderer='';
  try{
    prog=program(gl, VS, FS);
    boltProg=program(gl, BVS, BFS);
    ptProg=program(gl, PVS, PFS);
    const dbg=gl.getExtension('WEBGL_debug_renderer_info');
    renderer=dbg? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)||'') : String(gl.getParameter(gl.RENDERER)||'');
  }catch(e){ try{ host.removeChild(c); }catch(_){} return null; }

  const quad=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const boltPos=gl.createBuffer(), boltSide=gl.createBuffer();
  const ptBuf=gl.createBuffer();
  const sceneTex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sceneTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  function resize(){
    const src=ctx&&ctx.canvas;
    if(src && (c.width!==src.width || c.height!==src.height)){ c.width=src.width; c.height=src.height; }
  }
  resize();
  c.addEventListener('webglcontextlost', ev=>{ ev.preventDefault(); lost=true; useGL=false; c.style.display='none'; });
  c.addEventListener('webglcontextrestored', ()=>{ lost=true; useGL=false; });

  const locA=gl.getAttribLocation(prog,'a');
  const U={
    res:gl.getUniformLocation(prog,'uRes'), time:gl.getUniformLocation(prog,'uTime'),
    n:gl.getUniformLocation(prog,'uN'), oct:gl.getUniformLocation(prog,'uOct'),
    A:gl.getUniformLocation(prog,'uA'), B:gl.getUniformLocation(prog,'uB'), C:gl.getUniformLocation(prog,'uC'),
    fc:gl.getUniformLocation(prog,'uFlashCol'), fa:gl.getUniformLocation(prog,'uFlashA'),
    scene:gl.getUniformLocation(prog,'uScene'), ca:gl.getUniformLocation(prog,'uCA'),
    cap:gl.getUniformLocation(prog,'uCAPos'), car:gl.getUniformLocation(prog,'uCARad')
  };
  const BA=gl.getAttribLocation(boltProg,'a'), BS=gl.getAttribLocation(boltProg,'s');
  const Bres=gl.getUniformLocation(boltProg,'uRes'), Bcol=gl.getUniformLocation(boltProg,'uCol'), Ba=gl.getUniformLocation(boltProg,'uA');
  const PA=gl.getAttribLocation(ptProg,'a'), PS=gl.getAttribLocation(ptProg,'s'), PC=gl.getAttribLocation(ptProg,'c');
  const Pres=gl.getUniformLocation(ptProg,'uRes');

  return {
    canvas:c, gl, renderer,
    get active(){ return !lost && useGL; },
    draw(list, bolts, flashNow, ca){
      if(lost) return;
      resize();
      gl.viewport(0,0,c.width,c.height);
      gl.disable(gl.DEPTH_TEST);
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const n=Math.min(12, list.length);
      const A=new Float32Array(48), B=new Float32Array(48), C=new Float32Array(36);
      for(let i=0;i<n;i++){
        const o=list[i], p=screenOf(o);
        const age=Math.min(1, o.t/Math.max(0.01,o.dur));
        const fade=age<0.58?1:Math.max(0, 1-(age-0.58)/0.42);
        const rad=radiusOf(o, p);
        A[i*4]=p.x; A[i*4+1]=p.y; A[i*4+2]=rad; A[i*4+3]=o.ty;
        B[i*4]=age; B[i*4+1]=o.seed||0; B[i*4+2]=(o.ty===T.gateG||o.ty===T.gateB)?(o.gw||rad*0.7):(o.fly?1:0); B[i*4+3]=fade;
        const col=o.col||[1,0.7,0.3];
        C[i*3]=col[0]; C[i*3+1]=col[1]; C[i*3+2]=col[2];
      }

      let caAmt=0, caPos=[0,0], caRad=80;
      if(ca && qn()>=3 && ctx && ctx.canvas){
        try{
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sceneTex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          caAmt=ca.a; caPos=ca.pos; caRad=ca.rad;
        }catch(e){ caAmt=0; }
      }

      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(locA);
      gl.vertexAttribPointer(locA, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(U.res, c.width, c.height);
      gl.uniform1f(U.time, clock);
      gl.uniform1i(U.n, n);
      gl.uniform1i(U.oct, qn()>=3?4:qn()===2?3:2);
      gl.uniform4fv(U.A, A); gl.uniform4fv(U.B, B); gl.uniform3fv(U.C, C);
      gl.uniform1i(U.scene, 0);
      gl.uniform1f(U.ca, caAmt);
      gl.uniform2f(U.cap, caPos[0], caPos[1]);
      gl.uniform1f(U.car, caRad);
      if(flashNow){
        const rgb=hexRgb(flashNow.col);
        const k=1-flashNow.t/flashNow.dur;
        gl.uniform3f(U.fc, rgb[0], rgb[1], rgb[2]);
        gl.uniform1f(U.fa, Math.min(FLASH_CAP, flashNow.a*k));
      } else gl.uniform1f(U.fa, 0);
      if(n || flashNow || caAmt>0) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if(bolts.length){
        const drawBoltPass=(scale, col, alpha)=>{
          const mesh=boltMesh(bolts, scale);
          if(!mesh.count) return;
          gl.useProgram(boltProg);
          gl.uniform2f(Bres, c.width, c.height);
          gl.uniform3f(Bcol, col[0], col[1], col[2]);
          gl.uniform1f(Ba, alpha);
          gl.bindBuffer(gl.ARRAY_BUFFER, boltPos);
          gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(BA);
          gl.vertexAttribPointer(BA, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, boltSide);
          gl.bufferData(gl.ARRAY_BUFFER, mesh.side, gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(BS);
          gl.vertexAttribPointer(BS, 1, gl.FLOAT, false, 0, 0);
          gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        };
        drawBoltPass(2.35, [0.42, 0.22, 0.98], 0.28);
        drawBoltPass(1.05, [0.22, 0.94, 1.0], 0.95);
        drawBoltPass(0.34, [0.96, 0.99, 1.0], 1.0);
      }

      if(SPARKS.length){
        const data=new Float32Array(SPARKS.length*6);
        for(let i=0;i<SPARKS.length;i++){
          const p=SPARKS[i], q=proj(p.z,p.x,p.h), a=Math.max(0, p.life/p.max);
          data[i*6]=q.x; data[i*6+1]=q.y; data[i*6+2]=a; data[i*6+3]=p.col[0]; data[i*6+4]=p.col[1]; data[i*6+5]=p.col[2];
        }
        gl.useProgram(ptProg);
        gl.uniform2f(Pres, c.width, c.height);
        gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(PA); gl.vertexAttribPointer(PA, 2, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(PS); gl.vertexAttribPointer(PS, 1, gl.FLOAT, false, 24, 8);
        gl.enableVertexAttribArray(PC); gl.vertexAttribPointer(PC, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.POINTS, 0, SPARKS.length);
      }
    }
  };
}

function drawFallback(list, bolts){
  if(!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation='source-over';
  for(const o of list){
    const p=screenOf(o); if(p.d<-2) continue;
    const age=Math.min(1,o.t/Math.max(0.01,o.dur));
    const fade=age<0.58?1:Math.max(0, 1-(age-0.58)/0.42);
    const rad=radiusOf(o, p);
    if(o.ty===T.fire){
      ctx.globalCompositeOperation='source-over';
      const fly=!!o.fly;
      const span=fly?0.46:1;
      if(!fly){
        ctx.fillStyle='rgba(72,18,2,'+(0.22*fade)+')';
        ctx.beginPath(); ctx.ellipse(p.x, p.y+rad*0.1, rad*0.4, rad*0.11, 0, 0, 7); ctx.fill();
      }
      const tongues=fly?4:7;
      for(let i=0;i<tongues;i++){
        const lean=((i%5)-2)*0.16+Math.sin(o.seed+i*1.7+clock*5.6)*0.12;
        const h=rad*span*(fly?0.7:0.92)*(0.42+0.58*((i*3)%5)/4);
        const x=p.x+((i%5)-2)*rad*(fly?0.024:0.046);
        const grd=ctx.createLinearGradient(x, p.y+rad*0.04, x+lean*rad, p.y-h);
        grd.addColorStop(0, 'rgba(190,36,2,'+(0.22*fade)+')');
        grd.addColorStop(0.34, 'rgba(255,92,4,'+(0.78*fade)+')');
        grd.addColorStop(0.7, 'rgba(255,176,18,'+(0.72*fade)+')');
        grd.addColorStop(1, 'rgba(255,220,64,0)');
        ctx.fillStyle=grd;
        ctx.beginPath();
        ctx.moveTo(x-rad*0.032*span, p.y+rad*0.02);
        ctx.quadraticCurveTo(x+lean*rad*0.45-rad*0.036*span, p.y-h*0.55, x+lean*rad, p.y-h);
        ctx.quadraticCurveTo(x+lean*rad*0.45+rad*0.036*span, p.y-h*0.52, x+rad*0.032*span, p.y+rad*0.02);
        ctx.closePath(); ctx.fill();
      }
      const g=ctx.createRadialGradient(p.x, p.y-rad*0.02, 0, p.x, p.y, rad*(fly?0.24:0.34));
      g.addColorStop(0, 'rgba(255,228,64,'+(0.95*fade)+')');
      g.addColorStop(0.34, 'rgba(255,118,8,'+(0.7*fade)+')');
      g.addColorStop(1, 'rgba(120,18,0,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*0.02, rad*(fly?0.14:0.2), rad*(fly?0.16:0.18), 0, 0, 7); ctx.fill();
      if(!fly){
        ctx.strokeStyle='rgba(255,148,28,'+(0.7*fade)+')';
        ctx.lineWidth=Math.max(1.6, 2.2*D());
        ctx.beginPath(); ctx.ellipse(p.x, p.y+rad*0.08, rad*(0.18+age*0.38), rad*(0.06+age*0.12), 0, 0, 7); ctx.stroke();
      }
      for(let i=0;i<(fly?6:16);i++){
        const a=o.seed+i*0.55+age*6.2;
        ctx.fillStyle='rgba(255,156,28,'+(0.86*fade)+')';
        ctx.fillRect(p.x+Math.cos(a)*rad*(0.16+age*0.55)*span-1.5*D(), p.y-Math.abs(Math.sin(a))*rad*(0.18+age*0.62)*span, 3*D(), 3*D());
      }
      ctx.globalCompositeOperation='source-over';
    } else if(o.ty===T.gateG || o.ty===T.gateB){
      const gw=o.gw||rad*0.7, gh=Math.max(18*D(), rad*0.32);
      const good=o.ty===T.gateG;
      const burst=ctx.createRadialGradient(p.x, p.y, gw*0.2, p.x, p.y, gw*(1.15+age*0.55));
      burst.addColorStop(0, good? 'rgba(40,255,210,'+(0.28*fade)+')' : 'rgba(255,70,40,'+(0.26*fade)+')');
      burst.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle=burst; ctx.beginPath(); ctx.ellipse(p.x, p.y, gw*(1.05+age*0.4), gh*(1.6+age*0.5), 0, 0, 7); ctx.fill();
      ctx.strokeStyle=good? 'rgba(20,245,200,'+(0.92*fade)+')' : 'rgba(255,48,36,'+(0.92*fade)+')';
      ctx.lineWidth=Math.max(2.0, 2.8*D());
      ctx.strokeRect(p.x-gw*0.5, p.y-gh*0.72, gw, gh*1.44);
      ctx.strokeStyle=good? 'rgba(80,255,220,'+(0.88*fade)+')' : 'rgba(255,90,48,'+(0.88*fade)+')';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, gw*(0.62+age*0.55), gh*(0.9+age*0.7), 0, 0, 7);
      ctx.stroke();
      ctx.lineCap='round';
      for(let i=0;i<14;i++){
        const a=o.seed+i*0.45+age*1.6;
        const outward=0.78+age*0.7;
        const x1=p.x+Math.cos(a)*gw*0.7, y1=p.y+Math.sin(a)*gh*1.05;
        const x2=p.x+Math.cos(a)*gw*outward, y2=p.y+Math.sin(a)*gh*(outward+0.2);
        ctx.strokeStyle=good? 'rgba(90,255,220,'+(0.92*fade)+')' : 'rgba(255,110,48,'+(0.92*fade)+')';
        ctx.lineWidth=Math.max(2.0, 2.8*D());
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
        ctx.fillStyle=good? 'rgba(160,255,232,'+(0.85*fade)+')' : 'rgba(255,150,72,'+(0.85*fade)+')';
        ctx.fillRect(x2-1.8*D(), y2-1.8*D(), 3.6*D(), 3.6*D());
      }
    } else if(o.ty===T.shield){
      ctx.fillStyle='rgba(40,190,255,'+(0.12*fade)+')';
      ctx.beginPath();
      for(let i=0;i<=6;i++){ const a=-Math.PI/2+i*Math.PI/3; const x=p.x+Math.cos(a)*rad*0.9, y=p.y-rad*0.04+Math.sin(a)*rad*0.96; i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle='rgba(80,220,255,'+(0.9*fade)+')';
      ctx.lineWidth=Math.max(2, 2.6*D());
      ctx.stroke();
      ctx.strokeStyle='rgba(180,245,255,'+(0.45*fade)+')';
      ctx.lineWidth=Math.max(1.2, 1.5*D());
      ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*0.04, rad*0.58, rad*0.66, 0, 0, 7); ctx.stroke();
    } else if(o.ty===T.arcane){
      ctx.globalCompositeOperation='source-over';
      const vg=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,rad*0.42);
      vg.addColorStop(0,'rgba(255,70,220,'+(0.78*fade)+')');
      vg.addColorStop(0.45,'rgba(168,36,240,'+(0.28*fade)+')');
      vg.addColorStop(1,'rgba(60,8,110,0)');
      ctx.fillStyle=vg; ctx.beginPath(); ctx.ellipse(p.x,p.y,rad*0.34,rad*0.26,0,0,7); ctx.fill();
      ctx.lineCap='round';
      for(let arm=0;arm<4;arm++){
        ctx.strokeStyle=arm%2? 'rgba(232,48,210,'+(0.78*fade)+')' : 'rgba(112,24,210,'+(0.72*fade)+')';
        ctx.lineWidth=Math.max(2.0, 2.8*D());
        ctx.beginPath();
        for(let s=0;s<=22;s++){
          const f=s/22, an=o.seed+arm*1.57+clock*3.2+f*6.1, rr=rad*(0.06+f*(0.46+age*0.24));
          const wob=Math.sin(f*9.0+o.seed+arm)*rad*0.03;
          const x=p.x+Math.cos(an)*rr+wob, y=p.y+Math.sin(an)*rr*0.72;
          s?ctx.lineTo(x,y):ctx.moveTo(x,y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle='rgba(210,90,255,'+(0.55*fade)+')';
      ctx.lineWidth=Math.max(1.4, 1.8*D());
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.42+age*0.08), rad*(0.3+age*0.06), clock*0.4, 0, 7); ctx.stroke();
      for(let i=0;i<6;i++){
        const a=o.seed+i*1.047+clock*1.4;
        ctx.fillStyle='rgba(255,170,255,'+(0.8*fade)+')';
        ctx.fillRect(p.x+Math.cos(a)*rad*0.46-1.5*D(), p.y+Math.sin(a)*rad*0.34-1.5*D(), 3*D(), 3*D());
      }
      ctx.globalCompositeOperation='source-over';
    } else if(o.ty===T.boss || o.ty===T.ult){
      ctx.globalCompositeOperation='source-over';
      if(o.ty===T.boss){
        const bg=ctx.createRadialGradient(p.x, p.y, rad*0.1, p.x, p.y, rad*(0.5+age*0.22));
        bg.addColorStop(0, 'rgba(255,210,52,'+(0.42*fade)+')');
        bg.addColorStop(0.32, 'rgba(255,108,8,'+(0.36*fade)+')');
        bg.addColorStop(0.68, 'rgba(150,28,2,'+(0.12*fade)+')');
        bg.addColorStop(1, 'rgba(70,12,0,0)');
        ctx.fillStyle=bg; ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.4+age*0.16), rad*(0.26+age*0.1), 0, 0, 7); ctx.fill();
        for(let i=0;i<14;i++){
          const a=o.seed+i*0.45+age*2.4;
          const rr=rad*(0.14+age*0.46)*(0.28+0.72*((i%5)/4));
          const grd=ctx.createRadialGradient(p.x+Math.cos(a)*rr, p.y+Math.sin(a)*rr*0.55-age*rad*0.1, 0, p.x+Math.cos(a)*rr, p.y+Math.sin(a)*rr*0.55, rad*0.2);
          grd.addColorStop(0, 'rgba(255,214,64,'+(0.86*fade)+')');
          grd.addColorStop(0.5, 'rgba(255,88,8,'+(0.5*fade)+')');
          grd.addColorStop(1, 'rgba(120,20,0,0)');
          ctx.fillStyle=grd;
          ctx.beginPath();
          ctx.ellipse(p.x+Math.cos(a)*rr, p.y+Math.sin(a)*rr*0.55-age*rad*0.12, rad*0.12, rad*0.2, a, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle='rgba(56,44,38,'+(0.28*fade*Math.min(1,age*2.2))+')';
        ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*(0.28+0.38*age), rad*0.34, rad*0.16, 0, 0, 7); ctx.fill();
        ctx.fillStyle='rgba(42,36,32,'+(0.18*fade*Math.min(1,age*1.8))+')';
        ctx.beginPath(); ctx.ellipse(p.x+rad*0.08, p.y-rad*(0.4+0.3*age), rad*0.22, rad*0.12, 0, 0, 7); ctx.fill();
        for(let i=0;i<16;i++){
          const a=o.seed+i*0.4+age*4.8;
          ctx.fillStyle='rgba(255,156,32,'+(0.86*fade)+')';
          ctx.fillRect(p.x+Math.cos(a)*rad*(0.18+age*0.7)-1.6*D(), p.y+Math.sin(a)*rad*0.26-age*rad*0.28, 3.4*D(), 3.4*D());
        }
        ctx.strokeStyle='rgba(255,168,36,'+(0.92*fade)+')';
        ctx.lineWidth=Math.max(2.6, 4.2*D()*(1-age*0.25));
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.18+age*0.95), rad*(0.08+age*0.36), 0, 0, 7); ctx.stroke();
        ctx.strokeStyle='rgba(255,214,90,'+(0.55*fade)+')';
        ctx.lineWidth=Math.max(1.4, 2.0*D());
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.1+age*0.62), rad*(0.045+age*0.22), 0, 0, 7); ctx.stroke();
      } else {
        const ug=ctx.createRadialGradient(p.x, p.y, rad*0.04, p.x, p.y, rad*0.7);
        ug.addColorStop(0, 'rgba(80,230,255,'+(0.42*fade)+')');
        ug.addColorStop(0.42, 'rgba(70,80,240,'+(0.28*fade)+')');
        ug.addColorStop(1, 'rgba(40,30,160,0)');
        ctx.fillStyle=ug; ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*0.66, rad*0.28, 0, 0, 7); ctx.fill();
        ctx.lineCap='round';
        for(let i=0;i<16;i++){
          const a=o.seed+i*0.39+age*1.7+Math.sin(o.seed+i)*0.18;
          const grd=ctx.createLinearGradient(p.x, p.y, p.x+Math.cos(a)*rad*0.92, p.y+Math.sin(a)*rad*0.38);
          grd.addColorStop(0, 'rgba(210,248,255,'+(0.35*fade)+')');
          grd.addColorStop(0.38, i%2? 'rgba(20,214,255,'+(0.96*fade)+')' : 'rgba(168,72,255,'+(0.92*fade)+')');
          grd.addColorStop(1, 'rgba(60,120,255,0)');
          ctx.strokeStyle=grd;
          ctx.lineWidth=Math.max(2.2, (i%3?3.2:4.6)*D());
          ctx.beginPath(); ctx.moveTo(p.x+Math.cos(a)*rad*0.04, p.y);
          ctx.quadraticCurveTo(p.x+Math.cos(a+0.42)*rad*(0.28+0.08*Math.sin(i)), p.y+Math.sin(a)*rad*0.18, p.x+Math.cos(a)*rad*(0.34+age*0.68), p.y+Math.sin(a)*rad*(0.14+age*0.28));
          ctx.stroke();
        }
        ctx.strokeStyle='rgba(40,230,255,'+(0.98*fade)+')';
        ctx.lineWidth=Math.max(3.2, 5.0*D()*(1-age*0.22));
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.16+age*0.96), rad*(0.07+age*0.36), 0, 0, 7); ctx.stroke();
        ctx.strokeStyle='rgba(168,86,255,'+(0.88*fade)+')';
        ctx.lineWidth=Math.max(1.6, 2.4*D());
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rad*(0.1+age*0.72), rad*(0.045+age*0.26), 0, 0, 7); ctx.stroke();
      }
    } else if(o.ty===T.bolt){
      const bg=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,rad*0.12);
      bg.addColorStop(0,'rgba(220,248,255,'+(0.7*fade)+')');
      bg.addColorStop(0.4,'rgba(70,210,255,'+(0.32*fade)+')');
      bg.addColorStop(1,'rgba(70,40,190,0)');
      ctx.fillStyle=bg; ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.1*(1-age*0.3), 0, 7); ctx.fill();
      ctx.strokeStyle='rgba(150,90,255,'+(0.55*fade)+')';
      ctx.lineWidth=Math.max(1.1, 1.4*D());
      for(let i=0;i<7;i++){
        const a=o.seed+i*0.9+age*8;
        ctx.beginPath(); ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x+Math.cos(a)*rad*0.34, p.y+Math.sin(a)*rad*0.28);
        ctx.stroke();
      }
    } else if(o.ty===T.death){
      ctx.globalCompositeOperation='source-over';
      const dg=ctx.createRadialGradient(p.x, p.y, rad*0.08, p.x, p.y, rad*0.42);
      dg.addColorStop(0, 'rgba(255,246,210,'+(0.55*fade*(1-age*0.2))+')');
      dg.addColorStop(0.4, 'rgba(255,176,64,'+(0.48*fade)+')');
      dg.addColorStop(1, 'rgba(190,90,20,0)');
      ctx.fillStyle=dg; ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.32*(1-age*0.16), 0, 7); ctx.fill();
      ctx.strokeStyle='rgba(255,214,120,'+(0.92*fade)+')';
      ctx.lineWidth=Math.max(1.6, 2.1*D());
      ctx.beginPath(); ctx.arc(p.x, p.y, rad*(0.18+age*0.52), 0, 7); ctx.stroke();
      ctx.fillStyle='rgba(54,46,42,'+(0.46*fade*Math.min(1,age*2.6))+')';
      ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*(0.18+0.42*age), rad*0.32, rad*0.18, 0, 0, 7); ctx.fill();
      ctx.fillStyle='rgba(36,32,30,'+(0.28*fade*Math.min(1,age*2))+')';
      ctx.beginPath(); ctx.ellipse(p.x+rad*0.06, p.y-rad*(0.28+0.36*age), rad*0.2, rad*0.12, 0, 0, 7); ctx.fill();
      for(let i=0;i<14;i++){
        const a=o.seed+i*0.48+age*6.4;
        ctx.fillStyle='rgba(255,148,28,'+(0.9*fade)+')';
        ctx.fillRect(p.x+Math.cos(a)*rad*(0.14+age*0.62)-1.4*D(), p.y+Math.sin(a)*rad*0.22-age*rad*0.4, 3.2*D(), 3.2*D());
      }
    } else {
      ctx.fillStyle='rgba(255,200,120,'+(0.35*fade)+')';
      ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.24*(1-age), 0, 7); ctx.fill();
    }
  }
  ctx.lineCap='round'; ctx.lineJoin='round';
  for(const b of bolts){
    ctx.lineJoin='miter'; ctx.lineCap='butt';
    ctx.strokeStyle='rgba(92,48,230,'+(0.38*b.fade)+')'; ctx.lineWidth=(b.w||2)*2.2;
    ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]); for(let i=2;i<b.pts.length;i+=2) ctx.lineTo(b.pts[i], b.pts[i+1]); ctx.stroke();
    ctx.strokeStyle='rgba(70,220,255,'+(0.95*b.fade)+')'; ctx.lineWidth=(b.w||2)*1.05;
    ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]); for(let i=2;i<b.pts.length;i+=2) ctx.lineTo(b.pts[i], b.pts[i+1]); ctx.stroke();
    ctx.strokeStyle='rgba(240,252,255,'+(0.98*b.fade)+')'; ctx.lineWidth=Math.max(1.2, (b.w||2)*0.4);
    ctx.stroke();
  }
  for(const p of SPARKS){
    const q=proj(p.z,p.x,p.h), a=Math.max(0,p.life/p.max);
    ctx.fillStyle='rgba('+(p.col[0]*255|0)+','+(p.col[1]*255|0)+','+(p.col[2]*255|0)+','+a+')';
    ctx.fillRect(q.x-1.1*D(), q.y-1.1*D(), 2.2*D(), 2.2*D());
  }
  if(flash){
    const k=1-flash.t/flash.dur;
    const a=Math.min(FLASH_CAP, flash.a*k);
    const rgb=hexRgb(flash.col);
    ctx.globalCompositeOperation='source-over';
    const g=ctx.createRadialGradient(ctx.canvas.width*0.5, ctx.canvas.height*0.48, Math.min(ctx.canvas.width,ctx.canvas.height)*0.2, ctx.canvas.width*0.5, ctx.canvas.height*0.48, Math.max(ctx.canvas.width,ctx.canvas.height)*0.72);
    g.addColorStop(0, 'rgba('+(rgb[0]*255|0)+','+(rgb[1]*255|0)+','+(rgb[2]*255|0)+',0)');
    g.addColorStop(1, 'rgba('+(rgb[0]*255|0)+','+(rgb[1]*255|0)+','+(rgb[2]*255|0)+','+a+')');
    ctx.fillStyle=g; ctx.fillRect(0,0,ctx.canvas.width, ctx.canvas.height);
  }
  ctx.restore();
  ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
}

function activeList(){
  return FXS.concat(liveFires()).concat(liveOrbs()).slice(0, 12);
}
function caState(list){
  let best=null;
  for(const o of list){ if(o.ca && (!best || o.t<best.t)) best=o; }
  if(!best) return null;
  // SwiftShader／低階機：色差要整張畫布上傳，Boss 幀會卡住截圖與手機。高品質才開，且強度壓低。
  if(qn()<3) return null;
  const p=screenOf(best);
  const age=best.t/best.dur;
  return {a:Math.max(0, 1-age)*0.22, pos:[p.x,p.y], rad:(best.r||120)*Math.max(0.5,p.s)*D()*0.7};
}

function drawWorld(){
  const glOn=glx && glx.active && useGL && qn()>0;
  if(glx && glx.canvas) glx.canvas.style.display=glOn?'block':'none';
  if(!can()){
    if(glOn) glx.draw([], [], null, null);
    return;
  }
  const list=activeList();
  const bolts=collectBolts();
  if(glOn) glx.draw(list, bolts, flash, caState(list));
  else drawFallback(list, bolts);
}
function drawScreen(){}

function setQuality(q){
  if(!(q in QMAP)) return;
  Q=q; localStorage.setItem(KEY,q);
  if(Q==='off'){ FXS.length=0; SPARKS.length=0; flash=null; }
  syncUI();
}
function getQuality(){ return Q; }
function cycleQuality(){ const order=['high','med','low','off']; setQuality(order[(order.indexOf(Q)+1)%order.length]); }
function syncUI(){ const b=document.getElementById('bVfx'); if(b) b.textContent='特效 '+QLABEL[Q]; }

function mountUI(){
  if(document.getElementById('bVfx')) { syncUI(); return; }
  const b=document.createElement('button');
  b.id='bVfx'; b.type='button';
  b.title='特效品質（不改數值）';
  b.onclick=function(e){ e.stopPropagation(); cycleQuality(); };
  const host=document.getElementById('wrap')||document.body;
  host.appendChild(b);
  const guide=document.getElementById('guide');
  if(guide && !document.getElementById('vfxHelp')){
    const d=document.createElement('div'); d.id='vfxHelp';
    d.style.cssText='max-width:360px;font-size:13px;opacity:.9;margin:6px 0;text-align:left';
    d.innerHTML='<b>特效品質</b>：右上可切換 高／中／低／關。WebGL2 不可用時自動退回 2D。';
    const back=document.getElementById('bGuideBack'); if(back) guide.insertBefore(d, back); else guide.appendChild(d);
  }
  syncUI();
}

function hookFX(){
  const FX=root.FX; if(!FX || FX._vfxHooked) return;
  FX._vfxHooked=1;
  const _pop=FX.pop, _sf=FX.screenFlash, _hit=FX.hitFx, _draw=FX.draw, _upd=FX.update, _clr=FX.clear, _ult=FX.ult;
  FX.pop=function(x,z,col,big){ if(qn()>0){ deathBurst(x,z,col,big); return; } _pop(x,z,col,big); };
  FX.screenFlash=function(col,a){
    const aa=Math.min(FLASH_CAP, a==null?0.16:a);
    const glOn=glx && glx.active && useGL && qn()>0;
    if(glOn){
      flash={col:col||'#ffd0a0', a:aa, t:0, dur:0.16};
      return;
    }
    flash=null;
    _sf(col, aa);
  };
  FX.hitFx=function(kind,x,z,evo,miss){ _hit(kind,x,z,evo,miss); if(!miss) hitBurst(kind,x,z,evo); };
  FX.ult=function(k){ _ult(k); ultBurst(k); };
  FX.update=function(dt, burstFn){ _upd(dt, burstFn); update(dt); };
  FX.draw=function(t){ _draw(t); drawWorld(); };
  FX.clear=function(){ _clr(); FXS.length=0; SPARKS.length=0; flash=null; lastHit={}; };
  FX.gateBurst=gateBurst; FX.bossImpact=bossImpact; FX.shieldBurst=shieldBurst; FX.impactFlash=impactFlash;
}

function init(opt){
  ctx=opt.ctx; proj=opt.proj; getG=opt.getG; if(opt.getD) getD=opt.getD;
  try{ if(new URLSearchParams(location.search).get('vfxgl')==='0') useGL=false; }catch(e){}
  const host=document.getElementById('wrap');
  if(host && useGL){
    try{ glx=initGL(host); }catch(e){ glx=null; }
    if(!glx) useGL=false;
  }
  hookFX();
  mountUI();
}

function glInfo(){
  return {
    webgl2Active:!!(glx && glx.active),
    renderer: glx? glx.renderer : '',
    fallback: !(glx && glx.active),
    quality: Q,
    flashCap: FLASH_CAP
  };
}

root.VFXpro={
  init, setQuality, getQuality, cycleQuality,
  gateBurst, hitBurst, deathBurst, bossImpact, shieldBurst, impactFlash, ultBurst,
  update, drawWorld, drawScreen, glInfo,
  get counts(){ return {overlays:FXS.length, sparks:SPARKS.length, q:Q, gl:!!(glx&&glx.active), webgl2Active:!!(glx&&glx.active), renderer:glx?glx.renderer:'', flash:flash?Math.min(FLASH_CAP, flash.a):0}; }
};
})(this);
