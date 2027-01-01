'use strict';
const el=id=>document.getElementById(id);
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const modals=el('overlay'),dialog=el('dialog');
const soundDelays={
 impact:.14,shield:.17,rubber:.19,fire:.077,tick:.103,kill:.14,boom:.34,
 coin:.38,cash:.25,bounty:.5,blast:.28,enemy:.13,cannon:.42,snipe:.35,
 lock:.65,shell:.5,miss:.44,corrupt:.23,jam:.29,positive:.48,block:.23,
 break:.32,hurt:.29,wound:.17,danger:1.55
};
let audioContext,mix,buffers={},lastSounds={},noteTimer,displayed={},drag=null;
const stereo=[];
let lastKit=-1,pendingKits=0;
async function audioStart(){
 if(profile.muted)return;
 try{
  if(!audioContext){
   audioContext=new AudioContext();
   mix=audioContext.createGain();mix.gain.value=.56;
   // Share the limiter and five stereo positions across the whole battle.
   const limiter=audioContext.createDynamicsCompressor();
   limiter.threshold.value=-10;limiter.knee.value=6;limiter.ratio.value=8;
   limiter.attack.value=.003;limiter.release.value=.15;
   mix.connect(limiter);limiter.connect(audioContext.destination);
   if(audioContext.createStereoPanner)for(let i=-2;i<=2;i++){
    const pan=audioContext.createStereoPanner();pan.pan.value=i*.32;pan.connect(mix);stereo.push(pan)
   }
   for(const [id,str] of Object.entries(samples)){
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(str):Uint8Array.from(atob(str),ch=>ch.charCodeAt(0));
    audioContext.decodeAudioData(bytes.buffer).then(audio=>buffers[id]=audio).catch(()=>{});
   }
  }
  if(audioContext.state!=='running')await audioContext.resume();
 }catch{}
}
function sfx(id,detail='',x=0){
 if(!audioContext||profile.muted)return;
 const t=audioContext.currentTime,dt=t-(lastSounds[id]??-10);
 if(id==='fire'){
  // Rotate through recently firing classes, even when they fire in the same frame.
  if(dt>.2)pendingKits=0;
  pendingKits|=detail
 }
 if(dt<(soundDelays[id]||.05))return;
 lastSounds[id]=t;
 const bus=stereo[clamp(Math.round(5*x/ROAD)+2,0,4)]||mix;
 function sample(type,rate,v,delay=0){
  if(!buffers[type])return;
  const src=audioContext.createBufferSource(),gain=audioContext.createGain();
  src.buffer=buffers[type];src.playbackRate.value=rate*(1+.055*Math.sin(t*121.7));gain.gain.value=v;
  src.connect(gain);gain.connect(bus);src.start(t+delay)
 }
 function tone(a,b,life,v,delay=0,style='sine'){
  const osc=audioContext.createOscillator(),gain=audioContext.createGain(),start=t+delay;
  osc.type=style;osc.frequency.setValueAtTime(a,start);osc.frequency.exponentialRampToValueAtTime(b,start+life);
  gain.gain.setValueAtTime(.001,start);gain.gain.exponentialRampToValueAtTime(v,start+.007);
  gain.gain.exponentialRampToValueAtTime(.0001,start+life);osc.connect(gain);gain.connect(bus);
  osc.start(start);osc.stop(start+life+.03)
 }
 if(id==='fire'){
  for(let i=0;i<kitNames.length;i++){
   lastKit=(lastKit+1)%kitNames.length;
   if(pendingKits&(1<<lastKit))break
  }
  pendingKits&=~(1<<lastKit);
  const kit=kitNames[lastKit];
  if(kit==='rail'){sample('arc',1.62,.26);tone(1750,318,.19,.07,0,'triangle')}
  else if(kit==='demo'){sample('launch',1.78,.22);tone(136,47,.17,.1)}
  else if(kit==='gunner'){sample('auto',1.08,.24);tone(462,112,.079,.063)}
  else if(kit==='guard'){sample('arc',.94,.145);tone(490,212,.18,.091);tone(235,488,.115,.06,.045)}
  else{sample('pulse',1.64,.31);tone(325,82,.104,.075)}
 }
 if(id==='lock'){tone(780,850,.074,.073);tone(1020,1320,.124,.085,.118)}
 if(id==='snipe'){sample('arc',1.18,.25);tone(1720,105,.24,.082,0,'triangle')}
 if(id==='shell'){sample('launch',.88,.27);tone(170,710,.31,.095)}
 if(id==='cannon'){sample('launch',.76,.33);sample('impact',.77,.27);tone(92,34,.43,.17)}
 if(id==='enemy'){
  if(detail==='burst'||detail==='reaper'){sample('auto',detail==='burst'?.86:1.35,.17);tone(305,95,.09,.07)}
  else if(detail==='heavy'||detail==='bulwark'){sample('impact',1.21,.26);tone(190,55,.24,.13,0,'triangle')}
  else if(detail==='spread'){sample('pulse',.92,.22);sample('auto',.74,.135,.021)}
  else if(detail==='saboteur'){sample('arc',1.26,.14);tone(720,235,.16,.069)}
  else{sample('pulse',.83,.21);tone(680,127,.23,.074,0,'triangle')}
 }
 if(id==='jam')tone(520,1150,.14,.077,0,'triangle');
 if(id==='corrupt'){tone(950,230,.16,.078,0,'triangle');tone(350,110,.11,.08,.08)}
 if(id==='miss')sample('whiz',detail==='sniper'?1.5:1.12,.166);
 if(id==='wound')sample('impact',.88,.39);
 if(id==='impact')sample('impact',1.9,.26);
 if(id==='shield'){sample('auto',1.45,.14);tone(1700,685,.125,.061)}
 if(id==='block'){sample('whiz',1.64,.15);tone(1240,830,.19,.09)}
 if(id==='break'){sample('glass',1.09,.4);tone(1250,160,.24,.087)}
 if(id==='rubber'){sample('impact',1.48,.19);tone(156,62,.13,.108)}
 if(id==='blast'){sample('boom',1.91,.24);sample('auto',.81,.16)}
 if(id==='kill'){sample('impact',1.02,.45);sample('boom',1.97,.18)}
 if(id==='coin')sample('coin',2.24,.185,.021);
 if(id==='cash'||id==='bounty'){
  sample('coin',1.3,.36,.078);
  if(id==='bounty'){sample('coin',1.71,.32,.28);tone(494,987,.4,.136,.17)}
 }
 if(id==='boom')sample('boom',.97,.63);
 if(id==='hurt'){sample('boom',.78,.44);tone(208,49,.35,.17,0,'triangle')}
 if(id==='tick')tone(625,1080,.09,.067);
 if(id==='positive'){tone(740,1480,.14,.135);tone(1108,1660,.25,.115,.08)}
 if(id==='recruit'){tone(463,1085,.155,.19,0,'triangle');tone(986,1597,.28,.16,.1);sample('arc',2.25,.126)}
 if(id==='boost'){sample('launch',1.8,.26);tone(130,1230,.49,.15,0,'triangle');tone(330,1810,.31,.14,.14)}
 if(id==='shift'){sample('whiz',.95,.25);tone(140,805,.38,.16)}
 if(id==='danger'){tone(721,430,.29,.12,0,'triangle');tone(721,430,.29,.12,.28,'triangle')}
 if(id==='buy'){
  sample('auto',.88,.19);sample('auto',1.18,.17,.06);
  const pitch=detail==='armor'?392:detail==='power'?523:detail==='rate'?784:659;
  tone(pitch,pitch*1.5,.165,.161,.044,'triangle');tone(pitch*1.5,pitch*2,.24,.136,.13)
 }
 if(id==='level'){tone(392,523,.15,.15);tone(523,784,.17,.15,.09);tone(784,1568,.41,.13,.18)}
 if(id==='over'){tone(330,220,.31,.15,.14,'triangle');tone(196,49,.66,.17,.35,'triangle')}
 if(id==='ui')tone(488,720,.076,.114);
 if(id==='deny')tone(160,85,.17,.165,0,'triangle');
}
function soundUI(){
 el('soundBtn').innerHTML=icon(profile.muted?'mute':'sound');
 el('soundBtn').setAttribute('aria-label',profile.muted?'Enable sounds':'Mute sounds')
}
el('soundBtn').onclick=()=>{
 profile.muted=!profile.muted;save();audioStart();if(mix)mix.gain.value=profile.muted?0:.56;
 soundUI();sfx('ui')
};
function toast(text,seconds=1.9){
 clearTimeout(noteTimer);el('notice').textContent=text;el('notice').classList.add('show');
 noteTimer=setTimeout(()=>el('notice').classList.remove('show'),seconds*1000)
}

