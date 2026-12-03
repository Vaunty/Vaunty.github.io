import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  bakeFabricZones, createFrogOutfits, fabricUniforms, FABRIC_PART,
  FABRIC_VERTEX_DECL, FABRIC_VERTEX_MAIN, FABRIC_FRAGMENT_DECL, FABRIC_FRAGMENT_APPLY,
} from '../../src/frog-outfits.js';
import { portraits, palms } from './poses.js';
import { poseBone, mouthExpression, facePalm, correctArm } from './rig.js';
import { tailorWardrobe } from './wardrobe.js';

const rad=T.MathUtils.degToRad;
const nodes=root=>{const result={};root.traverse(n=>{result[n.name]=n;});return result;};
export async function studio() {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setClearColor(0,0);
  renderer.toneMapping=T.NeutralToneMapping;
  const scene=new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const environment=new RoomEnvironment();
  scene.environment=pmrem.fromScene(environment,.04).texture;
  scene.environmentIntensity=.52;
  environment.dispose();pmrem.dispose();
  for(const [color,power,x,y,z] of [
    [0xfff3e6,2.15,-3.6,4.6,5.2], [0xe5efff,.62,5.2,1.3,4.6],
    [0xffffff,1.6,2.8,3.6,-4.6], [0xf0fff0,.95,-3.4,2.6,-3.8],
  ]){
    const light=new T.DirectionalLight(color,power);
    light.position.set(x,y,z);scene.add(light);
  }
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [bust, donor, hands, outfits, damask]=await Promise.all([
    ...['mascot','mascot-rigged','mascot-rigged-arm-review','frog-outfits'].map(name=>loader.loadAsync('/assets/'+name+'.glb')),
    new T.TextureLoader().loadAsync('/assets/chowder-pattern.webp'),
  ]);
  damask.wrapS=damask.wrapT=T.RepeatWrapping;damask.colorSpace=T.SRGBColorSpace;
  const group=new T.Group(); scene.add(group);
  const N=nodes(bust.scene), wide=nodes(donor.scene), D=nodes(hands.scene);
  for(const asset of [bust,donor,hands])asset.scene.updateMatrixWorld(true);
  tailorWardrobe(outfits.scene,N.Base);
  // Render only the original Mascot node. Camera, the two-sided speech bubble,
  // carton, liquid and straw are separate source objects.
  group.add(N.Mascot);
  const bindError={};
  for(const name of ['Hand','Sleeves','Lips'])N[name].removeFromParent();
  N.HeadSquash.add(D.Lips);N.Lips=D.Lips;
  for(const name of ['Hand','Sleeves']){N.Mascot.add(D[name]);N[name]=D[name];}
  N.DrinkRig.visible=false;
  // The fitted arm assembly retains its complete reviewed skin and corrective
  // shapes. Move the shoulder sockets to the original wide bust's sockets.
  // The surrounding silhouette, head, visor and all outfit variants stay wide.
  D.Root.traverse(node=>{if(node.isMesh)node.visible=false;});
  N.Mascot.add(D.Root);
  for(const side of ['L','R']){
    for(const part of ['UpperArm','Forearm','Hand'])N[part+side]=D[part+side];
    const arm=N['UpperArm'+side],rightPlace=wide['UpperArm'+side].getWorldPosition(new T.Vector3());
    const oldPlace=arm.getWorldPosition(new T.Vector3());
    arm.position.copy(arm.parent.worldToLocal(rightPlace.clone()));
    arm.updateWorldMatrix(false,true);
    bindError['socket '+side]={offset:rightPlace.clone().sub(oldPlace).toArray(),error:arm.getWorldPosition(new T.Vector3()).distanceTo(rightPlace)};
  }
  const uniforms={
    ...fabricUniforms(T), uDamask:{value:damask}, uDamaskTile:{value:new T.Vector2(245,192)},
    uDamaskOffset:{value:new T.Vector2(0,0)},
  };
  const outfitMaterial=(mat)=>{
    if(mat.name!=='ChowderDamaskMat')return mat;
    const hat=new T.MeshStandardMaterial({roughness:.8});
    hat.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,uniforms);
      sh.fragmentShader='uniform sampler2D uDamask; uniform vec2 uDamaskTile;\n'+sh.fragmentShader.replace(
        '#include <color_fragment>','diffuseColor.rgb=texture2D(uDamask, gl_FragCoord.xy/uDamaskTile).rgb;');
    };
    return hat;
  };
  function material(part, options={}) {
    const m = new T.MeshPhysicalMaterial({vertexColors:true,roughness:.53,...options});
    m.customProgramCacheKey=()=>String(part);
    m.onBeforeCompile=sh=>{
      // Alpha in the authored colour attribute is a cheek-blush mask.
      let color='#if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)\n diffuseColor.rgb*=vColor.rgb;\n#endif';
      if(part!==undefined){
        Object.assign(sh.uniforms,uniforms,{uFabricPart:{value:part}});
        sh.vertexShader=FABRIC_VERTEX_DECL+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>'+FABRIC_VERTEX_MAIN);
        sh.fragmentShader=FABRIC_FRAGMENT_DECL+sh.fragmentShader;
        color+=FABRIC_FRAGMENT_APPLY;
      }
      sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',color);
    };
    return m;
  }
  N.Head.material=material(undefined,{roughness:.62});
  N.Lips.material=material(undefined,{color:0xfbf3ee,roughness:.60,envMapIntensity:.42});
  N.VisorFrame.material=material(undefined,{roughness:.3,clearcoat:.55,clearcoatRoughness:.12});
  N.VisorLenses.material=material(undefined,{roughness:.25,clearcoat:1,clearcoatRoughness:.06});
  for(const [name,part] of [['Base',FABRIC_PART.body],['Sleeves',FABRIC_PART.sleeves],['Hand',FABRIC_PART.arms]]){
    N[name].material=material(part,{roughness:name==='Hand'?.58:.86,envMapIntensity:name==='Hand'?.70:.24});
    if(name==='Base'){
      bakeFabricZones(T,N[name],part,N.Mascot);
    }else{
      // The corrected review arm is slimmer, but the torso uses wide-outfit
      // art. Preserve the wide bind-space print coordinates through the pose
      // so e.g. Numbuh 5's white stripes still meet the shoulders and cuffs.
      const fabric=wide[name].geometry, geometry=N[name].geometry;
      if(fabric.index.count!==geometry.index.count || fabric.index.array.some((v,i)=>v!==geometry.index.array[i])){
        throw Error('Wide/review garment topology differs on '+name);
      }
      bakeFabricZones(T,wide[name],part,wide.Mascot);
      for(const k of ['fabricPos','fabricZone'])geometry.setAttribute(k,fabric.getAttribute(k));
    }
  }
  const cloth=createFrogOutfits({THREE:T,nodes:N,uniforms,load:(_url,onLoad)=>onLoad(outfits),
    reduced:()=>true,stylise:outfitMaterial});
  if(cloth.body!=='wide')throw Error('Portrait wardrobe must use the original wide bust');
  const mouth=mouthExpression(N.Lips);
  const arms=Object.fromEntries(['UpperArmL','UpperArmR','ForearmL','ForearmR','HandL','HandR'].map(k=>[k,N[k].quaternion.clone()]));
  const localPalms={L:new T.Vector3(-.9031,.1256,-.4106),R:new T.Vector3(.8442,-.0585,-.5328)};
  for(const side of ['L','R'])localPalms[side].applyQuaternion(N['Hand'+side].getWorldQuaternion(new T.Quaternion()).invert());
  const homeHead=N.HeadTrack.quaternion.clone(), homeVisor=N.Visor.quaternion.clone();
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,30);
  camera.position.set(0,.37,8);camera.lookAt(0,.17,0);camera.updateMatrixWorld();
  const point=new T.Vector3(), projected=new T.Vector3();
  function cameraFit(){
    const bounds=new T.Box3();
    group.traverseVisible(mesh=>{
      if(!mesh.isMesh)return;
      if(mesh.isSkinnedMesh)mesh.skeleton.update();
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        mesh.getVertexPosition(i,point);
        projected.copy(point).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        bounds.expandByPoint(projected);
      }
    });
    const mid=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
    const half=Math.max(size.x,size.y)*.531;
    camera.left=mid.x-half;camera.right=mid.x+half;camera.top=mid.y+half;camera.bottom=mid.y-half;
    camera.updateProjectionMatrix();
  }
  function render(world,tab,size,angle=0){
    const pose=portraits[tab]; if(!pose)throw Error('Invalid pose '+tab);
    group.rotation.set(0,0,0);
    for(const [k,q] of Object.entries(arms))N[k].quaternion.copy(q);
    N.HeadTrack.quaternion.copy(homeHead);
    N.Visor.quaternion.copy(homeVisor);
    group.updateMatrixWorld(true);
    cloth.setEffect(world==='base'?null:world);cloth.update(1);
    const left=world==='transmutation' && ['industry','research','research_resume','experience'].includes(tab)
      ? [[.76,-.44,.48],[-.02,-.77,.64]] : pose.left;
    for(const [side,dirs] of [['L',left],['R',pose.right]]){
      poseBone(N['UpperArm'+side],N['Forearm'+side],dirs[0]);
      poseBone(N['Forearm'+side],N['Hand'+side],dirs[1]);
      const palm=palms[tab]?.[side];
      if(palm)facePalm(N['Forearm'+side],N['Hand'+side],localPalms[side],palm);
      const point=tab==='research_resume'&&side==='R';
      correctArm(N,side,dirs,palm,point);
    }
    N.HeadTrack.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(...pose.head.map(rad),'YXZ')));
    mouth(pose);
    group.rotation.y=rad(pose.turn+angle);
    group.updateMatrixWorld(true);
    cameraFit();
    renderer.setSize(size,size,false);
    uniforms.uDamaskTile.value.set(size*.20,size*.157);
    renderer.render(scene,camera);
    return renderer.domElement.toDataURL('image/png').split(',')[1];
  }
  return {render,bindError};
}
