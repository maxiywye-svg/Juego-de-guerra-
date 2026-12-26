/**
 * Servicio Social y de Cuentas (Firebase Auth + Cloud Firestore)
 * - No contiene claves ni datos sensibles en el codigo fuente.
 * - Obtiene configuracion publica desde /api/firebase-config cuando esta activa.
 * - Si la nube no esta configurada todavia, ofrece un modo local funcional
 *   para gestionar nombre, ID, solicitudes e invitaciones en pruebas locales.
 */

const LS_LOCAL_KEY = 'vf_social_local_v1';
const LS_ACCOUNTS_KEY = 'vf_saved_accounts_v1';
const USERNAME_RE = /^[A-Za-z0-9_-]{3,16}$/;
const FRIEND_CODE_RE = /^VF-[A-Z0-9]{6}$/;

function makeCode(prefix = 'VF-', len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = prefix;
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function makeRoomCode() {
  return makeCode('VF-', 4);
}

function cleanUsername(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 16);
  return cleaned;
}

function sortedPairId(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export class SocialService {
  constructor() {
    this.cloudEnabled = false;
    this._fb = null;
    this._auth = null;
    this._db = null;
    this._unsubs = [];
    this._listeners = new Set();

    this.user = null;
    this.savedAccounts = this._loadSavedAccounts();
    this.friends = [];
    this.incomingRequests = [];
    this.outgoingRequests = [];
    this.roomInvites = [];
    this.activeRoom = null;
    this._localState = this._loadLocalState();
    this._hydrateFromLocal();

    window.addEventListener('beforeunload', () => {
      if (this.user) {
        this.setPresence('offline', null);
      }
    });
  }

  _loadSavedAccounts() {
    try {
      const raw = localStorage.getItem(LS_ACCOUNTS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      // Strictly keep display metadata only (never passwords or tokens)
      return arr
        .filter((a) => a && typeof a.uid === 'string' && typeof a.username === 'string')
        .map((a) => ({
          uid: a.uid.slice(0, 64),
          username: cleanUsername(a.username) || 'Operador',
          friendCode: FRIEND_CODE_RE.test(a.friendCode || '') ? a.friendCode : makeCode('VF-', 6),
          email: typeof a.email === 'string' ? a.email.slice(0, 80) : ''
        }))
        .slice(0, 8);
    } catch {
      return [];
    }
  }

  _saveAccounts() {
    try {
      localStorage.setItem(LS_ACCOUNTS_KEY, JSON.stringify(this.savedAccounts.slice(0, 8)));
    } catch { /* ignore */ }
  }

  _upsertSavedAccount(acc) {
    if (!acc || !acc.uid) return;
    const entry = {
      uid: acc.uid,
      username: cleanUsername(acc.username) || 'Operador',
      friendCode: FRIEND_CODE_RE.test(acc.friendCode || '') ? acc.friendCode : makeCode('VF-', 6),
      email: acc.email || ''
    };
    const idx = this.savedAccounts.findIndex((a) => a.uid === entry.uid);
    if (idx >= 0) this.savedAccounts[idx] = entry;
    else this.savedAccounts.unshift(entry);
    this.savedAccounts = this.savedAccounts.slice(0, 8);
    this._saveAccounts();
  }

  _loadLocalState() {
    try {
      const raw = localStorage.getItem(LS_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.user && parsed.user.uid) return parsed;
      }
    } catch { /* ignore */ }
    const uid = `local_${Math.random().toString(36).slice(2, 10)}`;
    const code = makeCode('VF-', 6);
    const fresh = {
      user: {
        uid,
        username: 'Operador',
        friendCode: code,
        email: '',
        status: 'online',
        currentMatch: null,
        isLocal: true
      },
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      roomInvites: []
    };
    this._saveLocalState(fresh);
    return fresh;
  }

  _saveLocalState(st = this._localState) {
    try {
      localStorage.setItem(LS_LOCAL_KEY, JSON.stringify(st));
    } catch { /* ignore */ }
  }

  _hydrateFromLocal() {
    if (this.cloudEnabled) return;
    this.user = Object.assign({}, this._localState.user);
    this.friends = Array.isArray(this._localState.friends) ? this._localState.friends.slice() : [];
    this.incomingRequests = Array.isArray(this._localState.incomingRequests) ? this._localState.incomingRequests.slice() : [];
    this.outgoingRequests = Array.isArray(this._localState.outgoingRequests) ? this._localState.outgoingRequests.slice() : [];
    this.roomInvites = Array.isArray(this._localState.roomInvites) ? this._localState.roomInvites.slice() : [];
    this._upsertSavedAccount(this.user);
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    listener(this.getSnapshot());
    return () => this._listeners.delete(listener);
  }

  _emit() {
    const snap = this.getSnapshot();
    this._listeners.forEach((fn) => {
      try { fn(snap); } catch { /* ignore */ }
    });
  }

  getSnapshot() {
    return {
      cloudEnabled: this.cloudEnabled,
      user: this.user ? Object.assign({}, this.user) : null,
      savedAccounts: this.savedAccounts.slice(),
      friends: this.friends.slice(),
      incomingRequests: this.incomingRequests.slice(),
      outgoingRequests: this.outgoingRequests.slice(),
      roomInvites: this.roomInvites.slice(),
      activeRoom: this.activeRoom
    };
  }

  getNotificationCount() {
    return (this.incomingRequests ? this.incomingRequests.length : 0)
      + (this.roomInvites ? this.roomInvites.length : 0);
  }

  async init() {
    try {
      const res = await fetch('/api/firebase-config', { cache: 'no-store' });
      if (!res.ok) {
        this._emit();
        return;
      }
      const data = await res.json();
      if (!data || !data.configured || !data.config) {
        this._emit();
        return;
      }

      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js')
      ]);

      const app = appMod.initializeApp(data.config);
      this._auth = authMod.getAuth(app);
      this._db = fsMod.getFirestore(app, data.databaseId || 'default');
      this._fb = { appMod, authMod, fsMod };
      this._firestoreDown = false;
      this._profilePromise = null;
      this._pendingRegName = '';
      this.cloudEnabled = true;

      authMod.onAuthStateChanged(this._auth, async (fbUser) => {
        this._clearCloudListeners();
        if (!fbUser) {
          this.user = null;
          this.friends = [];
          this.incomingRequests = [];
          this.outgoingRequests = [];
          this.roomInvites = [];
          this._emit();
          return;
        }
        const preferred = this._pendingRegName || '';
        this._pendingRegName = '';
        await this._ensureCloudProfile(fbUser, preferred);
        if (!this._firestoreDown) {
          this._attachCloudListeners(fbUser.uid);
        }
      });
    } catch {
      this.cloudEnabled = false;
      this._hydrateFromLocal();
    }
    this._emit();
  }

  _withTimeout(promise, ms = 4500) {
    let timer;
    return Promise.race([
      promise.finally(() => clearTimeout(timer)),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('firestore_timeout');
          err.code = 'firestore/timeout';
          reject(err);
        }, ms);
      })
    ]);
  }

  _disableFirestore() {
    if (this._firestoreDown) return;
    this._firestoreDown = true;
    this._clearCloudListeners();
    if (this._fb && this._fb.fsMod && this._db && typeof this._fb.fsMod.terminate === 'function') {
      this._fb.fsMod.terminate(this._db).catch(() => {});
    }
  }

  _fallbackAuthUser(fbUser, preferredName = '') {
    const existing = this.savedAccounts.find((a) => a.uid === fbUser.uid);
    const base = cleanUsername(preferredName || (existing && existing.username) || fbUser.displayName || (fbUser.email || '').split('@')[0] || '') || `Op${fbUser.uid.slice(0, 5)}`;
    const username = USERNAME_RE.test(base) ? base : `Op${fbUser.uid.slice(0, 5)}`;
    const friendCode = (existing && existing.friendCode) || makeCode('VF-', 6);
    this.user = {
      uid: fbUser.uid,
      username,
      friendCode,
      email: fbUser.email || '',
      status: 'online',
      currentMatch: null,
      isLocal: false,
      firestorePending: true
    };
    this._upsertSavedAccount(this.user);
    this._emit();
  }

  _clearCloudListeners() {
    for (const unsub of this._unsubs) {
      try { unsub(); } catch { /* ignore */ }
    }
    this._unsubs.length = 0;
  }

  async _ensureCloudProfile(fbUser, preferredName = '') {
    if (this._firestoreDown) {
      this._fallbackAuthUser(fbUser, preferredName);
      return;
    }
    if (this._profilePromise && this._profileUid === fbUser.uid) {
      return this._profilePromise;
    }
    this._profileUid = fbUser.uid;
    const run = async () => {
      const { fsMod } = this._fb;
      const uRef = fsMod.doc(this._db, 'users', fbUser.uid);
      try {
        const snap = await this._withTimeout(fsMod.getDoc(uRef), 4500);
        if (snap.exists()) {
          const d = snap.data();
          this.user = {
            uid: fbUser.uid,
            username: d.username || 'Operador',
            friendCode: d.friendCode || makeCode('VF-', 6),
            email: fbUser.email || '',
            status: 'online',
            currentMatch: null,
            isLocal: false
          };
          this._upsertSavedAccount(this.user);
          this._emit();
          fsMod.setDoc(uRef, {
            status: 'online',
            currentMatch: null,
            updatedAt: fsMod.serverTimestamp()
          }, { merge: true }).catch(() => {});
        } else {
          const baseName = cleanUsername(preferredName || fbUser.displayName || '') || `Op${fbUser.uid.slice(0, 5)}`;
          const username = USERNAME_RE.test(baseName) ? baseName : `Op${Math.random().toString(36).slice(2, 7)}`;
          const friendCode = makeCode('VF-', 6);
          const profile = {
            uid: fbUser.uid,
            username,
            usernameLower: username.toLowerCase(),
            friendCode,
            status: 'online',
            currentMatch: null,
            updatedAt: fsMod.serverTimestamp()
          };
          await this._withTimeout(fsMod.setDoc(uRef, profile), 4500);
          this._withTimeout(fsMod.setDoc(fsMod.doc(this._db, 'friend_codes', friendCode), {
            uid: fbUser.uid,
            username,
            updatedAt: fsMod.serverTimestamp()
          }), 3500).catch(() => {});
          this._withTimeout(fsMod.setDoc(fsMod.doc(this._db, 'usernames', username.toLowerCase()), {
            uid: fbUser.uid,
            username,
            friendCode,
            updatedAt: fsMod.serverTimestamp()
          }), 3500).catch(() => {});
          this.user = {
            uid: fbUser.uid,
            username,
            friendCode,
            email: fbUser.email || '',
            status: 'online',
            currentMatch: null,
            isLocal: false
          };
          this._upsertSavedAccount(this.user);
          this._emit();
        }
      } catch (err) {
        const code = String((err && err.code) || '');
        if (code === 'firestore/timeout' || code === 'not-found' || code === 'unavailable' || code === 'permission-denied') {
          this._disableFirestore();
        }
        this._fallbackAuthUser(fbUser, preferredName);
      }
    };
    this._profilePromise = run().finally(() => { this._profilePromise = null; });
    return this._profilePromise;
  }

  _attachCloudListeners(uid) {
    const { fsMod } = this._fb;

    // Incoming pending friend requests
    const qIn = fsMod.query(
      fsMod.collection(this._db, 'friend_requests'),
      fsMod.where('toUid', '==', uid),
      fsMod.where('status', '==', 'pending')
    );
    this._unsubs.push(fsMod.onSnapshot(qIn, (snap) => {
      this.incomingRequests = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      this._emit();
    }, () => {}));

    // Outgoing pending friend requests
    const qOut = fsMod.query(
      fsMod.collection(this._db, 'friend_requests'),
      fsMod.where('fromUid', '==', uid),
      fsMod.where('status', '==', 'pending')
    );
    this._unsubs.push(fsMod.onSnapshot(qOut, (snap) => {
      this.outgoingRequests = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      this._emit();
    }, () => {}));

    // Incoming room invites
    const qInv = fsMod.query(
      fsMod.collection(this._db, 'room_invites'),
      fsMod.where('toUid', '==', uid),
      fsMod.where('status', '==', 'pending')
    );
    this._unsubs.push(fsMod.onSnapshot(qInv, (snap) => {
      this.roomInvites = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      this._emit();
    }, () => {}));

    // Friendships + live friend presence subscriptions
    const friendUnsubs = new Map();
    const qFr = fsMod.query(
      fsMod.collection(this._db, 'friendships'),
      fsMod.where('members', 'array-contains', uid)
    );
    const frMap = new Map();
    this._unsubs.push(fsMod.onSnapshot(qFr, (snap) => {
      const activeIds = new Set();
      snap.docs.forEach((docSnap) => {
        const members = (docSnap.data() && docSnap.data().members) || [];
        const otherUid = members.find((m) => m !== uid);
        if (!otherUid) return;
        activeIds.add(otherUid);
        if (!friendUnsubs.has(otherUid)) {
          const uRef = fsMod.doc(this._db, 'users', otherUid);
          const uUnsub = fsMod.onSnapshot(uRef, (us) => {
            if (!us.exists()) return;
            const ud = us.data();
            frMap.set(otherUid, {
              uid: otherUid,
              username: ud.username || 'Operador',
              friendCode: ud.friendCode || '',
              status: ud.status || 'offline',
              currentMatch: ud.currentMatch || null
            });
            this.friends = Array.from(frMap.values());
            this._emit();
          }, () => {});
          friendUnsubs.set(otherUid, uUnsub);
        }
      });
      for (const [fUid, uUnsub] of friendUnsubs.entries()) {
        if (!activeIds.has(fUid)) {
          try { uUnsub(); } catch { /* ignore */ }
          friendUnsubs.delete(fUid);
          frMap.delete(fUid);
        }
      }
      this.friends = Array.from(frMap.values());
      this._emit();
    }, () => {}));
    this._unsubs.push(() => {
      friendUnsubs.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      friendUnsubs.clear();
    });
  }

  _mapAuthError(err, isSignup = false) {
    const code = String((err && err.code) || '');
    if (code === 'auth/email-already-in-use') return 'Ese correo ya está registrado. Usa INICIAR SESIÓN.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Correo o contraseña incorrectos.';
    if (code === 'auth/invalid-email') return 'El formato del correo no es válido.';
    if (code === 'auth/weak-password') return 'La contraseña debe tener al menos 6 caracteres.';
    if (code === 'auth/operation-not-allowed') return 'Activa Correo/Contraseña en Firebase Authentication.';
    if (code === 'auth/unauthorized-domain') return 'Este dominio no está autorizado en Firebase.';
    if (code === 'auth/too-many-requests') return 'Demasiados intentos. Espera un momento e intenta de nuevo.';
    if (code === 'auth/network-request-failed') return 'Error de red. Revisa tu conexión.';
    return isSignup ? 'No se pudo crear la cuenta. Revisa tus datos.' : 'No se pudo iniciar sesión. Verifica tus datos.';
  }

  async signIn(email, password) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      return { ok: false, message: 'Completa correo y contraseña.' };
    }
    if (!this.cloudEnabled) {
      const existing = this.savedAccounts.find((a) => a.email && a.email.toLowerCase() === cleanEmail.toLowerCase());
      const username = existing ? existing.username : (cleanUsername(cleanEmail.split('@')[0]) || 'Operador');
      const uid = existing ? existing.uid : `local_${Math.random().toString(36).slice(2, 10)}`;
      const friendCode = existing ? existing.friendCode : makeCode('VF-', 6);
      this._localState.user = {
        uid,
        username,
        friendCode,
        email: cleanEmail,
        status: 'online',
        currentMatch: null,
        isLocal: true
      };
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, message: 'Sesión iniciada en modo local.' };
    }
    try {
      const cred = await this._fb.authMod.signInWithEmailAndPassword(this._auth, cleanEmail, cleanPass);
      await this._ensureCloudProfile(cred.user);
      if (this._firestoreDown) {
        return { ok: true, message: 'Sesión iniciada. Falta crear la base Firestore en Firebase.' };
      }
      return { ok: true, message: 'Sesión iniciada.' };
    } catch (err) {
      return { ok: false, message: this._mapAuthError(err, false) };
    }
  }

  async registerAccount(email, password, usernameRaw) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(password || '');
    const username = cleanUsername(usernameRaw);
    if (!USERNAME_RE.test(username)) {
      return { ok: false, message: 'El usuario debe tener 3 a 16 letras, números, _ o -.' };
    }
    if (!cleanEmail || cleanPass.length < 6) {
      return { ok: false, message: 'Usa un correo válido y contraseña de al menos 6 caracteres.' };
    }
    if (!this.cloudEnabled) {
      const uid = `local_${Math.random().toString(36).slice(2, 10)}`;
      const friendCode = makeCode('VF-', 6);
      this._localState.user = {
        uid,
        username,
        friendCode,
        email: cleanEmail,
        status: 'online',
        currentMatch: null,
        isLocal: true
      };
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, message: 'Cuenta local creada.' };
    }
    try {
      this._pendingRegName = username;
      const cred = await this._fb.authMod.createUserWithEmailAndPassword(this._auth, cleanEmail, cleanPass);
      await this._ensureCloudProfile(cred.user, username);
      this._pendingRegName = '';
      if (this._firestoreDown) {
        return { ok: true, message: 'Cuenta creada en Auth. Falta crear la base Firestore para amigos.' };
      }
      return { ok: true, message: 'Cuenta creada correctamente.' };
    } catch (err) {
      this._pendingRegName = '';
      return { ok: false, message: this._mapAuthError(err, true) };
    }
  }

  async updateUsername(usernameRaw) {
    const username = cleanUsername(usernameRaw);
    if (!USERNAME_RE.test(username)) {
      return { ok: false, message: 'El usuario debe tener 3 a 16 caracteres (letras, números, _ o -).' };
    }
    if (!this.user) {
      return { ok: false, message: 'Primero inicia sesión.' };
    }
    if (!this.cloudEnabled || this._firestoreDown) {
      this.user.username = username;
      if (this._localState && this._localState.user) {
        this._localState.user.username = username;
        this._saveLocalState();
      }
      this._upsertSavedAccount(this.user);
      this._emit();
      return {
        ok: true,
        message: this._firestoreDown
          ? `Usuario guardado en este equipo: ${username} (falta crear Firestore)`
          : `Usuario actualizado: ${username}`
      };
    }
    try {
      const { fsMod } = this._fb;
      const lower = username.toLowerCase();
      const nameRef = fsMod.doc(this._db, 'usernames', lower);
      const nameSnap = await fsMod.getDoc(nameRef);
      if (nameSnap.exists() && nameSnap.data().uid !== this.user.uid) {
        return { ok: false, message: 'Ese nombre ya está en uso.' };
      }
      const oldLower = (this.user.username || '').toLowerCase();
      if (oldLower && oldLower !== lower) {
        await fsMod.deleteDoc(fsMod.doc(this._db, 'usernames', oldLower)).catch(() => {});
      }
      await fsMod.setDoc(nameRef, {
        uid: this.user.uid,
        username,
        friendCode: this.user.friendCode,
        updatedAt: fsMod.serverTimestamp()
      });
      await fsMod.setDoc(fsMod.doc(this._db, 'users', this.user.uid), {
        username,
        usernameLower: lower,
        updatedAt: fsMod.serverTimestamp()
      }, { merge: true });
      await fsMod.setDoc(fsMod.doc(this._db, 'friend_codes', this.user.friendCode), {
        uid: this.user.uid,
        username,
        updatedAt: fsMod.serverTimestamp()
      }, { merge: true });
      this.user.username = username;
      this._upsertSavedAccount(this.user);
      this._emit();
      return { ok: true, message: `Usuario actualizado: ${username}` };
    } catch {
      return { ok: false, message: 'No se pudo actualizar el nombre.' };
    }
  }

  switchAccount(uid) {
    const acc = this.savedAccounts.find((a) => a.uid === uid);
    if (!acc) return { ok: false, message: 'Cuenta no encontrada.' };
    if (!this.cloudEnabled) {
      this._localState.user = {
        uid: acc.uid,
        username: acc.username,
        friendCode: acc.friendCode,
        email: acc.email || '',
        status: 'online',
        currentMatch: null,
        isLocal: true
      };
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, message: `Cuenta activa: ${acc.username}` };
    }
    return { ok: true, email: acc.email || '', message: 'Ingresa la contraseña para cambiar de cuenta.' };
  }

  async signOut() {
    if (this.cloudEnabled && this._auth) {
      await this.setPresence('offline', null);
      await this._fb.authMod.signOut(this._auth).catch(() => {});
    } else {
      const uid = `local_${Math.random().toString(36).slice(2, 10)}`;
      this._localState.user = {
        uid,
        username: 'Operador',
        friendCode: makeCode('VF-', 6),
        email: '',
        status: 'online',
        currentMatch: null,
        isLocal: true
      };
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
    }
  }

  async sendFriendRequest(queryRaw) {
    const q = String(queryRaw || '').trim();
    if (!q) return { ok: false, message: 'Escribe un ID VF-XXXXXX o un usuario.' };
    if (!this.user) return { ok: false, message: 'Inicia sesión primero.' };

    const upper = q.toUpperCase();
    const isCode = FRIEND_CODE_RE.test(upper);

    if (this._firestoreDown) {
      return { ok: false, message: 'Falta crear la base de datos Firestore en vanguardia-c0230 para añadir amigos.' };
    }

    if (!this.cloudEnabled) {
      if (upper === this.user.friendCode || q.toLowerCase() === this.user.username.toLowerCase()) {
        return { ok: false, message: 'No puedes agregarte a ti mismo.' };
      }
      const targetName = isCode ? `Jugador_${upper.slice(3, 7)}` : cleanUsername(q);
      if (!targetName || targetName.length < 3) {
        return { ok: false, message: 'ID o nombre no válido.' };
      }
      const targetCode = isCode ? upper : makeCode('VF-', 6);
      const req = {
        id: `local_req_${Date.now()}`,
        fromUid: this.user.uid,
        fromName: this.user.username,
        fromCode: this.user.friendCode,
        toUid: `peer_${targetCode}`,
        toName: targetName,
        toCode: targetCode,
        status: 'pending'
      };
      this._localState.outgoingRequests = [req, ...(this._localState.outgoingRequests || [])].slice(0, 12);
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, message: `Solicitud guardada para ${targetName}.` };
    }

    try {
      const { fsMod } = this._fb;
      let target = null;
      if (isCode) {
        const snap = await fsMod.getDoc(fsMod.doc(this._db, 'friend_codes', upper));
        if (snap.exists()) {
          target = { uid: snap.data().uid, username: snap.data().username, friendCode: upper };
        }
      } else {
        const lower = cleanUsername(q).toLowerCase();
        const snap = await fsMod.getDoc(fsMod.doc(this._db, 'usernames', lower));
        if (snap.exists()) {
          target = { uid: snap.data().uid, username: snap.data().username, friendCode: snap.data().friendCode };
        }
      }
      if (!target) {
        return { ok: false, message: 'Jugador no encontrado.' };
      }
      if (target.uid === this.user.uid) {
        return { ok: false, message: 'No puedes agregarte a ti mismo.' };
      }
      const reqId = `${this.user.uid}_${target.uid}`;
      await fsMod.setDoc(fsMod.doc(this._db, 'friend_requests', reqId), {
        fromUid: this.user.uid,
        fromName: this.user.username,
        fromCode: this.user.friendCode,
        toUid: target.uid,
        toName: target.username,
        toCode: target.friendCode,
        status: 'pending',
        createdAt: fsMod.serverTimestamp()
      });
      return { ok: true, message: `Solicitud enviada a ${target.username}.` };
    } catch {
      return { ok: false, message: 'No se pudo enviar la solicitud.' };
    }
  }

  async respondFriendRequest(reqId, accept) {
    if (!this.user) return { ok: false, message: 'Inicia sesión primero.' };
    if (!this.cloudEnabled) {
      const req = (this._localState.incomingRequests || []).find((r) => r.id === reqId);
      this._localState.incomingRequests = (this._localState.incomingRequests || []).filter((r) => r.id !== reqId);
      if (accept && req) {
        this._localState.friends = [{
          uid: req.fromUid,
          username: req.fromName,
          friendCode: req.fromCode,
          status: 'online',
          currentMatch: null
        }, ...(this._localState.friends || [])];
      }
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, message: accept ? 'Amigo agregado.' : 'Solicitud rechazada.' };
    }
    try {
      const { fsMod } = this._fb;
      const req = this.incomingRequests.find((r) => r.id === reqId);
      if (!req) return { ok: false, message: 'Solicitud no encontrada.' };
      await fsMod.updateDoc(fsMod.doc(this._db, 'friend_requests', reqId), {
        status: accept ? 'accepted' : 'declined'
      });
      if (accept) {
        const pair = sortedPairId(this.user.uid, req.fromUid);
        const members = this.user.uid < req.fromUid
          ? [this.user.uid, req.fromUid]
          : [req.fromUid, this.user.uid];
        await fsMod.setDoc(fsMod.doc(this._db, 'friendships', pair), {
          members,
          createdAt: fsMod.serverTimestamp()
        });
      }
      return { ok: true, message: accept ? `${req.fromName} ahora es tu amigo.` : 'Solicitud rechazada.' };
    } catch {
      return { ok: false, message: 'No se pudo procesar la solicitud.' };
    }
  }

  async sendRoomInvite(friendUid, roomInfo = {}) {
    if (!this.user) return { ok: false, message: 'Inicia sesión primero.' };
    const roomCode = (roomInfo.roomCode || this.activeRoom || makeRoomCode()).toUpperCase().slice(0, 16);
    this.activeRoom = roomCode;
    const mapId = String(roomInfo.mapId || 'de_polvo').slice(0, 24);
    const mapTitle = String(roomInfo.mapTitle || 'Polvo').slice(0, 24);
    const mode = (roomInfo.mode === 'ffa' || roomInfo.mode === 'pvp') ? roomInfo.mode : 'tdm';

    if (!this.cloudEnabled) {
      this._emit();
      return { ok: true, roomCode, message: `Invitación preparada para sala ${roomCode}.` };
    }
    try {
      const { fsMod } = this._fb;
      const invId = `${this.user.uid}_${friendUid}_${Date.now()}`;
      await fsMod.setDoc(fsMod.doc(this._db, 'room_invites', invId), {
        fromUid: this.user.uid,
        fromName: this.user.username,
        toUid: friendUid,
        roomCode,
        mapId,
        mapTitle,
        mode,
        status: 'pending',
        createdAt: fsMod.serverTimestamp()
      });
      return { ok: true, roomCode, message: `Invitación enviada (sala ${roomCode}).` };
    } catch {
      return { ok: false, message: 'No se pudo enviar la invitación.' };
    }
  }

  async respondRoomInvite(inviteId, accept) {
    const inv = this.roomInvites.find((i) => i.id === inviteId);
    if (!this.cloudEnabled) {
      this._localState.roomInvites = (this._localState.roomInvites || []).filter((i) => i.id !== inviteId);
      if (accept && inv) this.activeRoom = inv.roomCode;
      this._saveLocalState();
      this._hydrateFromLocal();
      this._emit();
      return { ok: true, invite: inv };
    }
    try {
      const { fsMod } = this._fb;
      await fsMod.updateDoc(fsMod.doc(this._db, 'room_invites', inviteId), {
        status: accept ? 'accepted' : 'declined'
      });
      if (accept && inv) this.activeRoom = inv.roomCode;
      return { ok: true, invite: inv };
    } catch {
      return { ok: false, message: 'No se pudo actualizar la invitación.' };
    }
  }

  async setPresence(status, matchInfo) {
    const safeStatus = (status === 'online' || status === 'in_match' || status === 'offline') ? status : 'online';
    const cleanMatch = matchInfo && safeStatus === 'in_match' ? {
      mode: String(matchInfo.mode || 'tdm').slice(0, 12),
      mapId: String(matchInfo.mapId || 'de_polvo').slice(0, 24),
      mapTitle: String(matchInfo.mapTitle || 'Polvo').slice(0, 24),
      roomCode: String(matchInfo.roomCode || this.activeRoom || '').slice(0, 16)
    } : null;

    if (!this.user) return;
    this.user.status = safeStatus;
    this.user.currentMatch = cleanMatch;

    if (!this.cloudEnabled || this._firestoreDown) {
      if (this._localState && this._localState.user) {
        this._localState.user.status = safeStatus;
        this._localState.user.currentMatch = cleanMatch;
        this._saveLocalState();
      }
      return;
    }
    try {
      const { fsMod } = this._fb;
      await fsMod.setDoc(fsMod.doc(this._db, 'users', this.user.uid), {
        status: safeStatus,
        currentMatch: cleanMatch,
        updatedAt: fsMod.serverTimestamp()
      }, { merge: true });
    } catch { /* ignore */ }
  }
}