let order=null;
const kitInfo={
 gunner:['75% faster fire. Each hit adds 0.1 to a gate.','M4 13h8v-3h10v4h17v4h12v5H39v3H26l4 9-7 2-4-10h-6l-2 8H5l3-12H4zm11-8h14v4H15zm20 22h5v7h-5zm8 0h5v7h-5z'],
 rail:['High damage. Pierces up to three enemies.','M3 16h9v-4h18v3h18v3h8v4h-8v2H27l-5 4-2 7h-6l2-11H9l-6 4zm13-7V5h15v4zm16 18h16v3H32z'],
 demo:['Rockets deal splash damage across nearby lanes.','M8 13h19l9-8h8l-1 8 11 7-11 7 1 8h-8l-9-8H8l5-7zm-6 1h5l3 6-3 6H2l3-6zM37 20a4 4 0 1 0 8 0 4 4 0 1 0-8 0'],
 guard:['Blocks one hit, then recharges in 3.5 seconds.','M28 1 46 7v11q0 12-18 20Q10 30 10 18V7zm-2 8v7h-8v6h8v7h5v-7h7v-6h-7V9z']
};
const fmt=n=>n.toLocaleString('en-US');
const classKeys={gunner:'g',rail:'l',demo:'r',guard:'v'};
const hotkeys=new Map([...Object.entries(upgrades).map(([k,v])=>[v.key,k]),
 ...Object.entries(classKeys).map(([kit,key])=>[key,kit]),['u','full']]);
