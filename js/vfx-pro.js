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
  const SPARKS=[]; const MAXSP=48;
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
  push({ty:good?T.gateG:T.gateB,x,z,h:0.42,t:0,dur:0.56,seed:Math.random()*40,pow:1+(power||0)*0.05,r:Math.max(88, gw*1.45),gw,col:good?[0.28,1,0.38]:[0.98,0.16,0.1]});
  spark(x,z,0.32,good?[0.45,1,0.38]:[1,0.32,0.14], good?14:12, 1.35);
}
function hitBurst(kind,x,z,evo){
  if(!can()) return;
  const key=kind+'|'+x.toFixed(2)+'|'+z.toFixed(2);
  const now=clock; if(lastHit[key]!=null && now-lastHit[key]<0.05) return; lastHit[key]=now;
  if(kind==='fireball'){
    push({ty:T.fire,x,z,h:0.62,t:0,dur:0.7,seed:Math.random()*50,pow:evo?1.04:1,r:46,col:[1,0.42,0.04],impact:1});
    spark(x,z,0.52,[1,0.58,0.1],18,2.8);
  } else if(kind==='lightning'){
    push({ty:T.bolt,x,z,h:0.5,t:0,dur:0.34,seed:Math.random()*50,pow:1,r:36,col:[0.55,0.92,1]});
    spark(x,z,0.46,[0.55,0.9,1],14,2.8);
  } else if(kind==='arcane'){
    push({ty:T.arcane,x,z,h:0.56,t:0,dur:0.88,seed:Math.random()*50,pow:evo?1.05:1,r:54,col:[0.72,0.1,0.95]});
    spark(x,z,0.5,[0.92,0.42,1],16,1.8);
  } else {
    push({ty:T.hit,x,z,h:0.32,t:0,dur:0.28,seed:Math.random()*20,pow:1,r:42,col:[1,0.82,0.4]});
  }
}
function deathBurst(x,z,col,big){
  if(!can()) return;
  push({ty:T.death,x,z,h:0.52,t:0,dur:0.56,seed:Math.random()*30,pow:big?1.14:1.04,r:big?68:56,col:[1,0.72,0.18]});
  spark(x,z,0.46,[1,0.68,0.16], big?22:18, 3.0);
}
function bossImpact(kind){
  if(!can()) return;
  const G=getG&&getG();
  const z=G&&G.lv&&G.lv.boss?G.lv.boss.z:((G&&G.z)||0)+12;
  const warm=kind==='ult'?[1,0.32,0.16]:[1,0.5,0.12];
  push({ty:T.boss,x:0,z,h:0.58,t:0,dur:kind==='death'?1.12:0.64,seed:Math.random()*20,pow:kind==='death'?1.08:1,r:kind==='death'?188:124,col:warm,ca:1});
  spark(0,z,0.78,[1,0.58,0.12],24,3.8);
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
  push({ty:T.ult,x:(G&&G.x)||0,z:((G&&G.z)||0)+14,h:0.08,t:0,dur:0.98,seed:Math.random()*10,pow:1.02,r:210,col,ca:1});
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
  vec3 red=mix(vec3(0.24,0.006,0.009), vec3(0.85,0.045,0.006), smoothstep(0.12,0.72,hot));
  red=mix(red, vec3(1.0,0.31,0.018), smoothstep(0.72,1.0,hot));
  vec3 fire=mix(vec3(0.42,0.012,0.003), vec3(1.0,0.18,0.004), smoothstep(0.18,0.48,hot));
  fire=mix(fire, vec3(1.0,0.78,0.065), smoothstep(0.52,0.92,hot));
  return mix(red, fire, 0.72);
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
  float width=wide*(1.0-pow(clamp(h,0.0,1.0), 1.28))*(0.55+0.62*n+0.22*fine);
  float sway=(n-0.5)*wide*1.05+(fine-0.5)*wide*0.38;
  float across=abs(q.x-xoff+sway);
  float edge=1.0-smoothstep(width*0.06, width*1.05, across);
  float root=smoothstep(-0.04, 0.06, h);
  float tip=1.0-smoothstep(0.42, 1.12, h);
  float tear=smoothstep(0.16, 0.58, n*0.68+fine*0.32);
  return edge*root*tip*mix(0.62, 1.0, tear);
}

vec4 fireball(vec2 p, float rad, float age, float seed, float fade, float fly){
  // 改編 flameErosion／flameMagicBolt：連續舌焰輪廓 + 琥珀電漿核，避免高頻侵蝕變成雜訊。
  vec2 q=vec2(p.x, -p.y)/max(rad,1.0);
  float t=uTime*2.05+seed;
  vec2 warp=vec2(
    fbm(q*1.55+vec2(seed, -t*0.38)),
    fbm(q*1.55+vec2(seed+4.1, t*0.27))
  )-0.5;
  vec2 w=q+warp*(fly>0.5?0.16:0.28);
  float flame=0.0;
  float heat=0.0;
  int tongues=fly>0.5?3:6;
  for(int i=0;i<6;i++){
    if(i>=tongues) break;
    float fi=float(i);
    float span=float(tongues-1);
    float xoff=(fi-span*0.5)*(fly>0.5?0.075:0.092);
    float tall=(fly>0.5?1.02:1.62)*(0.8+0.2*hash(vec2(fi,seed)));
    float wide=(fly>0.5?0.17:0.21)*(0.88+0.18*hash(vec2(fi,seed+1.3)));
    float sway=(fbm(vec2(fi*1.7+seed, t*0.62))-0.5)*0.14;
    vec2 uv=vec2((w.x-xoff-sway)/max(wide,0.001)*0.5+0.5, (w.y+0.1)/max(tall,0.001));
    vec3 fe=flameErosion(uv, t+fi*0.21, seed+fi*1.9);
    float life=1.0-smoothstep(0.62, 1.05, age);
    flame=max(flame, fe.x*life*smoothstep(-0.08, 0.06, uv.y));
    heat=max(heat, fe.y*fe.x);
  }
  float core=exp(-dot(w*vec2(1.12,0.98), w*vec2(1.12,0.98))*(fly>0.5?16.0:9.5))*(1.0-smoothstep(0.42, 0.95, age));
  float glow=exp(-length(vec2(w.x*1.02, (w.y-0.12)*0.7))*2.15)*0.48*(0.4+flame+core);
  float sparks=0.0;
  int sc=fly>0.5?8:18;
  for(int i=0;i<18;i++){
    if(i>=sc) break;
    float fi=float(i);
    float sa=seed+fi*0.37+age*8.6;
    float dist=(0.1+age*(fly>0.5?0.26:0.78))*(0.3+0.7*hash(vec2(fi,seed)));
    vec2 sp=vec2(cos(sa)*1.15, abs(sin(sa))*1.28+0.04)*dist;
    float sz=0.03+0.02*hash(vec2(fi,seed+2.0));
    sparks+=smoothstep(sz, sz*0.12, length(w-sp));
  }
  float smoke=0.0;
  if(fly<0.5){
    vec2 sp=vec2(q.x*0.8, q.y-0.18-age*0.72);
    smoke=smoothstep(0.5, 0.82, fbm(sp*2.4+vec2(seed, age*1.6)))*smoothstep(0.58, 0.08, length(sp))*smoothstep(0.16, 0.36, age)*0.2;
  }
  vec3 col=heatedRock(clamp(heat*0.7+flame*0.5+core*0.95, 0.0, 1.0), seed);
  col=mix(col, vec3(1.0,0.76,0.12), core*0.92);
  col=mix(col, vec3(1.0,0.46,0.03), flame*0.32);
  col=mix(col, vec3(1.0,0.64,0.08), clamp(sparks,0.0,1.0));
  col=mix(col, vec3(0.3,0.24,0.2), smoke);
  float a=(flame*1.35+core*1.55+glow*0.72+sparks*1.85+smoke)*fade;
  if(fly>0.5) a*=0.96;
  return vec4(col, clamp(a,0.0,0.86));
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
  float core=smoothstep(0.07, 0.0, rr)*(1.0-age*0.35);
  float ang=atan(p.y,p.x);
  float jag=0.0;
  for(int i=0;i<8;i++){
    float fi=float(i);
    float a=seed+fi*0.78+uTime*16.0;
    float beam=abs(sin(ang-a));
    float jagN=noise(vec2(ang*12.0+fi, rr*24.0-uTime*16.0));
    float kink=smoothstep(0.034, 0.0, beam+(jagN-0.5)*0.05);
    jag+=kink*smoothstep(0.78, 0.05, rr)*(0.45+0.55*jagN)*(1.0-age*0.65);
  }
  float glow=exp(-rr*6.4)*0.62;
  float aura=exp(-rr*3.6)*0.16;
  vec3 col=mix(vec3(0.28,0.18,0.95), vec3(0.22,0.94,1.0), glow+core*0.35+jag*0.45);
  col=mix(col, vec3(0.94,0.99,1.0), core*0.94);
  float sparks=0.0;
  for(int i=0;i<16;i++){
    float fi=float(i);
    float sa=seed+fi*0.42+age*15.0;
    vec2 sp=vec2(cos(sa), sin(sa))*rad*(0.1+age*0.78)*(0.3+0.7*hash(vec2(fi,seed)));
    sparks+=smoothstep(rad*0.048, 0.0, length(p-sp));
  }
  float a=(core*1.55+jag*1.15+glow*0.86+aura+sparks*1.85)*fade;
  return vec4(col, clamp(a,0.0,0.84));
}

