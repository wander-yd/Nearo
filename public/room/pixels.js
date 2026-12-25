// Turns the 3D room into pixel art on the graphics chip, every time the picture changes.
// 1. draw the scene K times larger, keeping colour, light, object number and depth
// 2. each pixel takes the colour that most of its K x K samples agree on
// 3. fixed light steps, outlines in the object's own colour, fringe and face
// 4. clean up lone pixels and show
import * as T from '/vendor/three.module.js';
import { heads, hoods } from './shapes.js';
const PEOPLE = heads.length;

// part: 0 writes colour and info together; 1 only colour, 2 only info (for phones that cannot write two pictures at once)
export function patch(material, u, part = 0) {
  material.customProgramCacheKey = () => 'room' + part;
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'attribute vec3 aCol;attribute vec2 aTag;varying vec3 vCol;varying vec2 vTag;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCol=aCol;vTag=aTag;');
    const info = part === 2 ? 'gl_FragColor' : 'gInfo';
    s.fragmentShader = (part ? '' : 'layout(location=1) out highp vec4 gInfo;') + 'varying vec3 vCol;varying vec2 vTag;uniform vec4 uShow;uniform float uK;\n' +
      s.fragmentShader
        .replace('#include <clipping_planes_fragment>', `
  { // walls near the camera dissolve in a pixel pattern
    float g=floor(vTag.y+.5),show=g<.5?1.:g<1.5?uShow.x:g<2.5?uShow.y:g<3.5?uShow.z:uShow.w;
    if(show<1.){ivec2 c=ivec2(gl_FragCoord.xy/uK)&3;int b=((c.x^c.y)&1)*8+(c.y&1)*4+(((c.x^c.y)>>1)&1)*2+((c.y>>1)&1);if((float(b)+.5)/16.>show)discard;}
  }`)
        .replace('#include <opaque_fragment>', `
  ${part === 2 ? '' : 'gl_FragColor=vec4(floor(vCol*255.+.5)/255.,clamp(outgoingLight.r,0.,1.));'}
  ${part === 1 ? '' : `float d=gl_FragCoord.z*255.;
  ${info}=vec4(floor(vTag.x+.5)/255.,floor(d)/255.,fract(d),clamp(dot(normal,vec3(.31,.17,.09))+.5,0.,1.));`}`)
        .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '')
        .replace('#include <fog_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '');
  };
}

const VERT = 'in vec3 position;void main(){gl_Position=vec4(position,1.);}';
const HEAD = 'precision highp float;precision highp int;precision highp sampler2D;\n#define F(t,p) texelFetch(t,p,0)\n';

const VOTE = HEAD + `
uniform sampler2D tCol,tInfo;uniform int K;
layout(location=0) out vec4 oCol;layout(location=1) out vec4 oInfo;
int key(ivec2 p){vec3 c=F(tCol,p).rgb;return int(c.r*255.+.5)|(int(c.g*255.+.5)<<8)|(int(c.b*255.+.5)<<16)|(int(F(tInfo,p).x*127.5)<<24);}
void main(){
  ivec2 o=ivec2(gl_FragCoord.xy)*K;int k[16];int N=K*K;
  for(int i=0;i<N;i++)k[i]=key(o+ivec2(i%K,i/K));
  int best=0;float top=-1.;
  for(int i=0;i<N;i++){float s=0.;
    for(int j=0;j<N;j++)if(k[i]==k[j])s+=1.;
    if(abs(F(tInfo,o+ivec2(i%K,i/K)).x*255.-236.)<.5)s+=float(N)*.62; // small details win a pixel they cover by a third
    if(s>top){top=s;best=i;}}
  ivec2 bp=o+ivec2(best%K,best/K);vec4 bi=F(tInfo,bp);
  float lum=0.,d=0.,m=0.;
  for(int j=0;j<N;j++){ivec2 p=o+ivec2(j%K,j/K);vec4 n=F(tInfo,p);if(abs(n.x-bi.x)<.001){lum+=F(tCol,p).a;d+=n.y*255.+n.z;m+=1.;}}
  lum/=max(m,1.);d/=max(m,1.);
  oCol=vec4(F(tCol,bp).rgb,lum);oInfo=vec4(bi.x,floor(d)/255.,fract(d),bi.w);
}`;
// the plain form takes one sample, writes one picture at a time
const PICK = HEAD + `uniform sampler2D tIn;uniform int K;out vec4 o;void main(){o=F(tIn,ivec2(gl_FragCoord.xy)*K+K/2);}`;