const statButtons=[...el('shop').querySelectorAll('[data-shop]')],kitButtons={};
for(const [id,key] of Object.entries(classKeys)){
 const kit=kits[id],path=kitInfo[id][1],b=document.createElement('button');
 b.className='specialist';b.dataset.kit=id;b.setAttribute('aria-keyshortcuts',key.toUpperCase());
 b.style.setProperty('--accent','#'+kit.color.toString(16).padStart(6,'0'));
 b.innerHTML='<svg viewBox="0 0 58 40"><path fill-rule="evenodd" d="'+path+'"/></svg>'+
  '<strong>'+kit.name.toUpperCase()+'</strong><kbd>'+key.toUpperCase()+'</kbd><small></small><span class="price"></span>';
 el(id==='gunner'||id==='rail'?'leftClasses':'rightClasses').appendChild(b);
 kitButtons[id]=b;
 b.onclick=e=>purchase(id,e.shiftKey)
}
for(const b of statButtons){
 b.setAttribute('aria-keyshortcuts',upgrades[b.dataset.shop].key.toUpperCase());
 b.onclick=e=>purchase(b.dataset.shop,e.shiftKey)
}
el('fullBuy').onclick=e=>purchase('full',e.shiftKey);
el('fullBuy').setAttribute('aria-keyshortcuts','U');
function drawModes(){
 el('split').hidden=!splitReady()||!!order;
 el('orders').hidden=!order;
 el('shop').hidden=el('loadout').hidden=!!order;
 if(order)el('pickCount').textContent=order.ids.size?order.ids.size+' SELECTED':'CIRCLE TROOPS'
}
function current(){
 const g=squad();return selectedTroop()||g?.members[0]
}
function selectMember(g,u){
 if(!g||!u)return;
 choose(g,u);hud();
 toast('#'+u.index+'  '+kitOf(u).name.toUpperCase()+'   •   HP '+u.hp+'/'+maxHealth(u)+'   •   RATE '+u.rate+'   •   DMG '+u.power+'   •   ARMOR '+u.armor,1.65)
}
function rotateSelection(delta){
 const g=squad();if(!g)return;
 const i=S.slots[current().index];
 selectMember(g,g.members[(i+delta+g.n)%g.n]);sfx('ui')
}
const coins=n=>'<i class="coin"></i>'+fmt(n);
function quoteButton(b,n,price,detail,done,title){
 b.classList.toggle('can',!!n);
 b.classList.toggle('complete',!price);
 b.classList.toggle('large-price',price>=10000);
 b.querySelector('small').textContent=detail;
 b.querySelector('.price').innerHTML=price?coins(price):done;
 b.title=title+' · '+(!price?done:n?detail+' for '+fmt(price)+' coins':'Need '+fmt(price-profile.coins)+' more coins')
}
function shopUI(){
 const g=squad();
 if(g.quote?.members!==g.members||g.quote.size!==g.n||g.quote.version!==S.loadoutVersion||g.quote.loss!==S.lossVersion){
  g.quote={members:g.members,size:g.n,version:S.loadoutVersion,loss:S.lossVersion,...loadoutCounts(g.members)}
 }
 const {bins,classes}=g.quote;
 for(const b of statButtons){
  const k=b.dataset.shop,stat=upgrades[k],{total,min,n,low,high}=statQuote(bins[k],k);
  const levels='LV '+low+(low===high?'':'–'+high);
  const label=!min?'SQUAD MAX':n?levels+'  ·  TRAIN ×'+fmt(n):high>1?levels:'PER SOLDIER';
  const desc=k==='armor'?' · +1 current and maximum HP per soldier':'';
  quoteButton(b,n,total||min,label,'MAX',stat.name+' ('+stat.key.toUpperCase()+')'+desc+' · '+levels)
 }
 for(const [k,b] of Object.entries(kitButtons)){
  const kit=kits[k],available=classes.rifle||g.n-classes[k],n=Math.min(available,Math.floor(profile.coins/kit.price));
  const verb=classes.rifle?'EQUIP':'SWAP';
  const label=!available?'IN SQUAD':n?(n>999?'':verb+' ')+'×'+fmt(n):'EACH';
  const title=kit.name+' ('+classKeys[k].toUpperCase()+') · '+kitInfo[k][0]+(n>999?' · '+verb:'');
  quoteButton(b,n,available?(n||1)*kit.price:0,label,'READY',title)
 }
 const b=el('fullBuy'),p=fullQuote(bins);
 b.classList.toggle('can',!!p.ranks);
 b.querySelector('small').innerHTML=p.ranks?'+'+fmt(p.ranks)+' LEVEL'+(p.ranks===1?'':'S')+' '+coins(p.total):p.min?'FROM '+coins(p.min):'ALL MAXED';
 b.title='Full upgrade (U) · '+(p.ranks?fmt(p.ranks)+' levels of fire rate, damage and armor in your squad, '+fmt(p.total)+' coins':p.min?'Cheapest levels first. Need '+fmt(p.min-profile.coins)+' more coins':'All stats at maximum')
}
function purchase(id,individual=false){
 if(!['play','ready'].includes(S.state)||order||!current())return;
 audioStart();
 const mode=individual?'one':'squad',u=current();
 let plan,msg;
 if(id==='full'){
  plan=fullUpgrade(mode,u);
  msg='+'+fmt(plan.ranks)+' LEVELS'
 }else if(upgrades[id]){
  plan=train(id,mode,u);
  msg=upgrades[id].name.toUpperCase()+' +1'
 }else if(kitInfo[id]){
  plan=equip(id,mode,u);
  msg=kits[id].name.toUpperCase()
 }else return;
 if(!plan.total){
  const min=plan.min??(plan.available?kits[id].price:0);
  toast(min?'EARN '+fmt(min-profile.coins)+' MORE COINS':kitInfo[id]?'ALREADY EQUIPPED':'UPGRADE MAXED',1.1);sfx('deny');return
 }
 const n=plan.changes?.size??plan.units.length;
 const target=individual?'#'+u.index:fmt(n)+(n===1?' SOLDIER':' SOLDIERS');
 sfx('buy',id);S.flash=.24;
 toast(msg+'  •  '+target+'  •  −'+fmt(plan.total),1.25);
 displayed.unit=null;hud()
}
function hud(){
 const meters=Math.floor(S.dist);
 if(displayed.m!==meters){
  displayed.m=meters;el('meters').innerHTML=meters.toLocaleString('en-US')+'<span> M</span>';
  el('level').textContent=(practice?'PRACTICE  ':'LEVEL ')+S.level;el('best').textContent=profile.best.toLocaleString('en-US')+' M';
  el('progress').style.width=Math.max(2,100*(S.dist-reach(S.level))/(reach(S.level+1)-reach(S.level)))+'%';
 }
 if(displayed.money!==profile.coins){
  displayed.money=profile.coins;el('cash').textContent=profile.coins.toLocaleString('en-US');
 }
 const g=squad();
 if(!g)return;
 if(!S.selected&&S.state==='play')S.selected=g.members[0].id;
 const tag=[profile.coins,S.focus,g.n,S.nextUnit,S.loadoutVersion,S.lossVersion].join('/');
 if(displayed.unit!==tag){
  displayed.unit=tag;shopUI()
 }
 if(order&&order.ids.size&&order.loss!==S.lossVersion){
  order.loss=S.lossVersion;
  const living=new Set();
  for(const group of S.squads)for(const u of group.members)living.add(u.id);
  for(const id of order.ids)if(!living.has(id))order.ids.delete(id);
  drawModes()
 }
}
function closeModal(){modals.hidden=true;dialog.className='';dialog.innerHTML=''}
function showModal(html){
 drag=null;order=null;drawModes();el('notice').classList.remove('show');dialog.innerHTML=html;modals.hidden=false;
}
function start(){
 if(S.state!=='ready')return;
 audioStart();el('start').hidden=true;S.state='play';drawModes();hud();sfx('ui');
 toast('AUTO-FIRE ON  •  DRAG OR PRESS 1–3',1.65)
}
function reset(run=true){
 if(practice){
  const muted=profile.muted;
  Object.assign(profile,practice.profile,{muted});founders=practice.founders;
  practice=null;save()
 }
 initGame();sceneKey='';order=null;drag=null;displayed={};drawModes();hud();closeModal();
 el('start').hidden=false;drag=null;if(run)start()
}
function practiceRun(full=true){
 reset(false);
 practice={full,profile:{...profile},founders:founders.map(u=>({...u}))};
 profile.coins=full?6500:940;
 S.dist=full?1280:480;S.nextTitan=S.dist+48;S.tut=4;S.level=levelAt(S.dist);S.lanes=5;
 const g=squad();g.x=g.goal=0;increase(g,full?177:27);
 S.objects=[];S.spawned=48;
 spawn('gate',1,16,GROUND,gateStart(16));spawn('gate',3,16,GROUND,gateStart(16));
 spawn('bot',2,10,GROUND,8);spawn('heavy',4,24,GROUND,34);spawn('bot',1,22,GROUND,8,0,'saboteur');
 spawn('tire',2,21,GROUND,13);spawn('bot',0,33,GROUND,10,0,'sniper');
 spawn('bot',3,41,GROUND,16,0,'mortar');spawn('bot',1,32,GROUND,18,0,'bulwark');
 spawn('bot',0,17,GROUND,9,0,'spread');spawn('bot',4,35,GROUND,10,0,'reaper');
 spawn('gate',2,46,GROUND,gateStart(46));
 start();toast('5 LANES  •  '+count()+' SOLDIERS  •  SPLIT READY',1.8);
 displayed.m=-1;hud()
}
let previousState='ready';
function pause(){
 if(!['play','ready'].includes(S.state))return;
 previousState=S.state;S.state='pause';save();sfx('ui');
 showModal('<h1>PAUSED</h1><p>Level '+S.level+' &nbsp; / &nbsp; '+Math.floor(S.dist)+' m &nbsp; / &nbsp; '+count()+' soldiers</p>'+
 '<div class="help"><span><b>1–5</b> jump to a lane, left to right. Arrow keys move one lane. Drag or tap the road to steer. Soldiers fire automatically.</span>'+
 '<span><b>F</b> fire rate · <b>D</b> damage · <b>A</b> armor (+1 HP) · <b>U</b> full upgrade buys as many levels as possible, cheapest first.</span>'+
 '<span><b>G</b> Gunner · <b>L</b> Railgunner · <b>R</b> Rocketeer · <b>V</b> Guardian. Equip riflemen first. Swap changes existing specialists.</span>'+
 '<span>Purchases train your <b>focused squad</b>. Tap a soldier and hold Shift with an upgrade key to train just that soldier.</span>'+
 '<span><b>Space</b> splits squads from 480 m. Circle soldiers or press H for half, then 1–5. Switch squads with Q / E.</span>'+
 '<span><b>Gates</b> gain 0.1 per hit and lose 0.5 per purple hit. Destroy Titans for the gold amount above them or dodge the red lane.</span></div>'+
 '<button class="action" id="resume">RESUME</button><button class="action secondary" id="restart">'+(practice?'EXIT PRACTICE':'RESTART')+'</button>'+
 (previousState==='ready'?'<div class="practice"><button class="action secondary" id="practiceSmall">30 TROOPS</button><button class="action secondary" id="practiceRun">180 TROOPS</button><span>Practice on five lanes with Split unlocked. Progress stays separate.</span></div>':''));
 el('resume').onclick=resume;el('restart').onclick=practice?()=>reset(false):()=>reset(true);
 if(el('practiceRun')){
  el('practiceSmall').onclick=()=>practiceRun(false);
  el('practiceRun').onclick=()=>practiceRun(true);
 }
}
function resume(){
 closeModal();S.state=previousState;drawModes();audioStart();sfx('ui')
}
function gameOver(){
 sfx('over');S.state='over';save();
 if(practice){
  showModal('<h1>PRACTICE OVER</h1><p>Practice coins and upgrades stay separate from your main run.</p><button class="action" id="retry">TRY AGAIN</button><button class="action secondary" id="home">HOME</button>');
  el('retry').onclick=()=>practiceRun(practice.full);el('home').onclick=()=>reset(false);return
 }
 showModal('<h1>RUN OVER</h1><p>'+(S.dist>S.bestBefore+1?'New personal best!':'Best distance &nbsp; <b>'+profile.best+' m</b>')+'</p>'+
 '<div class="stats"><div>DISTANCE<b>'+Math.floor(S.dist)+' m</b></div><div>KILLS<b>'+S.kills+'</b></div><div>COINS<b>+'+S.earned+'</b></div></div>'+
 '<p>'+(canSave?'Coins and the original trio’s upgrades are saved.':'Storage unavailable. Progress lasts until you close this tab.')+'</p><button class="action" id="retry">RUN AGAIN</button><button class="action secondary" id="home">HOME</button>');
 el('retry').onclick=()=>reset(true);el('home').onclick=()=>reset(false);
}
el('pauseBtn').onclick=pause;

