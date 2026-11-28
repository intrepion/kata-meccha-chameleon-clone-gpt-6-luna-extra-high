  (function () {
    'use strict';
  type RGB = MecchaThree.ColorInput;
  type Triple = readonly [number,number,number];
  type Mark = {x:number;y:number;r:number;color:string};
  type Layer = {canvas:HTMLCanvasElement;context:CanvasRenderingContext2D;texture:MecchaThree.CanvasTexture;marks:Mark[]};
  type Sample = {mesh:MecchaThree.Mesh;point:MecchaThree.Vector3;color:MecchaThree.Color};
  type Character = {
    name:string;root:MecchaThree.Group;parts:MecchaThree.Mesh[];paintLayers:Layer[];isPlayer:boolean;
    velocity:MecchaThree.Vector3;speed:number;waypoints:MecchaThree.Vector3[];waypoint:number;
    thinking:number;lock:number;seen:number;alive:boolean;paintCoverage:number;paintColor:MecchaThree.Color;
    paintMarks:{layer:Layer;mark:Mark}[];caught:boolean;pauseFor:number;tag?:MecchaThree.Group;
  };
  type PropOptions = {roughness?:number;label?:string;solid?:boolean;sample?:boolean;segments?:number};
  type PaintMode = "brush"|"orbit";
  type Role = "hider"|"seeker";
  type Phase = "menu"|"prep"|"hide"|"seek"|"over";


    const THREE = window.THREE!;
    const GameMovement = window.GameMovement!;
    if (!THREE || !GameMovement) {
      document.getElementById('menu')!.innerHTML = '<div class="menu-card"><h1>THE 3D ENGINE DID NOT LOAD</h1><p class="lede">Keep vendor-three.min.js beside index.html and open the game from a local web server.</p></div>';
      return;
    }
    var canvas = (document.getElementById('scene') as HTMLCanvasElement);
    var renderer = new THREE.WebGLRenderer({ canvas:canvas, antialias:true, alpha:false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.13;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1d2924);
    scene.fog = new THREE.FogExp2(0x1d2924, 0.023);
    var camera = new THREE.PerspectiveCamera(54, 1, 0.1, 90);
    var clock = new THREE.Clock();
    var raycaster = new THREE.Raycaster();
    var pointer = new THREE.Vector2();
    var worldMeshes: MecchaThree.Mesh[] = [];
    var obstacleData:CollisionShape[] = [];
    var propsForSampling:Sample[] = [];
    var characters:Character[] = [];
    var seekers:Character[] = [];
    var hiders:Character[] = [];
    var selectedColor = '#83a56b';
    var brushSize = 30;
    var selectedRole:Role = 'hider';
    var phase:Phase = 'menu';
    var phaseTime = 0;
    var roundTime = 0;
    var gameTime = 0;
    var prepLength = 18;
    var roundLength = 70;
    var caught = 0;
    var paintMode = false;
    var paintTool:PaintMode = 'brush';
    var paused = false;
    var drag = false;
    var dragLast = { x:0, y:0 };
    var cameraYaw = 0;
    var cameraPitch = 0.24;
    var keys:MovementKeys = {};
    var player:Character|null = null;
    var jumpVelocity = 0;
    var toastTimeout = 0;
    var scannerCooldown = 0;
    var seekPingTimer = 0;
    var mat:Record<string,MecchaThree.MeshStandardMaterial> = {};

    var palette = [
      { name:'Moss', color:'#83a56b' }, { name:'Leaf', color:'#4a7654' }, { name:'Sage', color:'#a6b89a' }, { name:'Lime', color:'#c2c972' }, { name:'Fern', color:'#355441' },
      { name:'Ochre', color:'#bc8251' }, { name:'Wood', color:'#79553c' }, { name:'Clay', color:'#bd6553' }, { name:'Sand', color:'#d0b78e' }, { name:'Brick', color:'#874946' },
      { name:'Lake', color:'#5c9090' }, { name:'Sky', color:'#94b7b5' }, { name:'Navy', color:'#415968' }, { name:'Ink', color:'#333e42' }, { name:'Cream', color:'#ddd5b8' }
    ];
    function material(name:string, color:RGB, roughness?:number) {
      var key=name+'_'+color+'_'+roughness;
      if (!mat[key]) mat[key] = new THREE.MeshStandardMaterial({ color:color, roughness:roughness === undefined ? 0.78 : roughness });
      return mat[key];
    }
    function addMesh(geometry:MecchaThree.BufferGeometry, materialRef:MecchaThree.MeshStandardMaterial, position?:Triple|null, rotation?:Triple|null, castShadow?:boolean, receiveShadow?:boolean) {
      var mesh = new THREE.Mesh(geometry, materialRef);
      if (position) mesh.position.set(position[0], position[1], position[2]);
      if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
      mesh.castShadow = castShadow !== false;
      mesh.receiveShadow = receiveShadow !== false;
      scene.add(mesh);
      worldMeshes.push(mesh);
      return mesh;
    }
    function box(name:string, size:Triple, position:Triple, color:RGB, rotation?:Triple|null, options?:PropOptions) {
      options = options || {};
      var mesh = addMesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material(name,color,options.roughness), position, rotation, true, true);
      mesh.userData.label = options.label || name;
      mesh.userData.color = color;
      mesh.userData.solid = options.solid !== false;
      propsForSampling.push({ mesh:mesh, point:new THREE.Vector3(position[0],position[1],position[2]), color:new THREE.Color(color) });
      if (mesh.userData.solid) obstacleData.push({
        shape:'box',
        x:position[0],
        z:position[2],
        halfWidth:size[0]*.5,
        halfDepth:size[2]*.5,
        bottom:position[1]-size[1]*.5,
        top:position[1]+size[1]*.5
      });
      return mesh;
    }
    function sphere(name:string, radius:number, position:Triple, color:RGB, options?:PropOptions) {
      options = options || {};
      var mesh = addMesh(new THREE.SphereGeometry(radius,18,12),material(name,color,options.roughness),position,null,true,true);
      mesh.userData.color=color;
      if(options.sample)propsForSampling.push({mesh:mesh,point:new THREE.Vector3(position[0],position[1],position[2]),color:new THREE.Color(color)});
      if(options.solid)obstacleData.push({
        shape:'circle',
        x:position[0],
        z:position[2],
        radius:radius,
        bottom:position[1]-radius,
        top:position[1]+radius
      });
      return mesh;
    }
    function cylinder(name:string, radiusTop:number, radiusBottom:number, height:number, position:Triple, color:RGB, options?:PropOptions) {
      options = options || {};
      var mesh=addMesh(new THREE.CylinderGeometry(radiusTop,radiusBottom,height,options.segments||18),material(name,color),position,null,true,true);
      mesh.userData.color=color;
      if(options.solid)obstacleData.push({
        shape:'circle',
        x:position[0],
        z:position[2],
        radius:Math.max(radiusTop,radiusBottom),
        bottom:position[1]-height*.5,
        top:position[1]+height*.5
      });
      propsForSampling.push({mesh:mesh,point:new THREE.Vector3(position[0],position[1],position[2]),color:new THREE.Color(color)});
      return mesh;
    }
    function addLight(color:RGB,intensity:number,position:Triple,distance?:number) {
      var light=new THREE.PointLight(color,intensity,distance||20,2);
      light.position.set(position[0],position[1],position[2]);light.castShadow=false;scene.add(light);return light;
    }
    function lamp(x:number,z:number,color:RGB) {
      cylinder('brass lamp',.08,.1,.22,[x,5.5,z],0xb08a52);
      var glow=sphere('lamp glass',.21,[x,5.25,z],color,{roughness:.28});
      glow.material.emissive=new THREE.Color(color);glow.material.emissiveIntensity=.75;addLight(color,28,[x,5,z],13);
    }
    function createWorld() {
      var floor=addMesh(new THREE.PlaneGeometry(44,44),material('floor',0x74766a),[0,0,0],[-Math.PI/2,0,0],false,true);
      floor.userData.color=0x858576;
      floor.material.map=makeFloorTexture();floor.material.map.colorSpace=THREE.SRGBColorSpace;floor.material.needsUpdate=true;
      var wallMat=material('deep green wall',0x405b4c);
      addMesh(new THREE.BoxGeometry(44,8,.7),wallMat,[0,4,-20],null,false,true);
      addMesh(new THREE.BoxGeometry(.7,8,44),wallMat,[-20,4,0],null,false,true);
      addMesh(new THREE.BoxGeometry(.7,8,44),wallMat,[20,4,0],null,false,true);
      addMesh(new THREE.BoxGeometry(13,8,.7),wallMat,[-15.5,4,20],null,false,true);
      addMesh(new THREE.BoxGeometry(13,8,.7),wallMat,[15.5,4,20],null,false,true);
      var backwall=new THREE.Mesh(new THREE.BoxGeometry(44,8,.7),material('back wall trim',0x2e473b));
      backwall.position.set(0,4,20);scene.add(backwall);worldMeshes.push(backwall);
      box('wall panel',[11,3,.16],[-12,4,-19.55],0x8b755b,null,{solid:false});
      box('wall panel',[11,3,.16],[0,4,-19.55],0x9d5b4e,null,{solid:false});
      box('wall panel',[11,3,.16],[12,4,-19.55],0x607f79,null,{solid:false});
      for(var x=-18;x<=18;x+=3) {
        box('wall moulding',[.09,8,.15],[x,4,-19.4],0xc59d67,null,{solid:false});
        box('wall moulding',[.09,8,.15],[x,4,19.4],0xc59d67,null,{solid:false});
      }
      box('header beam',[44,.35,.8],[0,7.8,-19.45],0xc39962,null,{solid:false});
      box('header beam',[44,.35,.8],[0,7.8,19.45],0xc39962,null,{solid:false});
      box('side beam',[.8,.35,40],[-19.45,7.8,0],0xc39962,null,{solid:false});
      box('side beam',[.8,.35,40],[19.45,7.8,0],0xc39962,null,{solid:false});
      lamp(-9,-8,0xffbe73);lamp(2,-8,0xffca7d);lamp(11,-8,0x91d6b5);lamp(-10,5,0xffad78);lamp(2,5,0xfacb80);lamp(12,5,0xa9d5b9);
      makeMarketStall(-13,-9,0x9a6448);
      makeMarketStall(12,-12,0x658177);
      makeWorkbench(-7,7);
      makeShelves(7,8);
      makeCrateStack(-15,3);makeCrateStack(15,1);
      makeCouch(0,-12);
      makePlant(-4,-5,0x567749);makePlant(17,-7,0x648c57);makePlant(-16,12,0x738c50);
      makeRoundTable(4,-2);makeChair(9,-1,0x9c5950);
      makeBarrels(-7,-1);makeRug(-1,3);makeBoxesAndCans();
      for(var l=0;l<8;l++) {
        var px=-17+(l%4)*10.5,pz=-16+Math.floor(l/4)*31;
        cylinder('support column',.28,.34,7,[px,3.5,pz],0x806b4f,{solid:true});
        cylinder('column collar',.38,.38,.18,[px,6.6,pz],0xc5a16a,{solid:false});
      }
      for(var t=0;t<44;t++) {
        var ax=(Math.random()-.5)*35,az=(Math.random()-.5)*35;
        if(Math.abs(ax)<3&&Math.abs(az)<3)continue;
        var pebble=sphere('floor speck',.035,[ax,.015,az],t%3===0?0xad9b79:0x565a50,{solid:false});
        pebble.scale.set(1.5,.35,.8);
      }
    }
    function makeFloorTexture() {
      var c=document.createElement('canvas');c.width=512;c.height=512;
      var ctx=c.getContext('2d')!;ctx.fillStyle='#858576';ctx.fillRect(0,0,512,512);
      for(var y=0;y<512;y+=128)for(var x=0;x<512;x+=128) {
        ctx.fillStyle=((x+y)/128)%2===0?'#8e8d7a':'#77796f';ctx.fillRect(x+2,y+2,124,124);
        ctx.fillStyle='#9b9882';ctx.fillRect(x+7,y+7,112,2);
        for(var s=0;s<22;s++){ctx.fillStyle='rgba(45,48,42,'+(Math.random()*.08)+')';ctx.fillRect(x+Math.random()*128,y+Math.random()*128,Math.random()*15+1,1);}
      }
      var texture=new THREE.CanvasTexture(c);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(2,2);return texture;
    }
    function makeMarketStall(x:number,z:number,base:RGB) {
      box('market counter',[5.5,1.08,1.8],[x,.63,z],base,null,{label:'wood counter'});
      box('counter lip',[5.65,.13,1.94],[x,1.23,z],0xb28c5a,null,{solid:false});
      for(var k=-2;k<=2;k+=2)box('counter panel',[.08,.8,.04],[x+k,.65,z+.94],0x413c32,null,{solid:false});
      box('awning top',[6,.22,2.2],[x,2.65,z-.15],0xe0cba1,null,{solid:false});
      for(var j=-2.5;j<3;j+=1) {
        var stripe=box('awning stripe',[.95,.045,2.22],[x+j,2.54,z-.15],Math.floor(j)%2?0xd27360:0xefe0be,null,{solid:false});
        stripe.rotation.z=.025;
      }
      for(var n=0;n<5;n++)cylinder('produce jar',.25,.25,.45,[x-2+n,.25,z],[0x86a26e,0xb9a45e,0xb95e4d,0x719497][n%4],{solid:false});
    }
    function makeWorkbench(x:number,z:number) {
      box('paint table',[4,.3,2],[x,1,z],0x9c754e);
      for(var dx of [-1.7,1.7])for(var dz of [-.7,.7])box('table leg',[.17,1.05,.17],[x+dx,.48,z+dz],0x5e4935);
      for(var i=0;i<5;i++) {
        cylinder('paint can',.2,.2,.42,[x-1.4+i*.68,1.35,z],[0x6c8e66,0xb95e4d,0x597f99,0xc19f58,0x4a514b][i],{solid:false});
        cylinder('can lid',.205,.205,.035,[x-1.4+i*.68,1.58,z],0xc8bca1,{solid:false});
      }
      box('canvas',[1.1,.08,1.25],[x+.4,1.35,z-.15],0xe2d7ba,[.08,0,.05],{solid:false});
      box('canvas swatch',[.6,.02,.25],[x+.35,1.4,z-.3],0x70936b,[0,0,.03],{solid:false});
    }
    function makeShelves(x:number,z:number) {
      for(var level=0;level<4;level++) {
        box('shelf board',[4,.14,.85],[x,level*1.12+.65,z],0x876749);
        for(var j=0;j<4;j++) {
          var colors=[0xb4a179,0x7a9b81,0xb86e53,0x547783,0xceb274];
          var width=.52+(j%2)*.18;
          box('shelf box',[width,.55,.62],[x-1.45+j*.95,.99+level*1.12,z],colors[(level+j)%5]);
          box('shelf label',[width*.5,.12,.02],[x-1.45+j*.95,1.02+level*1.12,z+.32],0xe1d7bb,null,{solid:false});
        }
      }
      for(var xx of [-1.88,1.88])box('shelf upright',[.17,4.4,.72],[x+xx,2.35,z],0x604e39);
    }
    function makeCrateStack(x:number,z:number) {
      var wood=[0x9b744b,0x815e3c,0xb08a58];
      box('crate',[2,1.6,1.75],[x,.85,z],wood[0]);
      box('crate',[1.45,1.25,1.4],[x+.56,2.25,z+.08],wood[1]);
      box('crate',[1.6,.95,1.4],[x-1,1.32,z-.15],wood[2]);
      for(var n=0;n<3;n++) {
        box('crate slat',[.1,1.5,.03],[x-1+n*.8,.85,z+.89],0x654c35,null,{solid:false});
        box('crate slat',[1.45,.08,.03],[x+.56,2.25+(n-1)*.33,z+.79],0x5c4731,null,{solid:false});
      }
      box('stencil',[.48,.3,.035],[x,1,z+.91],0xd5c299,null,{solid:false});
    }
    function makeCouch(x:number,z:number) {
      box('sofa body',[4.6,.62,1.65],[x,.68,z],0x647f70);
      box('sofa back',[4.6,1.45,.4],[x,1.42,z-.65],0x597362);
      for(var i of [-1,1])box('sofa arm',[.48,.96,1.45],[x+i*2.08,.95,z],0x668271);
      for(var j of [-1,1])box('sofa cushion',[1.78,.23,1.15],[x+j*1.05,1.12,z+.02],j<0?0xa17b62:0xb49771);
      for(var p of [-1,1])box('cushion piping',[1.4,.025,.025],[x+p*.98,1.245,z+.12],0xd7bd92,null,{solid:false});
      for(var i of [-1,1])for(var j of [-1,1])box('sofa foot',[.14,.34,.14],[x+i*1.8,.17,z+j*.55],0x443c32);
    }
    function makePlant(x:number,z:number,leafColor:RGB) {
      cylinder('plant pot',.58,.42,.72,[x,.38,z],0xa8664e,{solid:true});
      cylinder('soil',.51,.51,.08,[x,.76,z],0x574435,{solid:false});
      for(var i=0;i<8;i++) {
        var angle=i*Math.PI/4;
        var leaf=sphere('plant leaf',.36,[x+Math.cos(angle)*.28,1.12+(i%3)*.2,z+Math.sin(angle)*.28],leafColor,{solid:false});
        leaf.scale.set(.57,1.65,.47);leaf.rotation.z=Math.cos(angle)*.42;leaf.rotation.x=Math.sin(angle)*.55;
      }
      cylinder('plant stem',.07,.08,.8,[x,1.1,z],0x526b42,{solid:false});
    }
    function makeRoundTable(x:number,z:number) {
      cylinder('round table top',1.5,1.5,.24,[x,1.25,z],0x96784f,{solid:true});
      cylinder('table pedestal',.22,.31,1.08,[x,.67,z],0x6b553e,{solid:true});
      for(var i=0;i<3;i++) {
        var a=i*Math.PI*2/3;
        box('table foot',[.74,.16,.2],[x+Math.cos(a)*.3,.16,z+Math.sin(a)*.3],0x6b553e,[0,-a,0]);
      }
      box('tea tray',[.82,.07,.5],[x,1.42,z],0xbca573,null,{solid:false});
      cylinder('tea pot',.25,.28,.38,[x,1.66,z],0x57766b,{solid:false});
      for(var i of [-1,1])cylinder('teacup',.14,.1,.17,[x+i*.48,1.55,z+.1],0xe4d6b8,{solid:false});
    }
    function makeChair(x:number,z:number,color:RGB) {
      box('chair seat',[1.3,.18,1.2],[x,.75,z],color);
      box('chair back',[1.3,1.45,.17],[x,1.45,z-.52],color);
      for(var dx of [-.52,.52]) {
        box('chair leg',[.12,.8,.12],[x+dx,.38,z+.48],0x614b36);
        box('chair leg',[.12,.8,.12],[x+dx,.38,z-.47],0x614b36);
      }
      for(var k=-1;k<=1;k++)box('chair slat',[1.02,.12,.06],[x,1.33+k*.36,z-.4],0x483e32,null,{solid:false});
    }
    function makeBarrels(x:number,z:number) {
      for(var i=0;i<3;i++) {
        var px=x+i*1.3,pz=z+(i%2)*.85;
        cylinder('barrel',.49,.43,1.32,[px,.66,pz],i===1?0x91764f:0x795d3d,{solid:true});
        for(var y of [.28,1.03])cylinder('barrel hoop',.5,.5,.08,[px,y,pz],0x6c7164,{solid:false});
        box('barrel plank seam',[.03,.86,.02],[px,.66,pz+.42],0x4d4131,null,{solid:false});
      }
    }
    function makeRug(x:number,z:number) {
      var rug=addMesh(new THREE.PlaneGeometry(5,4),material('woven rug',0x9b5146),[x,.035,z],[-Math.PI/2,0,.22],false,true);
      rug.material.map=makeRugTexture();rug.material.map.colorSpace=THREE.SRGBColorSpace;rug.material.needsUpdate=true;
      box('rug tassel',[.15,.015,3.65],[x-2.5,.04,z],0xd5c097,null,{solid:false});
      box('rug tassel',[.15,.015,3.65],[x+2.5,.04,z],0xd5c097,null,{solid:false});
    }
    function makeRugTexture() {
      var c=document.createElement('canvas');c.width=256;c.height=256;var ctx=c.getContext('2d')!;
      ctx.fillStyle='#9a5146';ctx.fillRect(0,0,256,256);
      ctx.strokeStyle='#dfbd7a';ctx.lineWidth=8;ctx.strokeRect(17,17,222,222);
      ctx.strokeStyle='#485d4b';ctx.lineWidth=4;ctx.strokeRect(29,29,198,198);
      for(var i=0;i<5;i++) {
        ctx.beginPath();ctx.moveTo(128,35+i*8);ctx.lineTo(220-i*8,128);ctx.lineTo(128,220-i*8);ctx.lineTo(36+i*8,128);ctx.closePath();
        ctx.strokeStyle=i%2?'#dfbd7a':'#485d4b';ctx.lineWidth=3;ctx.stroke();
      }
      return new THREE.CanvasTexture(c);
    }
    function makeBoxesAndCans() {
      var groups=[[-11,-3],[-2,-7],[5,12],[11,2]];
      for(var i=0;i<groups.length;i++) {
        var x=groups[i][0],z=groups[i][1];
        box('carton',[1.15,.9,.85],[x,.46,z],i%2?0x9c855b:0xb19463);
        box('shipping tape',[.17,.92,.03],[x,.46,z+.44],0xdbc698,null,{solid:false});
        box('shipping mark',[.34,.28,.025],[x+.18,.55,z+.46],0x54473a,null,{solid:false});
        cylinder('storage tin',.34,.34,.78,[x+1.1,.39,z+.45],i%2?0x547277:0x9f6852,{solid:true});
        cylinder('tin rim',.35,.35,.07,[x+1.1,.79,z+.45],0xc4b58f,{solid:false});
      }
    }
    function makePaintTexture():Layer {
      var c=document.createElement('canvas');c.width=512;c.height=512;
      var ctx=c.getContext('2d')!;ctx.fillStyle='#f4f1e7';ctx.fillRect(0,0,512,512);
      for(var i=0;i<1500;i++) {
        ctx.fillStyle='rgba(85,78,66,'+(Math.random()*.075)+')';
        ctx.fillRect(Math.random()*512,Math.random()*512,Math.random()*3+1,1);
      }
      var texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=renderer.capabilities.getMaxAnisotropy();
      return {canvas:c,context:ctx,texture:texture,marks:[]};
    }
    function makeCharacter(name:string,x:number,z:number,tint:RGB|null,isPlayer:boolean):Character {
      var root=new THREE.Group();root.position.set(x,0,z);scene.add(root);
      var parts:MecchaThree.Mesh[]=[],paintLayers:Layer[]=[];
      function part(geometry:MecchaThree.BufferGeometry,position:Triple,scale?:Triple) {
        var layer=makePaintTexture();
        var bodyMat=new THREE.MeshStandardMaterial({map:layer.texture,color:0xffffff,roughness:.84});
        var mesh=new THREE.Mesh(geometry,bodyMat);
        mesh.position.set(position[0],position[1],position[2]);
        if(scale)mesh.scale.set(scale[0],scale[1],scale[2]);
        mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.owner=name;
        root.add(mesh);parts.push(mesh);paintLayers.push(layer);
      }
      part(new THREE.CapsuleGeometry(.31,.57,5,12),[0,1.08,0]);
      part(new THREE.SphereGeometry(.27,22,16),[0,1.86,-.015],[1,1.03,.96]);
      part(new THREE.SphereGeometry(.28,18,12),[0,.45,.015],[1,1.17,.92]);
      part(new THREE.CapsuleGeometry(.115,.56,4,10),[-.4,1.05,0]);
      part(new THREE.CapsuleGeometry(.115,.56,4,10),[.4,1.05,0]);
      part(new THREE.CapsuleGeometry(.155,.56,4,10),[-.16,.435,0]);
      part(new THREE.CapsuleGeometry(.155,.56,4,10),[.16,.435,0]);
      var character:Character={name:name,root:root,parts:parts,paintLayers:paintLayers,isPlayer:isPlayer,velocity:new THREE.Vector3(),speed:2.7,waypoints:[],waypoint:0,thinking:0,lock:0,seen:0,alive:true,paintCoverage:0,paintColor:new THREE.Color(0xf4f1e7),paintMarks:[],caught:false,pauseFor:0};
      root.userData.character=character;characters.push(character);if(isPlayer)player=character;
      if(tint) {
        for(var i=0;i<paintLayers.length;i++) {
          var ctx=paintLayers[i].context;ctx.fillStyle=typeof tint==='string'?tint:'#'+new THREE.Color(tint).getHexString();
          ctx.fillRect(0,0,512,512);paintLayers[i].texture.needsUpdate=true;
        }
        character.paintCoverage=.72;character.paintColor=new THREE.Color(tint);
      }
      return character;
    }
    function clearDynamicCharacters() {
      for(var i=0;i<characters.length;i++) {
        var c=characters[i];scene.remove(c.root);
        for(var j=0;j<c.parts.length;j++){c.parts[j].geometry.dispose();c.parts[j].material.dispose();c.paintLayers[j].texture.dispose();}
      }
      characters=[];seekers=[];hiders=[];player=null;
    }
    function addNameTag(ch:Character,label:string,color:string) {
      var holder=new THREE.Group();holder.position.set(0,2.42,0);ch.root.add(holder);
      var c=document.createElement('canvas');c.width=300;c.height=64;var ctx=c.getContext('2d')!;
      ctx.fillStyle='rgba(14,19,17,.8)';ctx.fillRect(3,3,294,58);ctx.fillStyle=color;ctx.fillRect(3,3,4,58);
      ctx.font='500 23px monospace';ctx.fillStyle='#edf1e7';ctx.fillText(label,18,40);
      var tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
      var sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:true}));
      sprite.scale.set(1.48,.32,1);holder.add(sprite);ch.tag=holder;
    }
    function initMatch() {
      clearDynamicCharacters();paused=false;paintMode=false;phase='prep';phaseTime=prepLength;roundTime=roundLength;gameTime=0;caught=0;scannerCooldown=0;jumpVelocity=0;
      cameraYaw=0;cameraPitch=.22;
      if(selectedRole==='hider') {
        player=makeCharacter('you',0,10,null,true);addNameTag(player,'YOU','#d5ff4f');
        var starts=[[-15,-15],[14,-14],[15,12],[-15,13]];
        for(var i=0;i<4;i++) {
          var bot=makeCharacter('seeker-'+i,starts[i][0],starts[i][1],i%2?'#b86c59':'#827761',false);
          bot.speed=2.15+i*.13;bot.waypoints=makePatrolRoute(i);bot.waypoint=i%bot.waypoints.length;bot.thinking=Math.random()*2;
          bot.root.rotation.y=Math.random()*Math.PI*2;addNameTag(bot,'SEEKER 0'+(i+1),'#ff786c');seekers.push(bot);
        }
        document.getElementById('round-copy')!.innerHTML='ROUND 01 &nbsp;•&nbsp; HIDER';
        document.getElementById('goal-label')!.textContent='HIDE UNTIL THE TIMER RUNS OUT';
        document.getElementById('role-hint')!.style.display='block';document.getElementById('seek-hint')!.style.display='none';document.getElementById('goal-state')!.textContent='GET READY';
        showToast('Paint yourself before the seekers get here.');
      } else {
        player=makeCharacter('you',0,17,null,true);player.root.rotation.y=Math.PI;addNameTag(player,'YOU','#d5ff4f');
        var hiderStarts=[[-10,-10],[10,-10],[-11,9],[11,9],[1,-1]];
        var hiderColors=['#61785a','#8b6b4b','#8b7660','#667d77','#8a6b59'];
        for(var j=0;j<5;j++) {
          var h=makeCharacter('hider-'+j,hiderStarts[j][0],hiderStarts[j][1],hiderColors[j],false);
          h.speed=.78+Math.random()*.36;h.waypoints=makePatrolRoute(j+5);h.waypoint=(j+1)%h.waypoints.length;h.thinking=Math.random()*1.5;
          h.root.rotation.y=Math.random()*Math.PI*2;hiders.push(h);
        }
        document.getElementById('round-copy')!.innerHTML='ROUND 01 &nbsp;•&nbsp; SEEKER';
        document.getElementById('goal-label')!.textContent='TAG ALL FIVE HIDERS';
        document.getElementById('role-hint')!.style.display='none';document.getElementById('seek-hint')!.style.display='block';document.getElementById('goal-state')!.textContent='FIND THEM';
        phase='seek';phaseTime=roundLength;roundTime=roundLength;showToast('Find the hiders. Press E when close to tag.');
      }
      document.getElementById('menu')!.style.display='none';document.getElementById('result')!.style.display='none';document.getElementById('pause')!.style.display='none';
      document.getElementById('hud')!.style.display='block';document.getElementById('play')!.blur();updatePaintPanel();updateHud();
    }
    function makePatrolRoute(seed:number) {
      var routes=[
        [[-11,-7],[-4,-10],[4,-10],[11,-5],[9,4],[1,8],[-9,4]],
        [[13,-14],[15,-5],[11,2],[6,8],[12,14],[3,14],[-3,10]],
        [[-14,8],[-11,13],[-4,14],[-1,6],[-6,0],[-14,-1]],
        [[2,-16],[1,-7],[7,-4],[14,-9],[14,-16],[7,-16]],
        [[-8,-3],[-4,2],[3,1],[5,-3],[1,-8],[-3,-7]],
        [[-16,-9],[-12,-5],[-7,-8],[-6,-14],[-13,-16]],
        [[6,11],[11,12],[16,8],[16,13],[9,16]]
      ];
      return routes[seed%routes.length].map(function(p){return new THREE.Vector3(p[0],0,p[1]);});
    }
    function updatePaintPanel() {
      var root=document.getElementById('swatches')!;root.innerHTML='';
      palette.forEach(function(item) {
        var b=document.createElement('button');b.className='swatch'+(item.color.toLowerCase()===selectedColor.toLowerCase()?' active':'');
        b.style.background=item.color;b.title=item.name;b.setAttribute('aria-label',item.name);
        b.addEventListener('click',function(){selectedColor=item.color;updatePaintPanel();});root.appendChild(b);
      });
    }
    function startPaintMode() {
      if(!player||selectedRole!=='hider'||(phase!=='prep'&&phase!=='hide'))return;
      paintMode=true;drag=false;document.getElementById('paint-panel')!.style.display='block';document.getElementById('crosshair')!.style.display='block';
      paintTool='brush';updatePaintToolButtons();cameraPitch=.08;showToast('Brush on. Select Orbit to move the camera.');
    }
    function updatePaintToolButtons() {
      var brush=document.getElementById('paint-tool-brush')!,orbit=document.getElementById('paint-tool-orbit')!;
      brush.classList.toggle('active',paintTool==='brush');orbit.classList.toggle('active',paintTool==='orbit');
      brush.setAttribute('aria-pressed',paintTool==='brush'?'true':'false');orbit.setAttribute('aria-pressed',paintTool==='orbit'?'true':'false');
      document.getElementById('paint-help')!.textContent=paintTool==='brush'?'Aim at your body · drag to paint · right-drag to orbit':'Drag to orbit · right-click a room surface to sample';
    }
    function setPaintTool(tool:PaintMode) {
      paintTool=tool;updatePaintToolButtons();
      showToast(tool==='orbit'?'Orbit camera. Drag to turn and tilt.':'Brush on. Drag across your body to paint.');
    }
    function orbitPaintCamera(dx:number,dy:number) {
      cameraYaw-=dx*.006;cameraPitch=Math.max(-.55,Math.min(.9,cameraPitch-dy*.005));
      updateCamera(0);camera.updateMatrixWorld(true);
    }
    function stopPaintMode() {
      paintMode=false;drag=false;document.getElementById('paint-panel')!.style.display='none';document.getElementById('crosshair')!.style.display='none';
    }
    function updateCamera(dt:number) {
      if(!player)return;
      var target=player!.root.position.clone();target.y+=paintMode?1.1:1.16;
      var dist=paintMode?3.3:6.3,pitch=cameraPitch,horizontal=Math.cos(pitch)*dist,heightOffset=paintMode?0:1.05;
      camera.position.set(target.x+Math.sin(cameraYaw)*horizontal,target.y+Math.sin(pitch)*dist+heightOffset,target.z+Math.cos(cameraYaw)*horizontal);
      camera.lookAt(target);
      if(moveInputEmpty()&&!paintMode&&!paused&&phase!=='menu') {
        var diff=Math.atan2(Math.sin(cameraYaw-player.root.rotation.y),Math.cos(cameraYaw-player.root.rotation.y));
        if(Math.abs(diff)>.2)player.root.rotation.y+=diff*Math.min(1,dt*5);
      }
    }
    function moveInputEmpty(){return !keys.KeyA&&!keys.KeyD&&!keys.KeyW&&!keys.KeyS;}
    function moveCharacter(ch:Character,dx:number,dz:number) {
      var next=GameMovement.moveOnPlane(
        ch.root.position,
        dx,
        dz,
        .43,
        2.15,
        obstacleData,
        { minX:-18.6, maxX:18.6, minZ:-18.4, maxZ:18.3 }
      );
      ch.root.position.x=next.x;
      ch.root.position.z=next.z;
      if(Math.abs(dx)+Math.abs(dz)>.0002)ch.root.rotation.y=Math.atan2(-dx,-dz);
      return next.moved;
    }
    function playerTick(dt:number) {
      var speed=keys.ShiftLeft||keys.ShiftRight?5.1:3.05;
      var direction=GameMovement.movementVector(keys,cameraYaw,speed);
      if(paintMode||paused)direction={x:0,z:0};
      moveCharacter(player!,direction.x*dt,direction.z*dt);
      if(keys.Space&&player!.root.position.y<.025&&!paintMode){jumpVelocity=5.1;keys.Space=false;}
      jumpVelocity-=15*dt;player!.root.position.y=Math.max(0,player!.root.position.y+jumpVelocity*dt);
      if(player!.root.position.y===0&&jumpVelocity<0)jumpVelocity=0;
      var moving=Math.hypot(direction.x,direction.z)>.001;
      if(moving)player!.velocity.set(direction.x,0,direction.z);else player!.velocity.set(0,0,0);
      return moving?speed:0;
    }
    function aiMove(ch:Character,target:MecchaThree.Vector3|undefined,dt:number,speed:number) {
      if(!target)return false;
      var delta=target.clone().sub(ch.root.position);delta.y=0;
      if(delta.length()<.4)return false;
      delta.normalize();moveCharacter(ch,delta.x*speed*dt,delta.z*speed*dt);return true;
    }
    function hasLineOfSight(from:MecchaThree.Vector3,to:MecchaThree.Vector3) {
      var origin=from.clone();origin.y+=1.45;var target=to.clone();target.y+=.95;
      var delta=target.clone().sub(origin),dist=delta.length();delta.normalize();raycaster.set(origin,delta);raycaster.far=dist;
      var blockers=worldMeshes.filter(function(m){return m.userData.solid!==false;});
      var hit=raycaster.intersectObjects(blockers,false);return hit.length===0||hit[0].distance>dist-.45;
    }
    function nearestSampleColor(pos:MecchaThree.Vector3) {
      var best=null,bestDist=Infinity;
      for(var i=0;i<propsForSampling.length;i++){var p=propsForSampling[i],d=p.point.distanceToSquared(pos);if(d<bestDist){bestDist=d;best=p;}}
      return best?best.color:new THREE.Color(0x858576);
    }
    function camouflage(ch:Character|null) {
      if(!ch||!ch.isPlayer)return 0;
      var target=nearestSampleColor(ch.root.position);
      var dr=ch.paintColor.r-target.r,dg=ch.paintColor.g-target.g,db=ch.paintColor.b-target.b;
      var dist=Math.sqrt(dr*dr+dg*dg+db*db),match=Math.max(0,1-dist*.92);
      return Math.min(.83,match*Math.min(1,ch.paintCoverage*1.4));
    }
    function seekerTick(dt:number,playerSpeed:number) {
      seekers.forEach(function(s,i) {
        if(phase==='prep'){s.root.rotation.y+=Math.sin(gameTime*.7+i)*dt*.12;return;}
        var dist=s.root.position.distanceTo(player!.root.position),visible=dist<11&&hasLineOfSight(s.root.position,player!.root.position);
        var facing=new THREE.Vector3(0,0,-1).applyEuler(s.root.rotation);
        var toPlayer=player!.root.position.clone().sub(s.root.position).setY(0).normalize();
        var inView=facing.dot(toPlayer)>.08||dist<3.3,camouflageLevel=camouflage(player);
        var exposure=(1-camouflageLevel*.72)*(playerSpeed>1?1:.47);
        var notice=visible&&inView&&exposure>Math.max(.16,.58-dist*.03);
        if(notice)s.lock+=dt*(playerSpeed>1?1.5:.57);else s.lock=Math.max(0,s.lock-dt*.18);
        if(s.lock>.38) {
          s.seen+=dt;s.root.rotation.y=Math.atan2(s.root.position.x-player!.root.position.x,s.root.position.z-player!.root.position.z);
          aiMove(s,player!.root.position,dt,s.speed*(playerSpeed>1?1.55:1));
          if(s.seen>1.2&&s.seen<1.2+dt){showToast('A seeker spotted movement!');document.getElementById('seek-ping')!.classList.add('active');seekPingTimer=1.1;}
          if(dist<1.12&&s.seen>1.6)endRound(false,'They got a clean look and closed the distance. Paint buys a second; a hiding spot buys a round.');
        } else {
          s.seen=Math.max(0,s.seen-dt*.28);s.thinking-=dt;
          if(s.thinking<=0){s.waypoint=(s.waypoint+1)%s.waypoints.length;s.thinking=5+Math.random()*5;}
          aiMove(s,s.waypoints[s.waypoint],dt,s.speed*.55);
        }
      });
    }
    function hiderTick(dt:number) {
      hiders.forEach(function(h) {
        if(h.caught)return;
        h.thinking-=dt;
        if(h.thinking<=0){if(Math.random()<.27)h.pauseFor=1+Math.random()*2.2;else h.waypoint=(h.waypoint+1)%h.waypoints.length;h.thinking=2.5+Math.random()*4;}
        if(h.pauseFor>0){h.pauseFor-=dt;return;}
        aiMove(h,h.waypoints[h.waypoint],dt,h.speed);
      });
    }
    function paintAt(clientX:number,clientY:number,sampleOnly:boolean) {
      updateCamera(0);camera.updateMatrixWorld(true);
      pointer.x=(clientX/window.innerWidth)*2-1;pointer.y=-(clientY/window.innerHeight)*2+1;raycaster.setFromCamera(pointer,camera);
      var hits=raycaster.intersectObjects(sampleOnly?worldMeshes:player!.parts.concat(worldMeshes),false);
      if(!hits.length)return;
      var hit=hits[0];
      if(sampleOnly){var color=hit.object.userData.color as RGB|undefined;if(color){selectedColor='#'+new THREE.Color(color).getHexString();updatePaintPanel();showToast('Color sampled from the room.');}return;}
      var partIndex=player!.parts.indexOf(hit.object);if(partIndex<0||!hit.uv)return;
      var layer=player!.paintLayers[partIndex],uv=hit.uv,x=uv.x*512,y=(1-uv.y)*512,r=brushSize*.5,ctx=layer.context;
      var mark={x:x,y:y,r:r,color:selectedColor};layer.marks.push(mark);
      ctx.fillStyle=selectedColor;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();layer.texture.needsUpdate=true;
      player!.paintMarks.push({layer:layer,mark:mark});
      player!.paintCoverage=Math.min(1,player!.paintCoverage+Math.max(.01,Math.PI*r*r/(512*512)*8));
      player!.paintColor.set(selectedColor);
    }
    function rebuildLayer(layer:Layer) {
      var ctx=layer.context;ctx.clearRect(0,0,512,512);ctx.fillStyle='#f4f1e7';ctx.fillRect(0,0,512,512);
      for(var i=0;i<1500;i++){ctx.fillStyle='rgba(85,78,66,'+(Math.random()*.075)+')';ctx.fillRect(Math.random()*512,Math.random()*512,Math.random()*3+1,1);}
      for(var j=0;j<layer.marks.length;j++){var m=layer.marks[j];ctx.fillStyle=m.color;ctx.beginPath();ctx.arc(m.x,m.y,m.r,0,Math.PI*2);ctx.fill();}
      layer.texture.needsUpdate=true;
    }
    function undoPaint() {
      if(!player||!player!.paintMarks.length)return;
      var entry=player!.paintMarks.pop()!,index=entry.layer.marks.indexOf(entry.mark);
      if(index>=0)entry.layer.marks.splice(index,1);rebuildLayer(entry.layer);
      player!.paintCoverage=Math.max(0,player!.paintCoverage-.018);
      if(player!.paintMarks.length)player!.paintColor.set(player!.paintMarks[player!.paintMarks.length-1].mark.color);else player!.paintColor.set(0xf4f1e7);
    }
    function wipePaint() {
      if(!player)return;
      player!.paintLayers.forEach(function(layer){layer.marks=[];rebuildLayer(layer);});
      player!.paintMarks=[];player!.paintCoverage=0;player!.paintColor.set(0xf4f1e7);showToast('Fresh coat.');
    }
    function tagNearest() {
      if(selectedRole!=='seeker'||phase!=='seek')return;
      var best:Character|null = null,bestDist=Infinity;
      hiders.forEach(function(h){if(h.caught)return;var d=h.root.position.distanceTo(player!.root.position);if(d<bestDist&&d<3.4&&hasLineOfSight(player!.root.position,h.root.position)){best=h;bestDist=d;}});
      const hit = best as Character|null;
      if(!hit){showToast('No hider close enough to tag.');return;}
      hit.caught=true;hit.root.visible=false;caught++;showToast('HIDER TAGGED  /  '+caught+' OF 5');updateHud();
      if(caught===5)endRound(true,'Every hider found. Nobody stayed off the radar.');
    }
    function scannerPulse() {
      if(selectedRole!=='seeker'||phase!=='seek')return;
      if(scannerCooldown>0){showToast('Scanner is recharging.');return;}
      scannerCooldown=12;var found=0;
      hiders.forEach(function(h,i){if(h.caught)return;if(player!.root.position.distanceTo(h.root.position)<13){if(!h.tag)addNameTag(h,'HIDER 0'+(i+1),'#d5ff4f');h.tag!.visible=true;found++;setTimeout(function(){if(h.tag)h.tag.visible=false;},1850);}});
      showToast(found?'PULSE FOUND '+found+' MOVING SIGNATURE'+(found===1?'':'S')+'.':'NO SIGNATURES IN RANGE.');
    }
    function tick(dt:number) {
      if(!player||paused||phase==='over')return;gameTime+=dt;
      var playerSpeed=playerTick(dt);
      if(phase==='prep'){phaseTime-=dt;if(phaseTime<=0){phase='hide';phaseTime=roundLength;showToast('Seekers released. Stay out of sight.');}}
      else if(phase==='hide'){phaseTime-=dt;seekerTick(dt,playerSpeed);if(phaseTime<=0)endRound(true,'The seekers ran out of time. Your disguise held.');}
      else if(phase==='seek'){phaseTime-=dt;hiderTick(dt);if(phaseTime<=0)endRound(false,'Some hiders slipped through the whole room.');}
      scannerCooldown=Math.max(0,scannerCooldown-dt);
      if(seekPingTimer>0){seekPingTimer-=dt;if(seekPingTimer<=0)document.getElementById('seek-ping')!.classList.remove('active');}
      updateCamera(dt);updateHud();
    }
    function updateHud() {
      if(!player)return;
      var min=Math.floor(Math.max(0,phaseTime)/60),sec=Math.floor(Math.max(0,phaseTime)%60),time=('0'+min).slice(-2)+':'+('0'+sec).slice(-2);
      document.getElementById('clock')!.textContent=time;document.getElementById('clock')!.classList.toggle('warn',phaseTime<10);
      document.getElementById('goal-count')!.textContent=selectedRole==='seeker'?caught+' / 5':time;
      var phaseText=phase==='prep'?'PAINT & HIDE':phase==='hide'?'SEEKERS ARE LOOKING':phase==='seek'?'FIND THE HIDERS':'';
      document.getElementById('phase-text')!.textContent=phaseText;
      document.getElementById('goal-state')!.textContent=phase==='prep'?'GET READY':phase==='hide'?'STAY HIDDEN':phase==='seek'?'TAG THEM':'';
      var ratio=phase==='prep'?1-phaseTime/prepLength:phaseTime/roundLength;document.getElementById('progress')!.style.width=Math.max(0,Math.min(100,ratio*100))+'%';
    }
    function releaseInput() {
      GameMovement.clearKeys(keys);
      jumpVelocity=0;
      drag=false;
    }
    function endRound(won:boolean,message:string) {
      if(phase==='over')return;phase='over';paused=false;stopPaintMode();
      document.getElementById('hud')!.style.display='none';document.getElementById('pause')!.style.display='none';document.getElementById('result')!.style.display='flex';
      document.getElementById('result-kicker')!.textContent=won?'ROUND COMPLETE / SURVIVOR':'ROUND COMPLETE / CAUGHT';
      document.getElementById('result-title')!.textContent=won?(selectedRole==='hider'?'YOU GOT AWAY.':'ROOM CLEARED.'):(selectedRole==='hider'?'SPOTTED.':'THEY GOT AWAY.');
      document.getElementById('result-copy')!.textContent=message;
    }
    function showToast(message:string) {
      var t=document.getElementById('toast')!;t.textContent=message;t.classList.add('show');clearTimeout(toastTimeout);
      toastTimeout=setTimeout(function(){t.classList.remove('show');},2000);
    }
    function resize() {
      var w=window.innerWidth,h=window.innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    function draw() {
      requestAnimationFrame(draw);var dt=Math.min(clock.getDelta(),.04);tick(dt);
      for(var i=0;i<characters.length;i++){var ch=characters[i];if(ch.tag)ch.tag.quaternion.copy(camera.quaternion);if(ch!==player&&ch.alive)ch.root.position.y=Math.abs(Math.sin(gameTime*6+i))*.035;}
      renderer.render(scene,camera);
    }

    createWorld();
    scene.add(new THREE.HemisphereLight(0xc7e1d0,0x4c4032,2.05));
    var sun=new THREE.DirectionalLight(0xffdcaa,2.8);sun.position.set(-8,15,5);sun.castShadow=true;
    sun.shadow.mapSize.set(1536,1536);sun.shadow.camera.left=-25;sun.shadow.camera.right=25;sun.shadow.camera.top=25;sun.shadow.camera.bottom=-25;sun.shadow.bias=-.0003;scene.add(sun);
    var fill=new THREE.DirectionalLight(0x9bc8b2,.75);fill.position.set(12,8,-6);scene.add(fill);
    resize();window.addEventListener('resize',resize);
    document.querySelectorAll<HTMLButtonElement>('.mode').forEach(function(b){b.addEventListener('click',function(){document.querySelectorAll<HTMLButtonElement>('.mode').forEach(function(x){x.classList.remove('selected');});b.classList.add('selected');selectedRole=b.dataset.role as Role;});});
    document.getElementById('play')!.addEventListener('click',initMatch);
    document.getElementById('replay')!.addEventListener('click',initMatch);
    document.getElementById('back-menu')!.addEventListener('click',function(){document.getElementById('result')!.style.display='none';document.getElementById('hud')!.style.display='none';document.getElementById('menu')!.style.display='flex';phase='menu';clearDynamicCharacters();});
    document.getElementById('resume')!.addEventListener('click',function(){paused=false;document.getElementById('pause')!.style.display='none';});
    document.getElementById('quit')!.addEventListener('click',function(){paused=false;phase='menu';stopPaintMode();clearDynamicCharacters();document.getElementById('pause')!.style.display='none';document.getElementById('hud')!.style.display='none';document.getElementById('menu')!.style.display='flex';});
    document.getElementById('brush')!.addEventListener('input',function(e){brushSize=Number((e.target as HTMLInputElement).value);});
    document.getElementById('undo')!.addEventListener('click',undoPaint);document.getElementById('wipe')!.addEventListener('click',wipePaint);
    document.getElementById('paint-tool-brush')!.addEventListener('click',function(){setPaintTool('brush');});
    document.getElementById('paint-tool-orbit')!.addEventListener('click',function(){setPaintTool('orbit');});
    document.addEventListener('keydown',function(e) {
      if(e.code==='Space')e.preventDefault();
      if(e.code==='Escape'){if(paintMode){stopPaintMode();return;}if(phase!=='menu'&&phase!=='over'){paused=!paused;if(paused)releaseInput();document.getElementById('pause')!.style.display=paused?'flex':'none';}return;}
      if(e.code==='KeyP'){if(paintMode)stopPaintMode();else startPaintMode();return;}
      if(paintMode&&e.code==='KeyB'){setPaintTool('brush');return;}
      if(paintMode&&e.code==='KeyR'){setPaintTool('orbit');return;}
      if(e.code==='KeyE'){tagNearest();return;}
      if(e.code==='KeyQ'){scannerPulse();return;}
      if(e.code==='Space'&&selectedRole==='seeker'){tagNearest();return;}
      keys[e.code]=true;
    });
    document.addEventListener('keyup',function(e){keys[e.code]=false;});
    canvas.addEventListener('pointerdown',function(e) {
      if(phase==='menu'||phase==='over'||paused)return;
      drag=true;dragLast.x=e.clientX;dragLast.y=e.clientY;
      if(paintMode){if(e.button===2)paintAt(e.clientX,e.clientY,true);else if(e.button===0&&paintTool==='brush')paintAt(e.clientX,e.clientY,false);}
      else if(selectedRole==='seeker'&&phase==='seek'&&e.button===0)tagNearest();
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',function(e) {
      var cross=document.getElementById('crosshair')!;
      if(paintMode) {
        cross.style.left=e.clientX+'px';cross.style.top=e.clientY+'px';
        if(drag&&e.buttons===2)orbitPaintCamera(e.clientX-dragLast.x,e.clientY-dragLast.y);
        else if(drag&&(e.buttons&1)) {
          if(paintTool==='orbit')orbitPaintCamera(e.clientX-dragLast.x,e.clientY-dragLast.y);
          else paintAt(e.clientX,e.clientY,false);
        }
      } else if(drag&&e.buttons===1) {
        cameraYaw-=(e.clientX-dragLast.x)*.006;cameraPitch=Math.max(-.06,Math.min(.52,cameraPitch-(e.clientY-dragLast.y)*.003));
      }
      if(drag){dragLast.x=e.clientX;dragLast.y=e.clientY;}
    });
    canvas.addEventListener('pointerup',function(){drag=false;});canvas.addEventListener('contextmenu',function(e){e.preventDefault();});
    canvas.addEventListener('wheel',function(e){if(!paintMode)return;brushSize=Math.max(8,Math.min(80,brushSize+(e.deltaY>0?-4:4)));(document.getElementById('brush') as HTMLInputElement).value=String(brushSize);},{passive:true});
    window.addEventListener('blur',releaseInput);
    document.addEventListener('visibilitychange',function(){if(document.hidden&&phase!=='menu'&&phase!=='over'){paused=true;releaseInput();document.getElementById('pause')!.style.display='flex';}});
    draw();
  }());