const PAINT = HEAD + `
uniform sampler2D tCol,tInfo,tFace;uniform ivec2 size;uniform int time,weather;uniform float beat;uniform bool lampOn;uniform float uS;
uniform ivec4 uFace[${PEOPLE}];  // mouth x, mouth y, eye y, face towards us
uniform ivec2 uOrg[${PEOPLE}];   // where each face stamp starts
uniform vec3 uHair[${PEOPLE}];
uniform float uFringe[${PEOPLE}]; // 1 when this person has a fringe
out vec4 o;
const int FS=${64};
const int HEADS[${PEOPLE}]=int[${PEOPLE}](${heads.join()});
vec3 nightStep(int s){return s<1?vec3(.275,.275,.478):s<2?vec3(.384,.357,.549):s<3?vec3(.549,.471,.580):s<4?vec3(.741,.588,.565):s<5?vec3(.925,.741,.588):vec3(1.,.910,.729);}
vec3 eveningStep(int s){return s<1?vec3(.400,.300,.440):s<2?vec3(.560,.410,.500):s<3?vec3(.760,.570,.545):s<4?vec3(.950,.740,.590):s<5?vec3(1.05,.880,.680):vec3(1.10,.960,.780);}
vec3 dayStep(int s){return s<1?vec3(.487,.448,.551):s<2?vec3(.667,.607,.648):s<3?vec3(.845,.788,.753):s<4?vec3(1.,.965,.902):s<5?vec3(1.06,1.035,.981):vec3(1.1);}
int fringe(int i){return i<11?(102841>>(i*2))&3:(1807385>>((i-11)*2))&3;} // hand-set fringe lengths, two bits each
float dice(float n){return fract(sin(n*12.9898)*43758.5453);}
// What the window shows while it rains (1) or snows (2): a grey sky without moon or sun, hills, and drops or flakes falling a step per beat.
vec3 outside(int I,ivec2 p){
  bool snow=weather==2;ivec2 q=ivec2(floor(vec2(p)/uS));
  vec3 c=time==2?vec3(.624,.690,.741):time==1?vec3(.455,.357,.471):vec3(.130,.170,.330);
  if(I==247)c=snow?(time==2?vec3(.890,.914,.937):time==1?vec3(.690,.600,.690):vec3(.420,.480,.660)):(time==2?vec3(.435,.580,.416):time==1?vec3(.365,.275,.345):vec3(.165,.235,.365));
  float tall=snow?7.:9.,n=floor(float(q.x)/(snow?3.:2.)),fall=float(q.y)+beat*(snow?1.:4.)+floor(dice(n)*tall);
  float row=floor(fall/tall),at=fall-row*tall;
  bool hit=snow?at<1.&&(q.x-int(n)*3)==int(dice(n+row*7.)*3.):at<3.&&(q.x&1)==0&&dice(n+row*7.)<.6;
  if(hit)c=mix(c,snow?vec3(1.):vec3(.80,.87,.95),snow?(time==2&&I==247?0.:.9):.55);
  return c;
}
int id(ivec2 p){if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,size)))return 0;return int(F(tInfo,p).x*255.+.5);}
float dep(ivec2 p){vec4 n=F(tInfo,p);return n.x<.001?999.:n.y*255.+n.z;}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);vec4 A=F(tCol,p),N=F(tInfo,p);int I=id(p);vec3 a=A.rgb;float d=dep(p);
  bool day=time==2,evening=time==1;
  if(day){if(I==246||I==248)a=vec3(.663,.863,.925);if(I==247)a=vec3(.561,.753,.478);}
  if(evening){if(I==246)a=vec3(.937,.612,.376);if(I==247)a=vec3(.553,.400,.420);if(I==248)a=vec3(1.,.878,.627);}
  if(weather>0&&I>=246&&I<=248)a=outside(I,p);
  bool feat=I==236,em=I>=246&&(I<252||lampOn);
  bool skin=${heads.map(head => `(I>=${head}&&I<=${head + 4})`).join('||')};
  // light, smoothed inside each face of an object, then put into steps
  float L=0.,W=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 q=clamp(p+ivec2(x,y),ivec2(0),size-1);vec4 n=F(tInfo,q);if(abs(n.x-N.x)<.001&&abs(n.w-N.w)<.02){L+=F(tCol,q).a;W+=1.;}}
  L/=max(W,1.);
  int s;
  if(time>0)s=int(L>=.30)+int(L>=.46)+int(L>=.62)+int(L>=.86)+int(L>=.97);
  else s=int(L>=.16)+int(L>=.30)+int(L>=.46)+int(L>=.64)+int(L>=.86);
  if(skin)s=clamp(s,3,4);
  // a buzz cut or a hood is one smooth surface: two calm steps, or it falls into patches
  if(${heads.map((head, i) => `(I==${head + 5}&&uFringe[${i}]<.5)||I==${hoods[i]}`).join('||')})s=time==0?clamp(s,2,3):clamp(s,3,4);
  vec3 c=a*(day?dayStep(s):evening?eveningStep(s):nightStep(s));
  if(skin&&evening)c=a*(s>3?vec3(1.03,.95,.85):vec3(.96,.83,.76));
  if(skin&&time==0)c=a*(s>3?vec3(1.02,.93,.82):vec3(.92,.79,.76));
  // seams between planks
  if(I==214&&id(p+ivec2(0,1))==I&&dot(abs(F(tCol,p+ivec2(0,1)).rgb-a),vec3(1))>.03)c*=vec3(.80,.76,.78);
  if((I==214||I==212||I==213)&&id(p-ivec2(1,0))==I&&dot(abs(F(tCol,p-ivec2(1,0)).rgb-a),vec3(1))>.03)c*=vec3(.80,.76,.78);
  if(em)c=a;
  if(feat)c=a*(day?1.:.92);
  // outline: the farther side of an edge goes dark, tinted by the nearer object
  bool line=false;vec3 src=vec3(0);
  if(!feat)for(int k=0;k<4;k++){ivec2 q=p+(k==0?ivec2(0,1):k==1?ivec2(0,-1):k==2?ivec2(1,0):ivec2(-1,0));int J=id(q);
    if(I>=246&&I<=248&&J>=246&&J<=248)continue; // sky, hill and moon are one view: by day the moon is sky-coloured
    if(J!=I&&J!=0&&J!=236&&d-dep(q)>.42){line=true;src=F(tCol,q).rgb;break;}}
  if(line)c=(src*.165+vec3(.165,.094,.133)*.45)*(day?1.05:.85);
  // fringe and face
  for(int w=0;w<${PEOPLE};w++){
    int H=HEADS[w],R=H+5;
    if(I==H&&uFace[w].w>0){
      vec3 tn=day?vec3(1):evening?vec3(.99,.88,.80):vec3(.95,.80,.76);int dx=p.x-uFace[w].x;
      if(abs(dx)<=int(14.*uS)&&p.y>uFace[w].y&&p.y<uFace[w].y+int(18.*uS)){
        int j=0;bool top=false;
        for(;j<8;j++){int J=id(p+ivec2(0,j+1));if(J!=H){top=J==R;break;}}
        if(top&&uFringe[w]>.5){int u=int(round(float(dx)/uS));int n=fringe((u+33)%22)+((abs(u)==11||abs(u)==12)?1:0);n=int(round(float(n)*uS));
          if(j<=n&&p.y>uFace[w].z+1){c=uHair[w]*(j==n?.70:.95)*tn;line=false;feat=true;}
          else if(j==n+1&&p.y>uFace[w].z){c=vec3(.910,.678,.533)*tn;line=false;}}
      }
    }
    ivec2 q=p-uOrg[w];
    if(q.x>=0&&q.y>=0&&q.x<FS&&q.y<FS){vec4 f=F(tFace,q+ivec2(w*FS,0));float k=f.a*255.;
      if(k>150.){if(I==R&&!line){c=f.rgb*(day?vec3(1.08):vec3(1.,.86,.82));feat=true;}}
      else if(k>0.&&I==H){c=mix(c,f.rgb*(day?vec3(1):vec3(1.,.93,.84)),k/100.);line=false;feat=true;}}
  }
  o=vec4(clamp(c,0.,1.),(I==0&&!line)?0.:line?.4:(feat||em)?.7:1.);
}`;

