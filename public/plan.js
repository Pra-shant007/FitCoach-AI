export const goals = {
  form:'Form practice', strength:'Strength training', endurance:'Muscular endurance', fitness:'General fitness'
};
export function validProfile(p) {
  return p && typeof p === 'object' && Object.keys(p).length === 7 &&
    Number.isFinite(p.height) && p.height >= 50 && p.height <= 280 &&
    Number.isFinite(p.weight) && p.weight >= 15 && p.weight <= 500 &&
    ['regular','beginner'].includes(p.level) && ['weights','body'].includes(p.gear) &&
    [15,25,40].includes(p.minutes) && [2,3,4].includes(p.days) && typeof p.goal === 'string' && Object.hasOwn(goals,p.goal);
}
export function weeklyPlan(p) {
  const weights = p.gear === 'weights', beginner = p.level === 'beginner';
  const squat = beginner ? 'chair' : weights ? 'goblet' : 'squat';
  const push = beginner ? 'incline' : 'pushup';
  const hinge = weights && !beginner ? 'rdl' : 'hinge';
  const pull = weights ? 'row' : 'kneeExtension';
  const workouts = {
    form:[[squat,hinge,push,pull],[push,hinge,squat,pull]],
    strength:[[squat,weights?'press':push,pull,hinge],[hinge,push,weights?'curl':squat,pull]],
    endurance:[[squat,push,hinge,weights?'hammer':'kneeExtension'],[pull,hinge,push,squat]],
    fitness:[[squat,push,pull,hinge],[hinge,weights?'frontRaise':'kneePushup',squat,pull]]
  };
  const schedule = {2:['Monday','Thursday'],3:['Monday','Wednesday','Friday'],4:['Monday','Tuesday','Thursday','Saturday']};
  const reps = ({form:6,strength:8,endurance:12,fitness:10})[p.goal] + (beginner ? 0 : 2);
  const sets = p.minutes === 15 || beginner || p.goal === 'form' ? 2 : 3;
  return schedule[p.days].map((day,i) => ({
    day,sets,reps, exercises:workouts[p.goal][i%2].slice(0,({15:2,25:3,40:4})[p.minutes])
  }));
}
