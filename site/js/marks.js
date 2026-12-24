// "Received" marks pressed on the web, shared through Firestore (project of PlanDelivery, document manualreceive/marks).
// { m: { <id>: { at, items: [itemKey, ...] } } }  One document = one read per open page and change (free quota).
const CONFIG = {                                  // not a secret: firestore.rules protects the data
  apiKey: 'AIzaSyCcVNSLW4JyxXATxmypgqhs4pTAINNomnM',
  authDomain: 'plandelivery-6ef10.firebaseapp.com',
  projectId: 'plandelivery-6ef10',
  appId: '1:1054319777832:web:3d0a8d68c938dfa360fd1d',
};
const ACCOUNT = 'receive@delivery.co';            // the receiving team's shared account, people only type its password
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const KEEP_MS = 2 * 86400000;                     // marks of items that left the system are removed after this

let fs, fa, db, auth, ref, cb, ready = null;
const demo = { on: false, m: {}, user: false };

const plain = m => Object.fromEntries(Object.entries(m || {}).map(([id, x]) => [id, { at: x.at?.toMillis?.() ?? x.at ?? Date.now(), items: x.items || [] }]));

// cb: { marks(map), user(signedIn), online(bool) }
export function start(callbacks, isDemo) {
  cb = callbacks; demo.on = isDemo;
  if (isDemo) { cb.marks({}); cb.online(true); return; }
  connect(10000);
}

async function connect(delay) {
  try {
    ready ??= (async () => {
      const [app, f, a] = await Promise.all(['app', 'firestore', 'auth'].map(n => import(`${SDK}firebase-${n}.js`)));
      const fb = app.initializeApp(CONFIG);
      fs = f; fa = a; db = fs.getFirestore(fb); auth = fa.getAuth(fb); ref = fs.doc(db, 'manualreceive', 'marks');
      fa.onAuthStateChanged(auth, u => cb.user(u?.email === ACCOUNT));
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

export async function signIn(password) {
  if (demo.on) { demo.user = true; cb.user(true); return; }
  if (!ready) throw new Error('offline');
  await ready;
  await fa.signInWithEmailAndPassword(auth, ACCOUNT, password);
}
export async function signOut() {
  if (demo.on) { cb.user(false); return; }
  await fa.signOut(auth);
}

// A transaction needs the server, so a press is either saved or reported as failed, never "maybe later"
async function change(fn) {
  if (demo.on) { demo.m = fn({ ...demo.m }, Date.now()); cb.marks(plain(demo.m)); return; }
  if (!ready) throw new Error('offline');
  await ready;
  const work = fs.runTransaction(db, async tx => {
    const m = { ...((await tx.get(ref)).data()?.m || {}) };
    tx.set(ref, { m: fn(m, fs.serverTimestamp()) });
  });
  await Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]);
}

// pending: item keys the system still has as not received, or null when the data on screen is old
export const receive = (items, pending) => change((m, at) => {
  if (pending) {
    for (const [id, x] of Object.entries(plain(m))) if (x.at < Date.now() - KEEP_MS && !x.items.some(i => pending.has(i))) delete m[id];
  }
  m[crypto.randomUUID()] = { at, items };
  return m;
});
export const undo = items => change(m => {
  const gone = new Set(items);
  for (const [id, x] of Object.entries(m)) {
    const left = x.items.filter(i => !gone.has(i));
    if (!left.length) delete m[id]; else if (left.length < x.items.length) m[id] = { ...x, items: left };
  }
  return m;
});
