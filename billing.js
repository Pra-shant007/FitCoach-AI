import { randomUUID } from 'node:crypto';

export function gymBilling(db,fail,env=process.env,send=fetch) {
  const enabled = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  db.exec(`CREATE TABLE IF NOT EXISTS gym_invoices(
    gym INTEGER NOT NULL REFERENCES gyms(id),month TEXT NOT NULL,amount INTEGER NOT NULL,reference TEXT NOT NULL UNIQUE,
    paid INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(gym,month))`);
  // Gym invoices use Indian calendar months regardless of the server's timezone.
  const month = () => new Date(Date.now()+19800000).toISOString().slice(0,7);
  function status(gym) {
    const period = month();
    const row = db.prepare('SELECT month,amount,paid FROM gym_invoices WHERE gym=? AND month=?').get(gym.id,period);
    return {enabled,...(row || {month:period,amount:gym.monthly,paid:0})};
  }
  async function provider(path,body) {
    try {
      const response = await send('https://api.razorpay.com/v1/payment_links'+path,{
        method:body ? 'POST' : 'GET', signal:AbortSignal.timeout(12000),
        headers:{Authorization:'Basic '+Buffer.from(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET).toString('base64'),'Content-Type':'application/json'},
        body:body && JSON.stringify(body)});
      if (response.ok) return await response.json();
    } catch {}
    fail(502,'Checkout is unavailable. Retry to recover your monthly payment link.');
  }
  async function checkout(workspace) {
    if (workspace.role !== 'owner' || !workspace.gym) fail(403,'Only the registered owner can pay for this gym.');
    if (!enabled) fail(503,'Online payment has not been configured.');
    const gym = workspace.gym, period = month();
    db.prepare('INSERT INTO gym_invoices(gym,month,amount,reference) VALUES(?,?,?,?) ON CONFLICT(gym,month) DO NOTHING')
      .run(gym.id,period,gym.monthly,randomUUID());
    const bill = db.prepare('SELECT * FROM gym_invoices WHERE gym=? AND month=?').get(gym.id,period);
    if (bill.paid) return {paid:true};
    const found = await provider('?reference_id='+bill.reference);
    let link = found.payment_links?.find(item=>item.reference_id === bill.reference);
    if (!link) link = await provider('',{amount:bill.amount*100,currency:'INR',accept_partial:false,
      reference_id:bill.reference,description:'FitCoach gym platform fee · '+bill.month});
    if (link.reference_id !== bill.reference || link.amount !== bill.amount*100 || link.currency !== 'INR')
      fail(502,'Payment details could not be verified.');
    if (link.status === 'paid' && link.amount_paid === link.amount) {
      db.prepare('UPDATE gym_invoices SET paid=1 WHERE reference=?').run(bill.reference);
      return {paid:true};
    }
    if (['cancelled','expired'].includes(link.status)) {
      db.prepare('UPDATE gym_invoices SET reference=? WHERE reference=? AND paid=0').run(randomUUID(),bill.reference);
      fail(409,'This link has closed. Open checkout again for a fresh link.');
    }
    if (link.status !== 'created' || !/^https:\/\//.test(link.short_url)) fail(502,'Payment is processing. Check its status again shortly.');
    return {url:link.short_url};
  }
  return {status,checkout};
}