const SHOW = HEAD + `
uniform sampler2D tPix;uniform ivec2 size;out vec4 o;
vec4 g(ivec2 p){return F(tPix,clamp(p,ivec2(0),size-1));}
float same(vec4 a,vec4 b){return dot(abs(a.rgb-b.rgb),vec3(1))<.002&&(a.a>0.)==(b.a>0.)?1.:0.;}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=g(p);
  bool keep=abs(c.a-.7)<.1;
  if(abs(c.a-.4)<.1)keep=abs(g(p+ivec2(1,1)).a-.4)<.1||abs(g(p+ivec2(1,-1)).a-.4)<.1||abs(g(p+ivec2(-1,1)).a-.4)<.1||abs(g(p+ivec2(-1,-1)).a-.4)<.1;
  if(!keep){ // a pixel unlike all its neighbours takes the colour two of them share
    vec4 n0=g(p+ivec2(1,0)),n1=g(p-ivec2(1,0)),n2=g(p+ivec2(0,1)),n3=g(p-ivec2(0,1));
    if(same(n0,c)+same(n1,c)+same(n2,c)+same(n3,c)<.5){
      float a=same(n0,n1)+same(n0,n2)+same(n0,n3),b=same(n1,n2)+same(n1,n3);
      if(a>.5&&a>=b)c=n0;else if(b>.5)c=n1;else if(same(n2,n3)>.5)c=n2;}}
  o=c.a>0.?vec4(c.rgb,1.):vec4(0.);
}`;

