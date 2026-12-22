/* โหมดออนไลน์: ซิงก์ข้อมูลที่นำเข้าผ่าน Firebase (Firestore + Google sign-in)
 * - ทุกคนดูได้ (ไม่ต้องล็อกอิน) / แก้ได้เฉพาะ ownerEmail
 * - ถ้า firebase-config.js เป็น null ไฟล์นี้ไม่ทำอะไรเลย */
const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
const KEYS = ["sx.data.checked", "sx.data.unchecked", "sx.data.checkedName", "sx.data.uncheckedName", "sx.data.ew3", "sx.data.ew3Name", "sx.data.ew3Unchecked", "sx.data.ew3UncheckedName", "sx.data.history"];
const MAX_CHARS = 900000; // เอกสาร Firestore จำกัด ~1 MiB
const docId = (k) => k.replace(/\./g, "_");
const keyOf = (id) => KEYS.find((k) => docId(k) === id);

(async function main() {
  let cfg;
  try { cfg = (await import("./firebase-config.js")).default; } catch (e) { return; }
  if (!cfg || !cfg.firebase || !cfg.firebase.apiKey || !cfg.ownerEmail) return;
  if (document.readyState === "loading") await new Promise((r) => addEventListener("DOMContentLoaded", r, { once: true }));

  const $ = (id) => document.getElementById(id);
  const toast = (m) => { try { showToast(m); } catch (e) {} };
  const rawSet = store.set.bind(store), rawRemove = store.remove.bind(store);
  const owner = String(cfg.ownerEmail).trim().toLowerCase();

  /* ---------- UI ---------- */
  const style = document.createElement("style");
  style.textContent = `#cloudPill{display:inline-block;margin-left:10px;padding:2px 10px;border-radius:999px;font:600 12px 'Anuphan',sans-serif;vertical-align:middle;background:rgba(14,107,104,.12);color:#0e6b68;white-space:nowrap}
  #cloudPill.off{background:rgba(180,120,20,.14);color:#8a5a00}#cloudPill.own{background:rgba(35,132,91,.16);color:#16684a}
  #cloudBox{padding:6px 4px 8px}#cloudBox small{display:block;opacity:.75;margin:2px 0 6px;line-height:1.45}`;
  document.head.appendChild(style);
  const pill = document.createElement("span"); pill.id = "cloudPill";
  const h1 = $("pageTitle"); (h1 && h1.parentNode ? h1.parentNode.insertBefore(pill, h1.nextSibling) : document.body.appendChild(pill));
  const box = document.createElement("div"); box.id = "cloudBox";
  box.innerHTML = '<div class="menu-title">โหมดออนไลน์</div><small id="cloudInfo"></small><button id="btnCloudAuth" type="button"></button><hr />';
  const menu = $("moreMenu"); menu.insertBefore(box, menu.firstChild);

  let user = null, isOwner = false, online = false, lastUpdated = 0;
  const remote = {}, applied = {};
  let db, fs, auth, au;

  function fmt(ms) { if (!ms) return ""; const d = new Date(ms); const p = (n) => String(n).padStart(2, "0"); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; }
  function paintUi() {
    window.__cloudReadOnly = !isOwner;
    $("btnImport").style.display = isOwner ? "" : "none";
    $("btnClearAll").style.display = isOwner ? "" : "none";
    try { rptRender(); } catch (e) { /* ignore */ }
    pill.className = isOwner ? "own" : (online ? "" : "off");
    pill.textContent = isOwner ? "☁ ออนไลน์ · โหมดเจ้าของ" : (online ? "☁ ออนไลน์ · ดูอย่างเดียว" + (lastUpdated ? " · อัปเดต " + fmt(lastUpdated) : "") : "☁ ออฟไลน์ · แสดงข้อมูลล่าสุดในเครื่อง");
    $("cloudInfo").textContent = isOwner ? `เข้าสู่ระบบเป็น ${user.email} · นำเข้าไฟล์แล้วทุกคนจะเห็นข้อมูลเดียวกัน` : "ทุกคนเห็นข้อมูลชุดเดียวกัน เฉพาะเจ้าของเท่านั้นที่นำเข้าหรือล้างข้อมูลได้";
    const b = $("btnCloudAuth"); b.textContent = isOwner ? "ออกจากระบบเจ้าของ" : (user ? "ออกจากระบบ" : "เข้าสู่ระบบเจ้าของ (Google)");
  }

  /* ---------- apply cloud -> app ---------- */
  let timer = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(applyAll, 120); }
  function valueOf(k) {
    if (k in remote) { try { return JSON.parse(remote[k]); } catch (e) { return null; } }
    return isOwner ? store.get(k, null) : null;
  }
  function applyAll() {
    const v = {}; let changed = false;
    for (const k of KEYS) {
      const json = k in remote ? remote[k] : (isOwner ? JSON.stringify(store.get(k, null)) : "null");
      if (applied[k] !== json) changed = true;
      applied[k] = json; v[k] = valueOf(k);
      if (k in remote) { if (v[k] === null || v[k] === undefined) rawRemove(k); else rawSet(k, v[k]); } // เก็บสำเนาไว้ดูออฟไลน์; ไม่ลบข้อมูลในเครื่องที่ยังไม่อยู่บนออนไลน์
    }
    if (!changed) return;
    state.isSample = false;
    state.checkedRaw = v["sx.data.checked"]; state.uncheckedRaw = v["sx.data.unchecked"];
    state.checkedMeta = state.checkedRaw?.meta || {}; state.uncheckedMeta = state.uncheckedRaw?.meta || {};
    state.checkedFileName = v["sx.data.checkedName"] || ""; state.uncheckedFileName = v["sx.data.uncheckedName"] || "";
    ew.raw = v["sx.data.ew3"]; ew.meta = ew.raw?.meta || {}; ew.fileName = v["sx.data.ew3Name"] || "";
    ew.uncheckedRaw = v["sx.data.ew3Unchecked"]; ew.uncheckedMeta = ew.uncheckedRaw?.meta || {}; ew.uncheckedFileName = v["sx.data.ew3UncheckedName"] || "";
    rpt.hist = v["sx.data.history"] || emptyHist();
    state.page = 1; ew.page = 1;
    renderAll(); ewRenderAll(); rptRender();
  }

  /* ---------- push app -> cloud (owner only) ---------- */
  let pushed = 0, pushTimer = 0;
  async function push(k, value) {
    if (!isOwner) return;
    const json = JSON.stringify(value === undefined ? null : value);
    if (json.length > MAX_CHARS) { toast("ไฟล์ใหญ่เกินไปสำหรับบันทึกออนไลน์ (เก็บไว้ในเครื่องนี้เท่านั้น)"); return; }
    try {
      await fs.setDoc(fs.doc(db, "stock", docId(k)), { json, updatedAt: fs.serverTimestamp(), by: user.email });
      pushed++; clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { toast("บันทึกขึ้นออนไลน์แล้ว ทุกคนเห็นข้อมูลล่าสุด"); pushed = 0; }, 600);
    } catch (e) { toast("บันทึกขึ้นออนไลน์ไม่สำเร็จ: " + (e.code || e.message)); }
  }
  store.set = (k, v) => { const ok = rawSet(k, v); if (KEYS.includes(k)) push(k, v); return ok; };
  store.remove = (k) => { rawRemove(k); if (KEYS.includes(k)) push(k, null); };

  /* ---------- Firebase ---------- */
  try {
    const [appM, authM, fsM] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js"), import(FB + "firebase-firestore.js")]);
    fs = fsM; au = authM;
    const app = appM.initializeApp(cfg.firebase);
    auth = au.getAuth(app);
    try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch (e) { db = fs.getFirestore(app); }
  } catch (e) { paintUi(); pill.className = "off"; pill.textContent = "☁ เชื่อมต่อออนไลน์ไม่ได้"; return; }

  fs.onSnapshot(fs.collection(db, "stock"), (snap) => {
    online = !snap.metadata.fromCache || online;
    snap.docChanges().forEach((c) => {
      const k = keyOf(c.doc.id); if (!k) return;
      const d = c.doc.data({ serverTimestamps: "estimate" });
      if (c.type === "removed") delete remote[k]; else remote[k] = d.json;
      const t = d.updatedAt && d.updatedAt.toMillis ? d.updatedAt.toMillis() : 0; if (t > lastUpdated) lastUpdated = t;
    });
    online = !snap.metadata.fromCache;
    paintUi(); schedule();
  }, (err) => { online = false; paintUi(); toast("อ่านข้อมูลออนไลน์ไม่สำเร็จ: " + (err.code || err.message)); });

  au.onAuthStateChanged(auth, async (u) => {
    user = u;
    const ok = !!u && String(u.email || "").toLowerCase() === owner && u.emailVerified !== false;
    if (u && !ok) { toast("บัญชีนี้ไม่ใช่เจ้าของแอป ดูข้อมูลได้อย่างเดียว"); await au.signOut(auth); return; }
    const was = isOwner; isOwner = ok; paintUi();
    if (ok && !was) {
      // ครั้งแรก: ถ้าในเครื่องเจ้าของมีข้อมูลที่ยังไม่อยู่บนออนไลน์ ให้อัปโหลดขึ้นไป
      let n = 0; for (const k of KEYS) { if (!(k in remote) && store.get(k, null) !== null) { push(k, store.get(k, null)); n++; } }
      if (n) toast("อัปโหลดข้อมูลในเครื่องขึ้นออนไลน์แล้ว");
    }
    if (was !== isOwner) { Object.keys(applied).forEach((k) => delete applied[k]); schedule(); }
  });

  $("btnCloudAuth").addEventListener("click", async () => {
    try {
      if (user) { await au.signOut(auth); return; }
      const provider = new au.GoogleAuthProvider(); provider.setCustomParameters({ login_hint: cfg.ownerEmail });
      try { await au.signInWithPopup(auth, provider); }
      catch (e) { if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await au.signInWithRedirect(auth, provider); else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") throw e; }
    } catch (e) { toast("เข้าสู่ระบบไม่สำเร็จ: " + (e.code || e.message)); }
  });
  paintUi();
})();
