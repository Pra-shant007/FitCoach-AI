// Left-side MediaPipe landmarks. The corresponding right-side index is one greater.
const shoulder = 11, elbow = 13, wrist = 15, hip = 23, knee = 25, ankle = 27, heel = 29, toe = 31;
const arm = [shoulder, elbow, wrist], leg = [hip, knee, ankle], trunk = [shoulder, hip, knee];
const raise = [hip, shoulder, elbow];
const upperArm = {
  points:[shoulder,elbow], focus:'Upper-arm position', correction:'Keep your upper arm in its starting position.',
  praise:'Your upper arm stayed steady.'
};
const torso = {
  points:[hip,shoulder], focus:'Torso position', correction:'Your torso is rocking. Hold its starting angle.',
  praise:'Your torso stayed steady.'
};
const foot = {
  points:[heel,toe], focus:'Foot angle', correction:'Your foot is tipping. Keep the whole foot planted.',
  praise:'Your foot angle stayed steady through the rep.', tolerance:12
};
const bodyLine = {
  points:[shoulder,hip,ankle], target:180, focus:'Body alignment', correction:'Bring your hips back in line with your shoulders and ankles.',
  praise:'Your shoulders, hips and ankles stayed aligned.'
};
const elbowBend = {
  points:arm, focus:'Elbow bend', correction:'Keep the same soft bend in your elbow as you raise and lower.',
  praise:'Your elbow angle stayed consistent.'
};
const kneeBend = {
  points:leg, focus:'Knee bend', correction:'Keep the starting bend in your knees as you move your hips back.',
  praise:'Your knee bend stayed consistent through the hinge.'
};
const thigh = {
  points:[hip,knee], focus:'Thigh position', correction:'Your thigh is lifting. Keep it resting on the seat.',
  praise:'Your thigh stayed steady as the knee extended.'
};
function exercise(name, group, motion, limits, check, setup) {
  return {name, group, motion, limits, check, setup};
}
export const exercises = {
  chestPress:exercise('Seated chest press','Gym machines',arm,[100,155],torso,'Place the camera side-on so your shoulder, elbow, hand and hip are visible. Start with handles near your chest, press forward, then return.'),
  legPress:exercise('Seated leg press','Gym machines',leg,[105,155],torso,'Set the camera side-on with your hip, knee and ankle visible. Start with bent knees, press the platform away, then return under control.'),
  legExtension:exercise('Leg extension machine','Gym machines',leg,[105,155],thigh,'Sit side-on with the roller above your ankles. Start with knees bent, raise the roller, then lower it under control.'),
  curl:exercise('Bicep curl','Arms',arm,[150,55],upperArm,'Stand side-on with your working arm extended and your shoulder, elbow and wrist visible.'),
  hammer:exercise('Hammer curl','Arms',arm,[150,55],upperArm,'Stand side-on, palms facing in. Start with your camera-side arm extended.'),
  seatedCurl:exercise('Seated dumbbell curl','Arms',arm,[150,55],upperArm,'Sit side-on. Let the working arm hang beside the seat, in full view.'),
  extension:exercise('Overhead triceps extension','Arms',arm,[150,90],upperArm,'Stand side-on with your arm extended overhead. Keep your hand in frame as you lower it behind your head.'),
  kickback:exercise('Triceps kickback','Arms',arm,[100,150],upperArm,'Hinge side-on. Hold the upper arm beside your torso and start with the elbow bent.'),
  press:exercise('Shoulder press','Shoulders & back',arm,[100,150],torso,'Stand side-on with elbows bent and hands at shoulder height. Frame your hips and raised hands.'),
  frontRaise:exercise('Dumbbell front raise','Shoulders & back',raise,[25,75],elbowBend,'Stand side-on, arms down with a soft elbow bend. Lift forward toward shoulder height.'),
  lateralRaise:exercise('Dumbbell lateral raise','Shoulders & back',raise,[25,75],elbowBend,'Face the camera with arms by your sides. Lift out to the sides toward shoulder height.'),
  row:exercise('Bent-over dumbbell row','Shoulders & back',arm,[150,85],torso,'Hinge side-on with arms hanging down. Keep hips and hands visible as you pull the elbows back.'),
  squat:exercise('Squat','Legs',leg,[165,100],foot,'Stand side-on and frame your hips through your toes. Start standing, then squat and return.'),
  goblet:exercise('Goblet squat','Legs',leg,[165,100],foot,'Hold the weight at your chest. Start standing side-on with the whole near foot in frame.'),
  chair:exercise('Chair sit-to-stand','Legs',leg,[105,160],foot,'Sit side-on on a stable chair, feet planted. Stand up, then sit back down.'),
  kneeExtension:exercise('Seated knee extension','Legs',leg,[105,155],thigh,'Sit side-on with the camera-side knee bent. Extend that leg and lower it again.'),
  hinge:exercise('Hip hinge','Legs',trunk,[155,110],kneeBend,'Stand side-on with softly bent knees. Send your hips back and return to standing.'),
  rdl:exercise('Dumbbell Romanian deadlift','Legs',trunk,[155,110],kneeBend,'Stand side-on holding dumbbells near your thighs, knees softly bent. Frame shoulders through ankles.'),
  pushup:exercise('Push-up','Chest',arm,[155,95],bodyLine,'Start side-on in a high plank. Frame your shoulders, hands, hips and ankles.'),
  incline:exercise('Incline push-up','Chest',arm,[155,95],bodyLine,'Place hands on a stable raised surface. Start side-on with arms extended and feet in frame.'),
  kneePushup:exercise('Knee push-up','Chest',arm,[155,95],{...bodyLine, points:trunk,
    correction:'Bring your hips in line with your shoulders and knees.', praise:'Your shoulders, hips and knees stayed aligned.'},
    'Start on your knees with arms extended. Place the camera side-on to your hands, hips and knees.')
};