export const FACE = 64;
export class Pixels {
  constructor(renderer) {
    this.r = renderer; this.w = this.h = 0; this.targets = {};
    this.scene = new T.Scene(); this.cam = new T.Camera();
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new T.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.face = new Uint8Array(FACE * PEOPLE * FACE * 4);
    this.tFace = new T.DataTexture(this.face, FACE * PEOPLE, FACE); this.tFace.needsUpdate = true;
    const m = (fragmentShader, uniforms) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) });
    this.vote = m(VOTE, { tCol: null, tInfo: null, K: 4 });
    this.pick = m(PICK, { tIn: null, K: 2 });
    this.paint = m(PAINT, { tCol: null, tInfo: null, tFace: this.tFace, size: [1, 1], time: 0, weather: 0, beat: 0, lampOn: false, uS: 1, uFace: new Int32Array(PEOPLE * 4), uOrg: new Int32Array(PEOPLE * 2), uFringe: heads.map(() => 1), uHair: heads.map(() => new T.Vector3()) });
    this.show = m(SHOW, { tPix: null, size: [1, 1] });
  }
  target(w, h, count, depth) { return new T.WebGLRenderTarget(w, h, { count, depthBuffer: depth, minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false }); }
  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; Object.values(this.targets).forEach(t => t.dispose()); this.targets = {};
    for (const t of [this.cells, this.cellA, this.cellB, this.pix]) t?.dispose(); this.cellA = this.cellB = null;
    this.cells = this.target(w, h, 2, false); this.pix = this.target(w, h, 1, false);
    this.r.setSize(w, h, false); this.paint.uniforms.size.value = [w, h]; this.show.uniforms.size.value = [w, h];
  }
  forget() { Object.values(this.targets).forEach(t => t.dispose()); this.targets = {}; }
  pass(material, target) { this.quad.material = material; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  // parts: the only places that changed, as [left, bottom, right, top]; without it the whole picture.
  draw(scene, camera, K, plain, parts = [[0, 0, this.w, this.h]]) {
    for (const part of parts) this.#part(scene, camera, K, plain, part);
    this.show.uniforms.tPix.value = this.pix.texture; this.pass(this.show, null); // always whole: a browser may have emptied the canvas
  }
  #part(scene, camera, K, plain, [left, bottom, right, top]) {
    const r = this.r, only = (target, k = 1) => { target.scissor.set(left * k, bottom * k, (right - left) * k, (top - bottom) * k); target.scissorTest = true; return target; };
    let col, info;
    if (plain) { // two simple passes in place of one that writes two pictures
      const A = this.targets['A' + K] ??= this.target(this.w * K, this.h * K, 1, true), B = this.targets['B' + K] ??= this.target(this.w * K, this.h * K, 1, true);
      this.cellA ??= this.target(this.w, this.h, 1, false); this.cellB ??= this.target(this.w, this.h, 1, false);
      scene.overrideMaterial = plain.colour; r.setRenderTarget(only(A, K)); r.render(scene, camera);
      this.calls = r.info.render.calls;
      scene.overrideMaterial = plain.info; r.setRenderTarget(only(B, K)); r.render(scene, camera); scene.overrideMaterial = null;
      this.pick.uniforms.K.value = K; this.pick.uniforms.tIn.value = A.texture; this.pass(this.pick, only(this.cellA));
      this.pick.uniforms.tIn.value = B.texture; this.pass(this.pick, only(this.cellB));
      this.stages = [[A, 0], [B, 0], [this.cellA, 0], [this.cellB, 0], [this.pix, 0]]; this.big = K;
      col = this.cellA.texture; info = this.cellB.texture;
    } else {
      const big = this.targets[K] ??= this.target(this.w * K, this.h * K, 2, true);
      r.setRenderTarget(only(big, K)); r.render(scene, camera);
      this.calls = r.info.render.calls;
      this.vote.uniforms.K.value = K; [this.vote.uniforms.tCol.value, this.vote.uniforms.tInfo.value] = big.textures; this.pass(this.vote, only(this.cells));
      this.stages = [[big, 0], [big, 1], [this.cells, 0], [this.cells, 1], [this.pix, 0]]; this.big = K;
      [col, info] = this.cells.textures;
    }
    this.paint.uniforms.tCol.value = col; this.paint.uniforms.tInfo.value = info; this.pass(this.paint, only(this.pix));
  }
  // Looks at the middle of every step's picture, where the room always is. '1' has a picture, '0' is empty.
  // Call right after draw(), before the browser clears the canvas.
  check() {
    const gl = this.r.getContext(); let S = 24, b = new Uint8Array(S * S * 4), out = '';
    gl.readPixels((this.w - S) >> 1, (this.h - S) >> 1, S, S, gl.RGBA, gl.UNSIGNED_BYTE, b);
    const kinds = set => { for (let i = 0; i < b.length; i += 4) set.add(b[i] << 16 | b[i + 1] << 8 | b[i + 2]); return set.size; };
    const shown = kinds(new Set()) > 3;
    for (const [t, n] of this.stages) { S = t.width > this.w ? 24 * this.big : 24; b = new Uint8Array(S * S * 4); this.r.readRenderTargetPixels(t, (t.width - S) >> 1, (t.height - S) >> 1, S, S, b, undefined, n); out += kinds(new Set()) > 3 ? 1 : 0; }
    this.r.setRenderTarget(null); return { ok: shown, code: out + (shown ? 1 : 0) };
  }
}
