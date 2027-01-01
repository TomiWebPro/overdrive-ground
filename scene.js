'use strict';
const world=document.getElementById('world'),sky=document.getElementById('sky'),fxCanvas=document.getElementById('fx');
const sky2=sky.getContext('2d'),ctx=fxCanvas.getContext('2d');
const gl=world.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
if(!gl){
 const message=document.getElementById('overlay');
 message.hidden=false;
 document.getElementById('dialog').innerHTML='<h1>3D UNAVAILABLE</h1><p>Open index.html in Chrome, Edge, Firefox or Safari on a device with WebGL 2 support.</p>';
 throw new Error('Overdrive requires WebGL 2');
}
const renderer=new T.WebGLRenderer({canvas:world,context:gl,alpha:true,antialias:true,powerPreference:'high-performance'});
renderer.setClearColor(0,0);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.1,220);
const sun=new T.DirectionalLight(0xffefd2,2.4),ambient=new T.HemisphereLight(0xe5f2ff,0xd2c0f0,1.98);
sun.position.set(-5,9,4);scene.add(ambient,sun);
scene.fog=new T.Fog(0xffdfae,24,91);
const front=GROUND;
let boards=[],currentBoard,screenW,screenH;
let W,H,dpr,focal,viewW,viewH,pitch,camHeight,camD,horizon,clock=0,sceneKey='',aspect;
const flat=new T.MeshBasicMaterial({vertexColors:true});
const paint=new T.MeshLambertMaterial({vertexColors:true});
const metal=new T.MeshPhongMaterial({vertexColors:true,shininess:27,specular:0x373746});
const cube=new T.BoxGeometry(),round=new T.RoundedBoxGeometry(1,1,1,1,.16),ball=new T.IcosahedronGeometry(.5,1);
const hex=new T.CylinderGeometry(.5,.5,1,8),plane=new T.PlaneGeometry(),ring=new T.RingGeometry(.456,.5,36);
const cyl=new T.CylinderGeometry(.5,.5,1,20),stone=new T.DodecahedronGeometry(.5,0);
const tint=new T.Color(), mat=new T.Matrix4(), pos=new T.Vector3(), rot=new T.Euler(), quat=new T.Quaternion(),sc=new T.Vector3();
const meshes={};
let dense=false,quiet=false;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function matrix(x,y,z,w,h,d,rx=0,ry=0,rz=0){
 return mat.compose(pos.set(x,y,z),quat.setFromEuler(rot.set(rx,ry,rz,'YXZ')),sc.set(w,h,d))
}
function batch(name,geometry,material=paint,n=256){
 const b=new T.InstancedMesh(geometry,material,n);b.frustumCulled=false;
 b.count=0;scene.add(b);meshes[name]=b;return b
}
const basic=new T.MeshBasicMaterial(),lit=new T.MeshLambertMaterial();
batch('box',cube,lit,1400);batch('round',round,lit,470);
batch('lamp',cube,basic,3000);batch('orb',ball,basic,550);
batch('hot',cube,basic,4400);batch('core',cube,basic,4400);
batch('rock',stone,lit,680);batch('cyl',hex,lit,500);
batch('ring',ring,new T.MeshBasicMaterial({transparent:true,opacity:.93,depthWrite:false}),480);
batch('debris',cube,basic,320);
// Grow GPU instance buffers without dropping a single model or projectile.
function grow(name,b){
 const next=batch(name,b.geometry,b.material,b.instanceMatrix.count*2);
 next.renderOrder=b.renderOrder;
 next.instanceMatrix.array.set(b.instanceMatrix.array);
 next.setColorAt(0,tint);
 next.instanceColor.array.set(b.instanceColor.array);
 next.count=b.count;
 scene.remove(b);b.dispose();
 return next
}
function item(name,color,x,y,z,w=1,h=w,d=w,rx=0,ry=0,rz=0){
 let b=meshes[name];
 const idx=b.count;
 if(idx>=b.instanceMatrix.count)b=grow(name,b);
 b.setMatrixAt(idx,matrix(x,y,-z,w,h,d,rx,ry,rz));
 b.setColorAt(idx,tint.set(color));b.count++;
}
function model(){
 const pieces=[];
 function part(geometry,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
  let g=geometry.index?geometry.toNonIndexed():geometry.clone();
  g.applyMatrix4(matrix(x,y,z,w,h,d,rx,ry,rz));
  g.deleteAttribute('uv');
  const colors=new Float32Array(g.attributes.position.count*3);tint.set(color);
  for(let k=0;k<colors.length;k+=3)tint.toArray(colors,k);
  g.setAttribute('color',new T.BufferAttribute(colors,3));pieces.push(g);
 }
 return {part,finish(name,material=paint,n){const geo=T.mergeGeometries(pieces);
  batch(name,geo,material,n);for(let g of pieces)g.dispose()}}
}
function texture(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex
}
const blob=texture(128,128,c=>{
 const g=c.createRadialGradient(64,64,0,64,64,64);
 g.addColorStop(0,'#ffffff');g.addColorStop(.63,'#ffffffdd');g.addColorStop(1,'#ffffff00');
 c.fillStyle=g;c.fillRect(0,0,128,128)
});
const shadowMat=new T.MeshBasicMaterial({map:blob,transparent:true,opacity:.59,depthWrite:false});
batch('shadow',plane,shadowMat,860);
function shade(x,z,w,d,a=0,y=.021){
 item('shadow',0x1d1b3c,x,y,z,w,d,1,-Math.PI/2,a);
}
const glow=texture(128,128,c=>{
 const g=c.createRadialGradient(64,64,0,64,64,63);
 for(const [p,a] of [[0,1],[.12,.8],[.27,.46],[.6,.15],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+a+')');
 c.fillStyle=g;c.fillRect(0,0,128,128)
});
batch('glow',plane,new T.MeshBasicMaterial({map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),1100);
function light(x,y,z,w,h,color){item('glow',color,x,y,z,w,h,1,-pitch)}
function seeded(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function heroes(){
 const dk=0x142440,deep=0x082766,rim=0x0739ab,blue=0x087dff,top=0x179aff,
  white=0xeefaff,steel=0x5886af,jet=0x2bf7ff;
 let m=model(),p=m.part;
 p(round,dk,0,.63,0,.61,.41,.38);
 p(round,blue,0,.84,0,.72,.56,.47);
 p(round,rim,0,.65,0,.74,.15,.51);
 p(round,dk,0,.66,.03,.77,.1,.51);
 for(let s of [-1,1]){
  p(round,deep,.4*s,.89,-.04,.245,.37,.31);
  p(round,blue,.423*s,1.01,-.015,.26,.23,.35);
  p(round,white,.446*s,.955,-.018,.23,.065,.35);
  p(round,dk,.396*s,.813,-.24,.21,.23,.38);
  p(round,rim,s*.28,.69,.245,.16,.17,.14);
 }
 // Armored helmet, brow, earpieces, center stripe and ventilation slots.
 p(round,dk,0,1.31,-.04,.82,.59,.72);
 p(round,0x04b6ef,0,1.32,-.308,.79,.27,.25);
 p(round,rim,0,1.43,0,.915,.48,.79);
 p(round,blue,0,1.486,-.015,.925,.446,.81);
 p(round,top,0,1.59,-.018,.792,.258,.754);
 p(round,white,0,1.627,-.02,.16,.2,.758);
 p(round,white,0,1.49,.38,.16,.31,.05);
 p(round,deep,0,1.3,.334,.79,.109,.133);
 p(round,blue,0,1.28,.393,.49,.081,.033);
 for(let s of [-1,1]){
  p(round,dk,s*.46,1.296,.005,.112,.29,.29);
  p(round,blue,s*.486,1.299,.005,.087,.19,.207);
  p(round,deep,s*.253,1.49,.396,.145,.05,.035);
  p(round,white,s*.246,1.50,.415,.088,.024,.021);
 }
 // Power pack, charge strip, antenna and the rifle.
 p(round,dk,0,.885,.326,.56,.506,.29);
 p(round,rim,0,.896,.414,.45,.39,.166);
 p(round,steel,0,1.029,.469,.36,.069,.061);
 p(round,deep,0,.879,.49,.31,.178,.04);
 for(let s of [-1,0,1])p(cube,jet,s*.083,.882,.519,.048,.095,.03);
 p(cyl,dk,-.241,1.156,.375,.029,.3,.029);
 p(cyl,jet,-.241,1.323,.375,.045,.045,.045);
 p(round,dk,.42,.99,-.48,.21,.24,.8);
 p(round,steel,.42,1.077,-.562,.22,.11,.44);
 p(cyl,dk,.42,1.013,-.931,.156,.39,.156,Math.PI/2);
 p(cyl,0xffbb29,.42,1.013,-1.03,.168,.093,.168,Math.PI/2);
 m.finish('hero',metal,128);
 m=model();p=m.part;
 p(round,deep,0,-.106,0,.263,.278,.26);p(round,blue,0,-.227,-.03,.282,.187,.3);
 p(round,dk,0,-.343,-.046,.321,.209,.453);p(round,0x293f5d,0,-.38,.091,.318,.118,.181);
 m.finish('boot',metal,128*2);
 for(let big of [false,true]){
  const red=big?0xb01427:0xef2434,orange=big?0xff8104:0xff4037,black=0x2b1930;
  m=model();p=m.part;
  p(round,black,0,.75,0,.63,.61,.45);
  p(round,red,0,.89,0,.76,.45,.54);
  p(round,black,0,.882,.24,.4,.32,.13);
  p(round,0xffae15,0,.89,.316,.145,.145,.081,0,0,.785);
  p(round,orange,0,1.39,0,.816,.62,.714);
  p(round,red,0,1.397,.081,.887,.523,.64);
  p(round,black,0,1.32,.293,.8,.373,.31);
  p(round,black,0,1.154,.328,.42,.196,.25);
  for(let s of [-1,1]){
   p(round,0xff6300,.171*s,1.347,.456,.286,.123,.039,0,0,s*.199);
   p(round,0xffed5c,.171*s,1.352,.481,.21,.066,.029,0,0,s*.199);
   p(round,black,.441*s,1.293,.055,.12,.324,.313);
   p(round,red,.46*s,.956,0,.286,.367,.41);
   p(round,black,.495*s,.726,.061,.266,.336,.35);
   p(round,red,.519*s,.653,.174,.322,.292,.355);
   p(round,black,.519*s,.591,.28,.291,.205,.251);
   if(big){
    p(round,black,.535*s,1.062,0,.47,.47,.57);
    p(round,orange,.54*s,1.188,.02,.48,.177,.571);
    p(cyl,black,.575*s,.85,.39,.36,.57,.36,Math.PI/2);
    p(cyl,0xff6a00,.575*s,.85,.675,.25,.04,.25,Math.PI/2);
    p(cyl,black,.297*s,1.79,-.02,.176,.3,.176,0,0,s*-.32);
   }
  }
  p(round,black,0,1.635,-.026,.163,.15,.585);
  p(round,orange,0,1.615,.225,.146,.1,.231);
  m.finish(big?'heavy':'bot',metal,94);
 }
 m=model();p=m.part;
 p(round,0x301e34,0,-.11,0,.296,.341,.26);p(round,0xc41c2e,0,-.27,.009,.311,.221,.32);
 p(round,0x2e1d37,0,-.379,.072,.337,.207,.456);m.finish('redBoot',metal,168);
 m=model();p=m.part;
 p(new T.TorusGeometry(.798,.283,10,26),0x212336,0,0,0,1,1,1);
 p(new T.TorusGeometry(.704,.096,6,26),0x45495a,0,0,.225,1,1,1);
 for(let i=0;i<24;i++){
  const a=i/24*TAU;p(round,i%2?0x2e3141:0x242636,Math.sin(a),Math.cos(a),0,.227,.221,.628,0,0,-a);
 }
 p(cyl,0xff8c0c,0,0,0,1.23,.42,1.23,Math.PI/2);
 p(cyl,0x3e2435,0,0,.209,1.006,.06,1.006,Math.PI/2);
 p(cube,0xffcb13,.019,.164,.25,.22,.401,.066,0,0,-.56);
 p(cube,0xffcb13,-.038,-.156,.25,.22,.401,.066,0,0,-.56);
 p(cube,0xffcb13,0,0,.25,.431,.11,.066);
 m.finish('tire',metal,25);
}
heroes();
// Smaller figures use fewer polygons but still have separate transforms,
// animations, muzzle positions and health. Only the mesh detail changes.
function fieldModels(){
 for(const hero of [true,false]){
  const m=model(),p=m.part;
  const suit=hero?0x0473ff:0xef2434,helmet=hero?0x1397ff:0xff4037;
  const black=hero?0x0b2254:0x2b1930;
  p(cube,black,0,.61,0,.55,.46,.39);
  p(cube,suit,0,.92,0,.7,.5,.5);
  p(cube,helmet,0,1.43,0,.86,.54,.67);
  p(cube,black,0,1.35,.298,.88,.25,.16);
  p(cube,hero?0x62efff:0xffce33,0,1.36,.397,.63,.057,.06);
  for(const side of [-1,1])p(cube,suit,.43*side,.89,0,.22,.46,.45);
  if(hero){
   p(cube,0x0a42ac,0,.9,.28,.54,.58,.21);
   p(cube,0x72efff,0,.94,.4,.31,.093,.05);
   p(cube,black,.43,1,-.53,.21,.23,1.32);
   p(cube,0x98f6ff,0,1.7,0,.12,.038,.65)
  }
  m.finish(hero?'fieldHero':'fieldBot',paint,256)
 }
}
fieldModels();
const uniforms={saboteur:0xb329fa,burst:0xff8a0f,spread:0x38dc85,sniper:0xf6faff,reaper:0xff1570,bulwark:0x1397ae,mortar:0xffcd18};
for(const [role,color] of Object.entries(uniforms)){
 for(const base of ['bot','fieldBot']){
  const geo=meshes[base].geometry.clone(),dye=geo.attributes.color;
  tint.set(color);
  for(let i=0;i<dye.count;i++){
   if(dye.getX(i)>.32&&dye.getY(i)<.12)dye.setXYZ(i,tint.r,tint.g,tint.b);
  }
  batch(base+role,geo,metal,32)
 }
}
// Tracers remember the weapon and training at launch. Only visible rounds
// need a color lookup, so a large army uses the same compact shot records.
const friendlyPaint={
 rifle: [0x219bff,0x1dbaff,0x00dcff,0x41faff,0x40bfff,0x7794ff],
 gunner:[0xffaf03,0xffcb05,0xffdf00,0xf6f918,0xe3ff24,0xc0ff43],
 rail:  [0x0ae483,0x05fa91,0x06ffac,0x08ffd5,0x46ffe7,0x82ffef],
 demo:  [0xff641b,0xff7921,0xff8a00,0xff9f29,0xff713b,0xff6047],
 guard: [0x9357ff,0xa569ff,0xb36dff,0xd975ff,0xe788ff,0xff9af0]
};
// A soldier keeps their own tint within each class. Precompute these once,
// so visible tracers and muzzle flashes share the same color at no extra draw cost.
const accents={
 rifle:[0x09ecff,0x414dff],gunner:[0xff8a00,0xf6ff38],rail:[0x00ee42,0x0affff],
 demo:[0xff3d00,0xffbb29],guard:[0x7040ff,0xff48f7]
};
const tracerColors={};
for(const kit of kitNames){
 tracerColors[kit]=friendlyPaint[kit].map(base=>[base,...accents[kit].map(accent=>
  new T.Color(base).lerp(new T.Color(accent),.46).getHex()
 )]);
}
const tracerTone=(kit,lv,owner)=>tracerColors[kit][lv>=22?5:lv>=14?4:lv>=7?3:lv>=3?2:lv>0?1:0][owner%3];
// Hostiles have colored round heads, a red rim and a wake pointing back
// toward the shooter. The warning tint deepens at road levels 4 and 9.
const hostilePaint={
 rifle:    [0xff273b,0xff4840,0xff7850],
 burst:    [0xff8711,0xffb620,0xffdc46],
 spread:   [0x5de33e,0x99fb29,0xdfff62],
 sniper:   [0xf8faff,0xb9f2ff,0x72dbff],
 saboteur: [0xb829ff,0xd147ff,0xe976ff],
 reaper:   [0xff146c,0xff2e9f,0xff69c8],
 bulwark:  [0x00c5e0,0x14e3fe,0x53ffdf],
 mortar:   [0xffc113,0xffdd27,0xfff478],
 heavy:    [0xff5418,0xff7c1d,0xffa637],
 titan:    [0xff1534,0xff0065,0xff008c]
};
const dangerTier=level=>level>=9?2:level>=4?1:0;
const enemyTone=(gun,level,gate)=>gate?0xc829ff:hostilePaint[gun][dangerTier(level)];
const dangerRim=[0xc90922,0xc4003d,0xa70043];
function fighter(x,y,z,k,hero,heavy,phase,turn=0,recoil=0,hit=0,role='rifle',flash=0xffcc11){
 const step=Math.sin(phase),lift=.046*Math.abs(step);
 const c=hit>0?0xffad74:0xffffff;
 const simple=hero?(dense||k<.42):!heavy&&z>31;
 const body=hero?(simple?'fieldHero':'hero'):heavy?'heavy':
  (simple?'fieldBot':'bot')+(role==='rifle'?'':role);
 item(body,c,x,y+k*lift,z,k,k,k,hero?-.082+recoil*.57:.047,turn,hero?-.04*step:-.045*step);
 for(let side of [-1,1]){
  const angle=step*.78*side;
  if(simple)item('box',hero?0x0c2e69:0x2c1a32,x+.177*k*side,y+k*(.25+lift),z,.27*k,.48*k,.35*k,angle,turn);
  else item(hero?'boot':'redBoot',c,x+.177*k*side,y+k*(.476+lift),z,k,k,k,angle,turn);
 }
 if(!hero&&!heavy){
  const muzzle=role==='sniper'?0xff3448:uniforms[role]||0xfb343b;
  const length=role==='sniper'?1.39:role==='burst'?.84:.58;
  for(const side of role==='spread'?[-1,1]:[1]){
   const px=x+.396*k*side;
   item('box',0x222334,px,y+.89*k,z-.49*k,.25*k,.25*k,length*k,0,0,0);
   item('lamp',muzzle,px,y+.89*k,z-(.5+length/2)*k,.19*k,.15*k,.09*k)
  }
  if(role==='saboteur'){
   // The jammer's aerials pulse before it fires at a gate.
   for(const side of [-1,1]){
    item('box',0x39135c,x+side*k*.53,y+1.29*k,z+.18*k,.25*k,.79*k,.39*k);
    item('cyl',0x171231,x+side*k*.62,y+1.78*k,z+.18*k,.085*k,.63*k,.085*k,0,0,-side*.27);
    item('orb',0xfb64ff,x+side*k*.71,y+2.06*k,z+.18*k,(.17+.045*Math.sin(phase*1.6))*k)
   }
  }else if(role==='burst'){
   // A wheeled orange gun platform carries a three-barrel burst cannon.
   item('round',0xd9450d,x,y+.42*k,z,1.37*k,.47*k,1.16*k);
   for(const side of [-1,1]){
    for(const axle of [-1,1]){
     item('cyl',0x241e31,x+side*k*.67,y+.31*k,z+axle*k*.38,.62*k,.34*k,.62*k,phase*.51,0,Math.PI/2);
     item('cyl',0xff920c,x+side*k*.86,y+.31*k,z+axle*k*.38,.28*k,.08*k,.28*k,phase*.51,0,Math.PI/2)
    }
   }
   for(let j=-1;j<=1;j++){
    item('cyl',0x271d2d,x+j*.25*k,y+.8*k,z-.78*k,.23*k,.64*k,.23*k,Math.PI/2);
    item('lamp',0xffb120,x+j*.25*k,y+.8*k,z-1.11*k,.14*k,.14*k,.08*k)
   }
  }else if(role==='spread'){
   for(const side of [-1,1]){
    item('round',0x106043,x+side*k*.59,y+1.14*k,z,.63*k,.47*k,.74*k,0,0,side*.26);
    for(let i=0;i<3;i++){
     item('lamp',0x62ffb0,x+side*k*(.53+i*.177),y+(1.15+.05*i)*k,z-.39*k,.083*k,.31*k,.05*k,0,0,side*.24)
    }
   }
  }
  if(role==='mortar'){
   for(const side of [-1,1]){
    item('cyl',0x252038,x+side*k*.53,y+1.23*k,z,.49*k,1.34*k,.49*k,.35,0,side*-.12);
    item('cyl',0xffb612,x+side*k*.61,y+1.76*k,z-.17*k,.54*k,.18*k,.54*k,.35,0,side*-.12);
    item('orb',0xff4728,x+side*k*.62,y+1.87*k,z-.21*k,.27*k)
   }
  }
  if(role==='reaper'){
   for(let i=0;i<4;i++){
    const spin=phase*1.25+i*Math.PI*.5;
    item('cyl',0x291937,x+(.42+.15*Math.sin(spin))*k,y+(.86+.15*Math.cos(spin))*k,z-.74*k,.139*k,.75*k,.139*k,Math.PI*.5);
    item('lamp',0xff1952,x+(.42+.15*Math.sin(spin))*k,y+(.86+.15*Math.cos(spin))*k,z-1.11*k,.111*k,.111*k,.11*k)
   }
   item('box',0x29182d,x-.47*k,y+1.12*k,z,.43*k,.45*k,.52*k)
  }
  if(role==='sniper'){
   item('box',0x15112d,x,y+1.39*k,z-.48*k,.49*k,.33*k,.29*k);
   item('lamp',0xff2323,x,y+1.39*k,z-.644*k,.24*k,.14*k,.08*k)
  }
 }
 if(!dense||!hero)shade(x,z,1.44*k,1.05*k);
 if(!simple)shade(x+.354*k,z+.29*k,1.72*k,1.03*k,.59);
 if(hero&&recoil>.05){
  const px=x+.43*k,py=y+1.013*k,pz=z+1.195*k;
  if(!simple)item('orb',0xfff4a8,px,py,pz,.213*k,.203*k,.41*k);
  item('lamp',flash,px,py,pz,.435*k,.058*k,.075*k,0,0,phase);
  if(!simple)light(px,py,pz,1.2*k,1.2*k,flash)
 }
}
// Keep a readable 3D squad on screen once a lane is full. Render a real
// soldier from each part of the formation, using the same rig as small teams.
// The physical layout in game.js still controls all firing and damage.
function displayRanks(g){
 // Roughly 120 models on desktop, with fewer rows on narrow screens.
 const width=15-S.lanes,depth=7+S.lanes;
 const cols=Math.min(width,Math.max(7,Math.round(project(0,0,1.35).s*laneWidth()/11)));
 const rows=Math.round(cols*depth/width),n=rows*cols;
 if(g.n<=n)return g;
 const scale=Math.min(laneWidth()/(cols*1.23),3.7/(rows+.4));
 return {n,cols,rows,scale}
}
function rankMember(g,layout,seat){
 const row=Math.floor(seat/layout.cols),col=seat%layout.cols;
 // The last physical row may be incomplete as a new column opens.
 const columns=clamp(g.cols,layout.cols,Math.floor(g.n/layout.rows));
 const fullRows=Math.floor(g.n/columns);
 const chosenRow=Math.floor((row+.5)*fullRows/layout.rows);
 return g.members[chosenRow*columns+Math.floor((col+.5)*columns/layout.cols)]
}
// Pick and lasso against the full roster without building hundreds of
// thousands of screen markers per frame. Use the visible helmet height.
function massPoint(g,i,lift,out){
 const u=g.members[i],k=g.scale;
 const row=Math.floor(i/g.cols),base=row*g.cols;
 const off=i-base-(Math.min(g.cols,g.members.length-base)-1)*.5;
 let x=g.x+off*1.19*k,z=((g.rows-1-row)*1.08+.43-Math.abs(off)*.27)*k;
 let y=lift;
 if(u.transfer){
  const f=u.transfer.time/.43,p=f*f*(3-2*f),arc=Math.sin(f*Math.PI);
  x=u.transfer.x+(x-u.transfer.x)*p;
  z=u.transfer.z+(z-u.transfer.z)*p-.75*arc;y+=.24*arc
 }
 const dy=camHeight-y,dz=camD+z,sin=Math.sin(pitch),cos=Math.cos(pitch);
 const scale=focal/(dy*sin+dz*cos);
 out.x=W*.5+scale*x;out.y=H*.5+scale*(dy*cos-dz*sin);out.r=scale*k*.53;
 out.unit=u;out.group=g;
 return out
}
function visitMass(board,left,right,top,bottom,visit){
 const pt={};
 for(const {g,lift} of board.mass||[]){
  const n=g.n;
  for(let row=0;row<g.rows;row++){
   const start=row*g.cols,end=Math.min(n,start+g.cols);
   let first=start,last=end;
   if(!g.moving){
    // Within each half-row the depth, and therefore screen Y, is monotone.
    const z=((g.rows-1-row)*1.08+.43)*g.scale;
    const center=project(0,lift,z),edge=project(0,lift,z-(end-start-1)*.135*g.scale);
    if(center.y>bottom||edge.y<top)continue;
    const min=center.s,max=edge.s;
    const x0=left-W*.5,x1=right-W*.5,mid=(start+end-1)*.5;
    first=Math.max(start,Math.floor(mid+(Math.min(x0/min,x0/max)-g.x)/(1.19*g.scale)));
    last=Math.min(end,1+Math.ceil(mid+(Math.max(x1/min,x1/max)-g.x)/(1.19*g.scale)))
   }
   for(let i=first;i<last;i++){
    massPoint(g,i,lift,pt);
    if(pt.x>=left&&pt.x<=right&&pt.y>=top&&pt.y<=bottom)visit(pt)
   }
  }
 }
}
function drawTracers(){
 const maxSize=quiet?.65:1.38;
 for(const block of S.rounds.blocks){
  if(!block.shown)continue;
  for(let j=0;j<block.shown;j++){
   const i=block.visible[j];
   if(block.dead[i])continue;
   const z=block.atZ(i);
   if(z>sight())continue;
   const rank=block.rank[i],k=clamp(block.scale+.035*rank,quiet?.49:.46,maxSize);
   bolt(block.atX(i),block.atY(i),z,k,block.vx(i),rank,0,kitNames[block.kit[i]],block.owner[i])
  }
 }
}
function drawSquad(g,t,ready){
 const active=g.id===S.focus,layout=displayRanks(g),packed=layout!==g;
 const {n,cols,rows,scale:k}=layout;
 const lift=1.12*k;
 if(packed)currentBoard.mass.push({g,lift});
 if(dense){
  shade(g.x,(rows-1)*.52*k,cols*k*1.62,rows*k*1.54);
  if(active&&!order){
   const center=project(g.x,0,(rows-1)*.52*k),dx=center.s*(cols*k*.595+.16);
   ctx.strokeStyle='#04142a';ctx.lineWidth=4;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();
   for(const sign of [-1,1]){
    const x=center.x+sign*dx;
    ctx.moveTo(x,center.y-7);ctx.lineTo(x+sign*5,center.y);ctx.lineTo(x,center.y+7)
   }
   ctx.stroke();ctx.strokeStyle='#55f6ff';ctx.lineWidth=2;ctx.stroke()
  }
 }
 let selectionDrawn=false;
 for(let seat=0;seat<n;seat++){
  const u=packed?rankMember(g,layout,seat):g.members[seat];
  const row=Math.floor(seat/cols),off=seat%cols-(cols-1)*.5;
  let x=packed?g.x+(off*1.19+((row&1)-.5)*.24)*k:u.x;
  let z=packed?((rows-1-row)*1.08+.43-Math.abs(off)*.27)*k:u.z;
  const phase=t*(ready?3.5:14)+u.phase;
  const marked=order?.ids.has(u.id)||(!order&&u.id===S.selected);
  let y=(ready?0:Math.max(0,u.join-.12)*Math.abs(Math.sin(u.join*13)));
  if(u.transfer){
   const warp=u.transfer,f=clamp(warp.time/.43,0,1),p=f*f*(3-2*f);
   x=warp.x+(x-warp.x)*p;
   z=warp.z+(z-warp.z)*p-.75*Math.sin(f*Math.PI);
   y+=.24*Math.sin(f*Math.PI);
   light(x,y+k*.54,z-.36,k*1.36,k*1.94,0x6aeaff);
  }
  const ringColor=marked?0xffd132:active?0x12f6ff:0x84f8b4;
  if(marked)selectionDrawn=true;
  if(marked&&order&&dense)item('lamp',0xffdc27,x,y+1.79*k,z,.80*k,.08*k,.64*k);
  if(!dense||marked)item('ring',ringColor,x,(u.transfer?y:0)+.052,z,1.35*k,1.09*k,1,-Math.PI/2);
  fighter(x,y,z,k,true,false,phase,clamp((g.x-g.goal)*.052,-.32,.32),ready?.14*Math.max(0,Math.sin(t*7+u.phase)):u.recoil,u.hit,'rifle',tracerTone(u.kit,rank(u),u.id));
  if(u.kit!=='rifle'){
   const col=kitOf(u).color,top=y+1.48*k;
   item('lamp',col,x,top,z-.38*k,.76*k,.179*k,.084*k);
   item('lamp',col,x,y+1.74*k,z,.46*k,.054*k,.47*k);
   if(u.kit==='gunner'){
    item('cyl',0x112540,x-.46*k,y+.90*k,z+.25*k,.33*k,1.5*k,.33*k,Math.PI/2);
    item('lamp',col,x-.46*k,y+.90*k,z-.52*k,.24*k,.24*k,.082*k)
   }else if(u.kit==='rail'){
    item('box',0x193154,x+.45*k,y+1.07*k,z+1.25*k,.2*k,.24*k,1.5*k);
    item('lamp',col,x+.45*k,y+1.21*k,z+1.29*k,.067*k,.043*k,1.36*k)
   }else if(u.kit==='demo'){
    for(const dir of [-1,1]){
     item('cyl',0x1e2947,x+dir*.42*k,y+1.08*k,z+.14*k,.4*k,1.3*k,.4*k,Math.PI/2);
     item('cyl',col,x+dir*.42*k,y+1.08*k,z-.52*k,.31*k,.05*k,.31*k,Math.PI/2)
    }
   }else if(u.kit==='guard'){
    if(!u.guardTime)item('ring',col,x,y+.94*k,z-.35*k,1.61*k,1.88*k,1,-pitch);
    item('box',0x352166,x,y+.88*k,z-.33*k,.69*k,.66*k,.26*k);
    item('lamp',col,x,y+.89*k,z-.49*k,.28*k,.28*k,.08*k,0,0,.785)
   }
  }
  if(u.armor>1&&(!dense||marked)){
   for(const dir of [-1,1])item('round',u.armor>=5?0x49ffdb:0x1698ad,x+dir*.432*k,y+.99*k,z-.085*k,.32*k,.31*k,.59*k,0,0,-dir*.16);
  }
  if(veteran(u)){
   const top=u.power>u.rate?0xff8731:u.rate>u.power?0x34faff:0xffe235;
   const bob=.046*Math.abs(Math.sin(phase));
   item('lamp',top,x,y+(1.747+bob)*k,z,.18*k,.057*k,.69*k);
   item('lamp',top,x,y+(1.59+bob)*k,z-.406*k,.18*k,.282*k,.037*k)
  }
  const pos=project(x,y+1.12*k,z);
  currentBoard.soldiers[currentBoard.pickCount++]={x:pos.x,y:pos.y,r:pos.s*k*.53,unit:u,group:g};
  if((marked&&(!quiet||!order))||u.hit>0||u.hp<maxHealth(u)&&pos.s*k>14){
   const hp=project(x,y+1.92*k,z),w=clamp(pos.s*k*.82,12,52);
   if(marked){
    ctx.strokeStyle='#ffde32';ctx.lineWidth=2;ctx.beginPath();
    ctx.arc(pos.x,pos.y,Math.max(5,pos.s*k*.73),0,TAU);ctx.stroke()
   }
   ctx.fillStyle='#061a32';ctx.fillRect(hp.x-w/2-1,hp.y-1,w+2,5);
   const unit=w/maxHealth(u);
   for(let j=0;j<u.hp;j++){
    ctx.fillStyle=u.hp===1?'#ff5257':j>=3?'#5cffff':marked?'#ffdb23':'#32edca';
    ctx.fillRect(hp.x-w/2+j*unit,hp.y,unit-Math.min(1,unit*.25),3)
   }
  }
 }
 if(packed&&active&&!order&&!selectionDrawn){
  const u=selectedTroop();
  if(u){
   const marker=massPoint(g,S.slots[u.index],lift,{});
   ctx.strokeStyle='#ffde32';ctx.lineWidth=1.7;ctx.beginPath();
   ctx.arc(marker.x,marker.y,Math.max(5,project(u.x,lift,u.z).s*k*.7),0,TAU);ctx.stroke()
  }
 }
}
function bolt(x,y,z,power=1,dx=0,level=0,tilt=0,kit='rifle',owner=0){
 const len=power*(kit==='rail'?2.15:kit==='demo'?1.26:1.04),angle=-Math.atan(dx);
 const color=tracerTone(kit,level,owner);
 const wide=power*(kit==='demo'?.20:kit==='rail'?.149:kit==='guard'?.135:.121);
 item('hot',color,x,y,z,wide,wide,len,tilt,angle);
 item('core',0xfffdf2,x,y+wide*.39,z,wide*.4,wide*.43,len*.73,tilt,angle);
 if(!dense)light(x,y+.045,z,.48*power,.85*power,color)
}
function dangerZone(b,sy){
 const f=clamp(b.life/b.flight,0,1);
 const pos=project(b.tx,sy+.14,b.tz),rx=pos.s*laneWidth()*.375;
 const ry=Math.max(9,Math.abs(project(b.tx,sy+.14,b.tz+2.45).y-pos.y));
 ctx.save();ctx.translate(pos.x,pos.y);ctx.scale(rx,ry);
 ctx.beginPath();ctx.arc(0,0,1,0,TAU);ctx.fillStyle=f>.77?'#ff26358a':'#ff293845';ctx.fill();
 ctx.lineWidth=.06;ctx.strokeStyle='#ff2534';ctx.stroke();
 ctx.beginPath();ctx.arc(0,0,1-f*.9,0,TAU);ctx.strokeStyle='#ffda65';ctx.stroke();ctx.restore();
 outline(ctx,'!',pos.x,pos.y-ry*.25,clamp(ry,13,28),'#ffdf31','#8b0d1d')
}
function hostileBolt(b,sy){
 const clr=enemyTone(b.gun,b.level,b.gate);
 if(b.gun==='mortar'){
  const f=clamp(b.life/b.flight,0,1),y=sy+.56+4.7*Math.sin(f*Math.PI);
  dangerZone(b,sy);
  item('orb',0x302336,b.x,y,b.z,.61,.59,.65);
  item('ring',clr,b.x,y,b.z-.24,.66,.66,1,-pitch);
  item('orb',clr,b.x,y,b.z-.27,.34);
  light(b.x,y,b.z-.18,1.23,1.12,clr);
  return
 }
 const x=b.x,z=b.z,y=sy+.95,k=b.damage>1?.415:.275;
 const rim=b.gate?0x8200bc:dangerRim[dangerTier(b.level)];
 const slope=b.vx/b.vz,tail=b.gun==='sniper'?1.1:b.gun==='reaper'?.51:.71;
 item('orb',rim,x,y,z,k*1.27,k*1.27,k*1.29);
 item('orb',clr,x,y+k*.086,z-k*.26,k*.94,k*.94,k*1.18);
 item('orb',0xffefd7,x,y+k*.19,z-k*.68,k*.43,k*.43,k*.55);
 item('lamp',clr,x-slope*tail*.5,y,z+tail*.5,k*.51,k*.51,tail*Math.sqrt(1+slope*slope),0,-Math.atan(slope));
 if(b.gun==='titan')item('ring',0xffba39,x,y,z,k*1.66,k*1.66,1,-pitch);
 light(x,y,z-.16,1.16,1.12,clr);
 if(!b.gate)shade(x,z,.38,.55)
}
function buildRoad(lanes){
 const rand=seeded(18);
 return texture(1024,2048,(c,w,h)=>{
  c.fillStyle='#50586b';c.fillRect(0,0,w,h);
  const lane=w/lanes;
  for(let k=0;k<lanes;k++){
   let x=k*lane;
   const grad=c.createLinearGradient(x,0,x+lane,0);
   grad.addColorStop(0,'#1c355a10');grad.addColorStop(.24,'#0e184217');grad.addColorStop(.46,'#bfc4d00a');grad.addColorStop(.76,'#12214115');grad.addColorStop(1,'#19305200');
   c.fillStyle=grad;c.fillRect(x,0,lane,h);
   for(let j=0;j<90;j++){
    c.fillStyle=rand()<.5?'#ffffff06':'#070a220a';c.fillRect(x+lane*rand(),rand()*h,rand()*13,20+rand()*520);
   }
   if(k>0)for(let y=0;y<h;y+=256){c.fillStyle='#fffbec';c.fillRect(x-5,y+46,10,153)}
   for(let y=0;y<h;y+=1024){
    c.globalAlpha=.16;c.fillStyle='#fcfffc';
    for(let i=0;i<2;i++){
     let xx=x+lane/2,yy=y+225+i*43;
     c.beginPath();c.moveTo(xx,yy);c.lineTo(xx+47,yy+36);c.lineTo(xx+47,yy+58);c.lineTo(xx,yy+22);c.lineTo(xx-47,yy+58);c.lineTo(xx-47,yy+36);c.fill();
    }c.globalAlpha=1;
   }
  }
  for(let i=0;i<19000;i++){
   c.fillStyle=rand()<.5?'#dadacf20':'#06121b22';c.fillRect(rand()*w,rand()*h,rand()*2.9,rand()*5);
  }
  for(let i=0;i<2;i++){
   c.fillStyle='#293148';c.fillRect(i?w-42:0,0,42,h);
   c.fillStyle='#ffe99a';c.fillRect(i?w-35:26,0,9,h);
   c.fillStyle='#fffbea';c.fillRect(i?w-18:14,0,4,h);
  }
 })
}
const roadMat=new T.MeshBasicMaterial();
const road=new T.Mesh(new T.PlaneGeometry(ROAD,156),roadMat);
road.rotation.x=-Math.PI/2;road.position.z=-66;
scene.add(road);
const sandTex=texture(512,512,(c,w,h)=>{
 const random=seeded(947);c.fillStyle='#f5b361';c.fillRect(0,0,w,h);
 for(let i=0;i<900;i++){
  c.fillStyle=random()>.6?'#ffde8840':'#b155391f';
  c.fillRect(random()*w,random()*h,random()*17,random()*2);
 }
});
sandTex.wrapT=sandTex.wrapS=T.RepeatWrapping;sandTex.repeat.set(18,9);
const floor=new T.Mesh(new T.PlaneGeometry(320,158),new T.MeshBasicMaterial({map:sandTex}));
floor.rotation.x=-Math.PI/2;floor.position.set(0,-.17,-65);scene.add(floor);
function cliffs(){
 for(let kind=0;kind<5;kind++){
  const m=model(),r=seeded(kind+608),n=8+kind;
  const colors=[0xb9452c,0xdc5930,0xfc9040,0xeb6634,0xba432b,0xe66a35,0xfea14b];
  const base=[0,.14,.29,.368,.6,.73,.943,1],radius=[1,.98,.79,.78,.705,.653,.644,.578];
  const rr=Array.from({length:n},()=>.89+r()*.24);
  for(let band=0;band<7;band++){
   const data=[];
   function v(i,b){
    const a=TAU*i/n,k=radius[b]*rr[i%n];
    data.push(Math.cos(a)*k,base[b]+(b>0?.015*Math.cos(a*2):0),Math.sin(a)*k);
   }
   for(let j=0;j<n;j++){
    v(j,band);v(j,band+1);v(j+1,band);v(j+1,band);v(j,band+1);v(j+1,band+1);
    if(band===6){v(j+1,7);v(j,7);data.push(0,1.015,0)}
   }
   const geom=new T.BufferGeometry();geom.setAttribute('position',new T.BufferAttribute(new Float32Array(data),3));geom.computeVertexNormals();
   m.part(geom,colors[band],0,0,0,1,1,1);
  }
  m.finish('cliff'+kind,paint,36);
 }
 const m=model(),p=m.part;
 p(hex,0x228455,0,.98,0,.371,2.1,.374);
 p(ball,0x2d9455,0,2.014,0,.368,.37,.368);
 p(hex,0x55ab50,-.08,1.05,.14,.085,1.89,.088);
 for(const side of [-1,1]){
  const y=side===-1?1.05:.65;
  p(hex,0x238150,.32*side,y,0,.25,.64,.26,0,0,Math.PI/2);
  p(hex,0x2d9858,.592*side,y+.28,0,.26,.74,.26);
  p(ball,0x42a552,.592*side,y+.647,0,.27,.25,.26);
 }
 m.finish('cactus',paint,48);
 const sign=model(),a=sign.part;
 a(round,0x202236,0,0,0,1.53,.81,.115);
 for(let i=-1;i<2;i++)for(let j of [-1,1])a(cube,0xffcb16,i*.407,j*.14,.06,.153,.379,.044,0,0,j*.65);
 sign.finish('arrows',flat,26);
}
cliffs();
const mapNodes=Array.from({length:220},(_,i)=>{const r=seeded(782+i*2905);return [r(),r(),r(),r(),r(),r(),r()]});
function desert(travel){
 const edge=ROAD/2;
 for(let side of [-1,1]){
  const offset=side===1?101:0;
  for(let i=0;i<13;i++){
   const [u,v,r,g,q]=mapNodes[offset+i];
   const z=((i*8+u*5+112-travel%104)%104)-10;
   let x=side*(16+v*13),h=3.12+r*9.15,w=3+g*6;
   item('cliff'+i%5,0xffffff,x,-.3,z,w,h,4+u*4,0,q*3);
   item('cliff'+(i+2)%5,0xffe6dc,x*.85,-.37,z+2,w*.69,h*.46,3+g*1.89,0,u*6);
   item('cliff'+i%5,0xffdee0,x*2,-.4,z+8,w*1.9,h*1.21,8,0,g);
  }
  for(let i=0;i<65;i++){
   const [u,v,r,g,q,a,b]=mapNodes[offset+14+i];
   const z=((i*1.18+u*1.13+88.7-travel%76.7)%76.7)-10;
   const x=side*(8.17+v*v*8.15);
   const size=.16+Math.pow(r,3)*2.71,clr=pickRock(q);
   item('rock',clr,x,-.13,z,size*1.37,size*.98,size,0,r*15,g*.53);
   if(i%2===0)item('rock',clr,x+side*size*.85,-.097,z-.38,size*.65,size*.55,size*.85,.6,g*11);
   if(i%5===0){
    const k=.48+a*.89,xx=side*(8.9+b*5);
     item('cactus',0xffffff,xx,-.208,z+1,k,k*(.8+q*.55),k,0,q*1.12-.43);
     shade(xx+.5*k,z+1.26,.91*k,2.62*k,-.95,-.145)
   }else if(i%2===0){
    for(let j=-2;j<3;j++)item('cyl',j%2?0xb67c24:0xe69725,x+j*.08,.02,z+1,.061,.55+r*.33,.085,.23*j,.06,-j*.44)
   }
  }
  const border=side*(edge+.12);
  for(let i=0;i<47;i++){
   const z=(i*1.78+92-travel%83.66)%83.66-8;
   item('box',i%2?0xf9eedc:0xed4e2a,border,.123,z,.44,.28,1.775);
   if(i%2===0){
    item('box',0x45495b,border+side*.238,.38,z,.18,.99,.22);
    item('lamp',0xffcd28,border+side*.238,.812,z,.194,.151,.239);
   }
   if(i%2===0)item('box',0x818499,border+side*.153,.539,z,.18,.25,3.575);
  }
  for(let i=0;i<6;i++){
   const z=(i*16+106+(side>0?5:0)-travel%96)%96-10;
   const signX=side*(edge+1.032);
   item('box',0x383343,signX,.632,z,.122,1.48,.133);
   item('arrows',0xffffff,signX,1.47,z,side>0?-1.28:1.28,1.28,1.28,0,-side*.22);
  }
  for(let i=0;i<7;i++){
   const z=(i*14+113-travel%98)%98-12;
   const x=side*(edge+2.67),h=5.28;
   item('cyl',0x624151,x,h*.5-.16,z,.214,h,.214);
   item('box',0x553749,x,h-.55,z,2.174,.166,.14);
   for(const j of [-1,1]){
    item('cyl',0x25283e,x+j*.907,h-.397,z,.128,.281,.128);
    for(let k=0;k<4;k++){
     const a=.39*Math.sin(k*Math.PI/4),b=.39*Math.sin((k+1)*Math.PI/4);
     item('box',0x40344b,x+j*.907,h-.281-(a+b)/2,z+3.5*(k+.5),.026,.028,3.54,(a-b)/3.5)
    }
   }
  }
 }
}
function pickRock(q){return q<.35?0xdc6130:q<.6?0xff963e:0xbf502a}
function background(){
 const c=sky2,h=horizon*H;
 const g=c.createLinearGradient(0,0,0,h*1.68);
 g.addColorStop(0,'#28b1fa');g.addColorStop(.53,'#79dfff');g.addColorStop(.82,'#ffdea4');g.addColorStop(1,'#ffc980');
 c.fillStyle=g;c.fillRect(0,0,W,H);
 const r=seeded(951);
 function poly(pts,color){c.beginPath();c.fillStyle=color;for(let p of pts)c.lineTo(p[0],p[1]);c.closePath();c.fill()}
 for(let i=0;i<13;i++){
  const x=r()*W,y=r()*.84*h,w=Math.min(W*.25,H*(.048+r()*.23)),a=w*.115;
  poly([[x-w*.72,y],[x-w*.51,y-a*.5],[x-w*.39,y-a*.5],[x-w*.19,y-a*1.27],[x+w*.06,y-a*1.36],[x+w*.2,y-a*.63],[x+w*.43,y-a*.48],[x+w*.55,y]],'#fff9e0aa');
 }
 for(let i=0;i<3;i++){
  const pts=[[0,H]];
  for(let x=0;x<W+66;x+=Math.min(W*.088,H*.051))pts.push([x,h*(.75+.21*i+r()*.34)]);
  pts.push([W,H]);poly(pts,['#d7b1b5','#d88d79','#f39a5a'][i])
 }
 const haze='#ffdeae';
 c.fillStyle=c.createLinearGradient(0,h*1.09,0,h*1.46);c.fillStyle.addColorStop(0,haze+'00');c.fillStyle.addColorStop(1,haze);c.fillRect(0,h*1.09,W,H);
}

function resize(){
 screenW=innerWidth;screenH=innerHeight;dpr=Math.min(devicePixelRatio,1.65);
 renderer.setPixelRatio(Math.min(dpr,1.4));renderer.setSize(screenW,screenH,false);
 for(const c of [sky,fxCanvas]){
  c.width=screenW*dpr;c.height=screenH*dpr;
  c.getContext('2d').setTransform(dpr,0,0,dpr,0,0)
 }
 sceneKey='';layout()
}
function layout(){
 sceneKey='ground';
 W=screenW;H=screenH;aspect=W/H;
  const tall=clamp((1.22-aspect)/.74,0,1);
  focal=H/(2*Math.tan((50+17*tall)*Math.PI/360));
  horizon=.132-tall*.023;pitch=Math.atan((.5-horizon)*H/focal);
  const targetYBase=.79-.055*tall;
  const portraitDock=W<=720&&H>W?Math.min(H*.36,218):0;
  const targetY=portraitDock?Math.min(targetYBase,(H-portraitDock)/H):targetYBase;
  const dist=Math.max(13.45,focal*ROAD/(W*.988));
  camHeight=dist*(Math.sin(pitch)+(targetY-.5)*H/focal*Math.cos(pitch));
  camD=dist*(Math.cos(pitch)-(targetY-.5)*H/focal*Math.sin(pitch));
  viewW=dist*W/focal;viewH=dist*H/focal;
  boards=[{layer:1,x:0,y:0,w:W,h:H,soldiers:[],badges:[],targetY}];
  background()
 for(const v of boards)Object.assign(v,{camHeight,camD,focal,pitch,viewW});
 camera.fov=Math.atan(H/(2*focal))*360/Math.PI;camera.aspect=aspect;
 camera.updateProjectionMatrix();camera.rotation.x=-pitch;camera.position.set(0,camHeight,camD);camera.updateMatrixWorld();
}
addEventListener('resize',resize);
resize();
function project(x,y,z){
 const dy=camHeight-y,dz=camD+z,depth=dy*Math.sin(pitch)+dz*Math.cos(pitch);
 const scale=focal/depth;
 return {x:W*.5+scale*x,y:H*.5+scale*(dy*Math.cos(pitch)-dz*Math.sin(pitch)),s:scale}
}

const roads=new Map();
function setScene(){
 if(!roads.has(S.lanes)){
  const tex=buildRoad(S.lanes);tex.wrapT=T.RepeatWrapping;
  tex.repeat.set(1,156/28.8);tex.anisotropy=4;roads.set(S.lanes,tex)
 }
 if(!roadMat.map)roadMat.needsUpdate=true;
 roadMat.map=roads.get(S.lanes);
 scene.fog.color.set(0xffdeae);scene.fog.near=24;scene.fog.far=93;
 floor.visible=true;
}
const gateCache=new Map();
function gateFace(value){
 if(gateCache.has(value))return gateCache.get(value);
 const c1=value>=0?'#29ff75':'#ff343e',c2=value>=0?'#00a751':'#d71338',pale=value>=0?'#acff9d':'#ffa585';
 const tex=texture(512,320,(c,w,h)=>{
  const grad=c.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,c2);grad.addColorStop(.58,c1);grad.addColorStop(1,c2);
  c.fillStyle=grad;c.globalAlpha=.78;c.fillRect(0,0,w,h);
  c.globalAlpha=1;c.strokeStyle=pale;c.lineWidth=12;c.strokeRect(4,4,w-8,h-8);
  c.globalAlpha=.13;c.fillStyle='#fff';
  for(let i=0;i<5;i++){c.beginPath();c.moveTo(i*160-81,h);c.lineTo(i*160+82,0);c.lineTo(i*160+105,0);c.lineTo(i*160-58,h);c.fill()}
  c.globalAlpha=1;
  c.fillStyle=pale;
  for(let i=0;i<3;i++){
   let x=197+i*59;
   c.beginPath();c.moveTo(x-25,287);c.lineTo(x,267);c.lineTo(x+25,287);c.lineTo(x+25,300);c.lineTo(x,280);c.lineTo(x-25,300);c.fill()
  }
 });
 const name='gate'+value;
 const b=batch(name,plane,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),16);b.renderOrder=1;
 gateCache.set(value,name);return name;
}
document.fonts.ready.then(()=>{for(let name of gateCache.values()){const mesh=meshes[name];scene.remove(mesh);mesh.material.map.dispose();mesh.material.dispose();mesh.dispose();delete meshes[name]}gateCache.clear()});
function glyph(key){
 const name='digit'+key;
 if(meshes[name])return name;
 const tex=texture(160,194,(c,w,h)=>{
  c.fillStyle='#fff';c.strokeStyle='#11233b';c.lineJoin='round';c.lineWidth=13;
  c.font='154px Turbo,Arial Black,Arial';c.textAlign='center';c.textBaseline='middle';
  c.strokeText(key,78,99);c.fillText(key,78,96)
 });
 const b=batch(name,plane,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),74);b.renderOrder=2;
 return name;
}
document.fonts.ready.then(()=>{
 for(const name in meshes)if(name.startsWith('digit')){
  const m=meshes[name];scene.remove(m);m.material.map.dispose();m.material.dispose();m.dispose();delete meshes[name]
 }
});
function drawGate(e,x,y,z){
 const good=e.hp>=0,w=laneWidth()*.874,h=Math.max(2.04,w*.621),accent=good?0x2dff74:0xff2545,pale=good?0xabffb8:0xffaf9a;
 item(gateFace(good?1:-1),e.hit>.01?(e.last<0?0xff76ff:0xffffcd):0xffffff,x,y+h/2+.088,z,w,h,1);
 const chars=(good?'+':'−')+Math.abs(e.hp).toFixed(1),slots=chars.length-.56;
 // Redraw the value on top of a passing squad so the last tenths stay legible.
 const obscured=quiet&&z<32||z<=3.1&&S.squads.some(g=>g.layer===front&&laneOf(g.x)===e.lane);
 if(obscured){
  const pt=project(x,y+h*(z<=3.1?.76:.56),z-.09);
  currentBoard.gateLabels.push({pt,chars,good,width:pt.s*w*.95,size:Math.min(w*.93/slots,h*.46)})
 }
 const size=Math.min(w*.87/slots,h*.38);
 let left=x-size*slots/2;
 if(!obscured)for(const ch of chars){
  const step=ch==='.'?.44*size:size;
  item(glyph(ch),0xffffff,left+step/2,y+h*.54,z-.092,size*1.65,size*2.15,1);
  left+=step;
 }
 for(let sign of [-1,1]){
  const xx=x+w*.5*sign;
  item('box',0x25314b,xx,y+h/2,z,.2,h+.19,.28);
  item('lamp',accent,xx,y+h*.54,z-.152,.127,h*.926,.08);
  item('lamp',pale,xx,y+h*.54,z-.197,.039,h*.88,.04);
  item('box',0x14203b,xx,y+.181,z,.386,.362,.48);
  item('lamp',accent,xx,y+.226,z-.02,.413,.093,.48);
  item('round',0x273953,xx,y+h+.073,z,.316,.25,.355);
  item('lamp',accent,xx,y+h+.191,z,.27,.112,.32);
  light(xx,y+h+.16,z-.22,.76,.76,accent);
 }
 item('lamp',accent,x,y+h+.077,z,w,.107,.116);
 item('lamp',pale,x,y+h+.093,z-.064,w,.047,.03);
 item('lamp',accent,x,y+.069,z,w,.053,.13);
 shade(x,z,w*1.3,1.1);
 if(!quiet&&e.hit>.01)light(x,y+.76,z-.24,2.4,2,accent)
}
function outline(c,str,x,y,s,fill='#fff',line='#08172f',maxWidth=10000){
 c.font=s+'px Turbo, Arial Black, sans-serif';c.lineJoin='round';c.lineWidth=Math.max(s*.165,2);c.textAlign='center';c.textBaseline='middle';c.strokeStyle=line;
 c.strokeText(str,x,y+1,maxWidth);c.fillStyle=fill;c.fillText(str,x,y,maxWidth)
}
const warningTex=texture(256,256,(c,w,h)=>{
 c.fillStyle='#ff303a43';c.fillRect(0,0,w,h);
 c.fillStyle='#ff202db5';c.fillRect(0,0,6,h);c.fillRect(250,0,6,h);
 for(let y=0;y<256;y+=64){
  c.beginPath();c.moveTo(40,y+14);c.lineTo(128,y+35);c.lineTo(216,y+14);c.lineTo(216,y+26);c.lineTo(128,y+47);c.lineTo(40,y+26);c.fill()
 }
});
const warningMat=new T.MeshBasicMaterial({map:warningTex,transparent:true,opacity:.76,depthWrite:false});
batch('warning',plane,warningMat,12);
function bar(e,x,y){
 const pt=project(x,y,e.z),large=e.type==='heavy',tire=e.type==='tire';
 const w=pt.s*(large?1.82:tire?1.4:.94),h=Math.max(3,pt.s*.113);
 ctx.fillStyle='#1b1229';ctx.fillRect(pt.x-w/2-1.6,pt.y-1.5,w+3.2,h+3);
 if(e.shield>0){
  ctx.fillStyle='#063351';ctx.fillRect(pt.x-w/2-1,pt.y-h-3,w+2,h+2);
  ctx.fillStyle='#68fff5';ctx.fillRect(pt.x-w/2,pt.y-h-2,w*e.shield/Math.ceil(e.max*1.6),h)
 }
 ctx.fillStyle=tire?'#ffc42b':'#ff3a4d';ctx.fillRect(pt.x-w/2,pt.y,w*clamp(e.hp/e.max,0,1),h);
 if(e.titan){
  const danger=S.squads.some(g=>g.layer===front&&laneOf(g.x)===e.lane);
  const width=pt.s*laneWidth()*.92,size=clamp(pt.s*.52,13,26);
  const msg=danger?(width<60?'DODGE':'! DODGE !'):'TITAN';
  const y=pt.y-Math.max(h*3,size*.86);
  outline(ctx,msg,pt.x,y,size,danger?'#ffee54':'#ffb683','#591025',width);
  outline(ctx,'$'+titanReward(e).toLocaleString('en-US'),pt.x,y-size,Math.max(12,size*.83),'#ffdf45','#3b180d',width);
 }else if(large||tire)outline(ctx,Math.ceil(e.hp)+'',pt.x,pt.y-h*2,Math.max(11,pt.s*.46),tire?'#ffde40':'#fff');
}
// Match the key positions to the road. Badges double as squad selectors.
function laneBadges(){
 const w=Math.min(W*.174,Math.max(58,H*.115)),h=w*.346;
 // Leave a small gap above the upgrades, even on short screens.
 if(!order&&!currentBoard.shopTop){
  let top=document.getElementById('shop').getBoundingClientRect().top;
  if(W<=720&&H>W){
   for(const id of ['fullBuy','leftClasses','rightClasses']){
    const r=document.getElementById(id)?.getBoundingClientRect();
    if(r?.height&&r.top>H*.4)top=Math.min(top,r.top);
   }
  }
  currentBoard.shopTop=top;
 }
 const y=Math.min(H*.87,(currentBoard.shopTop||H)-h/2-Math.max(3,H*.006));
 for(const lane of activeLanes()){
  const g=S.squads.find(group=>laneOf(group.goal)===lane);
  if(!g&&order)continue;
  const large=g?.n>=10000;
  const width=g?.n>=1000?Math.min(W*.174,w*1.32):w;
  const px=clamp(project(xOf(lane),0,-.42).x,width*.53,W-width*.53);
  const active=g&&g.id===S.focus;
  if(g)currentBoard.badges.push({group:g,x:px,y,w:width,h});
  ctx.save();ctx.translate(px,y);ctx.scale(width/92,w/92);ctx.transform(1,0,-.09,1,0,0);
  ctx.strokeStyle=!g?'#c5deef99':active?'#29edff':'#8aff98';
  ctx.fillStyle=g?'#0a1c38':'#0a1c38bc';ctx.lineWidth=g?2.3:1.55;
  ctx.beginPath();ctx.roundRect(g?-45:-15,-15,g?90:30,30,6);ctx.fill();ctx.stroke();
  ctx.font='21px Dash';ctx.textAlign='center';ctx.textBaseline='middle';
  if(g){
   ctx.fillStyle=active?'#3fecff':'#8aff98';
   ctx.beginPath();ctx.roundRect(-45,-15,25,30,5);ctx.fill();
   if(!large)for(let i=-1;i<2;i++){
    const x=-4+i*6,dy=i===0?-5:-3;
    ctx.beginPath();ctx.arc(x,dy,i?2.65:3.55,0,TAU);ctx.fill();
    ctx.beginPath();ctx.arc(x,dy+10,i?4.3:5.1,Math.PI,TAU);ctx.fill()
   }
  }
  ctx.fillStyle=g?'#081935':'#fff';ctx.fillText(String(lane+1),g?-32:0,1);
  if(g){
   ctx.fillStyle='white';ctx.font=large?'21px Dash':'21px Turbo';
   if(large)ctx.fillText(g.n.toLocaleString('en-US'),12,1,56);
   else ctx.fillText(''+g.n,24,1,34)
  }
  ctx.restore()
 }
}
function drawActors(t){
 const ready=S.state==='ready';
 const sy=0;
 for(const e of S.objects){
  if(e.layer!==front||e.z>sight()||e.dead)continue;
  const x=xOf(e.lane)+e.offset*laneWidth(),z=e.z;
  if(e.type==='gate')drawGate(e,x,sy,z);
  else if(e.type==='tire'){
   const k=Math.min(1,laneWidth()*.398);
   item('tire',e.hit?0xffad74:0xffffff,x,1.12*k+sy,z,k,k,k,0,.24,t*1.55);
   shade(x,z,2.32*k,k);if(z<24)bar(e,x,sy+2.39*k);
  }else{
   const big=e.type==='heavy',scale=(e.titan?Math.min(laneWidth()*.606,1.98):Math.min(laneWidth()*.56,big?1.36:1.04));
   if(e.titan){
    warningMat.opacity=.77+.23*Math.sin(t*9);
     const length=Math.max(.1,z);
     item('warning',0xffffff,x,.038,length*.5,laneWidth()*.95,length,1,-Math.PI/2);
    for(let side of [-1,1]){
     item('lamp',0xffbe29,x+.564*side*scale,sy+1.53*scale,z,.136*scale,.64*scale,.16*scale,0,0,-.32*side);
     light(x+side*scale*.59,sy+.84*scale,z-scale*.75,scale*.56,scale*.56,0xff2319);
    }
   }
   fighter(x,sy,z,scale,false,big,t*(ready?3.85:9)+e.id*1.73,.02,e.hit*.5,e.hit,e.sabotage?'saboteur':e.role);
   if(e.sabotage)item('ring',0xff51fa,x,sy+.043,z,1.71,1.41,1,-Math.PI/2);
   if(e.shield>0){
    for(const side of [-1,1]){
     item('round',0x112f42,x+side*.37*scale,sy+.77*scale,z-.7*scale,.78*scale,1.21*scale,.23*scale,0,side*-.3);
     item('lamp',0x33faff,x+side*.36*scale,sy+1.29*scale,z-.912*scale,.68*scale,.11*scale,.09*scale,0,side*-.3);
     item('lamp',0x25cde8,x+side*.23*scale,sy+.79*scale,z-.94*scale,.085*scale,.6*scale,.09*scale,0,0,side*-.67)
    }
   }
   if(e.aim&&z>=2.1){
    const c=enemyTone(enemyGun(e),S.level,e.aim.gate),rad=.24+.11*Math.sin(t*23);
    item('orb',c,x,sy+.84*scale,z-.47*scale,rad,rad,rad);
    light(x,sy+.84*scale,z-.49*scale,1.36,1.36,c);
    if(!e.aim.gate){
     const u=e.aim;
     if(e.role==='sniper'){
      const start=project(x,sy+1.32*scale,z),end=project(u.x,sy+.14,u.z);
      ctx.save();ctx.strokeStyle=e.charge<.22?'#ff162c':'#ff1638c9';ctx.lineWidth=e.charge<.22?3.5:1.6;
      ctx.setLineDash([6,3]);ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);ctx.stroke();ctx.restore()
     }
     item('ring',0xff173b,u.x,sy+.062,u.z,.84+e.charge,.76+e.charge,1,-Math.PI/2)
    }
   }
   if(z<(e.titan?32:26)&&(big||e.shield>0||e.hp<e.max))bar(e,x,sy+scale*(big?2.08:1.94))
  }
 }
 for(const g of S.squads)if(g.layer===front)drawSquad(g,t,ready);
 if(ready&&S.squads.length===1&&squad().x===0&&squad().n===3){
  for(let j=0;j<3;j++){
   const h=(t*1.59+j*.367)%1,u=squad().members[j];
   bolt((j-1)*1.25*(1-h*.81)+.35,1.04+sy,1.27+h*5.25,1.13,0,rank(u),0,u.kit,u.id)
  }
  const f=(t*2.9)%1;
  for(let i=0;i<8;i++){
   let a=TAU*i/8+t;const d=.25+f*.65;
   item('lamp',i%2?0xffca26:0xffec84,.33+Math.sin(a)*d,.95+Math.cos(a)*d,6.23,.047*(1-f),.334*(1-f),.044,0,0,-a)
  }
  light(.35,1,6.23,1.16*(1-f),1.16*(1-f),0xffbd19)
 }
 drawTracers();
 for(const b of S.hostiles)if(b.layer===front)hostileBolt(b,sy);
 for(const b of S.blasts)if(b.layer===front){
  const f=1-b.life/.42,k=b.k*(quiet?.66:1);
  const radius=k*(1+2.6*f),flash=k*Math.pow(1-f,2)*1.51;
  if(f<.73)item('ring',f<.36?0xffeb78:0xff7c14,b.x,b.y,b.z,radius,radius,1,-pitch);
  item('orb',f<.22?0xfff7bc:0xffac20,b.x,b.y,b.z,flash,flash,flash);
  if(!quiet)light(b.x,b.y,b.z-.42,flash*4,flash*4,0xff7c06);
  for(let j=0;j<(quiet?2:6);j++){
   const a=j*TAU/6+b.x;
   item('lamp',j%2?0xff9014:0xfff536,b.x+Math.sin(a)*radius*.43,b.y+Math.cos(a)*radius*.43,b.z-.1,.1*flash,.77*flash,.1,0,0,-a)
  }
 }
 const visibleSparks=quiet?Math.min(32,S.sparks.length):S.sparks.length;
 for(let j=0;j<visibleSparks;j++){
  const p=S.sparks[j];
  item('debris',p.color,p.x,p.y,p.z,p.size,p.size*(1+p.life*4),p.size,t*7,p.z,t*7+p.x);
  if(!quiet&&p.size>.12)light(p.x,p.y,p.z,p.size*4,p.size*4,p.color)
 }

}
function annotate(){
 const sy=0;
 if(S.state!=='ready')laneBadges();
 for(const {pt,chars,good,width,size} of currentBoard.gateLabels){
  outline(ctx,chars,pt.x,pt.y,clamp(pt.s*size*(quiet?1.38:1),quiet?15:12,29),good?'#e1ffcd':'#fff3ea',good?'#054533':'#91192b',width)
 }
 for(const f of S.floats)if(f.layer===front){
  const pt=project(f.x,f.y+sy,f.z);
  const size=clamp(.42*pt.s,quiet?12:14,quiet?20:32);
  if(/^\+[\d,]+$/.test(f.msg)){
   ctx.font=size+'px Turbo, Arial Black, sans-serif';
   const r=clamp(pt.s*.18,5,14),dx=ctx.measureText(f.msg).width/2+r+3;
   ctx.save();ctx.translate(pt.x-dx,pt.y);ctx.scale(.45+.55*Math.abs(Math.cos(f.life*9)),1);
   ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.lineWidth=2;ctx.strokeStyle='#84300a';ctx.stroke();ctx.fillStyle='#ffae00';ctx.fill();
   ctx.lineWidth=r*.22;ctx.strokeStyle='#ffe95e';ctx.stroke();
   ctx.font=r*1.57+'px Dash';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff199';ctx.fillText('$',0,0);ctx.restore()
  }
  ctx.globalAlpha=Math.min(1,f.life*(quiet?1.6:3.1));outline(ctx,f.msg,pt.x,pt.y,size,f.color);ctx.globalAlpha=1;
 }

}

