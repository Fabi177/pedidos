'use strict';
/* Sincroniza productos, pedidos y nombre del vendedor con Firestore.
   La app sigue leyendo y guardando en el teléfono; esto copia los cambios en los dos sentidos. */
firebase.initializeApp({
  apiKey: 'AIzaSyBp_twDFskGdzdo2HX5AQgPO8JIXgjb-Go',
  authDomain: 'pedidos-1990.firebaseapp.com',
  projectId: 'pedidos-1990',
  storageBucket: 'pedidos-1990.firebasestorage.app',
  messagingSenderId: '1046374368650',
  appId: '1:1046374368650:web:85f7541392823476743473'
});
const Nube = (() => {
  const auth = firebase.auth(), db = firebase.firestore();
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  let usuario = null, base = null, bajas = [], error = '';
  const pendiente = {};
  const estable = (v) => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map((c) => [c, x[c]])) : x);
  const locales = () => {
    const m = {};
    D.productos.forEach((p) => { m['productos/' + p.id] = p; });
    D.pedidos.forEach((p) => { m['pedidos/' + p.id] = p; });
    if (D.vendedor) m['meta/ajustes'] = { vendedor: D.vendedor };
    return m;
  };
  const fallo = (ruta) => (e) => {
    delete D.sync[ruta];
    error = e.code === 'permission-denied' ? 'Sin permiso: revisá las reglas de Firebase y la cuenta.' : 'No se pudo subir: ' + e.code;
    pintar();
  };

  function subir() {
    if (!base) return;
    const hay = locales();
    Object.entries(hay).forEach(([ruta, dato]) => {
      const t = estable(dato);
      if (D.sync[ruta] === t) return;
      D.sync[ruta] = t;
      base.doc(ruta).set(JSON.parse(t)).catch(fallo(ruta));
    });
    Object.keys(D.sync).filter((r) => !hay[r] && r !== 'meta/ajustes').forEach((ruta) => {
      delete D.sync[ruta];
      base.doc(ruta).delete().catch(fallo(ruta));
    });
    try { localStorage.setItem(CLAVE, JSON.stringify(D)); } catch (e) { /* ya avisó guardarDatos */ }
  }

  function aplicar(col, id, dato) {
    const ruta = col + '/' + id;
    if (col === 'meta') { if (dato) { D.vendedor = dato.vendedor; D.sync[ruta] = estable(dato); } return; }
    const i = D[col].findIndex((x) => x.id === id);
    if (dato) {
      if (i < 0) D[col].push(dato); else D[col][i] = dato;
      D.sync[ruta] = estable(dato);
    } else {
      if (i >= 0) D[col].splice(i, 1);
      delete D.sync[ruta];
    }
  }

  /* No redibuja mientras se está escribiendo, para no borrar lo tipeado. */
  function pintar() {
    const e = document.activeElement;
    const escribiendo = e && /INPUT|TEXTAREA/.test(e.tagName);
    const formulario = vista === 'ajustes' && ['#pNombre', '#pCat', '#pUnidad', '#varios'].some((s) => document.querySelector(s)?.value);
    if (!escribiendo && !formulario) mostrar();
  }

  function escuchar(col) {
    let confirmado = false;
    return base.collection(col).onSnapshot({ includeMetadataChanges: true }, (foto) => {
      foto.docChanges().forEach((c) => aplicar(col, c.doc.id, c.type === 'removed' ? null : c.doc.data()));
      // Primera respuesta del servidor: quitar lo que otro dispositivo borró.
      if (!confirmado && !foto.metadata.fromCache) {
        confirmado = true;
        const remotos = new Set(foto.docs.map((d) => col + '/' + d.id));
        Object.entries(locales()).forEach(([ruta, dato]) => {
          if (ruta.startsWith(col + '/') && !remotos.has(ruta) && D.sync[ruta] === estable(dato)) aplicar(col, ruta.split('/')[1], null);
        });
      }
      D.numero = Math.max(D.numero, ...D.pedidos.map((p) => p.numero + 1));
      pendiente[col] = foto.metadata.hasPendingWrites;
      error = '';
      subir();
      pintar();
    }, (e) => { error = e.code === 'permission-denied' ? 'Sin permiso: revisá las reglas de Firebase y la cuenta.' : 'Error: ' + e.code; pintar(); });
  }

  auth.onAuthStateChanged((u) => {
    bajas.forEach((b) => b()); bajas = []; base = null; usuario = u; error = '';
    if (u && D.uid && D.uid !== u.uid) error = 'Este dispositivo tiene datos de otra cuenta. Iniciá sesión con la de siempre.';
    else if (u) {
      D.uid = u.uid; D.sync = D.sync || {};
      base = db.collection('usuarios').doc(u.uid);
      bajas = ['productos', 'pedidos', 'meta'].map(escuchar);
    }
    pintar();
  });
  window.addEventListener('online', pintar);
  window.addEventListener('offline', pintar);

  return {
    subir,
    entrar: () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
      .catch((e) => avisar(navigator.onLine ? 'No se pudo iniciar sesión (' + e.code + ').' : 'Para iniciar sesión necesitás internet.')),
    salir: () => auth.signOut(),
    panel: () => {
      const estado = error || (!navigator.onLine ? 'Sin conexión: los cambios se suben al volver la señal.'
        : Object.values(pendiente).some(Boolean) ? 'Subiendo cambios...' : 'Sincronizado.');
      return '<h2>Sincronización</h2>' + (usuario
        ? `<div class="chico">${esc(usuario.email)}<br>${esc(estado)}</div><button data-a="salirNube">Cerrar sesión</button>`
        : '<div class="chico">Entrá con la cuenta del vendedor para ver lo mismo en el celu y la compu.</div><button class="p" data-a="entrarNube">Iniciar sesión con Google</button>');
    }
  };
})();
acciones.entrarNube = Nube.entrar;
acciones.salirNube = Nube.salir;
window.alGuardar = Nube.subir;
window.panelNube = Nube.panel;
if (vista === 'ajustes') mostrar();
