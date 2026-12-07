'use strict';
// Sample karigars and jobs so the app can be shown straight away. Removed with Settings → "Clear demo data".
module.exports = (db, { mg, today }) => {
  const day = n => new Date(Date.parse(today()) - n * 864e5).toISOString().slice(0, 10);
  const W = db.prepare('INSERT INTO workers(name,phone,skill,wastage_pct,demo) VALUES(?,?,?,?,1)');
  const w = {}; [['Ramesh Sonar', '98200 11111', 'Casting', 1.5], ['Suresh Patil', '98200 22222', 'Stone setting', 0.8], ['Imran Shaikh', '98200 33333', 'Filing & polish', 1.0], ['Pooja Jadhav', '98200 44444', 'Hand making', 1.2]].forEach(x => { w[x[0].split(' ')[0]] = Number(W.run(...x).lastInsertRowid); });
  const J = db.prepare('INSERT INTO jobs(job_no,worker_id,metal_id,design,order_ref,due_date,status,opened_on,closed_on,loss_mg,demo) VALUES(?,?,?,?,?,?,?,?,?,?,1)');
  const M = db.prepare('INSERT INTO moves(job_id,kind,weight_mg,on_date,note,created_at) VALUES(?,?,?,?,?,?)');
  const jobs = [
    ['J-0001', 'Ramesh', 2, 'Bangle set – 22K', 'ORD-101', day(20), 'closed', day(40), day(28), [['issue', 250, 40], ['finished', 236.4, 30], ['scrap', 11.8, 30]]],
    ['J-0002', 'Suresh', 2, 'Ring with stones', 'ORD-102', day(10), 'closed', day(30), day(22), [['issue', 40, 30], ['finished', 38.9, 24], ['scrap', 0.8, 24]]],
    ['J-0003', 'Imran', 6, 'Silver anklets', 'ORD-103', day(5), 'closed', day(25), day(15), [['issue', 500, 25], ['finished', 470, 18], ['scrap', 20, 18]]],
    ['J-0004', 'Ramesh', 2, 'Chain 22K', 'ORD-104', day(2), 'open', day(14), null, [['issue', 120, 14], ['finished', 60.2, 6], ['scrap', 2.1, 6]]],
    ['J-0005', 'Suresh', 3, 'Pendant set 18K', 'ORD-105', day(-6), 'open', day(4), null, [['issue', 55, 4]]],
    ['J-0006', 'Pooja', 2, 'Mangalsutra', 'ORD-106', day(-3), 'open', day(2), null, [['issue', 80, 2], ['issue', 10, 1]]],
    ['J-0007', 'Imran', 6, 'Silver pooja items', 'ORD-107', day(1), 'open', day(9), null, [['issue', 800, 9], ['finished', 410, 4]]]
  ];
  jobs.forEach(([no, wk, metal, design, ref, due, status, opened, closed, mv]) => {
    const tot = mv.reduce((a, [k, g]) => a + (k === 'issue' ? g : -g), 0);
    const id = Number(J.run(no, w[wk], metal, design, ref, due, status, opened, closed, status === 'closed' ? Math.max(0, mg(tot)) : null).lastInsertRowid);
    mv.forEach(([k, g, ago]) => M.run(id, k, mg(g), day(ago), k === 'issue' ? 'Metal given' : '', Date.now()));
  });
  console.log('Demo data added (4 karigars, 7 jobs). Clear it from Settings.');
};
