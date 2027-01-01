'use strict';
// A single unit of road depth travels toward the camera as the squad advances.
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b)), rand=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)], TAU=Math.PI*2;
const ROAD=14.4, GROUND=1, METRES_PER_DEPTH=1.55;
const reach=lv=>lv<=9?(lv-1)*160:1280+(lv-9)*270;
const levelAt=m=>m<1280?1+Math.floor(m/160):9+Math.floor((m-1280)/270);
const splitReady=()=>S.level>=4;
const activeLanes=()=>Array.from({length:S.lanes},(_,j)=>j);
const laneOpen=(layer,j)=>layer===GROUND&&Number.isInteger(j)&&j>=0&&j<S.lanes;
const sight=()=>68;
// Keep empty-lane tracers alive right through the far edge of the camera.
const rifleRange=()=>sight()+1;
const kits={
 rifle:{name:'Rifleman',price:0,tempo:1,damage:1,speed:32,color:0x26baff},
 gunner:{name:'Gunner',price:16,tempo:1.75,damage:.82,speed:35,color:0xffc526},
 rail:{name:'Railgunner',price:22,tempo:.72,damage:2.45,speed:55,color:0x56fff1},
 demo:{name:'Rocketeer',price:26,tempo:.66,damage:1.85,speed:29,color:0xff8653},
 guard:{name:'Guardian',price:20,tempo:.91,damage:1.15,speed:32,color:0xb991ff}
};
const kitNames=Object.keys(kits),weapons=Object.values(kits);
const weaponIndex=Object.fromEntries(kitNames.map((name,i)=>[name,i]));
const kitOf=u=>kits[u.kit]||kits.rifle;
const storageKey='overdrive.ground.v1';
const profile={best:0,coins:0,rate:1,power:1,muted:false};
let canSave=true;
let founders;

try{
 const old=JSON.parse(localStorage.getItem(storageKey));
 for(const k in profile) if(typeof old?.[k]===typeof profile[k])profile[k]=old[k];
 if(Array.isArray(old?.founders)&&old.founders.length===3)founders=old.founders;
}catch{canSave=false}
// Only the founding trio keep their training when starting another run.
founders??=Array.from({length:3},()=>({rate:profile.rate,power:profile.power}));
let practice=null;
function save(){if(practice)return;try{localStorage.setItem(storageKey,JSON.stringify({...profile,founders}));canSave=true}catch{canSave=false}}
let S,serial=0;
const squad=()=>S.squads.find(g=>g.id===S.focus)||S.squads[0];
const count=()=>S.squads.reduce((sum,g)=>sum+g.n,0);

const upgrades={
 rate:{name:'Fire rate',key:'f',price:7,limit:10},
 power:{name:'Damage',key:'d',price:9,limit:14},
 armor:{name:'Armor',key:'a',price:12,limit:6}
};
const costs=(u,k)=>Math.ceil(upgrades[k].price*1.58**(u[k]-1));
const cap=k=>upgrades[k].limit;
const maxHealth=u=>2+u.armor;
const laneWidth=()=>ROAD/S.lanes;
const xOf=l=>(l-(S.lanes-1)/2)*laneWidth();
const laneOf=x=>clamp(Math.round(x/laneWidth()+(S.lanes-1)/2),0,S.lanes-1);

const speed=()=>Math.min(14,6+S.dist*.0038);
const damage=u=>(1+(u.power-1)*.86)*kitOf(u).damage;
const rate=u=>2.08*kitOf(u).tempo*(1+.255*(u.rate-1))*u.tempo*(S.boost>0?1.82:1);
const rank=u=>u.power+u.rate-2;
const veteran=u=>rank(u)>0;
function selectedTroop(){
 if(!S.selected)return;
 const g=squad(),u=S.selectedMember;
 if(u?.id===S.selected&&g?.members[S.slots[u.index]]===u)return u;
 return S.selectedMember=g?.members.find(m=>m.id===S.selected)
}
// A firing pass only needs these fields. Stable indices keep them contiguous
// across lane changes, splits, recruitment and promotion.
const unitFields={clocks:Float64Array,slots:Uint32Array,tempos:Float64Array,
 rates:Uint8Array,powers:Uint8Array,weapons:Uint8Array,soldierIds:Float64Array,
 fired:Float64Array,recoils:Float64Array};