vec4 arcane(vec2 p, float rad, float age, float seed, float fade, float fly){
  // 極座標漩渦：清楚的螺旋臂與外環，中心留洞，敵人輪廓保持可讀。
  vec2 q=p/max(rad,1.0);
  q.y*=1.08;
  float spin=uTime*(fly>0.5?5.4:4.2)+seed;
  float wr=length(q);
  float ang=atan(q.y, q.x);
  float swirlAng=ang+(1.0-wr)*3.6-spin;
  vec2 swirlP=vec2(cos(swirlAng), sin(swirlAng))*wr;
  float n=fbm(swirlP*2.8+vec2(seed, uTime*0.8));
  float fine=fbm(swirlP*5.6+vec2(-spin*0.3, uTime*0.5));
  float outerRing=exp(-pow((wr-0.7+(n-0.5)*0.1)*22.0, 2.0));
  float innerRing=exp(-pow((wr-0.4+(n-0.5)*0.08)*24.0, 2.0))*0.55;
  float arms=0.0;
  float shards=0.0;
  if(fly<0.5){
    for(int i=0;i<4;i++){
      float fi=float(i);
      float arm=ang-spin*1.35+fi*1.5708+wr*7.2+(n-0.5)*0.9;
      float band=smoothstep(0.22, 0.0, abs(sin(arm)));
      arms=max(arms, band*smoothstep(0.78, 0.28, wr)*smoothstep(0.22, 0.34, wr)*(0.82+0.18*fine));
    }
    for(int i=0;i<12;i++){
      float fi=float(i);
      float sa=seed+fi*0.52+age*3.6+spin*0.15;
      vec2 sp=vec2(cos(sa), sin(sa)*0.74)*(0.42+age*0.48);
      vec2 d=q-sp;
      shards+=smoothstep(0.05, 0.0, abs(d.x)*1.5+abs(d.y)*0.5);
    }
  } else {
    arms=smoothstep(0.2, 0.0, abs(sin(ang-spin*1.6+wr*6.0)))*smoothstep(0.55, 0.12, wr)*0.8;
  }
  float pulse=0.82+0.18*sin(uTime*12.0+seed);
  float core=smoothstep(fly>0.5?0.12:0.07, 0.0, wr)*pulse;
  float hole=fly>0.5?1.0:smoothstep(0.2, 0.36, wr);
  vec3 col=mix(vec3(0.38,0.02,0.62), vec3(1.0,0.16,0.78), clamp(arms*0.9+outerRing*0.7, 0.0, 1.0));
  col=mix(col, vec3(0.62,0.08,1.0), innerRing*0.55);
  col=mix(col, vec3(1.0,0.78,0.42), shards*0.25);
  col=mix(col, vec3(1.0,0.84,1.0), core*0.7);
  col=mix(col, vec3(0.96,0.62,1.0), clamp(shards,0.0,1.0)*0.8);
  float a=(outerRing*1.15+innerRing*0.7+arms*1.55+shards*1.15+core*0.85)*fade*mix(fly>0.5?1.0:0.08, 1.0, hole);
  if(fly>0.5) a*=0.82;
  return vec4(col, clamp(a,0.0,0.78));
}

