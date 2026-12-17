// MediaPipe landmark pairs use the left side as the base. A working leg is selected explicitly.
const trunk = {points:[23,11], focus:'torso', tolerance:12, side:null};
const shin = {points:[25,27], focus:'shin', tolerance:11, leg:true, vertical:true};
export const recoveryMoves = {
  'Seated leg extension': {
    ...trunk, vertical:true, action:'Extend',
    tip:'Sit tall on a chair. Slowly straighten one knee without swinging the leg.',
    setup:'Side view · Show your shoulder and hip.',
    correction:'Your torso tilted. Pause and return to your upright start.'
  },
  'Straight-leg raise': {
    points:[23,25,27], focus:'knee angle', tolerance:12, leg:true, action:'Lift leg',
    tip:'Support yourself on your elbows. Bend the resting knee and gently lift the straight leg.',
    setup:'Side view · Face the working leg toward the camera. Show hip to ankle.',
    correction:'Your knee angle changed. Lower the leg and reset before lifting again.'
  },
  'Supine hamstring stretch': {
    ...trunk, vertical:false, action:'Extend',
    tip:'Lie back with knees bent. Support the thigh behind the leg, away from the knee joint. Gently straighten the knee.',
    setup:'Side view · Show your shoulder and hip on the mat.',
    correction:'Your torso tilted. Ease off and settle back onto the mat.'
  },
  Pendulum: {
    ...trunk, action:'Swing',
    tip:'Lean on a stable table with one hand. Let the other arm hang and swing gently forward and back.',
    setup:'Side view · Show your hip and shoulder in the supported lean.',
    correction:'Your torso angle changed. Pause and reset your supported lean.'
  },
  'Crossover arm stretch': {
    points:[11,12], focus:'shoulder line', tolerance:9, vertical:false, action:'Across',
    tip:'Relax the shoulders. Guide one arm across your chest by the upper arm, away from the elbow.',
    setup:'Front view · Keep both shoulders in frame.',
    correction:'Your shoulder line tilted. Ease off and relax your shoulders.'
  },
  'Ankle alphabet': {
    ...shin, action:'Trace A',
    tip:'Sit with feet clear of the floor. Trace small letters with your big toe. The demo shows A.',
    setup:'Side view · Show knee and ankle. Checks shin movement only, not letter shapes.',
    correction:'Your shin moved. Pause and try a smaller ankle motion.'
  },
  'Towel curls': {
    ...shin, action:'Gather',
    tip:'Sit with feet flat. Use your toes to gather the towel toward you, then relax.',
    setup:'Side view · Show knee and ankle. Checks shin movement only, not toe grip.',
    correction:'Your lower leg shifted. Reset your foot and let the toes gather the towel.'
  },
  'Heel cord stretch': {
    points:[29,31], focus:'foot angle', tolerance:12, leg:true, vertical:false, action:'Lean in',
    tip:'Face a wall with the working leg straight behind you. Keep both heels down as your hips move forward.',
    setup:'Side view · Select the back leg. Show heel and toes clearly. Floor contact is not measured.',
    correction:'Your foot angle changed. Ease back and check that your heel is down.'
  },
  'Seated rotation stretch': {
    ...trunk, vertical:true, action:'Turn',
    tip:'Sit on the floor with one leg crossed over the other. Support yourself with a hand behind you and turn gently toward the bent knee.',
    setup:'Front view · Show shoulders and hips. Checks leaning, not rotation depth.',
    correction:'You may be leaning. Ease back to centre and keep both hips grounded.'
  },
  'Knee to chest': {
    ...trunk, vertical:false, action:'Draw in',
    tip:'Lie on your back. Hold one shin and gently bring that knee toward your chest.',
    setup:'Side view · Show your shoulder and hip on the mat.',
    correction:'Your torso tilted. Ease off and settle back onto the mat.'
  },
  'Bird dog': {
    ...trunk, vertical:false, action:'Reach',
    tip:'Start on hands and knees. Reach one arm forward, then extend the opposite leg while keeping your back steady.',
    setup:'Side view · Show your shoulder and hip on all fours.',
    correction:'Your trunk tilted. Lower the reaching limbs and reset on hands and knees.'
  }
};