function unitBuffers(){
 return Object.fromEntries(Object.entries(unitFields).map(([k,Type])=>[k,new Type(64)]))
}
function reserveUnits(required){
 if(S.clocks.length>required)return;
 const capacity=Math.max(S.clocks.length*2,required+1);
 for(const key in unitFields){
  const old=S[key],next=new old.constructor(capacity);
  next.set(old);S[key]=next
 }
}
class Soldier{
 constructor(founder){
  this.index=++S.nextUnit;this.id=S.soldierIds[this.index]=++serial;this.founder=founder;
  const stats=founders[founder];
  this.rate=stats?.rate??1;this.power=stats?.power??1;this.armor=stats?.armor??1;
  this.kit=stats?.kit&&kits[stats.kit]?stats.kit:'rifle';
  this.hp=2+this.armor;this.tempo=rand(.946,1.054);
  this.cooldown=founder>=0?.035+founder*.128:rand(.025,.485);
  this.phase=rand(0,TAU);this.shots=0;this.group=null;this.transfer=null;
  this.hitEnd=0;this.guardEnd=0;this.recoilEnd=0;this.joinEnd=S.time+.35
 }
 get kit(){return kitNames[S.weapons[this.index]]}
 set kit(name){S.weapons[this.index]=weaponIndex[name]}
 get rate(){return S.rates[this.index]}
 set rate(n){S.rates[this.index]=n}
 get power(){return S.powers[this.index]}
 set power(n){S.powers[this.index]=n}
 get tempo(){return S.tempos[this.index]}
 set tempo(n){S.tempos[this.index]=n}
 get shots(){return S.fired[this.index]}
 set shots(n){S.fired[this.index]=n}
 get recoilEnd(){return S.recoils[this.index]}
 set recoilEnd(n){S.recoils[this.index]=n}
 get cooldown(){return S.clocks[this.index]}
 set cooldown(t){S.clocks[this.index]=t}
 get guardTime(){return Math.max(0,this.guardEnd-S.time)}
 set guardTime(t){this.guardEnd=S.time+t}
 get hit(){return Math.max(0,this.hitEnd-S.time)}
 set hit(t){this.hitEnd=S.time+t}
 get recoil(){return Math.max(0,this.recoilEnd-S.time)}
 set recoil(t){this.recoilEnd=S.time+t}
 get join(){return Math.max(0,this.joinEnd-S.time)}
 set join(t){this.joinEnd=S.time+t}
 get k(){return this.group.scale}
 get dx(){return offsetInRow(this.group,S.slots[this.index])*1.19*this.k}
 get x(){return this.group.x+this.dx}
 get z(){
  const g=this.group,i=S.slots[this.index];
  return ((g.rows-1-Math.floor(i/g.cols))*1.08+.43-Math.abs(offsetInRow(g,i))*.27)*g.scale
 }
}
function offsetInRow(g,i){
 const col=i%g.cols,width=Math.min(g.cols,g.members.length-i+col);
 return col-(width-1)/2
}
function soldier(founder=-1){
 if(S.nextUnit+1>=S.clocks.length)reserveUnits(S.nextUnit+1);
 return new Soldier(founder)
}
class Squad{
 constructor(units,lane){
  this.id=++serial;this.members=units;this.x=this.goal=xOf(lane);this.layer=GROUND;
  this.indices=new Uint32Array(16);this.moving=false;this.quote=null
 }
 get n(){return this.members.length}
}
function team(units,lane){
 const g=new Squad(units,lane);
 S.squads.push(g);formation(g);return g
}
function geometry(g){
 const cols=Math.max(3,Math.ceil(Math.sqrt(g.n*clamp(laneWidth()/3.6,.68,1.8))));
 const rows=Math.ceil(g.n/cols);
 g.scale=Math.min(1.065,laneWidth()/(Math.max(1.65,Math.min(g.n,cols))*1.23),3.7/(rows+.4));
 g.cols=cols;g.rows=rows;g.layoutSize=g.n;g.layoutLanes=S.lanes;
}
function formation(g,from=0){
 geometry(g);
 if(g.n>g.indices.length){
  const next=new Uint32Array(Math.max(g.n,g.indices.length*2));next.set(g.indices);g.indices=next
 }
 const slots=S.slots,indices=g.indices;
 if(!from)g.moving=false;
 for(let i=from;i<g.members.length;i++){
  const u=g.members[i];
  indices[i]=u.index;slots[u.index]=i;u.group=g;
  if(u.transfer)g.moving=true
 }
}
function choose(g,u=null){
 if(!g)return;
 S.focus=g.id;S.selected=u?.id||0;S.selectedMember=u;
}
function steer(lane,g=squad()){
 if(!g)return;
 const dest=clamp(lane,0,S.lanes-1);
 // Drop on a squad to merge. Crossing its lane while dragging is safe.
 if(splitReady()&&S.squads.some(other=>other!==g&&laneOf(other.goal)===dest)){
  deploy(new Set(g.members.map(u=>u.id)),dest,g);
 }else g.goal=xOf(dest);
}
// Quote exactly the same purchase the buttons perform. Train each unit at most
// once per click, cheapest first, so reinforcements can catch up with veterans.
function trainingPlan(k,scope='squad',selected){
 const groups=scope==='army'?S.squads:[squad()];
 const bins=Array.from({length:cap(k)},()=>[]);
 for(const g of groups){
  for(const u of scope==='one'?[selected]:g.members){
   if(u&&u[k]<cap(k))bins[u[k]].push(u);
  }
 }
 const units=[];let total=0,min=0;
 for(const bin of bins){
  if(!bin.length)continue;
  const price=costs(bin[0],k);
  if(!min)min=price;
  for(const u of bin){
   if(total+price>profile.coins)return {units,total,min};
   total+=price;units.push(u)
  }
 }
 return {units,total,min}
}
// A new plate absorbs one extra hit point without healing previous damage.
function applyLevels(u,stats){
 if(stats.armor!==undefined)u.hp+=stats.armor-u.armor;
 Object.assign(u,stats);u.join=.34;
 if(u.founder>=0)Object.assign(founders[u.founder],stats)
}
function train(k,scope='squad',selected){
 const plan=trainingPlan(k,scope,selected);
 if(!plan.units.length)return plan;
 profile.coins-=plan.total;S.loadoutVersion++;
 for(const u of plan.units)applyLevels(u,{[k]:u[k]+1});
 save();return plan
}
function roster(scope,selected){
 if(scope==='one')return selected?[selected]:[];
 return scope==='army'?S.squads.flatMap(g=>g.members):squad().members
}
// Train riflemen first. When nobody is basic, show the order as a class swap.
function equipPlan(kit,scope='squad',selected){
 const price=kits[kit].price,members=roster(scope,selected);
 const basic=members.filter(u=>u.kit==='rifle');
 const swap=!basic.length;
 const eligible=swap?members.filter(u=>u.kit!==kit):basic;
 const units=eligible.slice(0,Math.floor(profile.coins/price));
 return {units,total:price*units.length,available:eligible.length,swap}
}
function equip(kit,scope='squad',selected){
 const plan=equipPlan(kit,scope,selected);
 if(!plan.units.length)return plan;
 profile.coins-=plan.total;S.loadoutVersion++;
 for(const u of plan.units){
  u.kit=kit;u.join=.32;
  if(u.founder>=0)founders[u.founder].kit=kit
 }
 save();return plan
}
// A price preview only needs the level counts. Never build thousands of
// per-soldier transactions just to refresh a price after an enemy dies.
const upgradeSteps=[];
for(const k of Object.keys(upgrades))for(let level=1;level<cap(k);level++){
 upgradeSteps.push({k,level,cost:costs({[k]:level},k)})
}
upgradeSteps.sort((a,b)=>a.cost-b.cost);
function loadoutCounts(units){
 const bins=Object.fromEntries(Object.keys(upgrades).map(k=>[k,new Uint32Array(cap(k)+1)]));
 const classes={rifle:0,gunner:0,rail:0,demo:0,guard:0};
 const {rates,powers,weapons}=S;
 for(const u of units){
  const i=u.index;
  bins.rate[rates[i]]++;bins.power[powers[i]]++;bins.armor[u.armor]++;classes[kitNames[weapons[i]]]++
 }
 return {bins,classes}
}
function statQuote(bins,k){
 let n=0,total=0,min=0,low=1,high=cap(k);
 while(low<cap(k)&&!bins[low])low++;
 while(high>low&&!bins[high])high--;
 for(let level=low;level<cap(k);level++){
  if(!bins[level])continue;
  const price=costs({[k]:level},k);
  if(!min)min=price;
  const amount=Math.min(bins[level],Math.floor((profile.coins-total)/price));
  total+=amount*price;n+=amount;
  if(amount<bins[level])break
 }
 return {low,high,n,total,min}
}
function fullQuote(bins){
 const eligible={rate:0,power:0,armor:0},through={rate:1,power:1,armor:1};
 let total=0,ranks=0,min=0,partial=null;
 for(const {k,level,cost} of upgradeSteps){
  // If we reach this level, all lower levels of this stat were fully funded.
  eligible[k]+=bins[k][level];
  if(!eligible[k])continue;
  if(!min)min=cost;
  const amount=Math.min(eligible[k],Math.floor((profile.coins-total)/cost));
  ranks+=amount;total+=amount*cost;
  if(amount<eligible[k]){partial={k,level,amount};break}
  through[k]=level+1
 }
 return {total,ranks,min,through,partial}
}
function fullPlan(scope='squad',selected){
 const units=roster(scope,selected),changes=new Map();
 const {total,ranks,min,through,partial}=fullQuote(loadoutCounts(units).bins);
 if(ranks)for(const u of units){
  let stats;
  if(u.rate<through.rate)(stats??={}).rate=through.rate;
  if(u.power<through.power)(stats??={}).power=through.power;
  if(u.armor<through.armor)(stats??={}).armor=through.armor;
  if(partial?.amount&&u[partial.k]<=partial.level){
   (stats??={})[partial.k]=partial.level+1;partial.amount--
  }
  if(stats)changes.set(u,stats)
 }
 return {changes,total,ranks,min}
}
function fullUpgrade(scope='squad',selected){
 const plan=fullPlan(scope,selected);
 if(!plan.ranks)return plan;
 profile.coins-=plan.total;S.loadoutVersion++;
 for(const [u,stats] of plan.changes)applyLevels(u,stats);
 save();return plan
}
// Transfer soldier objects, including their health and current fire clocks.
function deploy(ids,lane,moving=null){
 if(!splitReady()||!laneOpen(GROUND,lane))return null;
 const dest=S.squads.find(g=>g!==moving&&laneOf(g.goal)===lane);
 const units=[];
 for(const g of S.squads){
  if(g===dest)continue;
  const kept=[];
  for(const u of g.members){
   if(ids.has(u.id)){
    u.transfer={x:u.x,z:u.z,time:0};
    u.join=.39;units.push(u)
   }else kept.push(u)
  }
  g.members=kept;formation(g);
 }
 if(!units.length){if(dest)choose(dest);return dest}
 S.squads=S.squads.filter(g=>g.n);
 const target=dest||team([],lane);
 for(const u of units)target.members.push(u);
 formation(target);
 const selected=selectedTroop()||units.find(u=>u.id===S.selected);
 choose(target,selected&&target.members.includes(selected)?selected:null);
 return target
}
function initGame(){
 S={state:'ready',dist:0,time:0,travel:0,lanes:3,level:1,boost:0,earned:0,kills:0,bestBefore:profile.best,blasts:[],
  squads:[],objects:[],rounds:new Rounds(),get bullets(){return this.rounds.snapshot()},hostiles:[],sparks:[],floats:[],shake:0,hurt:0,flash:0,selected:0,nextUnit:0,
  loadoutVersion:0,lossVersion:0,focus:0,spawned:52,waveIndex:0,lastGateLane:-1,nextTitan:77,tut:0};
 Object.assign(S,unitBuffers());
 choose(team([soldier(0),soldier(1),soldier(2)],1));
 spawn('gate',0,12,1,7);spawn('gate',2,12,1,-1);
 spawn('bot',1,6.85,1,2).fire=.06;
 spawn('bot',1,9.43,1,2,-.25);spawn('bot',1,9.86,1,2,.25);
 spawn('tire',1,15.9,1,5);
 spawn('bot',0,19,1,3,-.17);spawn('bot',0,20.45,1,3,.2,'burst').fire=1.1;
 spawn('heavy',2,20.4,1,16);spawn('bot',1,25,1,3,.1,'rifle').fire=.96;
 spawn('gate',1,35,1,5);spawn('gate',0,35,1,3);spawn('bot',2,31,1,4,0,'spread');
 spawn('heavy',1,40,1,21);spawn('bot',0,40,1,5,0,'saboteur');spawn('bot',2,38,1,6,0,'sniper').fire=1.36;
 spawn('bot',2,47,1,8,0,'bulwark');spawn('bot',1,52,1,6,0,'reaper')
}
function spawn(type,lane,z,layer,value,offset=0,role='rifle'){
 if(!laneOpen(layer,lane))throw Error('Closed deployment lane');
 const e={id:++serial,type,lane,z,layer,hp:value,max:value,offset,hit:0,dead:false,
  ticks:type==='gate'?Math.round(value*10):0,fire:rand(.04,.31),aim:null,charge:0,
  role,sabotage:role==='saboteur',burst:0,
  shield:role==='bulwark'?Math.ceil(value*1.6):0,broken:0};
 S.objects.push(e);return e;
}
// Price the gate once, for the point on the road where it will be crossed.
// A depleted squad gets a recoverable target. Large squads still have to shoot.
function gateStart(z){
 const metres=S.dist+z*METRES_PER_DEPTH;
 if(metres<160)return 4;
 if(metres<320)return 2;
 const largest=Math.max(...S.squads.map(g=>g.n));
 const base=1+Math.floor((metres-320)/120);
 const debt=Math.min(base,Math.max(1,Math.floor(largest*.24)));
 const extra=Math.floor(Math.max(0,largest-60)*Math.min(.26,(metres-320)/3500));
 return -debt-extra;
}
function titanReward(e){
 return Math.max(250,Math.round(e.max*.30/25)*25);
}
function titans(){
 const lane=laneOf(squad().goal),z=sight()-2;
 // Keep the approach clear for the next gate, including rows just beyond view.
 const free=activeLanes().filter(j=>!S.objects.some(e=>!e.dead&&e.type==='gate'&&e.lane===j&&e.z>=z-6));
 const danger=[];
 while(free.length&&danger.length<(S.lanes===5?2:1)){
  const j=free.includes(lane)?lane:pick(free);
  free.splice(free.indexOf(j),1);danger.push(j);
 }
 for(const j of danger){
  S.objects=S.objects.filter(e=>e.type==='gate'||e.lane!==j||Math.abs(z-e.z)>=5);
  const defenders=S.squads.find(g=>laneOf(g.goal)===j)?.n||0;
  const titan=spawn('heavy',j,z,GROUND,Math.floor(550*(1+S.dist/330)**1.4+defenders*6));
  titan.titan=true;
 }
 S.nextTitan=S.dist+Math.max(64,112-S.level*5)+rand(-6,8);
}
function makeWave(z){
 const layer=GROUND,ids=activeLanes(),width=ids.length;
 const take=()=>ids.splice(Math.floor(Math.random()*ids.length),1)[0];
 const mid=ids[Math.floor((width-Math.random())/2)];
 const size=count(),scale=1+S.dist/370,wave=Math.random();
 const hp=Math.ceil(rand(2.6,4.2)*scale+Math.sqrt(size)*.72);
 // Every other wave carries recruits, independent of army size. Prefer
 // new lanes with no Titan in front, reserving another choice for split squads.
 const index=S.waveIndex++;
 if(index%2===0){
  const gates=width===5&&index%4===2?2:1;
  for(let i=0;i<gates;i++){
   const clear=ids.filter(j=>!S.objects.some(e=>!e.dead&&e.titan&&e.lane===j&&e.z<z));
   const candidates=clear.length?clear:ids;
   const lane=pick(candidates.length>1?candidates.filter(j=>j!==S.lastGateLane):candidates);
   ids.splice(ids.indexOf(lane),1);
   S.lastGateLane=lane;
   spawn('gate',lane,z,layer,gateStart(z));
   if(Math.random()<.27)spawn('bot',lane,z+6.6,layer,hp,0,'saboteur');
  }
 }else if(wave<.32){
  ids.splice(ids.indexOf(mid),1);spawn('tire',mid,z,layer,Math.ceil(5*scale**1.19));
 }else if(wave<.72){
  spawn('heavy',take(),z,layer,Math.ceil(rand(19,28)*scale**1.22+size*.7));
 }
 const groups=Math.min(ids.length,1+Math.floor(Math.random()*(width===5?2.45:1.55)));
 for(let i=0;i<groups;i++){
  const lane=take(),num=Math.random()<.42?2:1;
  for(let j=0;j<num;j++){
   const roles=['rifle','burst','spread','sniper','saboteur','bulwark','reaper'];
   if(S.dist>38)roles.push('mortar');
   if(size>45)roles.push('mortar','bulwark');
   const role=j?'rifle':pick(roles);
   const armor=role==='bulwark'||role==='mortar'?1.5:role==='reaper'?1.25:1;
   spawn('bot',lane,z+j*2.35,layer,Math.ceil(hp*armor),j?.17:0,role);
  }
 }
}

