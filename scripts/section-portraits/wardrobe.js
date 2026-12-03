import * as T from 'three';

// Full-length costume pieces hang in empty space on a legless subject. Tailor
// just the studio copies to the real bust surface; the live wardrobe is intact.
export function tailorWardrobe(library, shirt) {
  const ray=new T.Raycaster(), cache=new Map();
  const origin=new T.Vector3(), direction=new T.Vector3();
  function surfaceRadius(x,y,z){
    const angle=Math.atan2(z,x);
    const a=Math.round(angle*50), h=Math.round(y*100), key=a+'/'+h;
    if(!cache.has(key)){
      const cos=Math.cos(a/50), sin=Math.sin(a/50);
      origin.set(cos*4,h/100,sin*4); direction.set(-cos,0,-sin);
      ray.set(origin,direction);
      const hit=ray.intersectObject(shirt,false)[0];
      cache.set(key,hit?Math.hypot(hit.point.x,hit.point.z):Math.hypot(x,z));
    }
    return cache.get(key);
  }
  const wavePanel=library.getObjectByName('Outfit_last-call').children.find(
    item=>item.name.includes('GintokiYukata')&&item.userData.body==='wide');
  // The hanging panel is the below-waist continuation of the wave kimono.
  // The exact wave fabric is already painted on the remaining bust itself.
  wavePanel?.removeFromParent();
  // The full-body automail outfit also includes a rigid left-arm cuff for
  // its longer rest arm. The bust's fitted sleeve already carries the matching
  // crimson cuff in its fabric shader. The rigid ring floats at a raised elbow.
  const wideCuff=library.getObjectByName('Outfit_transmutation').children.find(
    item=>item.name.includes('EdLeftCuff')&&item.userData.body==='wide');
  wideCuff?.removeFromParent();
  const point=new T.Vector3();
  library.traverse(mesh=>{
    if(!mesh.isMesh||mesh.userData.body!=='wide')return;
    const name=mesh.name;
    const gintoki=/Gintoki(?:Belt|Buckle|Obi)|Bokuto/.test(name);
    const edward=/EdCoat(?!Hood)|EdBelt|EdChain/.test(name);
    if(!gintoki&&!edward)return;
    const geometry=mesh.geometry.clone(), p=geometry.attributes.position;
    mesh.geometry=geometry;
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i);
      const {x,y,z}=point;
      let newY=y, radial=1;
      if(gintoki){
        if(name.includes('Bokuto')){
          newY=y+.25+Math.max(0,-y-.80)*.51;
          radial=.94;
        }else{
          newY=y+.26+Math.max(0,-y-1.03)*.30;
          radial=.93;
        }
      }else{
        const k=T.MathUtils.smoothstep(-y,.12,.98);
        newY=y-(y+.18)*.52*k;
        if(k>0){
          const r=Math.hypot(x,z), s=surfaceRadius(x,newY,z);
          const ease=T.MathUtils.smoothstep(-y,.24,.98);
          const fitted=T.MathUtils.clamp(r,s+.018,s+.072);
          radial=T.MathUtils.lerp(1,fitted/Math.max(.001,r),ease);
        }
      }
      p.setXYZ(i,x*radial,newY,z*radial);
    }
    p.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