function under(x,y){
 return boards.find(v=>x>=v.x&&x<v.x+v.w&&y>=v.y&&y<v.y+v.h);
}
function pickSoldier(v,x,y){
 if(!v)return null;
 let best=null,dist=Infinity;
 for(const p of v.soldiers){
  const dx=p.x-x,dy=p.y-y,r=Math.max(9,p.r*1.35);
  const d=dx*dx+dy*dy;
  if(d<r*r&&d<dist){dist=d;best=p}
 }
 // A direct tap on a displayed model should pick its actual kit and stats.
 if(v.mass?.length&&dist>9)visitMass(v,x-9,x+9,y-9,y+9,p=>{
  const dx=p.x-x,dy=p.y-y,d=dx*dx+dy*dy;
  if(d<81&&d<dist){dist=d;best={...p}}
 });
 return best&&best.group.members[S.slots[best.unit.index]]===best.unit?{...best}:null
}
function pickBadge(v,x,y){
 return v?.badges.find(b=>Math.abs(x-b.x)<b.w*.56&&Math.abs(y-b.y)<b.h*.8)?.group
}
function laneAt(v,x,y){
 const vertical=clamp(y-v.y,v.h*.26,v.h*v.targetY);
 const depth=v.camHeight/(Math.sin(v.pitch)+(vertical-v.h*.5)/v.focal*Math.cos(v.pitch));
 return laneOf((x-v.x-v.w*.5)*depth/v.focal)
}
function splitStart(){
 if(!splitReady()||S.state!=='play')return;
 order={ids:new Set(),points:[],loss:S.lossVersion};drag=null;
 drawModes();sfx('ui');toast('CIRCLE TROOPS, THEN TAP A LANE OR PRESS 1–5',1.8)
}
function cancelOrder(){order=null;drag=null;drawModes();hud()}
function orderPreset(half){
 if(!order||!squad())return;
 const units=squad().members;
 order.ids=new Set(units.slice(0,half?Math.ceil(units.length/2):units.length).map(u=>u.id));
 drawModes();sfx('ui')
}
function sendOrder(ids,lane){
 const group=deploy(ids,lane);
 cancelOrder();
 if(group){sfx('shift');toast('LANE '+(lane+1)+'  •  '+group.n+(group.n===1?' TROOP':' TROOPS'),.87)}
}
el('split').onclick=splitStart;
el('half').onclick=()=>orderPreset(true);
el('all').onclick=()=>orderPreset(false);
el('cancel').onclick=cancelOrder;
el('recall').onclick=()=>{
 const g=squad();if(!g)return;
 const ids=new Set(S.squads.flatMap(t=>t.members.map(u=>u.id)));
 sendOrder(ids,laneOf(g.goal))
};
function inside(p,path){
 let odd=false;
 for(let i=0,j=path.length-1;i<path.length;j=i++){
  const a=path[i],b=path[j];
  if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)odd=!odd;
 }return odd
}
function pointerStart(e){
 if(!['play','ready'].includes(S.state)||drag)return;
 const x=e.clientX,y=e.clientY,onPrompt=e.currentTarget===el('start');
 const v=onPrompt?boards[0]:under(x,y);
 if(!v)return;
 if((e.shiftKey||e.button===2)&&splitReady()&&!order)splitStart();
 if(e.button!==0&&!(order&&e.button===2))return;
 world.setPointerCapture(e.pointerId);start();
 const picked=pickSoldier(v,x,y),badge=pickBadge(v,x,y);
 const g=picked?.group||badge||squad();
 if(!g)return;
 if(!order&&(picked||badge))choose(g,picked?.unit||g.members[0]);
 drag={x,y,px:x,py:y,origin:g.x,g,id:e.pointerId,v,onPrompt,moved:false,picked,badge};
 if(order)order.points=[{x,y}]
}
world.addEventListener('contextmenu',e=>e.preventDefault());
world.addEventListener('pointerdown',pointerStart);el('start').addEventListener('pointerdown',pointerStart);
el('start').onclick=start;
addEventListener('pointermove',e=>{
 if(!drag||S.state!=='play'||e.pointerId!==drag.id)return;
 const d=drag;d.px=e.clientX;d.py=e.clientY;
 if(Math.hypot(d.px-d.x,d.py-d.y)>5)d.moved=true;
 if(order){order.points.push({x:d.px,y:d.py});return}
 if(d.moved)d.g.goal=clamp(d.origin+(d.px-d.x)*d.v.viewW/d.v.w*1.22,xOf(0),xOf(S.lanes-1))
});
function pointerDone(e){
 if(!drag||e.pointerId!==drag.id)return;
 const d=drag;drag=null;
 if(e.type==='pointercancel'||S.state!=='play'){
  if(order)order.points=[];
  else if(S.squads.includes(d.g))steer(laneOf(d.origin),d.g);
  return
 }
 const x=e.clientX,y=e.clientY,v=under(x,y);
 if(order){
  const path=order.points;order.points=[];
  if(d.moved&&path.length>3){
   const ids=new Set();
   let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
   for(const p of path){
    left=Math.min(p.x,left);right=Math.max(p.x,right);
    top=Math.min(p.y,top);bottom=Math.max(p.y,bottom)
   }
   for(const board of boards)for(const p of board.soldiers){
    if(p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom&&inside(p,path))ids.add(p.unit.id)
   }
   for(const board of boards)if(board.mass?.length)visitMass(board,left,right,top,bottom,p=>{
    if(inside(p,path))ids.add(p.unit.id)
   });
   if(ids.size){order.ids=ids;drawModes();sfx('ui');return}
  }
  if(v&&order.ids.size){
   sendOrder(order.ids,laneAt(v,x,y));return
  }
  if(d.picked){order.ids.add(d.picked.unit.id);drawModes();sfx('ui')}
  else toast('CIRCLE A GROUP OR CHOOSE HALF',1.2);
  return
 }
 if(!S.squads.includes(d.g))return;
 if(!d.moved&&d.picked&&d.g.members[S.slots[d.picked.unit.index]]===d.picked.unit){
  selectMember(d.g,d.picked.unit);sfx('ui');return
 }
 if(!d.moved&&d.badge){choose(d.g,d.g.members[0]);hud();return}
 if(d.moved)steer(laneOf(d.g.goal),d.g);
 else if(v&&!d.onPrompt)steer(laneAt(v,x,y),d.g);
}
addEventListener('pointerup',pointerDone);addEventListener('pointercancel',pointerDone);
function drawCommand(c){
 if(!order)return;
 c.save();
 if(order.ids.size){
  for(const lane of activeLanes()){
   const p=project(xOf(lane),0,7.2);
   const r=clamp(p.s*laneWidth()*.26,17,32);
   c.beginPath();c.arc(p.x,p.y,r,0,TAU);
   c.fillStyle='#061d39e8';c.fill();c.strokeStyle='#52f4ff';c.lineWidth=2.3;c.stroke();
   outline(c,String(lane+1),p.x,p.y,r*1.09,'#ffec56')
  }
 }
 if(order.points.length){
  c.beginPath();for(const p of order.points)c.lineTo(p.x,p.y);
  c.strokeStyle='#ffdc39';c.lineWidth=2.7;c.setLineDash([6,3]);c.stroke();
  c.closePath();c.fillStyle='#ffdf4033';c.fill()
 }
 c.restore()
}
function moveTo(lane){
 if(!laneOpen(GROUND,lane)){
  toast('LANE '+(lane+1)+' OPENS AT '+(lane-2)*160+' M',1.05);sfx('deny');return
 }
 start();
 if(order){
  if(order.ids.size)sendOrder(order.ids,lane);
  else toast('CIRCLE SOLDIERS OR PRESS H FOR HALF',1.1);
  return
 }
 drag=null;steer(lane);hud()
}
addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
 const key=e.key.toLowerCase();
 if(key===' '&&['ready','play'].includes(S.state))e.preventDefault();
 if(e.repeat)return;
 if(key==='escape'||key==='p'){
  if(order)cancelOrder();else if(S.state==='pause')resume();else pause();return
 }
 if(key==='m'){el('soundBtn').click();return}
 if(key==='enter'&&document.activeElement?.tagName==='BUTTON')return;
 if(S.state==='over'&&key==='enter'){el('retry').click();return}
 if(!['ready','play'].includes(S.state))return;
 if(key===' '){
  if(order)cancelOrder();else if(S.state==='play'&&splitReady())splitStart();else start();
  return
 }
 if(key==='enter'){start();return}
 if(/^[1-5]$/.test(key)){
  e.preventDefault();moveTo(Number(key)-1);return
 }
 if(key==='arrowleft'||key==='arrowright'){
  e.preventDefault();moveTo(clamp(laneOf(squad().goal)+(key==='arrowleft'?-1:1),0,S.lanes-1));return
 }
 if(order){
  if(key==='h')orderPreset(true);
  return
 }
 if(hotkeys.has(key)){
  e.preventDefault();purchase(hotkeys.get(key),e.shiftKey);return
 }
 if(key==='['||key===']')rotateSelection(key==='['?-1:1);
 if(key==='q'||key==='e'){
  const groups=S.squads.slice().sort((a,b)=>a.goal-b.goal);
  const next=groups[(groups.indexOf(squad())+(key==='q'?-1:1)+groups.length)%groups.length];
  if(next){choose(next,next.members[0]);hud()}
 }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.state==='play')pause()});
