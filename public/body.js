import * as T from './three.module.js';
export function figure(canvas,select){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setSize(600,600,false);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-3,3,3,-3,.1,30);
  camera.position.z=9;
  const body=new T.Group(),sun=new T.DirectionalLight(0xffffff,2.6);
  sun.position.set(2,5,5); scene.add(body,sun,new T.HemisphereLight(0xffffff,0x46675d,1.7));
  const geo=new T.SphereGeometry(1,32,24);
  function part(name,x,y,z,w,h,d,tilt=0){
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial());
    mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.z=tilt;body.add(mesh);
  }
  part('',0,2.29,0,.36,.48,.38);
  part('',0,1.82,0,.24,.37,.24);
  part('Core',0,.91,0,.67,.97,.34);
  part('Legs',0,.05,0,.64,.44,.37);
  for(const s of [-1,1]){
    part('Chest',s*.37,1.39,.23,.39,.33,.18,s*.13);
    part('Back',s*.34,1.26,-.19,.45,.6,.21,-s*.26);
    for(let i=0;i<3;i++) part('Core',s*.18,.91-i*.27,.29,.17,.15,.09);
    part('Shoulders',s*.87,1.51,0,.32,.34,.32);
    for(const side of [-1,1]) part(side===1?'Biceps':'Triceps',s*1.02,1.06,side*.1,.204,.4,.14,s*.31);
    part('',s*1.3,.38,0,.17,.48,.17,s*.46);
    part('',s*1.53,-.12,0,.14,.24,.13,s*.32);
    part('Legs',s*.39,-.61,0,.3,.87,.34,s*.09);
    part('Legs',s*.46,-1.38,0,.19,.23,.21);
    part('Legs',s*.48,-1.93,-.04,.21,.65,.22);
    part('',s*.48,-2.57,.12,.19,.14,.37);
  }
  const paint=()=>renderer.render(scene,camera);
  let start;
  canvas.onpointerdown=e=>{start=[e.clientX,body.rotation.y];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(start){body.rotation.y=start[1]+(e.clientX-start[0])*.02;paint()}};
  canvas.onpointercancel=()=>start=null;
  canvas.onpointerup=e=>{
    const tap=start&&Math.abs(e.clientX-start[0])<6;start=null;
    if(!tap)return;
    const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
    const hit=ray.intersectObjects(body.children)[0]?.object.name;
    if(hit) select(hit);
  };
  return {highlight(g){
    body.rotation.y=['Back','Triceps'].includes(g)?Math.PI:0;
    for(const mesh of body.children)mesh.material.color.set(mesh.name===g?0xc5f76a:mesh.name?0x72978b:0x425955);
    paint();
  },dispose(){geo.dispose();for(const mesh of body.children)mesh.material.dispose();renderer.dispose()}};
}