vec4 gateFx(vec2 p, float rad, float age, float fade, bool good, float wide){
  // 從閘門邊緣向外放射。好門用萊姆／祖母綠，避免氰色融進藍色閘門；壞門用緋紅裂片。
  float hw=max(wide*0.52, rad*0.38);
  float hh=max(rad*0.22, 16.0);
  float ang=atan(p.y, p.x);
  float flow=fbm(p*0.04+vec2(uTime*(good?3.4:-2.8), -uTime*3.0));
  float n=fbm(vec2(ang*3.2+uTime*2.2, age*2.8+flow));
  float rx=hw*(1.08+age*1.35);
  float ry=hh*(1.2+age*2.05);
  float er=length(vec2(p.x/max(rx,1.0), p.y/max(ry,1.0)));
  float ringGap=smoothstep(0.08, 0.42, n+0.34*sin(ang*6.0+uTime*5.4));
  float ring=1.0-smoothstep(0.0, 0.055, abs(er-1.0-(n-0.5)*0.08));
  ring*=mix(0.55, 1.0, ringGap);
  float rays=0.0;
  float shards=0.0;
  float shimmer=0.0;
  for(int i=0;i<16;i++){
    float fi=float(i);
    float a0=fi*0.3927+hash(vec2(fi, good?1.0:2.0))*0.18;
    vec2 dir=normalize(vec2(cos(a0), sin(a0)*0.62)+vec2(0.001));
    float edge=hw*abs(dir.x)+hh*abs(dir.y);
    float along=dot(p, dir);
    float perp=abs(p.x*dir.y-p.y*dir.x);
    float tear=fbm(vec2(along*0.08+fi, perp*0.12-uTime*4.0+flow));
    float jag=0.7+0.55*tear;
    float start=edge*0.92;
    float down=smoothstep(0.05, 0.75, dir.y);
    float len=start+rad*(0.42+age*0.82)*(0.55+0.45*hash(vec2(fi, 4.0)))*mix(1.0, 0.42, down);
    float thick=(4.6+3.2*jag)*(1.0-smoothstep(start, len, along)*0.42);
    float ray=smoothstep(thick, thick*0.1, perp)*smoothstep(start, start+1.5, along)*smoothstep(len, start+6.0, along);
    ray*=mix(0.72, 1.0, smoothstep(0.12, 0.55, tear));
    rays+=ray*(0.8+0.2*hash(vec2(fi, 8.0)));
    vec2 sp=dir*(edge+rad*(0.14+age*0.7)*(0.3+0.7*hash(vec2(fi, 3.0)))*mix(1.0, 0.5, down));
    shards+=smoothstep(5.4, 0.0, length(p-sp))*(0.7+0.3*flow);
    vec2 ep=dir*edge;
    shimmer+=smoothstep(5.0, 0.0, length(p-ep))*smoothstep(0.25, 0.7, flow);
  }
  float edgeDist=length(vec2(max(abs(p.x)-hw, 0.0), max(abs(p.y)-hh, 0.0)));
  float surge=exp(-edgeDist*0.05)*smoothstep(-6.0, 12.0, sdBox(p, vec2(hw*0.96, hh*0.94)))*(0.38+0.62*flow);
  float numberHole=smoothstep(hw*0.2, hw*0.46, length(vec2(p.x, p.y*1.45)));
  vec3 col=good? mix(vec3(0.16,1.0,0.28), vec3(0.82,1.0,0.4), rays*0.85+ring*0.55)
               : mix(vec3(1.0,0.1,0.04), vec3(1.0,0.58,0.1), shards*0.8+rays*0.7);
  col=mix(col, good?vec3(0.92,1.0,0.62):vec3(1.0,0.82,0.28), shimmer*0.55+surge*0.35);
  float a=(ring*2.8+rays*2.7+shards*2.05+shimmer*1.25+surge*1.35)*fade*mix(0.16, 1.0, numberHole);
  return vec4(col, clamp(a,0.0,0.84));
}

vec4 shieldFx(vec2 p, float rad, float age, float fade){
  vec2 e=p/vec2(rad, rad*1.04);
  float hd=hexDist(e);
  float pulse=0.012*sin(uTime*6.2);
  float rim=1.0-smoothstep(0.0, 0.028, abs(hd-(0.93+pulse)));
  float glow=exp(-abs(hd-(0.93+pulse))*22.0)*0.55;
  float n=fbm(e*4.2+vec2(uTime*0.7, -uTime*0.45));
  float flow=0.5+0.5*sin(atan(e.y,e.x)*6.0-uTime*3.4+n*2.2);
  float cells=0.0;
  cells+=1.0-smoothstep(0.0, 0.014, abs(hd-0.62));
  cells+=1.0-smoothstep(0.0, 0.012, abs(hd-0.78));
  cells*=smoothstep(0.9, 0.68, hd)*0.38;
  float facet=smoothstep(0.025, 0.0, abs(fract((atan(e.y,e.x)+3.1416)*0.955)-0.5)-0.48)*smoothstep(0.9, 0.64, hd)*0.45;
  float arc=1.0-smoothstep(0.0, 0.016, abs(length(e)-(0.7+0.014*sin(uTime*5.0+atan(e.y,e.x)*3.0))));
  float fill=smoothstep(0.9, 0.55, hd)*0.035;
  vec3 col=mix(vec3(0.05,0.78,1.0), vec3(0.78,0.98,1.0), rim*0.9+flow*0.18+n*0.08);
  float a=(rim*1.55+glow*1.05+arc*0.7+cells+facet+fill+rim*flow*0.35)*fade;
  return vec4(col, clamp(a,0.0,0.7));
}

vec4 deathFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  // 快閃爆點＋上升煙團＋餘燼。衝擊環斷續且半透明，輪廓保持清楚。
  float r=length(p);
  float rr=r/max(rad,1.0);
  float popLife=1.0-smoothstep(0.08, 0.36, age);
  float pop=exp(-rr*rr*18.0)*popLife;
  float core=exp(-rr*rr*42.0)*(1.0-smoothstep(0.0, 0.22, age));
  float ang=atan(p.y, p.x);
  float warp=fbm(vec2(ang*2.6+seed, age*3.2));
  float ringR=0.18+age*0.82+(warp-0.5)*0.2;
  float ring=1.0-smoothstep(0.0, 0.055, abs(rr-ringR));
  ring*=smoothstep(0.28, 0.72, warp+0.22*sin(ang*5.0+seed))*(1.0-smoothstep(0.06, 0.38, age))*0.7;
  vec2 sp=vec2(p.x*0.8, p.y+age*rad*1.55);
  float smokeN=fbm(sp/max(rad,1.0)*3.1+vec2(seed, age*2.6));
  float smoke=smoothstep(0.42, 0.76, smokeN)*smoothstep(0.7, 0.1, length(sp)/max(rad,1.0))*smoothstep(0.04, 0.16, age)*0.85;
  float ember=0.0;
  for(int i=0;i<20;i++){
    float fi=float(i);
    float sa=seed+fi*0.33+age*8.6;
    float dist=rad*(0.1+age*1.05)*(0.24+0.76*hash(vec2(fi,seed)));
    vec2 ep=vec2(cos(sa)*dist, sin(sa)*dist*0.4-age*rad*(0.4+0.65*hash(vec2(fi,seed+1.0))));
    ember+=smoothstep(rad*0.085, rad*0.012, length(p-ep));
  }
  vec3 col=mix(vec3(1.0,0.58,0.06), tint, 0.03);
  col=mix(col, vec3(1.0,0.88,0.32), core*0.95+pop*0.6);
  col=mix(col, vec3(1.0,0.4,0.04), ring*0.75);
  col=mix(col, vec3(0.36,0.32,0.3), smoke*0.55);
  col=mix(col, vec3(1.0,0.68,0.1), clamp(ember,0.0,1.0));
  float a=(pop*1.85+core*2.05+ring*0.85+smoke*0.62+ember*3.6)*fade;
  return vec4(col, clamp(a,0.0,0.78));
}