addEventListener('pagehide',save);
soundUI();drawModes();hud();
let last=performance.now(),saveClock=0;
function frame(now){
 const real=clamp((now-last)/1000,0,.1);last=now;
 const dt=order?real*.095:real;
 if(S.state==='play'||S.state==='ready'){
  if(S.state==='play'){
   const steps=Math.ceil(dt*60);for(let i=0;i<steps;i++)update(dt/steps);
   if((saveClock+=dt)>2){saveClock=0;save()}
   hud()
  }
  if(S.state==='ready')S.flash=Math.max(0,S.flash-dt);
  clock+=dt;render(clock);
 }
 requestAnimationFrame(frame)
}
addEventListener('resize',()=>render(clock));
requestAnimationFrame(frame);


// Some touch browsers suppress the click immediately after a long road drag.
// Confirm the tap on release, keeping scroll gestures on the squad list intact.
const taps=new Map();
document.addEventListener('touchstart',event=>{
 const button=event.target.closest('button');
 if(!button||button.id==='start')return;
 for(const p of event.changedTouches)taps.set(p.identifier,[button,p.clientX,p.clientY]);
},{passive:true});
document.addEventListener('touchcancel',event=>{
 for(const p of event.changedTouches)taps.delete(p.identifier)
},{passive:true});
document.addEventListener('touchend',event=>{
 for(const p of event.changedTouches){
  const tap=taps.get(p.identifier);taps.delete(p.identifier);
  if(!tap||!event.cancelable)continue;
  const [b,x,y]=tap;
  if(Math.hypot(x-p.clientX,y-p.clientY)>14||!b.isConnected)continue;
  event.preventDefault();b.click()
 }
},{passive:false});