function fx(layer,x,y,z,color,n,force=1){
 for(let i=0;i<n&&S.sparks.length<295;i++){
  const life=rand(.16,.51);
  S.sparks.push({layer,x,y,z,dx:rand(-4.3,4.3)*force,dy:rand(1,7)*force,dz:rand(-3,3)*force,
   color:Array.isArray(color)?pick(color):color,size:rand(.045,.15)*force,life,total:life});
 }
}
function label(layer,msg,x,z,color='#fff',y=1.6){
 S.floats.push({layer,msg,x,z,color,y,life:1});
}
function deposit(n){profile.coins+=n;S.earned+=n}
function increase(g,n){
 const from=g.n;
 reserveUnits(S.nextUnit+n);
 for(let i=0;i<n;i++)g.members.push(soldier());
 formation(g,from);return n
}
// Regular kills finance the whole army, even when it is split. Beyond
// 400, each additional recruit still raises the payout at a gentler rate.
const bounties={
 rifle:[20,1.5],burst:[25,1.75],spread:[25,1.75],sniper:[25,1.75],
 saboteur:[35,1.9],reaper:[45,2.1],bulwark:[45,2.1],mortar:[45,2.1],
 heavy:[70,2.5],tire:[100,2.75]
};
function coinReward(e){
 if(e.titan)return titanReward(e);
 const [base,perTroop]=bounties[e.type==='bot'?e.role:e.type]||bounties.rifle;
 const n=count(),size=n<=400?n:400+(n-400)*.35;
 return 5*Math.round((base+perTroop*size+S.level)/5);
}
function die(e){
 e.dead=true;
 const l=e.layer,x=xOf(e.lane)+e.offset*laneWidth(), big=e.type==='heavy',tire=e.type==='tire';
 if(tire){
  const reward=pick(['burst','burst','crew','money']);
  let msg;
  if(reward==='burst'){S.boost=Math.min(S.boost+7,16);msg='RAPID FIRE!'}
  if(reward==='money'){const cash=coinReward(e);deposit(cash);msg='+'+cash.toLocaleString('en-US')+' COINS'}
  if(reward==='crew'){
   const g=S.squads.find(g=>g.layer===l&&laneOf(g.x)===e.lane)||squad(),gain=increase(g,3);
   msg='+'+gain+' TROOPS';
  }
  label(l,msg,x,e.z,'#ffec57',2.4);sfx(reward==='money'?'cash':reward==='crew'?'recruit':'boost','',x)
 }else{
  const prize=coinReward(e);
  deposit(prize);S.kills++;sfx(e.titan?'bounty':'coin','',x);
  label(l,'+'+prize.toLocaleString('en-US'),x,e.z,'#ffda42',big?2.45:1.55);
 }
 S.blasts.push({layer:l,x,y:.87,z:e.z,life:.42,k:big?1.64:tire?1.37:1});
 fx(l,x,.79,e.z,['#ffdf31','#ff6016','#ffb43c','#38324c','#fa3430'],big?38:19,big?1.4:1);
 S.shake=Math.max(S.shake,big?.18:.057);sfx(big||tire?'boom':'kill','',x)
}
function lose(g,n,unit=null,fallen=null){
 const taken=Math.min(g.n,n);
 if(!taken)return;
 S.lossVersion++;
 const x=unit?.x??g.x,z=unit?.z??0;
 if(fallen){
  g.members=g.members.filter(u=>!fallen.has(u));formation(g)
 }else if(unit){
  const slots=S.slots,i=slots[unit.index],q=g.quote;
  if(q&&q.members===g.members&&q.size===g.n&&q.loss===S.lossVersion-1&&q.version===S.loadoutVersion){
   q.bins.rate[unit.rate]--;q.bins.power[unit.power]--;q.bins.armor[unit.armor]--;
   q.classes[unit.kit]--;q.size--;q.loss++
  }
  g.members.splice(i,1);g.indices.copyWithin(i,i+1,g.n+1);
  for(let j=i;j<g.members.length;j++)slots[g.indices[j]]=j
 }else g.members.splice(-taken);
 label(g.layer,'−'+taken,x,z,'#ff5763',1.8);S.hurt=.48;S.shake=.22;
 fx(g.layer,x,.9,z,['#00dfff','#1753dc','#fff'],20);sfx('hurt');
 if(!g.n){
  S.squads=S.squads.filter(h=>h.n>0);
  if(!S.squads.length){S.state='over';save();gameOver();return}
  if(S.focus===g.id)choose(S.squads[0]);
  toast('SQUAD LOST  •  '+count()+' REMAIN')
 }else geometry(g);
 if(!selectedTroop())S.selected=0;
}
function collect(e,g){
 e.dead=true;
 if(e.type==='gate'){
  const recruits=Math.trunc(e.ticks/10);
  if(recruits>0){
   const gain=increase(g,recruits);
   label(g.layer,'+'+gain+' TROOPS',g.x,0,'#72ff7c',2.3);
   fx(g.layer,g.x,1,0,['#86ff34','#18ffc4','#edff68'],24,1.45);sfx('recruit','',g.x);S.flash=.37;
  }else if(recruits<0)lose(g,-recruits);
  else label(g.layer,'NEUTRAL',g.x,0,'#fff')
 }else{
  const casualties=e.titan?Math.ceil(g.n*Math.min(1,1.8*e.hp/e.max)):e.type==='bot'?(e.shield>0?4:e.role==='mortar'?3:1):e.type==='tire'?2:Math.ceil(e.hp/(3+S.level*.55));
  lose(g,casualties);
 }
}
// Rounds fired in one tick and lane share a clock, never a hit or damage value.
// Each slot holds one soldier's shot. Blocks are recycled in firing order.
const blockSize=1024;
class ShotBlock{
 constructor(){
  // Keep the 64-bit owner and exact depth for every bullet. All the launch
  // geometry shared by the firing squad only needs to be stored once.
  const buf=new ArrayBuffer(29*blockSize);
  let offset=0;
  function field(Type){
   const view=new Type(buf,offset,blockSize);
   offset+=view.byteLength;return view
  }
  this.owner=field(Float64Array);this.depth=field(Float64Array);
  this.column=field(Float32Array);this.live=field(Uint16Array);this.visible=field(Uint16Array);
  this.speed=field(Uint8Array);this.rank=field(Uint8Array);
  this.kit=field(Uint8Array);this.level=field(Uint8Array);this.dead=field(Uint8Array);
  this.pierceA=null;this.pierceB=null
 }
 start(g,lane,nearest){
  this.lane=lane;this.age=0;this.drop=1;this.n=0;this.shown=0;
  this.zMin=Infinity;this.zMax=0;this.slow=Infinity;this.fast=0;
  this.firstID=serial+1;this.scale=g.scale;this.origin=g.x;
  const aimed=nearest&&nearest.type!=='gate';
  this.aim=aimed?.18:.68;
  this.tx=aimed?xOf(lane)+nearest.offset*laneWidth():xOf(lane);
  this.tz=nearest?.z??28;this.scroll=speed();this.centered=false;
  this.pierced=false
 }
 // Reconstruct lateral aim only on contact or when drawing a visible tracer.
 launchX(i){return this.origin+this.column[i]*1.19*this.scale+.42*this.scale}
 target(i){return this.tx+(this.launchX(i)-this.origin)*this.aim}
 vx(i){
  const velocity=this.speed[i];
  const depth=Math.max(1.05,(this.tz-this.depth[i])*velocity/(velocity+this.scroll));
  return clamp((this.target(i)-this.launchX(i))/depth,-.74,.74)
 }
 atX(i){
  if(this.centered)return xOf(this.lane);
  const dx=this.vx(i),x=this.launchX(i)+this.age*this.speed[i]*dx;
  return dx>0?Math.min(x,this.target(i)):dx<0?Math.max(x,this.target(i)):x
 }
 atZ(i){return this.depth[i]+this.age*this.speed[i]}
 atY(i){return .99+(1.015*this.scale-.99)*this.drop}
 damage(i){return (1+(this.level[i]-1)*.86)*weapons[this.kit[i]].damage}
 advance(dt,dz,targets){
  const age=this.age,first=age===0,limit=rifleRange();
  this.age+=dt;this.drop*=1-6*dt;
  const near=first?0:this.zMin+age*this.slow-dz-.26;
  const far=this.zMax+this.age*this.fast;
  if(near>sight()&&this.zMin+this.age*this.slow>=limit){this.n=0;return}
  // Skip empty stretches of road. Only skip when no trajectory in this
  // block can intersect anything, including a target moving toward us.
  let start=0;
  while(start<targets.length&&(targets[start].dead||targets[start].z<near))start++;
  if(far<limit&&(start===targets.length||targets[start].z>far+.25||targets[start].z>sight()))return;
  const sparks=S.sparks,now=S.time;
  let keep=0;
  shots:for(let j=0;j<this.n;j++){
   const i=this.live[j],v=this.speed[i],z=this.depth[i]+this.age*v;
   const low=first?0:this.depth[i]+age*v-dz-.26;
   for(let p=start;p<targets.length;p++){
    const e=targets[p];
    if(e.z>z+.25||e.z>sight())break;
    if(e.dead||e.z<=0||e.z<low)continue;
    if(this.pierced&&(this.pierceA[i]===e.id||this.pierceB[i]===e.id))continue;
    // Once this tick's chime and sparks are accounted for, a gate only needs
    // its integer counter advanced. Each colliding bullet still adds one tenth.
    if(e.type==='gate'&&e.tickTime===now&&sparks.length>=295){
     e.hp=(++e.ticks)/10;e.hit=.11;e.last=1;
     if(e.ticks===10)sfx('positive','',xOf(e.lane));
     this.dead[i]=1;continue shots
    }
    const kit=kitNames[this.kit[i]];
    const stop=kit!=='rail'||e.shield>0||e.type==='gate'||e.type==='tire'||(this.pierced&&this.pierceB[i]!==0);
    impact(kit,this.damage(i),sparks.length<295?this.atX(i):0,e);
    if(stop){this.dead[i]=1;continue shots}
    if(!this.pierced){
     this.pierceA??=new Float64Array(blockSize);this.pierceB??=new Float64Array(blockSize);
     this.pierceA.fill(0);this.pierceB.fill(0);this.pierced=true
    }
    if(this.pierceA[i])this.pierceB[i]=e.id;else this.pierceA[i]=e.id
   }
   if(z<limit)this.live[keep++]=i;else this.dead[i]=1
  }
  this.n=keep
 }
}
class Rounds{
 constructor(){this.blocks=[];this.free=[];this.length=0}
 advance(dt,dz){
  let keep=0,n=0;
  for(let j=0;j<this.blocks.length;j++){
   const b=this.blocks[j];
   b.advance(dt,dz,S.byLane[b.lane]);
   if(b.n){this.blocks[keep++]=b;n+=b.n}
   else this.free.push(b)
  }
  this.blocks.length=keep;this.length=n;
  // Release peak capacity gradually after a large squad is lost.
  if(this.free.length>Math.max(32,keep>>1))this.free.length-=Math.ceil(this.free.length/16)
 }
 recenter(){
  for(const b of this.blocks)b.centered=true
 }
 // A full list for inspecting individual rounds outside the frame loop.
 snapshot(){
  const out=[];
  for(const b of this.blocks)for(let j=0;j<b.n;j++){
   const i=b.live[j],kit=kitNames[b.kit[i]];
   out.push({id:b.firstID+i,owner:b.owner[i],lane:b.lane,layer:GROUND,x:b.atX(i),z:b.atZ(i),y:b.atY(i),
    vx:b.vx(i),target:b.centered?xOf(b.lane):b.target(i),damage:b.damage(i),rank:b.rank[i],k:b.scale,first:!b.age,
    kit,velocity:b.speed[i],pierced:kit==='rail'?new Set(b.pierced?[b.pierceA[i],b.pierceB[i]].filter(Boolean):[]):null})
  }
  return out
 }
}
function fireSquad(g,lane,nearest,dt){
 const {clocks,tempos,weapons:types,rates,powers,recoils,fired,soldierIds,rounds}=S;
 const {indices,cols,rows,scale,members}=g;
 const n=members.length,boost=S.boost>0?1.82:1,recoil=S.time+.129;
 // Visibility only. Keep the stream full at short ranges and leave space
 // for incoming rounds when several squads are firing side by side.
 const range=rifleRange(),moving=g.moving;
 const trails=(480+Math.min(160,Math.sqrt(n)*4))/Math.sqrt(S.squads.length);
 let b=null,amount=0,transit=false,firing=0;
 for(let i=0;i<n;i++){
  if(moving&&members[i].transfer){
   members[i].transfer.time+=dt;
   if(members[i].transfer.time<.43){transit=true;continue}
   members[i].transfer=null
  }
  const index=indices[i],remaining=clocks[index]-dt;
  if(remaining>0){clocks[index]=remaining;continue}
  const weapon=types[index],spec=weapons[weapon],level=rates[index];
  const cadence=2.08*spec.tempo*(1+.255*(level-1))*tempos[index]*boost;
  clocks[index]=remaining+rand(.974,1.026)/cadence;
  recoils[index]=recoil;fired[index]++;
  firing|=1<<weapon;
  if(!b||b.n===blockSize){
   b=rounds.free.pop()||new ShotBlock();
   b.start(g,lane,nearest);rounds.blocks.push(b)
  }
  // Ship a compact launch record, in formation order. The clock, ID,
  // weapon, rank and hit tests all remain individual to this shot.
  const j=b.n++,id=++serial,velocity=spec.speed;
  const row=Math.floor(i/cols),base=row*cols;
  const col=i-base-(Math.min(cols,n-base)-1)*.5;
  const z=((rows-1-row)*1.08+.43-Math.abs(col)*.27)*scale+1.12*scale;
  b.live[j]=j;b.owner[j]=soldierIds[index];
  b.depth[j]=z;b.column[j]=col;
  b.level[j]=powers[index];b.rank[j]=powers[index]+level-2;
  b.speed[j]=velocity;b.kit[j]=weapon;b.dead[j]=0;
  b.zMin=Math.min(b.zMin,z);b.zMax=Math.max(b.zMax,z);
  b.slow=Math.min(b.slow,velocity);b.fast=Math.max(b.fast,velocity);
  const fraction=(Math.imul(id,0x9e3779b1)>>>0)/4294967296;
  if(fraction*n*cadence*range<trails*velocity)b.visible[b.shown++]=j;
  amount++
 }
 g.moving=transit;rounds.length+=amount;
 // A bit per active class keeps sound work independent of troop count.
 S.firing|=firing
}
function gateHit(e,amount,x){
 // Store tenths as integers so every projectile always changes the exact balance.
 e.ticks+=amount;e.hp=e.ticks/10;e.hit=.11;e.last=amount;
 if(S.sparks.length<295)fx(e.layer,x,1,e.z,amount<0?['#ff2b81','#ff8bdf']:['#fff','#eaff63'],3,.62);
 if(amount<0)sfx('corrupt','',x);
 else if(e.tickTime!==S.time){e.tickTime=S.time;sfx('tick','',x)}
 if(amount>0&&e.ticks===10)sfx('positive','',xOf(e.lane))
}
function strike(e,amount,x){
 if(e.shield>0){
  const blocked=Math.min(amount,e.shield);
  e.shield-=blocked;amount-=blocked;
  e.hit=.11;
  if(e.shield<.001){
   e.shield=0;e.broken=.28;
   fx(e.layer,x,1,e.z,[0x57f9ff,0xdfffff],16);sfx('break')
  }else if(e.impactTime!==S.time){e.impactTime=S.time;sfx('shield','',x)}
  if(amount<=.001)return
 }
 e.hit=.12;e.hp-=amount;
 if(e.hp<=.001)die(e);
 else if(e.impactTime!==S.time){e.impactTime=S.time;sfx(e.type==='tire'?'rubber':'impact','',x)}
 if(S.sparks.length<295)fx(e.layer,x,1,e.z,['#fff','#ffef75','#ff9400'],4,.69)
}
function hit(b,e){impact(b.kit,b.damage,b.x,e)}
function impact(kit,power,at,e){
 if(e.type==='gate'){gateHit(e,1,at);return}
 strike(e,power,at);
 if(kit==='demo'){
  // Overlapping rocket flashes can share an animation. Damage is always per rocket.
  if(!e.dead&&(!e.nextFlare||S.time>=e.nextFlare)){
   e.nextFlare=S.time+.13;sfx('blast','',at);
   S.blasts.push({layer:e.layer,x:xOf(e.lane)+e.offset*laneWidth(),y:1,z:e.z,life:.42,k:1.23})
  }
  for(const o of S.objects){
   if(o===e||o.layer!==e.layer||o.dead||o.z>sight()||o.type==='gate')continue;
   if(Math.abs(o.lane-e.lane)<=1&&Math.abs(o.z-e.z)<4.4)strike(o,power*.6,xOf(o.lane))
  }
 }
}
function aimEnemy(e){
 const x=xOf(e.lane)+e.offset*laneWidth();
 if(e.sabotage){
  const gates=S.objects.filter(o=>!o.dead&&o.type==='gate'&&o.layer===e.layer&&o.z>.75&&o.z<e.z-1&&e.z-o.z<23&&o.ticks>-50);
  gates.sort((a,b)=>Math.abs(a.lane-e.lane)-Math.abs(b.lane-e.lane)||b.hp-a.hp);
  const gate=gates[0];
  if(gate)return {gate,x:xOf(gate.lane),z:gate.z};
 }
 // Pick a real member, then lock the trajectory. Lateral movement can evade a shot.
 const teams=S.squads.filter(g=>g.layer===e.layer&&Math.abs(g.x-x)<Math.max(laneWidth()*1.18,e.z*(e.role==='sniper'?1.5:.92)))
   .sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
 if(!teams.length)return null;
 const target=pick(teams[0].members);
 if(e.role==='mortar')return {x:teams[0].x,z:clamp(target.z,.55,2.1),unit:target.id};
 const drift=e.role==='sniper'?0:rand(-1,1)*(Math.min(1.6,e.z*.046)+.17+Math.abs(x-target.x)*.046);
 return {x:target.x+drift,z:target.z,unit:target.id};
}
// First contact, telegraph, and recovery are separate for each weapon.
const attacks={
 rifle:    {range:45,wind:.18,delay:.55,speed:14},
 heavy:    {range:47,wind:.29,delay:.68,speed:13,damage:2},
 titan:    {range:54,wind:.30,delay:.54,speed:16,damage:2},
 burst:    {range:43,wind:.17,delay:.81,speed:16,rounds:3},
 spread:   {range:37,wind:.23,delay:.76,speed:13},
 sniper:   {range:55,wind:.61,delay:.92,speed:31,damage:2},
 saboteur: {range:48,wind:.14,delay:.49,speed:15},
 reaper:   {range:48,wind:.26,delay:.75,speed:19,rounds:6},
 bulwark:  {range:46,wind:.23,delay:.68,speed:16,damage:2},
 mortar:   {range:54,wind:.5,delay:1.55,speed:18,damage:3}
};
const enemyGun=e=>e.titan?'titan':e.type==='heavy'?'heavy':e.sabotage?'saboteur':e.role;
function enemyFire(e,dt){
 if(e.dead||e.z<2.1||(e.type!=='heavy'&&e.type!=='bot'))return;
 const gun=enemyGun(e);
 const weapon=attacks[gun];
 // The first gate buys time to recruit. Once past it, crews open fire
 // across the approach instead of waiting at the foot of the screen.
 const reach=Math.min(weapon.range,25+S.dist*.172);
 if(e.z>reach||e.broken>0)return;
 if(!e.aim){
  e.fire-=dt;
  if(e.fire>0)return;
  e.aim=aimEnemy(e);
  if(!e.aim){e.fire=.13;return}
  e.charge=e.aim.gate?.16:weapon.wind;
  if(gun==='sniper')sfx('lock','',xOf(e.lane));
  if(weapon.rounds)e.burst=weapon.rounds;
  return
 }
 const a=e.aim;
 if(a.gate?.dead){e.aim=null;e.fire=.08;return}
 if((e.charge-=dt)>0)return;
 const x=xOf(e.lane)+e.offset*laneWidth(),z=e.z-.37;
 let vz=speed()+(a.gate?22:weapon.speed);
 const end=a.gate?a.gate.z:Math.min(z-.3,Math.max(.05,a.z));
 const flight=gun==='mortar'?1.04:Math.max(.06,(z-end)/(vz-(a.gate?speed():0)));
 if(gun==='mortar')vz=(z-end)/flight;
 const offsets=gun==='spread'?[-.56,0,.56]:gun==='titan'?[-.33,0,.33]:[0];
 for(const offset of offsets){
  const sweep=gun==='reaper'?(3.5-e.burst)*.155:0;
  const tx=a.x+(offset+sweep)*laneWidth()+(gun==='burst'?rand(-.48,.48):0);
  S.hostiles.push({id:++serial,owner:e.id,layer:e.layer,x,z,vx:(tx-x)/flight,vz,tx,tz:end,
   gun,level:S.level,gate:a.gate,damage:weapon.damage||1,life:0,flight});
 }
 sfx(a.gate?'jam':gun==='sniper'?'snipe':gun==='mortar'?'shell':gun==='titan'?'cannon':'enemy',gun,x);
 if(weapon.rounds&&--e.burst>0){e.charge=gun==='reaper'?.084:.11;return}
 e.aim=null;e.fire=a.gate?.27:weapon.delay*rand(.88,1.1)*Math.max(.74,1-S.dist/6500);
}
function wound(u,damage){
 if(u.hit>0)return false;
 if(u.kit==='guard'&&u.guardTime<=0){
  u.guardTime=3.5;u.hit=.14;sfx('block','',u.x);return false
 }
 u.hp-=damage;u.hit=S.dist<20?.4:.17;S.hurt=Math.max(.17,S.hurt);
 return true
}
function detonate(b){
 const {layer,tx:x,tz:z}=b;
 const radius=laneWidth()*.375;
 S.blasts.push({layer,x,y:.65,z,life:.42,k:Math.max(1.2,radius*.98)});
 fx(layer,x,.6,z,[0xff4326,0xffdb42,0xff912e],36,1.25);
 sfx('boom');S.shake=Math.max(S.shake,.16);
 for(const g of [...S.squads]){
  if(g.layer!==layer)continue;
  const fallen=new Set(),cols=g.cols,k=g.scale,n=g.members.length;
  const left=(x-radius-g.x)/(k*1.19),right=(x+radius-g.x)/(k*1.19);
  for(let row=0;row<g.rows;row++){
   const start=row*cols,width=Math.min(cols,n-start),middle=(width-1)/2;
   const first=Math.max(0,Math.floor(middle+left));
   const last=Math.min(width-1,Math.ceil(middle+right));
   const depth=(g.rows-1-row)*1.08+.43;
   for(let c=first;c<=last;c++){
    const dx=g.x+(c-middle)*1.19*k-x,dz=(depth-Math.abs(c-middle)*.27)*k-z;
    if((dx/radius)**2+(dz/2.45)**2>1)continue;
    const u=g.members[start+c];
    if(!u.transfer&&wound(u,b.damage)&&u.hp<=0)fallen.add(u)
   }
  }
  if(fallen.size)lose(g,fallen.size,null,fallen);
 }
}
function advanceHostile(b,dt){
 const before=b.z;
 b.life+=dt;b.z-=dt*b.vz;b.x+=dt*b.vx;
 if(b.gun==='mortar'){
  if(b.life+1e-6<b.flight)return true;
  detonate(b);return false
 }
 if(b.gate){
  if(b.gate.dead)return false;
  if(b.z<=b.gate.z+.1){gateHit(b.gate,-5,b.x);return false}
  return true;
 }
 for(const g of S.squads){
  if(g.layer!==b.layer||Math.abs(b.x-g.x)>laneWidth()*.7)continue;
  // Cull rows outside the swept segment. Include the stagger at both edges.
  const k=g.scale,cols=g.cols,front=(g.rows-1)*1.08+.43;
  const start=Math.max(0,Math.floor((front-.27*(cols-1)/2-.27-before/k)/1.08));
  const end=Math.min(g.n,cols*(1+Math.ceil((front+.27-b.z/k)/1.08)));
  // Sweep only columns the shot can cross. A partial back row is centered
  // separately, and the original front-to-back hit order is preserved.
  const margin=k*.47+.10,x0=b.x-b.vx*dt;
  const left=(Math.min(b.x,x0)-margin-g.x)/(k*1.19);
  const right=(Math.max(b.x,x0)+margin-g.x)/(k*1.19);
  for(let base=start*cols;base<end;base+=cols){
   const width=Math.min(cols,end-base),middle=(width-1)/2;
   const first=Math.max(0,Math.floor(middle+left));
   const last=Math.min(width-1,Math.ceil(middle+right));
   const depth=(g.rows-1-base/cols)*1.08+.43;
   for(let c=first;c<=last;c++){
    const z=(depth-Math.abs(c-middle)*.27)*k;
    if(b.z>z+k*.27||before<z-k*.27)continue;
    const hitX=b.x-b.vx*clamp((z-b.z)/b.vz,0,dt);
    const x=g.x+(c-middle)*1.19*k;
    if(Math.abs(hitX-x)>margin)continue;
    const u=g.members[base+c];
    if(u.transfer)continue;
    if(!wound(u,b.damage)){
     if(u.guardTime>3.32)fx(g.layer,x,k,z,[0xb587ff,0x68eeff],8);
     return false
    }
    fx(g.layer,x,k,z,['#ff3253','#ffe4c2'],7,.72);
    if(u.hp<=0)lose(g,1,u);else sfx('wound');
    return false
   }
  }
 }
 if(b.z>-.98)return true;
 // Play the fly-by only for a round that cleared the last row without hitting.
 if(S.squads.some(g=>g.layer===b.layer&&Math.abs(g.x-b.x)<laneWidth()*.82))sfx('miss',b.gun,b.x);
 return false;
}