vec4 bossFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  vec2 q=p/max(rad,1.0);
  float r=length(vec2(p.x, p.y*1.28));
  float ringR=rad*(0.16+age*1.18);
  float ringN=fbm(vec2(atan(p.y,p.x)*2.8+seed, age*2.5));
  float ringGap=smoothstep(0.12, 0.48, ringN+0.28*sin(atan(p.y,p.x)*5.0+seed));
  float ring=1.0-smoothstep(0.0, 11.5, abs(r-ringR-(ringN-0.5)*8.0));
  ring*=mix(0.62, 1.0, ringGap);
  float ring2=1.0-smoothstep(0.0, 5.4, abs(r-ringR*0.58-(ringN-0.5)*6.0));
  ring2*=mix(0.45, 1.0, smoothstep(0.2, 0.7, 1.0-ringN));
  float glowR=exp(-abs(r-ringR)*0.022)*0.55;
  vec2 warp=vec2(fbm(q*2.1+vec2(seed, -age*1.45-uTime*0.48)), fbm(q*2.1+vec2(seed+5.2, uTime*0.35)))-0.5;
  vec2 w=q+warp*0.48;
  float n=fbm((w+warp*0.7)*2.7+vec2(seed, -age*1.7));
  float fine=fbm(w*5.8+vec2(seed*0.4, -age*2.4));
  float radial=length(w*vec2(1.02,0.92));
  float mask=1.0-smoothstep(0.06, 0.58, radial+(n-0.45)*0.62);
  float erode=smoothstep(0.26+age*0.16, 0.62+age*0.1, n+(1.0-radial)*0.28);
  float fire=mask*erode*(0.62+0.38*fine);
  fire*=1.0-smoothstep(0.2, 0.98, age)*0.22;
  float tongues=0.0;
  tongues=max(tongues, flameTongue(vec2(w.x, -w.y+0.02), seed, uTime*1.8+seed, -0.14, 1.12, 0.15));
  tongues=max(tongues, flameTongue(vec2(w.x, -w.y+0.02), seed+3.1, uTime*1.8+seed, 0.04, 1.28, 0.17));
  tongues=max(tongues, flameTongue(vec2(w.x, -w.y+0.02), seed+6.4, uTime*1.8+seed, 0.24, 0.96, 0.13));
  tongues=max(tongues, flameTongue(vec2(w.x, -w.y+0.02), seed+8.8, uTime*1.8+seed, -0.26, 0.88, 0.12));
  tongues=max(tongues, flameTongue(vec2(w.x, -w.y+0.02), seed+11.4, uTime*1.8+seed, 0.0, 1.38, 0.11));
  fire=max(fire, tongues*0.95);
  float core=exp(-dot(w,w)*14.0)*(1.0-age*0.18);
  float hole=smoothstep(0.14, 0.4, length(w));
  vec2 sp=vec2(p.x*0.84, p.y+age*rad*1.7);
  float ashN=fbm(sp/max(rad,1.0)*2.6+vec2(seed, age*1.55));
  float ash=smoothstep(0.42, 0.76, ashN)*smoothstep(1.2, 0.08, length(sp)/max(rad,1.0))*smoothstep(0.06, 0.22, age);
  float ember=0.0;
  for(int i=0;i<20;i++){
    float fi=float(i);
    float sa=seed+fi*0.34+age*6.4;
    vec2 ep=vec2(cos(sa), sin(sa)*0.58-age*1.2)*rad*(0.1+age*1.15)*(0.24+0.76*hash(vec2(fi,seed)));
    ember+=smoothstep(rad*0.036, 0.0, length(p-ep));
  }
  float heat=clamp(fire*1.5+core*1.3, 0.0, 1.0);
  vec3 col=heatedRock(max(heat, 0.7*fire), seed);
  col=mix(col, vec3(1.0,0.5,0.04), fire*0.38);
  col=mix(col, vec3(1.0,0.86,0.18), core*0.95+fire*0.12);
  col=mix(col, tint, 0.02);
  col=mix(col, vec3(1.0,0.8,0.16), ring*0.96+ring2*0.55);
  col=mix(col, vec3(0.3,0.26,0.24), ash*0.48);
  col=mix(col, vec3(1.0,0.74,0.14), clamp(ember,0.0,1.0));
  float a=(ring*3.9+ring2*1.75+glowR*0.7+fire*1.15*mix(0.18,1.0,hole)+core*0.62*hole+ash*0.38+ember*2.55)*fade;
  return vec4(col, clamp(a,0.0,0.82));
}

