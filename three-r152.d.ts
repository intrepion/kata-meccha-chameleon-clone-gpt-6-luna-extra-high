// Only the Three.js r152 APIs used by this game. Runtime remains vendor-three.min.js.
declare namespace MecchaThree {
  type ColorInput = string | number | Color;
  class Vector2 { constructor(x?:number,y?:number); x:number; y:number; set(x:number,y:number):this }
  class Vector3 {
    constructor(x?:number,y?:number,z?:number);
    x:number;y:number;z:number; set(x:number,y:number,z:number):this;setY(y:number):this;
    clone():Vector3;sub(v:Vector3):this;add(v:Vector3):this;normalize():this;length():number;
    distanceTo(v:Vector3):number;distanceToSquared(v:Vector3):number;dot(v:Vector3):number;applyEuler(e:Euler):this;
  }
  class Euler { x:number;y:number;z:number;set(x:number,y:number,z:number):this }
  class Quaternion { copy(q:Quaternion):this }
  class Color { constructor(input?:ColorInput);r:number;g:number;b:number;getHexString():string;set(input:ColorInput):this }
  class Object3D {
    position:Vector3;scale:Vector3;rotation:Euler;quaternion:Quaternion;
    visible:boolean;castShadow:boolean;receiveShadow:boolean;userData:Record<string,unknown>;
    add(...objects:Object3D[]):this; remove(...objects:Object3D[]):this;
  }
  class Group extends Object3D {}
  class Scene extends Object3D { background:Color|null;fog:FogExp2|null }
  class FogExp2 { constructor(color:ColorInput,density?:number) }
  class PerspectiveCamera extends Object3D {
    constructor(fov?:number,aspect?:number,near?:number,far?:number);aspect:number;
    lookAt(target:Vector3):void;updateMatrixWorld(force?:boolean):void;updateProjectionMatrix():void;
  }
  class PointLight extends Object3D { constructor(color?:ColorInput,intensity?:number,distance?:number,decay?:number) }
  class HemisphereLight extends Object3D { constructor(sky?:ColorInput,ground?:ColorInput,intensity?:number) }
  class DirectionalLight extends Object3D {
    constructor(color?:ColorInput,intensity?:number);
    shadow:{ mapSize:Vector2;camera:{left:number;right:number;top:number;bottom:number};bias:number };
  }
  class Clock { getDelta():number }
  class BufferGeometry { dispose():void }
  class BoxGeometry extends BufferGeometry { constructor(width?:number,height?:number,depth?:number) }
  class SphereGeometry extends BufferGeometry { constructor(radius?:number,widthSegments?:number,heightSegments?:number) }
  class CylinderGeometry extends BufferGeometry { constructor(radiusTop?:number,radiusBottom?:number,height?:number,radialSegments?:number) }
  class PlaneGeometry extends BufferGeometry { constructor(width?:number,height?:number) }
  class CapsuleGeometry extends BufferGeometry { constructor(radius?:number,length?:number,capSegments?:number,radialSegments?:number) }
  class CanvasTexture {
    constructor(canvas:HTMLCanvasElement); colorSpace:string; wrapS:number;wrapT:number;repeat:Vector2;
    anisotropy:number;needsUpdate:boolean;dispose():void;
  }
  class MeshStandardMaterial {
    constructor(options?:{color?:ColorInput;roughness?:number;map?:CanvasTexture});
    emissive:Color;emissiveIntensity:number;map:CanvasTexture|null;needsUpdate:boolean;dispose():void;
  }
  class SpriteMaterial { constructor(options?:{map?:CanvasTexture;transparent?:boolean;depthTest?:boolean}) }
  class Sprite extends Object3D { constructor(material?:SpriteMaterial) }
  class Mesh extends Object3D { constructor(geometry:BufferGeometry,material:MeshStandardMaterial);geometry:BufferGeometry;material:MeshStandardMaterial }
  class Raycaster {
    far:number;set(origin:Vector3,direction:Vector3):void;setFromCamera(pointer:Vector2,camera:PerspectiveCamera):void;
    intersectObjects<T extends Object3D>(objects:T[],recursive?:boolean):{distance:number;object:T;uv?:Vector2}[];
  }
  class WebGLRenderer {
    constructor(options:{canvas:HTMLCanvasElement;antialias?:boolean;alpha?:boolean});
    shadowMap:{enabled:boolean;type:number};outputColorSpace:string;toneMapping:number;toneMappingExposure:number;
    capabilities:{getMaxAnisotropy():number};
    setPixelRatio(ratio:number):void;setSize(width:number,height:number,updateStyle?:boolean):void;render(scene:Scene,camera:PerspectiveCamera):void;
  }
  const PCFSoftShadowMap:number, SRGBColorSpace:string, ACESFilmicToneMapping:number, RepeatWrapping:number;
}
interface Window {
  THREE?: typeof MecchaThree;
  GameMovement?: MovementAPI;
}