const reach = ([x,y],length,degrees) => {
  const angle = degrees*Math.PI/180;
  return [x+length*Math.cos(angle),y+length*Math.sin(angle)];
};

export function drawRecovery(ctx,name,t) {
  const skin = '#edb68c', shirt = '#72d8c3', lime = '#c5f76a', far = '#557970', light = '#edf5ef';
  function line(color,width,...points) {
    ctx.beginPath(); ctx.strokeStyle=color; ctx.lineWidth=width;
    points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.stroke();
  }
  function dot([x,y],r,color) {
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=color; ctx.fill();
  }
  function body(hip,shoulder,head,face=1,lying=false) {
    line(skin,10,shoulder,head);
    line(shirt,24,hip,shoulder);
    dot(hip,12,'#345751');
    dot(head,13,skin);
    const [x,y] = head;
    if (lying) {
      line('#354747',8,[x-9,y-6],[x-9,y+6]);
      dot([x+2,y-12],3,skin);
      dot([x-2,y-7],1.6,'#263934');
    } else {
      dot([x+face*12,y],3,skin);
      line('#354747',8,[x-8,y-8],[x+6,y-10]);
      for (const direction of face ? [face] : [-1,1]) dot([x+direction*7,y-2],1.6,'#263934');
    }
  }
  function leg(h,k,a,foot,back=false) {
    line(back ? far : '#8fb6ad',12,k,a);
    line(back ? '#34534e' : '#496f69',17,h,k);
    line(back ? far : light,8,a,foot);
  }
  function arm(s,e,w,back=false) {
    line(back ? far : skin,10,s,e,w);
    line(back ? far : '#42a892',13,s,[(s[0]+e[0])/2,(s[1]+e[1])/2]);
  }
  ctx.clearRect(0,0,320,214);
  ctx.lineCap=ctx.lineJoin='round';
  line('#526d60',2,[14,196],[306,196]);
  let marker;
  if (['Seated leg extension','Ankle alphabet','Towel curls'].includes(name)) {
    const air = name==='Ankle alphabet', y = air ? 113 : 134;
    const h=[104,y], k=[158,y], a=reach(k,56,name==='Seated leg extension' ? 90-86*t : 90);
    line(far,5,[86,193],[86,y+10],[134,y+10],[134,193]);
    line('#a8bbb6',6,[79,y+8],[143,y+8]);
    leg(h,[142,y],[136,y+56],[150,y+57],true);
    body(h,[102,y-62],[106,y-87]);
    let foot = reach(a,21,4-(name==='Seated leg extension' ? 86*t : 0));
    if (air || name==='Towel curls') {
      dot([239,86],51,'#2a4036');
      dot([239,86],48,'#15241c');
    }
    if (air) {
      // Trace a projected A with the toe while the shin stays still.
      const path=[[12,11],[19,-10],[26,11],[22,1],[15,1]], i=Math.min(3,Math.floor(t*4));
      foot=a.map((v,j)=>v+path[i][j]+(path[i+1][j]-path[i][j])*(4*t-i));
      line(far,1,...path.map(([x,y])=>[x+a[0],y+a[1]]));
      const zoom = ([x,y]) => [239+(x-19)*3,86+y*3];
      line(far,4,...path.map(zoom));
      line(lime,3,...path.slice(0,i+1).map(zoom),zoom([foot[0]-a[0],foot[1]-a[1]]));
      dot(zoom([foot[0]-a[0],foot[1]-a[1]]),5,lime);
    }
    if (name==='Towel curls') {
      line('#fbb574',4,[164,193],[180-6*t,193],[188-6*t,193-8*t],[197-6*t,193],[222-12*t,193]);
      foot=[177-7*t,189-3*t];
      line(light,5,foot,[184-10*t,190]);
      line('#fbb574',6,[202,106],[245-14*t,106],[256-11*t,106-14*t],[268-11*t,106],[278-8*t,106]);
      line(skin,15,[211,61],[210,96],[239-8*t,91-7*t]);
      line(lime,9,[237-8*t,91-7*t],[255-21*t,99]);
    }
    leg(h,k,a,foot);
    arm([103,y-60],[108,y-25],[134,y-10]);
    marker = name==='Seated leg extension' ? k : foot;
  } else if (['Straight-leg raise','Supine hamstring stretch','Knee to chest'].includes(name)) {
    const raise=name==='Straight-leg raise', chest=name==='Knee to chest';
    const h=[139,182], s=raise ? [83,151] : [76,182];
    const k=reach(h,57,raise ? -21*t : chest ? -73-43*t : -103);
    const a=reach(k,55,raise ? -21*t : chest ? 51-36*t : 13-110*t);
    if (chest) leg(h,[196,184],[251,188],[254,170],true);
    else leg(h,[185,146],[220,190],[239,191],true);
    body(h,s,raise ? [62,135] : [50,182],raise ? 1 : 0,!raise);
    leg(h,k,a,reach(a,17,raise ? -83-21*t : chest ? -27-36*t : -60-110*t));
    if (raise) arm(s,[83,190],[118,190]);
    else {
      const grip=chest ? reach(k,13,51-36*t) : reach(h,40,-103);
      arm(s,[s[0]+(grip[0]-s[0])*.4-9,grip[1]+3],grip);
    }
    marker=raise ? a : k;
  } else if (name==='Bird dog') {
    const h=[128,121], s=[193,121], angle=90-90*Math.min(1,t*2);
    const hand=reach(s,70,angle), lift=Math.max(0,2*t-1);
    leg(h,[128,187],[74,188],[57,191],true);
    arm(s,[192,156],[192,190],true);
    const k=reach(h,60,90+90*lift), a=reach(k,49,180);
    leg(h,k,a,reach(a,15,180));
    body(h,s,[219,132]);
    arm(s,reach(s,35,angle),hand);
    marker=a;
  } else if (name==='Pendulum') {
    const h=[109,107], s=[162,73], angle=105-30*t;
    line(far,6,[223,193],[223,111],[269,111],[269,193]);
    line('#a8bbb6',5,[207,111],[282,111]);
    arm(s,[192,89],[219,106],true);
    leg(h,[94,146],[72,189],[89,191],true);
    leg(h,[138,145],[129,189],[148,191]);
    body(h,s,[185,61]);
    marker=reach(s,72,angle);
    arm(s,reach(s,36,angle),marker);
  } else if (name==='Heel cord stretch') {
    const h=reach([85,190],103,-55+8*t), s=reach(h,61,-75+7*t);
    line(far,6,[233,19],[233,194]);
    leg(h,[196+14*t,142],[196,189],[215,191],true);
    leg(h,reach([85,190],51,-55+8*t),[85,190],[105,191]);
    body(h,s,reach(s,25,-74));
    arm(s,[192+8*t,67+18*t],[225,54]);
    marker=[85,190];
  } else if (name==='Crossover arm stretch') {
    const left=[125,69], right=[195,69], elbow=[139+48*t,104-27*t];
    line(far,31,[143,147],[137,180]);
    line(far,31,[177,147],[183,180]);
    body([160,145],[160,70],[160,37],0);
    line(shirt,44,[160,71],[160,134]);
    line(shirt,25,left,right);
    marker=[elbow[0]+20+18*t,elbow[1]+32-40*t];
    arm(left,elbow,marker);
    arm(right,[188,117],[(left[0]+elbow[0])*.5+4,(left[1]+elbow[1])*.5+5]);
  } else if (name==='Seated rotation stretch') {
    const h=[147,182], s=[147,106], shoulder=[123+36*t,107];
    leg(h,[200,185],[256,188],[259,169],true);
    arm([169-25*t,108],[122-12*t,147],[101,190],true);
    body(h,s,[147+6*t,76],t);
    line(shirt,21,shoulder,[171-20*t,106]);
    leg(h,[181,131],[206,189],[224,191]);
    arm(shoulder,[154+24*t,143],[181+12*t,137]);
    marker=shoulder;
  }
  dot(marker,8,'#c5f76a44');
  dot(marker,4,lime);
}
