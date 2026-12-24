// "Received" marks pressed on the web, shared through Firestore (project of PlanDelivery, document manualreceive/marks).
// { m: { <id>: { at, by, name, items: [itemKey, ...] } }, by, name, at }
// by + name = employee code and full name, typed without a login and shown to everyone (chosen by the user). One document = one read per open page and change (free quota).
const CONFIG = {                                  // not a secret: firestore.rules protects the data
  apiKey: 'AIzaSyCcVNSLW4JyxXATxmypgqhs4pTAINNomnM',
  authDomain: 'plandelivery-6ef10.firebaseapp.com',
  projectId: 'plandelivery-6ef10',
  databaseURL: 'https://plandelivery-6ef10-default-rtdb.asia-southeast1.firebasedatabase.app',
  appId: '1:1054319777832:web:3d0a8d68c938dfa360fd1d',
};
export const CODE = /^[A-Z0-9]{4,10}$/;           // employee code, same check as in firestore.rules
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const KEEP_MS = 8 * 86400000;                     // marks of items that left the system are removed after this
const MAX_CLEAN = 4;                              // the rules allow 6 changed marks per save

let fb, fs, db, ref, cb, ready = null;
const demo = { on: false, m: {} };

const plain = m => Object.fromEntries(Object.entries(m || {}).map(([id, x]) => [id, { at: x.at?.toMillis?.() ?? x.at ?? Date.now(), by: x.by || '', name: x.name || '', items: x.items || [] }]));

// cb: { marks(map), online(bool) }
export function start(callbacks, isDemo) {
  cb = callbacks; demo.on = isDemo;
  if (isDemo) { cb.marks({}); cb.online(true); return; }
  connect(10000);
}

async function connect(delay) {
  try {
    ready ??= (async () => {
      const [app, f] = await Promise.all(['app', 'firestore'].map(n => import(`${SDK}firebase-${n}.js`)));
      fb = app.initializeApp(CONFIG);
      fs = f; db = fs.getFirestore(fb); ref = fs.doc(db, 'manualreceive', 'marks');
    })();
    await ready;
  } catch {
    ready = null; cb.online(false);
    setTimeout(() => connect(Math.min(300000, delay * 2)), delay);
    return;
  }
  fs.onSnapshot(ref, { includeMetadataChanges: true }, snap => {
    if (snap.metadata.fromCache) { cb.online(false); return; }   // no connection: keep what is shown
    cb.marks(plain(snap.data({ serverTimestamps: 'estimate' })?.m)); cb.online(true);
  }, () => { cb.online(false); setTimeout(() => connect(Math.min(300000, delay * 2)), delay); });
}

// A transaction needs the server, so a press is either saved or reported as failed, never "maybe later"
async function change({ by, name }, fn) {
  if (demo.on) { demo.m = fn({ ...demo.m }, Date.now()); cb.marks(plain(demo.m)); return; }
  if (!ready) throw new Error('offline');
  await ready;
  const work = fs.runTransaction(db, async tx => {
    const m = { ...((await tx.get(ref)).data()?.m || {}) };
    tx.set(ref, { m: fn(m, fs.serverTimestamp()), by, name, at: fs.serverTimestamp() });
  });
  await Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]);
}

// pending: item keys the system still has as not received, or null when the data on screen is old
// who: { by, name }
export const receive = (items, who, pending) => change(who, (m, at) => {
  if (pending) {
    const old = Object.entries(plain(m)).filter(([, x]) => x.at < Date.now() - KEEP_MS && !x.items.some(i => pending.has(i)));
    old.slice(0, MAX_CLEAN).forEach(([id]) => delete m[id]);
  }
  m[crypto.randomUUID()] = { at, ...who, items };
  return m;
});
export const undo = (items, who) => change(who, m => {
  const gone = new Set(items);
  for (const [id, x] of Object.entries(m)) {
    const left = x.items.filter(i => !gone.has(i));
    if (!left.length) delete m[id]; else if (left.length < x.items.length) m[id] = { ...x, items: left };
  }
  return m;
});

// ---- how many devices have the page open (Realtime Database, path mrOnline; PlanDelivery uses "online") ----
// Each open page keeps { d: random device id, m: phone, t } and the server removes it when the page closes. No names.
// onList(null) = unknown (no connection, or the rules are not published): the page hides the number.
export async function presence(me, onList) {
  if (demo.on) { onList([me]); return; }
  for (let wait = 15000; ; wait = Math.min(300000, wait * 2)) {
    try { if (!ready) throw new Error('offline'); await ready; break; } catch { await new Promise(r => setTimeout(r, wait)); }
  }
  const rd = await import(`${SDK}firebase-database.js`);
  const base = rd.getDatabase(fb), mine = rd.push(rd.ref(base, 'mrOnline'));
  let up = false, list = null;
  const out = () => onList(up ? list : null);
  rd.onValue(rd.ref(base, '.info/connected'), async snap => {
    up = snap.val() === true; out();
    if (!up) return;
    try { await rd.onDisconnect(mine).remove(); await rd.set(mine, { ...me, t: rd.serverTimestamp() }); } catch { /* rules not published */ }
  });
  rd.onValue(rd.ref(base, 'mrOnline'), snap => { list = Object.values(snap.val() || {}); out(); }, () => { list = null; out(); });
}