function changeLevel(){
 const old=S.lanes,prev=S.level;
 S.level=levelAt(S.dist);S.lanes=Math.min(5,S.level+2);
 if(old!==S.lanes){
  for(const g of S.squads){
   const lane=clamp(Math.round(g.goal/(ROAD/old)+(old-1)/2),0,old-1);
   g.goal=xOf(lane)
  }
  S.rounds.recenter();
  if(S.level===prev+1)for(let lane=old;lane<S.lanes;lane++){
   spawn('gate',lane,21,GROUND,gateStart(21));
   spawn('bot',lane,41,GROUND,Math.ceil(3+S.dist/190),0,'burst')
  }
 }
 const message=['','','4 LANES','5 LANES','SPLIT UNLOCKED  •  SEND TROOPS TO ANY LANE'][S.level]||'ENEMIES GET STRONGER';
 toast('LEVEL '+S.level+'  •  '+message,2.7);sfx('level');save();drawModes();
}
function update(dt){
 if(S.state!=='play')return;
 const dz=dt*speed();
 S.time+=dt;S.travel+=dz;S.dist+=dz*METRES_PER_DEPTH;
 for(const b of S.blasts){b.z-=dz*.6;b.life-=dt}
 S.blasts=S.blasts.filter(b=>b.life>0);
 S.boost=Math.max(0,S.boost-dt);S.shake*=Math.exp(-dt*12);
 S.hurt=Math.max(0,S.hurt-dt);S.flash=Math.max(0,S.flash-dt);
 if(!practice)profile.best=Math.max(profile.best,Math.floor(S.dist));
 if(S.dist>=reach(S.level+1))changeLevel();
 if(S.dist>=S.nextTitan)titans();
 if(S.tut===0&&S.dist>22){S.tut++;toast('GATES  •  YOUR SHOTS +0.1   /   PURPLE −0.5',2.4)}
 else if(S.tut===1&&S.dist>60){S.tut++;toast('F  FIRE RATE    /    D  DAMAGE    /    A  ARMOR',2.2)}
 else if(S.tut===2&&S.dist>108){S.tut++;toast('TITAN AHEAD  •  CHANGE LANES!',2.6)}
 else if(S.tut===3&&S.dist>132){S.tut++;toast('BREAK TIRES FOR POWER-UPS',2.5)}
 S.spawned-=dz;
 while(S.spawned<sight()+3){
  S.spawned+=rand(10.2,14.4);
  makeWave(S.spawned)
 }
 S.byLane=Array.from({length:S.lanes},()=>[]);
 for(const e of S.objects){
  e.z-=dz;e.hit=Math.max(0,e.hit-dt);e.broken=Math.max(0,e.broken-dt);S.byLane[e.lane].push(e);
  if(e.titan&&e.z<27&&!e.warned){e.warned=true;sfx('danger')}
 }
 for(const lane of S.byLane)lane.sort((a,b)=>a.z-b.z);
 S.firing=0;
 for(const g of S.squads){
  g.x+=(g.goal-g.x)*(1-Math.exp(-dt*17));
  if(g.layoutSize!==g.n||g.layoutLanes!==S.lanes)formation(g);
  const lane=laneOf(g.x),nearest=S.byLane[lane].find(e=>!e.dead&&e.z>.12&&e.z<=sight());
  fireSquad(g,lane,nearest,dt)
 }
 if(S.firing)sfx('fire',S.firing);
 S.rounds.advance(dt,dz);
 for(const e of S.objects)enemyFire(e,dt);
 for(const b of S.hostiles){
  if(!advanceHostile(b,dt))b.dead=true;
  if(S.state==='over')return;
 }
 S.hostiles=S.hostiles.filter(b=>!b.dead);
 for(const e of S.objects){
  if(e.dead||e.z>.34||e.z<-.4)continue;
  const g=S.squads.find(g=>e.layer===g.layer&&laneOf(g.x)===e.lane);
  if(g){collect(e,g);if(S.state==='over')return}
  if(e.z<=0)e.dead=true;
 }
 S.objects=S.objects.filter(e=>!e.dead&&e.z>-2);
 for(const p of S.sparks){p.x+=p.dx*dt;p.y+=p.dy*dt;p.dy-=dt*16;p.z+=p.dz*dt-dz*.43;p.life-=dt}
 S.sparks=S.sparks.filter(p=>p.life>0&&p.y>-.1);
 for(const f of S.floats){f.y+=dt*1.7;f.z-=dz*.5;f.life-=dt*1.25}
 S.floats=S.floats.filter(p=>p.life>0);
}
initGame();
