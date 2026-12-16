const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),test=require('node:test'),ts=require('typescript');
const {createInstrumenter}=require('istanbul-lib-instrument'),{createCoverageMap}=require('istanbul-lib-coverage');
const lib=require('../vendor-three.min.js'),maps={},js={};
for(const f of ['movement.ts','game.ts']){
  const i=createInstrumenter({esModules:false,parserPlugins:['typescript']});
  js[f]=ts.transpileModule(i.instrumentSync(fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8'),f),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
  maps[f]=JSON.parse(JSON.stringify(i.lastFileCoverage()));
}
const total=createCoverageMap(maps);
function fixture({missing=false,dpr=2}={}){
  const noop=()=>{}, nodes=new Map(), frames=[], renders=[], timers=new Map();let timerId=0; let lastScene,lastCamera;
  const ctx=new Proxy({}, {get:(t,p)=>t[p]??(p==='getImageData'?()=>({data:[0,0,0,255]}):noop)});
  class Node extends EventTarget{
    arcs=0;clears=0;style={};dataset={};children=[];classes=new Set();value='30';
    classList={add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};
    setAttribute(k,v){this[k]=v} blur(){} appendChild(n){this.children.push(n)} getContext(){return new Proxy(ctx,{get:(t,p)=>p==='arc'?()=>this.arcs++:p==='clearRect'?()=>this.clears++:t[p]});} setPointerCapture(p){this.capture=p}
    get innerHTML(){return this.html} set innerHTML(v){this.html=v;this.children=[]}
  }
  const get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
  const document=new Node(),window=new Node();
  Object.assign(document,{getElementById:get,querySelectorAll:()=>[get('hider'),get('seeker')],createElement:()=>new Node()});
  get('hider').dataset.role='hider';get('seeker').dataset.role='seeker';
  Object.assign(window,{innerWidth:1280,innerHeight:720,devicePixelRatio:dpr});
  const renderer=class {shadowMap={};capabilities={getMaxAnisotropy:()=>1};setPixelRatio(n){renders.push(['dpr',n])}setSize(w,h){renders.push(['size',w,h])}render(s,c){lastScene=s;lastCamera=c;s.updateMatrixWorld();c.updateMatrixWorld();}};
  if(!missing)window.THREE={...lib,WebGLRenderer:renderer,Clock:class {getDelta(){return .04}}};
  let seed=19;const math=Object.create(Math);math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const context=vm.createContext({window,document,Math:math,requestAnimationFrame:fn=>frames.push(fn),setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},clearTimeout:id=>timers.delete(id)});
  vm.runInContext(js['movement.ts'],context);window.GameMovement=context.GameMovement;
  vm.runInContext(js['game.ts'],context);
  const emit=(node,type,props={})=>{const e=Object.assign(new Event(type,{cancelable:true}),props);node.dispatchEvent(e);return e;};
  return {get,document,window,renders,flushTimers:ms=>{for(const [id,t] of timers){if(t.ms===ms){timers.delete(id);t.fn();}}},scene:()=>lastScene,camera:()=>lastCamera,parts:name=>{const rows=[];lastScene.traverse(o=>{if(o.userData.owner===name)rows.push(o)});return rows},click:id=>emit(get(id),'click'),key:code=>emit(document,'keydown',{code}),emit,
    advance:n=>{for(let i=0;i<n;i++){assert.equal(frames.length,1);frames.shift()();}},
    measure(){for(const [name,v] of Object.entries(JSON.parse(JSON.stringify(context.__coverage__)))){for(const k of ['statementMap','fnMap','branchMap'])assert.deepEqual(v[k],maps[name][k]);total.addFileCoverage(v);}}
  };
}
test('whole game boots, transitions from hider prep, pauses, and runs seeker controls',()=>{
  const f=fixture(); const {get,click,key,document,window,emit,advance}=f;
  assert.deepEqual(f.renders.slice(0,2),[['dpr',1.75],['size',1280,720]]);
  click('play');assert.equal(get('hud').style.display,'block');assert.equal(get('phase-text').textContent,'PAINT & HIDE');
  key('KeyP');assert.equal(get('paint-panel').style.display,'block');key('KeyR');assert.match(get('paint-help').textContent,/Drag to orbit/);
  emit(get('scene'),'wheel',{deltaY:-1});assert.equal(get('brush').value,'34');
  emit(get('scene'),'pointerdown',{button:0,pointerId:7,clientX:640,clientY:360});assert.equal(get('scene').capture,7);
  emit(get('scene'),'pointermove',{buttons:1,clientX:640,clientY:372});emit(get('scene'),'pointerup');
  key('Escape');assert.equal(get('paint-panel').style.display,'none');
  document.hidden=true;emit(document,'visibilitychange');assert.equal(get('pause').style.display,'flex');
  const clock=get('clock').textContent;advance(40);assert.equal(get('clock').textContent,clock);
  click('resume');assert.equal(get('pause').style.display,'none');advance(460);
  assert.equal(get('phase-text').textContent,'SEEKERS ARE LOOKING');
  key('Escape');click('quit');assert.equal(get('menu').style.display,'flex');
  click('seeker');click('play');assert.equal(get('phase-text').textContent,'FIND THE HIDERS');assert.equal(get('goal-count').textContent,'0 / 5');
  key('KeyQ');assert.equal(get('toast').textContent,'NO SIGNATURES IN RANGE.');key('KeyQ');assert.equal(get('toast').textContent,'Scanner is recharging.');key('KeyE');assert.equal(get('toast').textContent,'No hider close enough to tag.');advance(1800);assert.equal(get('result-title').textContent,'THEY GOT AWAY.');click('back-menu');assert.equal(get('menu').style.display,'flex');
  window.innerWidth=640;window.innerHeight=480;emit(window,'resize');assert.deepEqual(f.renders.at(-1),['size',640,480]);
  f.measure();
});
test('missing renderer tells the player how to load the game',()=>{
 const f=fixture({missing:true});assert.match(f.get('menu').innerHTML,/3D ENGINE DID NOT LOAD/);f.measure();
});
test.after(()=>{if(process.env.COVERAGE_OUTPUT)fs.writeFileSync(process.env.COVERAGE_OUTPUT,JSON.stringify(total.toJSON()));const {lines,branches}=total.getCoverageSummary().data;console.log('Whole authored game: '+lines.covered+'/'+lines.total+' lines, '+branches.covered+'/'+branches.total+' branches.');});

test('hider brushes an actual body mesh, undoes paint, and wipes the layer',()=>{
  const f=fixture(),{get,click,key,emit,advance}=f;
  click('play');key('KeyP');advance(1);
  const body=f.parts('you')[0],canvas=body.material.map.image;
  const position=body.getWorldPosition(new lib.Vector3()).project(f.camera());
  const clientX=(position.x+1)*640,clientY=(1-position.y)*360;
  const brush=()=>{emit(get('scene'),'pointerdown',{button:0,pointerId:1,clientX,clientY});emit(get('scene'),'pointerup');};
  const before=canvas.arcs;
  const paintVersion=body.material.map.version;
  get('swatches').children[2].dispatchEvent(new Event('click'));
  brush(); assert.equal(canvas.arcs,before+1);assert.ok(body.material.map.version>paintVersion);
  const oldClears=canvas.clears;
  click('undo');assert.ok(canvas.clears>oldClears);
  brush();brush();
  const newClears=canvas.clears;click('wipe');
  assert.ok(canvas.clears>newClears);assert.equal(get('toast').textContent,'Fresh coat.');
  f.measure();
});
test('seeker scanner reveals nearby hiders and visible tags count toward a win',()=>{
  const f=fixture(),{get,click,key,advance}=f;
  click('seeker');click('play');advance(1);
  const player=f.parts('you')[0].parent;
  const targets=Array.from({length:5},(_,i)=>f.parts('hider-'+i)[0].parent);
  player.position.set(0,20,0);
  targets.forEach((t,i)=>t.position.set(i===0?2:30+i,20,0));
  f.scene().updateMatrixWorld(true);
  key('KeyQ');assert.equal(get('toast').textContent,'PULSE FOUND 1 MOVING SIGNATURE.');
  assert.ok(targets[0].children.some(o=>o.isGroup&&o.visible));
  key('KeyE');assert.equal(get('goal-count').textContent,'1 / 5');assert.equal(targets[0].visible,false);
  for(let i=1;i<5;i++){
    targets[i].position.set(2,20,0);f.scene().updateMatrixWorld(true);key('KeyE');
    assert.equal(get('goal-count').textContent,(i+1)+' / 5');
  }
  assert.equal(get('result-title').textContent,'ROOM CLEARED.');
  click('replay');advance(1);assert.equal(get('goal-count').textContent,'0 / 5');assert.equal(get('result').style.display,'none');
  f.measure();
});

test('real movement, sprint, jumping and focus loss affect the active hider',()=>{
  const f=fixture(),{get,click,key,emit,advance,document,window}=f;
  click('play');advance(1);
  const player=f.parts('you')[0].parent,initial=player.position.clone();
  key('KeyW');advance(1);const walk=player.position.distanceTo(initial);assert.ok(walk>0);
  const before=player.position.clone();key('ShiftRight');advance(1);
  assert.ok(player.position.distanceTo(before)>walk*1.6);
  emit(document,'keyup',{code:'ShiftRight'});emit(document,'keyup',{code:'KeyW'});
  const stationary=player.position.clone();
  key('Space');advance(1);assert.ok(player.position.y>0);
  advance(30);assert.equal(player.position.y,0);assert.equal(player.position.z,stationary.z);
  key('KeyA');emit(window,'blur');advance(1);assert.equal(player.position.x,stationary.x);
  key('KeyP');key('KeyD');advance(1);assert.equal(player.position.x,stationary.x);
  key('Escape');advance(1);assert.ok(player.position.x>stationary.x);
  assert.equal(get('paint-panel').style.display,'none');
  f.measure();
});
test('pursuing seeker spots and catches an exposed hider',()=>{
  const f=fixture(),{get,click,key,advance}=f;
  click('play');advance(460);
  const player=f.parts('you')[0].parent;
  const pursuer=f.parts('seeker-0')[0].parent;
  let spotted=false;key('KeyW');
  for(let i=0;i<105&&get('result').style.display!=='flex';i++){
    f.emit(f.window,'blur');key('KeyW');player.position.set(0,20,0);pursuer.position.set(0,20,.7);pursuer.rotation.y=0;
    f.scene().updateMatrixWorld(true);advance(1);
    spotted ||= get('seek-ping').classes.has('active');
  }
  assert.equal(spotted,true);assert.equal(get('result-title').textContent,'SPOTTED.');
  assert.match(get('result-copy').textContent,/closed the distance/);f.measure();
});

test('movement slides beside solid obstacles, passes under raised props, and normalizes diagonals',()=>{
  const f=fixture(),api=f.window.GameMovement;
  assert.ok(Math.abs(Math.hypot(...Object.values(api.movementVector({KeyD:true,KeyS:true},Math.PI/2,5)))-5)<1e-9);
  assert.equal(api.isBlocked({x:1,z:0},.4,2,[{x:1,z:0,shape:'box',halfWidth:.5,halfDepth:.5,bottom:3,top:4}]),false);
  const wall={x:1,z:0,shape:'circle',radius:.5,bottom:0,top:2};
  const slide=api.moveOnPlane({x:0,z:0},1,1,.4,2,[wall]);
  assert.deepEqual([slide.x,slide.z,slide.moved],[0,1,true]);
  const clamp=api.moveOnPlane({x:0,z:0},-2,2,.4,2,[],{minX:-1,maxZ:1});
  assert.deepEqual([clamp.x,clamp.z,clamp.moved],[-1,1,true]);
  f.measure();
});


test('keyboard paint tools and pointer guards preserve hider controls',()=>{
  const f=fixture(),{get,click,key,emit,advance}=f;
  const scene=get('scene');
  const down=(button=0)=>emit(scene,'pointerdown',{button,pointerId:8,clientX:640,clientY:360});
  const up=()=>emit(scene,'pointerup');
  key('Escape');down();assert.equal(scene.capture,undefined);
  emit(scene,'wheel',{deltaY:1});assert.equal(get('brush').value,'30');
  click('play');advance(1);
  const initialYaw=f.camera().position.clone();
  down();emit(scene,'pointermove',{buttons:1,clientX:742,clientY:372});up();advance(1);
  assert.ok(f.camera().position.distanceTo(initialYaw)>0.05);
  key('KeyP');assert.equal(get('paint-panel').style.display,'block');
  key('KeyP');assert.equal(get('paint-panel').style.display,'none');
  key('KeyP');key('KeyR');key('KeyB');
  assert.match(get('paint-help').textContent,/brush|paint/i);
  click('undo');click('wipe');
  emit(scene,'wheel',{deltaY:1});assert.equal(get('brush').value,'26');
  down(2);
  emit(scene,'pointermove',{buttons:2,clientX:710,clientY:360});up();
  key('Escape');key('Escape');
  assert.equal(get('pause').style.display,'flex');
  down();key('Escape');assert.equal(get('pause').style.display,'none');
  f.measure();
});

test('released movement and default collider dimensions are respected',()=>{
  const f=fixture(),api=f.window.GameMovement;
  const right=api.movementVector({KeyD:true},0,3);
  assert.equal(right.x,3);
  assert.equal(api.isBlocked({x:0,z:0},.4,2,[{x:0,z:0,shape:'circle',rx:.7,rz:.6,y:2}]),true);
  assert.equal(api.isBlocked({x:0,z:0},.4,2,[{x:0,z:0,rx:.5,rz:.5,y:2}]),true);
  assert.equal(api.isBlocked({x:0,z:0},.4,2,[{x:0,z:0,rx:.5,rz:.5,y:0}]),false);
  const {click,key,emit,advance,document}=f;
  click('play');advance(1);const p=f.parts('you')[0].parent;
  key('KeyD');advance(1);const x=p.position.x;
  emit(document,'keyup',{code:'KeyD'});advance(1);assert.equal(p.position.x,x);
  f.measure();
});

test('seeker action shortcuts do not put a competitor into paint mode',()=>{
  const f=fixture(),{get,click,key,emit,advance}=f;
  click('seeker');click('play');advance(1);
  key('KeyP');assert.notEqual(get('paint-panel').style.display,'block');
  const scene=get('scene');
  emit(scene,'pointerdown',{button:0,pointerId:12,clientX:640,clientY:360});
  emit(scene,'pointerup');
  assert.equal(scene.capture,12);
  key('Space');assert.equal(get('toast').textContent,'No hider close enough to tag.');
  f.measure();
});

test('desktop pixel ratio falls back, optional actions before play remain inert, and standard movement exports work',()=>{
  const f=fixture({dpr:0});
  assert.deepEqual(f.renders[0],['dpr',1]);
  f.click('wipe');f.click('undo');f.key('KeyQ');f.key('KeyE');
  assert.notEqual(f.get('result').style.display,'flex');
  f.emit(f.document,'visibilitychange');
  assert.notEqual(f.get('pause').style.display,'flex');
  assert.equal(f.window.GameMovement.movementVector({KeyA:true},0,3).x,-3);
  f.measure();

  const c=vm.createContext({module:{exports:{}}});
  vm.runInContext(js['movement.ts'],c);
  assert.equal(c.module.exports,c.GameMovement);
  const coverage=JSON.parse(JSON.stringify(c.__coverage__['movement.ts']));
  for(const k of ['statementMap','fnMap','branchMap'])assert.deepEqual(coverage[k],maps['movement.ts'][k]);
  total.addFileCoverage(coverage);
});

test('a second brush stroke can be undone without removing the first stroke',()=>{
  const f=fixture(),{get,click,key,emit,advance}=f;
  click('play');key('KeyP');advance(1);
  const body=f.parts('you')[0], layer=body.material.map.image;
  const point=body.getWorldPosition(new lib.Vector3()).project(f.camera());
  const scene=get('scene'),clientX=(point.x+1)*640,clientY=(1-point.y)*360;
  const down=(x,y)=>emit(scene,'pointerdown',{button:0,pointerId:9,clientX:x,clientY:y});
  const up=()=>emit(scene,'pointerup');
  const start=layer.arcs;
  emit(scene,'pointermove',{buttons:0,clientX,clientY});
  down(-10000,-10000);up();assert.equal(layer.arcs,start);
  down(clientX,clientY);
  emit(scene,'pointermove',{buttons:1,clientX,clientY});
  up();
  assert.equal(layer.arcs,start+2);
  click('undo');
  assert.equal(layer.arcs,start+3,'the renderer rebuilt the layer with one surviving mark');
  click('undo');
  assert.equal(layer.arcs,start+3);
  f.measure();
});

test('scanner pluralizes several hits, hides the markers, and ignores already tagged hiders',()=>{
  const f=fixture(),{get,click,key,advance,flushTimers}=f;
  click('seeker');click('play');advance(1);
  const player=f.parts('you')[0].parent;
  const targets=Array.from({length:5},(_,i)=>f.parts('hider-'+i)[0].parent);
  player.position.set(0,20,0);
  targets.forEach((t,i)=>t.position.set(i<2?2+i:35+i,20,0));
  f.scene().updateMatrixWorld(true);
  key('KeyQ');assert.equal(get('toast').textContent,'PULSE FOUND 2 MOVING SIGNATURES.');
  const tag=targets[0].children.find(o=>o.isGroup&&o.visible);
  assert.ok(tag);
  flushTimers(1850);assert.equal(tag.visible,false);
  key('KeyE');assert.equal(get('goal-count').textContent,'1 / 5');
  advance(303);
  player.position.set(0,20,0);
  targets.forEach((t,i)=>t.position.set(i<2?2+i:35+i,20,0));
  f.scene().updateMatrixWorld(true);
  key('KeyQ');assert.equal(get('toast').textContent,'PULSE FOUND 1 MOVING SIGNATURE.');
  f.measure();
});

test('hiding outside the seekers’ reach until the clock expires wins the round',()=>{
  const f=fixture(),{get,click,key,advance}=f;
  click('play');advance(460);
  const player=f.parts('you')[0].parent;
  const seekers=Array.from({length:4},(_,i)=>f.parts('seeker-'+i)[0].parent);
  player.position.set(-15,0,15);
  for(let step=0;step<130&&get('result').style.display!=='flex';step++){
    seekers.forEach((s,i)=>s.position.set(14,0,-13+i));
    advance(15);
  }
  assert.equal(get('result-title').textContent,'YOU GOT AWAY.');
  assert.match(get('result-copy').textContent,/ran out of time/);
  key('KeyP');assert.equal(get('paint-panel').style.display,'none');
  f.measure();
});

test('sampled prop color is announced and a left brush click on the prop does not paint the player',()=>{
  const f=fixture(),{get,click,key,emit,advance}=f;
  click('play');key('KeyP');advance(1);
  const scene=get('scene'), camera=f.camera(),ray=new lib.Raycaster();
  const props=f.scene().children.filter(o=>o.isMesh);
  const player=f.parts('you');
  let point;
  for(let y=-.85;y<=.85&&!point;y+=.1)for(let x=-.85;x<=.85;x+=.1){
    ray.setFromCamera(new lib.Vector2(x,y),camera);
    const hit=ray.intersectObjects(props,false)[0];
    const brush=ray.intersectObjects(player.concat(props),false)[0];
    if(hit&&brush?.object===hit.object&&typeof hit.object.userData.color!=='undefined'){
      point={clientX:(x+1)*640,clientY:(1-y)*360};break;
    }
  }
  assert.ok(point,'a visible colored scenery mesh is needed');
  emit(scene,'pointerdown',{button:2,pointerId:4,...point});emit(scene,'pointerup');
  assert.equal(get('toast').textContent,'Color sampled from the room.');
  const marks=player.map(o=>o.material.map.image.arcs);
  emit(scene,'pointerdown',{button:0,pointerId:5,...point});emit(scene,'pointerup');
  assert.deepEqual(player.map(o=>o.material.map.image.arcs),marks);
  f.measure();
});

test('stationary exposure can attract a seeker, but its warning clears after retreat',()=>{
  const f=fixture(),{get,click,advance}=f;
  click('play');advance(460);
  const player=f.parts('you')[0].parent;
  const seeker=f.parts('seeker-0')[0].parent;
  const ping=get('seek-ping');
  for(let step=0;step<95&&!ping.classes.has('active');step++){
    player.position.set(0,20,0);
    seeker.position.set(0,20,5);
    seeker.rotation.y=0;
    f.scene().updateMatrixWorld(true);
    advance(1);
  }
  assert.ok(ping.classes.has('active'),'standing exposed long enough attracts attention');
  player.position.set(-16,20,13);
  seeker.position.set(16,20,-12);
  advance(32);
  assert.equal(ping.classes.has('active'),false);
  assert.notEqual(get('result').style.display,'flex');
  f.measure();
});
