import * as T from 'three';

const worldPosition = bone => bone.getWorldPosition(new T.Vector3());
const worldRotation = bone => bone.getWorldQuaternion(new T.Quaternion());
const matrixRotation = (bone, rotation) => {
  bone.quaternion.copy(worldRotation(bone.parent).invert().multiply(rotation));
  bone.updateWorldMatrix(false,true);
};
const shape = (mesh, name, value) => {
  mesh.morphTargetInfluences[mesh.morphTargetDictionary[name]] = value;
};

export function poseBone(bone, child, direction) {
  bone.updateWorldMatrix(true,true);
  const from=worldPosition(child).sub(worldPosition(bone)).normalize();
  const target=new T.Vector3(...direction).normalize();
  const delta=new T.Quaternion().setFromUnitVectors(from,target);
  matrixRotation(bone,delta.multiply(worldRotation(bone)));
}

// Share pronation between the forearm and wrist. The rotation axis passes
// through the wrist so the skin stays attached while the palm opens.
export function facePalm(lower,hand,restPalm,desired){
  const axis=worldPosition(hand).sub(worldPosition(lower)).normalize();
  const handWorld=worldRotation(hand);
  const current=restPalm.clone().applyQuaternion(handWorld).projectOnPlane(axis).normalize();
  const target=new T.Vector3(...desired).projectOnPlane(axis).normalize();
  const angle=T.MathUtils.clamp(Math.atan2(axis.dot(current.clone().cross(target)),current.dot(target)),-1.6,1.6);
  const lowerWorld=worldRotation(lower);
  for(const [bone,q,fraction] of [[lower,lowerWorld,.70],[hand,handWorld,1]]){
    const turn=new T.Quaternion().setFromAxisAngle(axis,angle*fraction);
    matrixRotation(bone,turn.multiply(q));
  }
}

// These source data and drivens are shared with the approved live arm-review
// rig. They are evaluated once per still, including the raised sleeve cap.
export function correctArm(N,side,dirs,palm,point){
  const spec=N.Hand.userData.armShapes;
  const hold=spec.holdElbowBend[side], {ArmBend,ArmRelax}=spec.keyBends;
  const bend=T.MathUtils.radToDeg(new T.Vector3(...dirs[0]).angleTo(new T.Vector3(...dirs[1])));
  const towards=T.MathUtils.smoothstep(hold-bend,0,hold-ArmBend);
  const relaxed=T.MathUtils.smoothstep(ArmBend-bend,0,ArmBend-ArmRelax);
  for(const [mesh,prefix] of [[N.Hand,'Arm'],[N.Sleeves,'Sleeve']]){
    shape(mesh,prefix+'Relax.'+side,relaxed);
    shape(mesh,prefix+'Bend.'+side,towards-relaxed);
  }
  const shoulder=N.Sleeves.userData.sleeveShapes.shoulder;
  const upper=N['UpperArm'+side],skeleton=N.Sleeves.skeleton;
  const inverse=skeleton.boneInverses[skeleton.bones.indexOf(upper)];
  const delta=upper.matrixWorld.clone().multiply(inverse);
  for(const [part,key] of [['crown','SleeveCrown'],['dome','SleeveDome']]){
    const ref=shoulder[part][side],p=new T.Vector3(...ref.point);
    const rise=(p.clone().applyMatrix4(delta).y-p.y)/ref.rise, r=shoulder.ramp;
    const w=(rise<r?rise*rise/(2*r):rise-r/2)/(1-r/2);
    shape(N.Sleeves,key+'.'+side,rise<=0?0:Math.min(shoulder.max,w));
  }
  shape(N.Hand,'ArmLine.'+side,1);
  shape(N.Hand,'WristRelax.'+side,point?0:.85);
  shape(N.Hand,'HandRelax.'+side,point?0:1);
  shape(N.Hand,'HandCurl.'+side,point||palm?0:.12);
  shape(N.Hand,'HandOpen.'+side,palm&&!point?1:0);
  if(side==='R')shape(N.Hand,'HandPoint.R',point?1:0);
}

// The original and polished lip surfaces have the same neutral geometry. Use
// the review surface's terracotta parting line, and its expression normals.
// Broader editorial poses also flex the corners, with smoothly changed normals.
export function mouthExpression(mesh) {
  const geometry=mesh.geometry, source=geometry.attributes.position;
  const authored=source.clone(), normal=geometry.attributes.normal, homeNormal=normal.clone();
  const v=new T.Vector3();
  return pose=>{
    shape(mesh,'Smile',Math.max(0,pose.smile)*.95);
    shape(mesh,'Smirk',Math.max(0,pose.crook)*.85);
    shape(mesh,'Effort',Math.max(0,-pose.smile)*.90);
    shape(mesh,'Pucker',Math.max(0,-pose.crook)*.55);
    for(let i=0;i<source.count;i++){
      const x=authored.getX(i),y=authored.getY(i),z=authored.getZ(i), u=x/.755, edge=Math.abs(u);
      const corner=.091*pose.smile*edge**1.85 + .078*pose.crook*u;
      const dYdx=(.091*pose.smile*1.85*Math.sign(u)*edge**.85+.078*pose.crook)/.755;
      const lower=1-T.MathUtils.smoothstep(y,.308,.36);
      const jaw=.052*pose.open*lower*(1-edge*edge);
      source.setXYZ(i,x,y+corner-jaw,z-jaw*.20);
      v.fromBufferAttribute(homeNormal,i);v.x-=dYdx*v.y;v.normalize();normal.setXYZ(i,v.x,v.y,v.z);
    }
    source.needsUpdate=normal.needsUpdate=true;
    geometry.computeBoundingSphere();
  };
}