function render(t){
 dense=count()>105;
 quiet=dense||S.rounds.length>550;
 if(!sceneKey)layout();
 ctx.clearRect(0,0,W,H);
 for(const b of Object.values(meshes))b.count=0;
 setScene();
 roadMat.map.offset.y=S.travel/28.8;
 floor.material.map.offset.y=S.travel*9/158;
  road.scale.set(1,1,1);road.position.set(0,0,-66);roadMat.map.repeat.set(1,156/28.8);
  desert(S.travel);
 for(const v of boards){
  v.mass=[];v.pickCount=0;v.badges=[];v.gateLabels=[];
  currentBoard=v;
  drawActors(t);
  v.soldiers.length=v.pickCount;
 }
 for(const b of Object.values(meshes))if(b.count){
  b.instanceMatrix.addUpdateRange(0,b.count*16);
  b.instanceColor.addUpdateRange(0,b.count*3);
  b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true
 }
 const kick=quiet||reducedMotion.matches?0:S.shake;
 camera.position.set(kick*Math.sin(t*90),camHeight+kick*Math.sin(t*75),camD);
 renderer.render(scene,camera);
 for(const v of boards){currentBoard=v;annotate()}
 if(order)drawCommand(ctx);
 if(S.hurt>0||S.flash>0){
  const g=ctx.createRadialGradient(W/2,H/2,H*.25,W/2,H/2,Math.max(H,W)*.63);
  g.addColorStop(0,'transparent');g.addColorStop(1,S.hurt>0?'#ff2840':'#36e5ff');ctx.fillStyle=g;
  ctx.globalAlpha=Math.max(S.hurt,S.flash)*(quiet?.22:1);ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;
 }
 if(S.boost>0)outline(ctx,'RAPID FIRE  '+Math.ceil(S.boost)+'s',W/2,H*.188,clamp(H*.027,13,26),'#ffed51')
}