vec4 ultFx(vec2 p, float rad, float age, float seed, float fade, vec3 tint){
  // 地面新星：FBM 漸層能量束、扭曲掃掠前緣、落地衝擊環。不畫水平色帶，中心與數字保持可讀。
  vec2 gnd=vec2(p.x, p.y*1.55);
  float r=length(gnd);
  float ang=atan(gnd.y, gnd.x);
  float rr=r/max(rad,1.0);
  float n=fbm(vec2(p.x*0.016+seed, p.y*0.018-uTime*2.2));
  float n2=fbm(gnd*0.026+vec2(-seed, uTime*1.3));
  float along=p.y/max(rad*0.5,1.0);
  float across=p.x/max(rad*0.9,1.0);
  float sweepPos=mix(-0.85, 0.7, age);
  float warpFront=(n-0.5)*0.42+(n2-0.5)*0.22;
  float sweep=smoothstep(0.28, 0.0, abs(along-sweepPos-warpFront))*smoothstep(1.05, 0.12, abs(across))*(0.45+0.55*n2);
  float rays=0.0;
  float rayHue=0.0;
  for(int i=0;i<14;i++){
    float fi=float(i);
    float a0=fi*0.4488+seed*0.18+age*0.55;
    vec2 dir=normalize(vec2(cos(a0), sin(a0)*0.46)+vec2(0.001));
    float alongR=dot(gnd, dir);
    float perp=length(gnd-dir*alongR);
    float jag=0.82+0.28*n2+0.22*sin(alongR*0.055+fi*1.6+uTime*6.4);
    float reach=rad*(0.4+age*1.2)*(0.58+0.42*hash(vec2(fi,seed)));
    float width=(8.2+7.4*jag)*(1.0-smoothstep(rad*0.08, reach, alongR)*0.5);
    float ray=smoothstep(width, width*0.06, perp)*smoothstep(rad*0.06, rad*0.14, alongR)*smoothstep(reach, reach*0.12, alongR);
    ray*=mix(0.78, 1.0, n2)*(0.62+0.38*smoothstep(reach, rad*0.18, alongR));
    rays+=ray;
    rayHue+=ray*(0.5+0.5*sin(fi*1.9+seed+alongR*0.01));
  }
  float ringR=rad*(0.2+age*1.18);
  float edge=fbm(vec2(ang*3.4+seed, age*2.6));
  float warpR=ringR+(edge-0.5)*rad*0.22;
  float ringGap=smoothstep(0.14, 0.5, edge+0.3*sin(ang*5.0+seed));
  float ring=1.0-smoothstep(0.0, 9.4, abs(r-warpR));
  ring*=mix(0.7, 1.0, ringGap);
  float ring2=1.0-smoothstep(0.0, 4.8, abs(r-warpR*0.56));
  ring2*=smoothstep(0.32, 0.74, 1.0-edge)*0.65;
  float glowR=exp(-abs(r-warpR)*0.026)*0.38*ringGap;
  float plasma=smoothstep(0.58, 0.92, n)*smoothstep(0.68, 0.2, rr)*smoothstep(0.1, 0.22, rr)*0.18;
  float shards=0.0;
  for(int i=0;i<12;i++){
    float fi=float(i);
    float sa=seed+fi*0.52+age*2.4;
    vec2 sp=vec2(cos(sa), sin(sa)*0.42)*rad*(0.22+age*0.85)*(0.4+0.6*hash(vec2(fi,seed)));
    shards+=smoothstep(6.5, 0.0, length(gnd-sp));
  }
  float core=smoothstep(0.05, 0.0, rr)*(1.0-age*0.55);
  float hole=smoothstep(0.05, 0.14, rr);
  vec3 col=mix(vec3(0.06,0.28,1.0), vec3(0.2,0.96,1.0), clamp(rays*0.75+sweep*0.7, 0.0, 1.0));
  col=mix(col, vec3(0.66,0.18,1.0), clamp(rayHue*0.6+plasma, 0.0, 1.0));
  col=mix(col, tint, 0.03);
  col=mix(col, vec3(0.62,0.98,1.0), ring*0.9+ring2*0.45+sweep*0.55);
  col=mix(col, vec3(0.92,0.98,1.0), core*0.28+clamp(shards,0.0,1.0)*0.4);
  float a=(rays*2.15+ring*2.45+ring2*0.82+glowR*0.5+plasma*0.7+sweep*1.25+shards*1.1+core*0.08)*fade*mix(0.34, 1.0, hole);
  return vec4(col, clamp(a,0.0,0.68));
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
    float lim=rad*rad*((ty>3.5 && ty<5.5)?3.8:(ty>7.5 && ty<8.5)?3.4:(ty>8.5 && ty<9.5)?3.0:2.6);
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
  // 改編 darkLightning 三層帶：外暈、內光、白熱核心，邊緣保持銳利。
  float edge=abs(vS);
  float core=1.0-smoothstep(0.0, 0.26, edge);
  float inner=pow(clamp(1.0-edge, 0.0, 1.0), 1.45);
  float aura=pow(clamp(1.0-edge, 0.0, 1.0), 2.6);
  vec3 col=mix(vec3(0.28,0.2,0.95), uCol, inner);
  col=mix(col, vec3(0.96,0.995,1.0), core);
  float a=uA*clamp(inner*0.98+aura*0.32, 0.0, 1.0)*smoothstep(1.0, 0.9, edge);
  o=vec4(col*a, a);
}`;
const PVS=`#version 300 es
in vec2 a; in float s; in vec3 c; uniform vec2 uRes; out vec3 vC; out float vA;
void main(){ vC=c; vA=s; vec2 z=a/uRes*2.0-1.0; gl_Position=vec4(z.x,-z.y,0.0,1.0); gl_PointSize=6.0+s*8.5; }`;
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
      const ext=w*0.72;
      const ax=x0-dx*ext, ay=y0-dy*ext, bx=x1+dx*ext, by=y1+dy*ext;
      const nx=-dy*w, ny=dx*w;
      const quad=[[ax+nx,ay+ny,1],[ax-nx,ay-ny,-1],[bx+nx,by+ny,1],[bx+nx,by+ny,1],[ax-nx,ay-ny,-1],[bx-nx,by-ny,-1]];
      for(const v of quad){ pos.push(v[0],v[1]); side.push(v[2]); }
    }
  }
  return {pos:new Float32Array(pos), side:new Float32Array(side), count:side.length};
}

function jagBolt(ax,ay,bx,by,seed,n,amp){
  // 改編 darkLightning fillMidpointBolt：逐層中點位移，折線保持銳角，接縫靠網格重疊補上。
  let count=8;
  const want=Math.max(8, n||16);
  while(count<want) count*=2;
  const pts=new Array((count+1)*2);
  pts[0]=ax; pts[1]=ay; pts[count*2]=bx; pts[count*2+1]=by;
  const flick=Math.floor(clock*16);
  let step=count, disp=amp;
  while(step>1){
    const half=step>>1;
    for(let i=0;i<count;i+=step){
      const x0=pts[i*2], y0=pts[i*2+1], x1=pts[(i+step)*2], y1=pts[(i+step)*2+1];
      const h=Math.sin(seed*12.9898+(i+half)*78.233+flick*19.17)*43758.5453;
      const r=(h-Math.floor(h))*2-1;
      const h2=Math.sin(seed*4.17+(i+half)*31.7+flick*7.3)*23421.631;
      const r2=(h2-Math.floor(h2))*2-1;
      pts[(i+half)*2]=(x0+x1)*0.5+r*disp;
      pts[(i+half)*2+1]=(y0+y1)*0.5+r2*disp*0.38;
    }
    step=half;
    disp*=0.55;
  }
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
      const targets=(e.tg||[]).slice(0,8);
      if(!targets.length) continue;
      for(let ti=0; ti<targets.length; ti++){
        const g=targets[ti];
        const sky=proj(g.z+0.15, g.x+(ti%2?0.04:-0.03), 3.8);
        const b=proj(g.z, g.x, 0.48);
        const pts=jagBolt(sky.x, sky.y, b.x, b.y, e.seed+ti*3.1, 16, 20*D());
        bolts.push({pts, fade, w:Math.max(3.0, 4.6*D())});
        const narrow=ctx&&ctx.canvas&&(ctx.canvas.width/Math.max(1,D()))<700;
        if(qn()>=2 && (!narrow || ti%2===0)){
          const mid=8, mx=pts[mid*2], my=pts[mid*2+1];
          const brx=mx+Math.cos(e.seed+ti*1.3)*36*D(), bry=my+Math.sin(e.seed*1.7+ti)*20*D();
          bolts.push({pts:jagBolt(mx,my,brx,bry,e.seed+ti+9,8,12*D()), fade:fade*0.86, w:Math.max(1.4, 1.9*D())});
        }
      }
    }
  }
  const ults=FX.ultList||[];
  for(const u of ults){
    if(u.k!=='storm' || u.t>=u.dur) continue;
    const fade=Math.min(1,u.t*6)*Math.min(1,(u.dur-u.t)*2.4);
    const G=getG&&getG();
    const foes=((G&&G.units)||[]).filter(z=>!z.dead).slice(0,2);
    for(let j=0;j<2;j++){
      const tg=foes[j]||{x:(j-0.5)*0.22, z:((G&&G.z)||16)+12};
      const top=proj(tg.z+1.2, tg.x+(j%2?0.08:-0.06), 5.4);
      const bot=proj(tg.z, tg.x, 0.25);
      bolts.push({pts:jagBolt(top.x, top.y, bot.x, bot.y, u.seed+j*4.2, 16, 12*D()), fade:fade*0.48, w:Math.max(1.6, 2.2*D())});
    }
  }
  return bolts;
}

function radiusOf(o, p){
  const dpr=D();
  const sc=Math.max(0.4, Math.min(1.2, p.s||1));
  const vw=ctx&&ctx.canvas? ctx.canvas.width/Math.max(1,dpr) : 1280;
  const narrow=vw<700;
  if(o.ty===T.shield){
    const G=getG&&getG();
    const army=Math.max(8, (G&&G.army)||40);
    const rad=Math.min((narrow?68:86)*dpr, Math.max((narrow?40:48)*dpr, (26+Math.sqrt(army)*3.2)*sc*dpr));
    return rad;
  }
  let spec=40;
  if(o.ty===T.fire) spec=o.fly?(narrow?28:42):(narrow?46:88);
  else if(o.ty===T.arcane) spec=o.fly?(narrow?24:32):(narrow?44:74);
  else if(o.ty===T.bolt) spec=narrow?34:50;
  else if(o.ty===T.death) spec=narrow?58:92;
  else if(o.ty===T.gateG||o.ty===T.gateB) spec=narrow?90:128;
  else if(o.ty===T.boss) spec=narrow?164:210;
  else if(o.ty===T.ult) spec=narrow?158:210;
  else spec=narrow?26:34;
  // 跟著透視縮放，並用畫面寬度封頂，避免直向手機上的命中特效蓋住部隊。
  let rad=spec*dpr*(0.78+0.22*sc)*(o.pow||1);
  const capFrac=o.ty===T.boss?0.3:o.ty===T.ult?0.32:(o.ty===T.gateG||o.ty===T.gateB)?0.32:o.ty===T.death?(narrow?0.18:0.2):o.ty===T.fire?(narrow?0.14:0.18):o.ty===T.arcane?(narrow?0.15:0.17):0.15;
  return Math.min(rad, Math.max(22*dpr, vw*capFrac*dpr));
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
        drawBoltPass(1.85, [0.34, 0.2, 0.98], 0.34);
        drawBoltPass(1.02, [0.18, 0.94, 1.0], 0.98);
        drawBoltPass(0.36, [0.96, 0.995, 1.0], 1.0);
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
      const span=fly?0.5:1.05;
      if(!fly){
        ctx.fillStyle='rgba(72,18,2,'+(0.16*fade)+')';
        ctx.beginPath(); ctx.ellipse(p.x, p.y+rad*0.1, rad*0.32, rad*0.09, 0, 0, 7); ctx.fill();
      }
      const body=ctx.createRadialGradient(p.x, p.y-rad*0.06, 0, p.x, p.y, rad*(fly?0.34:0.52));
      body.addColorStop(0, 'rgba(255,214,48,'+(0.78*fade)+')');
      body.addColorStop(0.38, 'rgba(255,96,8,'+(0.62*fade)+')');
      body.addColorStop(0.72, 'rgba(196,36,2,'+(0.28*fade)+')');
      body.addColorStop(1, 'rgba(90,12,0,0)');
      ctx.fillStyle=body; ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*0.05, rad*(fly?0.22:0.34), rad*(fly?0.24:0.38), 0, 0, 7); ctx.fill();
      const tongues=fly?7:12;
      for(let i=0;i<tongues;i++){
        const lean=((i%5)-2)*0.18+Math.sin(o.seed+i*1.7+clock*5.6)*0.22;
        const h=rad*span*(fly?0.98:1.48)*(0.58+0.42*((i*3)%5)/4);
        const x=p.x+((i%5)-2)*rad*(fly?0.024:0.042);
        const grd=ctx.createLinearGradient(x, p.y+rad*0.04, x+lean*rad, p.y-h);
        grd.addColorStop(0, 'rgba(190,36,2,'+(0.2*fade)+')');
        grd.addColorStop(0.34, 'rgba(255,92,4,'+(0.66*fade)+')');
        grd.addColorStop(0.7, 'rgba(255,176,18,'+(0.56*fade)+')');
        grd.addColorStop(1, 'rgba(255,220,64,0)');
        ctx.fillStyle=grd;
        ctx.beginPath();
        ctx.moveTo(x-rad*0.024*span, p.y+rad*0.02);
        ctx.quadraticCurveTo(x+lean*rad*0.45-rad*0.026*span, p.y-h*0.55, x+lean*rad, p.y-h);
        ctx.quadraticCurveTo(x+lean*rad*0.45+rad*0.026*span, p.y-h*0.52, x+rad*0.024*span, p.y+rad*0.02);
        ctx.closePath(); ctx.fill();
      }
      const g=ctx.createRadialGradient(p.x, p.y-rad*0.04, 0, p.x, p.y, rad*(fly?0.28:0.42));
      g.addColorStop(0, 'rgba(255,236,80,'+(0.94*fade)+')');
      g.addColorStop(0.32, 'rgba(255,118,8,'+(0.7*fade)+')');
      g.addColorStop(1, 'rgba(120,18,0,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*0.04, rad*(fly?0.16:0.26), rad*(fly?0.18:0.26), 0, 0, 7); ctx.fill();
      for(let i=0;i<(fly?8:18);i++){
        const a=o.seed+i*0.55+age*6.2;
        ctx.fillStyle='rgba(255,156,28,'+(0.8*fade)+')';
        ctx.fillRect(p.x+Math.cos(a)*rad*(0.14+age*0.48)*span-1.4*D(), p.y-Math.abs(Math.sin(a))*rad*(0.16+age*0.52)*span, 2.8*D(), 2.8*D());
      }
      ctx.globalCompositeOperation='source-over';
    } else if(o.ty===T.gateG || o.ty===T.gateB){
      const gw=Math.max((o.gw||rad*0.7)*0.52, rad*0.36), gh=Math.max(18*D(), rad*0.22);
      const good=o.ty===T.gateG;
      ctx.lineCap='round';
      const glow=ctx.createRadialGradient(p.x, p.y, Math.min(gw, gh)*0.2, p.x, p.y, Math.max(gw, rad*0.7));
      glow.addColorStop(0, good? 'rgba(80,255,90,0)' : 'rgba(255,60,20,0)');
      glow.addColorStop(0.55, good? 'rgba(70,255,80,'+(0.16*fade)+')' : 'rgba(255,70,24,'+(0.16*fade)+')');
      glow.addColorStop(1, good? 'rgba(40,220,70,0)' : 'rgba(180,30,8,0)');
      ctx.fillStyle=glow; ctx.beginPath(); ctx.ellipse(p.x, p.y, gw*1.15, gh*1.7, 0, 0, 7); ctx.fill();
      ctx.strokeStyle=good? 'rgba(90,255,70,'+(0.95*fade)+')' : 'rgba(255,72,28,'+(0.95*fade)+')';
      ctx.lineWidth=Math.max(2.6, 3.4*D());
      ctx.beginPath();
      let gateDraw=false;
      for(let s=0;s<=42;s++){
        const an=s/42*6.2832;
        const gap=Math.sin(an*5.0+o.seed+age*4.0)> -0.02;
        const wob=1+0.14*Math.sin(an*3.0+o.seed);
        const x=p.x+Math.cos(an)*gw*(1.12+age*1.2)*wob;
        const y=p.y+Math.sin(an)*gh*(1.15+age*1.7)*wob;
        if(!gap){ gateDraw=false; continue; }
        if(!gateDraw){ ctx.moveTo(x,y); gateDraw=true; } else ctx.lineTo(x,y);
      }
      ctx.stroke();
      for(let i=0;i<18;i++){
        const a=i/18*6.2832+o.seed*0.1;
        const edge=gw*Math.abs(Math.cos(a))+gh*Math.abs(Math.sin(a));
        const down=Math.max(0, Math.sin(a));
        const reach=edge+rad*(0.42+age*0.82)*(0.6+0.4*((i*3)%5)/4)*(1-down*0.42);
        const x1=p.x+Math.cos(a)*edge*0.86, y1=p.y+Math.sin(a)*gh*0.78;
        const x2=p.x+Math.cos(a)*reach, y2=p.y+Math.sin(a)*reach*0.52;
        ctx.strokeStyle=good? 'rgba(110,255,58,'+(0.98*fade)+')' : 'rgba(255,78,22,'+(0.98*fade)+')';
        ctx.lineWidth=Math.max(2.8, 3.8*D());
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
        ctx.fillStyle=good? 'rgba(220,255,120,'+(0.94*fade)+')' : 'rgba(255,196,70,'+(0.94*fade)+')';
        ctx.fillRect(x2-2.0*D(), y2-2.0*D(), 4.0*D(), 4.0*D());
      }
    } else if(o.ty===T.shield){
      ctx.fillStyle='rgba(40,190,255,'+(0.12*fade)+')';
      ctx.beginPath();
      for(let i=0;i<=6;i++){ const a=-Math.PI/2+i*Math.PI/3; const x=p.x+Math.cos(a)*rad*0.9, y=p.y-rad*0.04+Math.sin(a)*rad*0.96; i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle='rgba(80,220,255,'+(0.95*fade)+')';
      ctx.lineWidth=Math.max(2.4, 3.2*D());
      ctx.stroke();
      ctx.strokeStyle='rgba(160,240,255,'+(0.55*fade)+')';
      ctx.lineWidth=Math.max(1.3, 1.7*D());
      ctx.beginPath();
      for(let i=0;i<=6;i++){ const a=-Math.PI/2+i*Math.PI/3; const x=p.x+Math.cos(a)*rad*0.62, y=p.y-rad*0.04+Math.sin(a)*rad*0.68; i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
      ctx.closePath(); ctx.stroke();
    } else if(o.ty===T.arcane){
      ctx.globalCompositeOperation='source-over';
      const vg=ctx.createRadialGradient(p.x,p.y,rad*0.08,p.x,p.y,rad*0.4);
      vg.addColorStop(0,'rgba(255,70,220,0)');
      vg.addColorStop(0.35,'rgba(210,40,230,'+(0.34*fade)+')');
      vg.addColorStop(0.7,'rgba(120,20,210,'+(0.22*fade)+')');
      vg.addColorStop(1,'rgba(60,8,110,0)');
      ctx.fillStyle=vg; ctx.beginPath(); ctx.ellipse(p.x,p.y,rad*0.32,rad*0.24,0,0,7); ctx.fill();
      ctx.lineCap='round';
      for(let arm=0;arm<5;arm++){
      ctx.strokeStyle=arm%2? 'rgba(255,64,220,'+(0.94*fade)+')' : 'rgba(146,36,255,'+(0.9*fade)+')';
      ctx.lineWidth=Math.max(2.6, 3.8*D());
        ctx.beginPath();
        for(let s=0;s<=22;s++){
          const f=s/22, an=o.seed+arm*1.256+clock*3.2+f*6.4, rr=rad*(0.08+f*(0.5+age*0.22));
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
        const core=ctx.createRadialGradient(p.x, p.y-rad*0.04, 0, p.x, p.y, rad*0.2);
        core.addColorStop(0, 'rgba(255,220,72,'+(0.72*fade*(1-age*0.25))+')');
        core.addColorStop(0.5, 'rgba(255,108,12,'+(0.38*fade)+')');
        core.addColorStop(1, 'rgba(120,24,0,0)');
        ctx.fillStyle=core; ctx.beginPath(); ctx.ellipse(p.x, p.y-rad*0.02, rad*0.12, rad*0.1, 0, 0, 7); ctx.fill();
        for(let i=0;i<12;i++){
          const lean=((i%5)-2)*0.2+Math.sin(o.seed+i*1.3+clock*4.6)*0.16;
          const h=rad*(0.5+age*0.34)*(0.5+0.5*((i*3)%5)/4);
          const x=p.x+((i%6)-2.5)*rad*0.055;
          const grd=ctx.createLinearGradient(x, p.y+rad*0.02, x+lean*rad, p.y-h);
          grd.addColorStop(0, 'rgba(210,42,4,'+(0.28*fade)+')');
          grd.addColorStop(0.38, 'rgba(255,96,8,'+(0.82*fade)+')');
          grd.addColorStop(0.72, 'rgba(255,196,36,'+(0.7*fade)+')');
          grd.addColorStop(1, 'rgba(255,230,90,0)');
          ctx.fillStyle=grd;
          ctx.beginPath();
          ctx.moveTo(x-rad*0.028, p.y+rad*0.02);
          ctx.quadraticCurveTo(x+lean*rad*0.42-rad*0.02, p.y-h*0.52, x+lean*rad, p.y-h);
          ctx.quadraticCurveTo(x+lean*rad*0.38+rad*0.022, p.y-h*0.48, x+rad*0.026, p.y+rad*0.02);
          ctx.closePath(); ctx.fill();
        }
        for(let i=0;i<16;i++){
          const a=o.seed+i*0.41+age*2.2;
          const wob=0.72+0.28*Math.sin(o.seed*1.7+i*2.1);
          const rr=rad*(0.16+age*0.5)*wob*(0.34+0.66*((i%5)/4));
          const bx=p.x+Math.cos(a)*rr, by=p.y+Math.sin(a)*rr*0.52-age*rad*0.16;
          const grd=ctx.createRadialGradient(bx, by, 0, bx, by, rad*(0.1+0.04*(i%3)));
          grd.addColorStop(0, 'rgba(255,220,72,'+(0.9*fade)+')');
          grd.addColorStop(0.42, 'rgba(255,92,10,'+(0.55*fade)+')');
          grd.addColorStop(1, 'rgba(90,16,0,0)');
          ctx.fillStyle=grd;
          ctx.beginPath();
          ctx.ellipse(bx, by, rad*(0.09+0.03*(i%3)), rad*(0.14+0.05*((i+1)%3)), a, 0, 7);
          ctx.fill();
        }
        for(let k=0;k<3;k++){
          const sx=p.x+(k-1)*rad*0.16, sy=p.y-rad*(0.28+0.34*age+k*0.06);
          ctx.fillStyle='rgba(52,44,40,'+((0.34-k*0.06)*fade*Math.min(1,age*2.4))+')';
          ctx.beginPath(); ctx.ellipse(sx, sy, rad*(0.28-k*0.04), rad*(0.16-k*0.02), 0.2*k, 0, 7); ctx.fill();
          ctx.fillStyle='rgba(78,62,52,'+((0.16-k*0.03)*fade*Math.min(1,age*2))+')';
          ctx.beginPath(); ctx.ellipse(sx+rad*0.08, sy-rad*0.08, rad*0.16, rad*0.1, -0.3, 0, 7); ctx.fill();
        }
        for(let i=0;i<20;i++){
          const a=o.seed+i*0.33+age*5.2;
          ctx.fillStyle=i%3? 'rgba(255,168,36,'+(0.9*fade)+')' : 'rgba(255,92,18,'+(0.82*fade)+')';
          ctx.fillRect(p.x+Math.cos(a)*rad*(0.16+age*0.78)-1.7*D(), p.y+Math.sin(a)*rad*0.28-age*rad*0.34, 3.6*D(), 3.6*D());
        }
        ctx.strokeStyle='rgba(255,176,36,'+(0.94*fade)+')';
        ctx.lineWidth=Math.max(2.8, 4.4*D()*(1-age*0.22));
        ctx.beginPath();
        let bossDraw=false;
        for(let s=0;s<=42;s++){
          const an=s/42*6.2832;
          const gap=Math.sin(an*4.0+o.seed+age*3.2)> -0.2;
          const wob=1+0.1*Math.sin(an*5.0+o.seed+age*4.0);
          const x=p.x+Math.cos(an)*rad*(0.2+age*0.98)*wob;
          const y=p.y+Math.sin(an)*rad*(0.07+age*0.3)*wob;
          if(!gap){ bossDraw=false; continue; }
          if(!bossDraw){ ctx.moveTo(x,y); bossDraw=true; } else ctx.lineTo(x,y);
        }
        ctx.stroke();
        ctx.strokeStyle='rgba(255,120,24,'+(0.55*fade)+')';
        ctx.lineWidth=Math.max(1.6, 2.2*D());
        ctx.beginPath();
        for(let s=0;s<=28;s++){
          const an=s/28*6.2832+0.2;
          const wob=1+0.1*Math.sin(an*4.0-o.seed);
          const x=p.x+Math.cos(an)*rad*(0.1+age*0.62)*wob;
          const y=p.y+Math.sin(an)*rad*(0.045+age*0.22)*wob;
          s?ctx.lineTo(x,y):ctx.moveTo(x,y);
        }
        ctx.closePath(); ctx.stroke();
      } else {
        ctx.lineCap='round';
        for(let i=0;i<14;i++){
          const an=i/14*6.2832+o.seed*0.2+age*0.55;
          const reach=rad*(0.58+age*1.15)*(0.6+0.4*((i*3)%5)/4);
          const grd=ctx.createLinearGradient(p.x, p.y, p.x+Math.cos(an)*reach, p.y+Math.sin(an)*reach*0.4);
          grd.addColorStop(0, 'rgba(180,230,255,'+(0.12*fade)+')');
          grd.addColorStop(0.4, i%2? 'rgba(24,220,255,'+(0.7*fade)+')' : 'rgba(176,78,255,'+(0.64*fade)+')');
          grd.addColorStop(1, 'rgba(60,120,255,0)');
          ctx.strokeStyle=grd;
          ctx.lineWidth=Math.max(3.4, (i%3?5.0:6.6)*D());
          ctx.beginPath();
          ctx.moveTo(p.x+Math.cos(an)*rad*0.1, p.y+Math.sin(an)*rad*0.04);
          const mx=p.x+Math.cos(an)*reach*0.55+Math.sin(an*3.0+o.seed)*rad*0.04;
          const my=p.y+Math.sin(an)*reach*0.22+Math.cos(an*2.0+age*4.0)*rad*0.03;
          ctx.quadraticCurveTo(mx, my, p.x+Math.cos(an)*reach, p.y+Math.sin(an)*reach*0.4);
          ctx.stroke();
        }
        ctx.strokeStyle='rgba(90,230,255,'+(0.52*fade)+')';
        ctx.lineWidth=Math.max(2.4, 3.2*D());
        ctx.beginPath();
        for(let s=0;s<=24;s++){
          const t=s/24, x=p.x+(t-0.5)*rad*1.05;
          const y=p.y+rad*(age*0.42-0.16)+Math.sin(t*9.0+o.seed+age*6.0)*rad*0.045;
          s?ctx.lineTo(x,y):ctx.moveTo(x,y);
        }
        ctx.stroke();
        ctx.strokeStyle='rgba(40,230,255,'+(0.68*fade)+')';
        ctx.lineWidth=Math.max(2.4, 3.2*D()*(1-age*0.22));
        ctx.beginPath();
        let drawing=false;
        for(let s=0;s<=56;s++){
          const an=s/56*6.2832;
          const gap=Math.sin(an*5.0+o.seed)> -0.05;
          const wob=1+0.14*Math.sin(an*3.0+o.seed+age*2.6)+0.07*Math.sin(an*8.0-o.seed);
          const x=p.x+Math.cos(an)*rad*(0.28+age*1.12)*wob;
          const y=p.y+Math.sin(an)*rad*(0.11+age*0.4)*wob;
          if(!gap){ drawing=false; continue; }
          if(!drawing){ ctx.moveTo(x,y); drawing=true; } else ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
    } else if(o.ty===T.bolt){
      const bg=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,rad*0.22);
      bg.addColorStop(0,'rgba(230,250,255,'+(0.88*fade)+')');
      bg.addColorStop(0.35,'rgba(70,210,255,'+(0.48*fade)+')');
      bg.addColorStop(1,'rgba(70,40,190,0)');
      ctx.fillStyle=bg; ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.18*(1-age*0.25), 0, 7); ctx.fill();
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
      const pop=Math.max(0, 1-age/0.28);
      const dg=ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad*0.26);
      dg.addColorStop(0, 'rgba(255,236,140,'+(0.98*fade*pop)+')');
      dg.addColorStop(0.42, 'rgba(255,132,16,'+(0.62*fade*pop)+')');
      dg.addColorStop(1, 'rgba(190,70,10,0)');
      ctx.fillStyle=dg; ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.2*(1-age*0.1), 0, 7); ctx.fill();
      ctx.strokeStyle='rgba(255,168,40,'+(0.42*fade*(1-age))+')';
      ctx.lineWidth=Math.max(1.3, 1.7*D());
      ctx.beginPath();
      let deathDraw=false;
      for(let s=0;s<=28;s++){
        const an=s/28*6.2832;
        const gap=Math.sin(an*4.0+o.seed)> -0.15;
        const wob=1+0.18*Math.sin(an*3.0+o.seed+age*5.0);
        const x=p.x+Math.cos(an)*rad*(0.2+age*0.7)*wob;
        const y=p.y+Math.sin(an)*rad*(0.14+age*0.46)*wob;
        if(!gap){ deathDraw=false; continue; }
        if(!deathDraw){ ctx.moveTo(x,y); deathDraw=true; } else ctx.lineTo(x,y);
      }
      ctx.stroke();
      ctx.fillStyle='rgba(48,40,36,'+(0.36*fade*Math.min(1,age*2.8))+')';
      ctx.beginPath(); ctx.ellipse(p.x+rad*0.04, p.y-rad*(0.24+0.58*age), rad*0.26, rad*0.14, 0.2, 0, 7); ctx.fill();
      ctx.fillStyle='rgba(70,58,50,'+(0.2*fade*Math.min(1,age*2.4))+')';
      ctx.beginPath(); ctx.ellipse(p.x-rad*0.08, p.y-rad*(0.32+0.5*age), rad*0.16, rad*0.1, -0.3, 0, 7); ctx.fill();
      for(let i=0;i<20;i++){
        const a=o.seed+i*0.32+age*8.2;
        ctx.fillStyle=i%3? 'rgba(255,148,22,'+(0.96*fade)+')' : 'rgba(255,226,100,'+(0.95*fade)+')';
        ctx.fillRect(p.x+Math.cos(a)*rad*(0.18+age*1.15)-1.8*D(), p.y+Math.sin(a)*rad*0.2-age*rad*0.7, 3.6*D(), 3.6*D());
      }
    } else {
      ctx.fillStyle='rgba(255,200,120,'+(0.35*fade)+')';
      ctx.beginPath(); ctx.arc(p.x, p.y, rad*0.24*(1-age), 0, 7); ctx.fill();
    }
  }
  ctx.lineCap='round'; ctx.lineJoin='round';
  for(const b of bolts){
    ctx.lineJoin='miter'; ctx.lineCap='butt';
    ctx.strokeStyle='rgba(72,48,230,'+(0.32*b.fade)+')'; ctx.lineWidth=(b.w||2)*1.85;
    ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]); for(let i=2;i<b.pts.length;i+=2) ctx.lineTo(b.pts[i], b.pts[i+1]); ctx.stroke();
    ctx.strokeStyle='rgba(48,230,255,'+(0.98*b.fade)+')'; ctx.lineWidth=(b.w||2)*1.05;
    ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]); for(let i=2;i<b.pts.length;i+=2) ctx.lineTo(b.pts[i], b.pts[i+1]); ctx.stroke();
    ctx.strokeStyle='rgba(240,252,255,'+(0.98*b.fade)+')'; ctx.lineWidth=Math.max(1.2, (b.w||2)*0.36);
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
