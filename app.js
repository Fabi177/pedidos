'use strict';
const CLAVE = 'pedidos-v1';
const vacio = () => ({ cliente: '', dni: '', dir: '', obs: '', cant: {} });
const inicial = () => ({ vendedor: '', productos: [], pedidos: [], numero: 1, borrador: vacio() });
let D = inicial();
try { D = { ...D, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; } catch (e) { alert('No se pudieron leer los datos guardados.'); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

let vista = 'cliente', edicion = null, q = '', cat = 'Todas', qc = '', letra = 'Todas', editProd = null, confirmar = '';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const limpio = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const actual = () => edicion || D.borrador;
const guardarDatos = () => {
  try { localStorage.setItem(CLAVE, JSON.stringify(D)); } catch (e) { alert('No se pudo guardar. Liberá espacio en el teléfono.'); }
  if (window.alGuardar) window.alGuardar();
};
const avisar = (t) => { const a = $('#aviso'); a.textContent = t; a.hidden = !t; clearTimeout(avisar.t); if (t) avisar.t = setTimeout(() => { a.hidden = true; }, 5000); };

/* Cada pedido guarda su propia copia de nombre y unidad: borrar un producto no rompe pedidos viejos. */
const lineas = (cant, items) => Object.entries(cant).filter(([, n]) => n > 0).map(([id, n]) => {
  const p = D.productos.find((x) => x.id === id) || (items || {})[id] || { nombre: 'Producto borrado', unidad: '' };
  return { id, n, nombre: p.nombre, unidad: p.unidad };
});
const texto = (l) => l.nombre + (l.unidad ? ' (' + l.unidad + ')' : '');
const falta = (o) => Object.fromEntries(Object.entries(o.cant).map(([k, n]) => [k, n - (o.comprado[k] || 0)]).filter(([, n]) => n > 0));
const pendientes = () => D.pedidos.filter((o) => !o.entregado && Object.keys(falta(o)).length);
const listaCompras = () => {
  const suma = {}, items = {};
  pendientes().forEach((o) => { Object.assign(items, o.items); Object.entries(falta(o)).forEach(([k, n]) => { suma[k] = (suma[k] || 0) + n; }); });
  return lineas(suma, items).sort((a, b) => a.nombre.localeCompare(b.nombre));
};

/* ---------- PDF y compartir ---------- */
function armarPdf(titulo, datos, filas) {
  const doc = new jspdf.jsPDF();
  let y = 18;
  const salto = (alto) => { if (y + alto > 282) { doc.addPage(); y = 18; } };
  const linea = (t, x = 14, ancho = 182) => { const p = doc.splitTextToSize(String(t), ancho); salto(p.length * 6); doc.text(p, x, y); y += p.length * 6; };
  doc.setFontSize(16); linea(titulo);
  doc.setFontSize(11); datos.forEach((d) => linea(d));
  y += 4; doc.setFont(undefined, 'bold'); doc.text('Producto', 14, y); doc.text('Cantidad', 196, y, { align: 'right' });
  doc.setFont(undefined, 'normal'); y += 3; doc.line(14, y, 196, y); y += 7;
  filas.forEach((f) => {
    const p = doc.splitTextToSize(texto(f), 155); salto(p.length * 6);
    doc.text(p, 14, y); doc.text(String(f.n), 196, y, { align: 'right' }); y += p.length * 6 + 2;
  });
  return doc.output('blob');
}
async function compartir(blob, nombre) {
  const archivo = new File([blob], nombre, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: nombre }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  avisar('Se descargó ' + nombre);
}
const nombreArchivo = (t) => limpio(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente';
function pdfPedido(o) {
  const datos = ['No válido como factura', 'Vendedor: ' + (D.vendedor || '-'), 'Fecha: ' + o.fecha, 'Cliente: ' + o.cliente];
  if (o.dni) datos.push('DNI: ' + o.dni);
  if (o.dir) datos.push('Dirección: ' + o.dir);
  if (o.obs) datos.push('Observaciones: ' + o.obs);
  compartir(armarPdf('NOTA DE PEDIDO N.º ' + o.numero, datos, lineas(o.cant, o.items)), 'pedido-' + o.numero + '-' + nombreArchivo(o.cliente) + '.pdf');
}

/* ---------- pantallas ---------- */
const campo = (et, k, extra = '') => `<label>${et}<input data-campo="${k}" value="${esc(actual()[k])}" ${extra}></label>`;
const busca = (id, valor, ayuda) => `<div class="busca"><input id="${id}" value="${esc(valor)}" placeholder="${esc(ayuda)}" aria-label="${esc(ayuda)}"><button data-a="borrar" data-v="${id}" aria-label="Borrar búsqueda">✕</button></div>`;
const chips = (lista, sel, accion) => `<div class="chips">${lista.map((n) => `<button class="${n === sel ? 'on' : ''}" data-a="${accion}" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
const contador = (id, n, quitar) => `<button data-a="menos" data-v="${id}" aria-label="Quitar uno">-</button><input data-cant="${id}" value="${n || ''}" placeholder="0" inputmode="numeric" aria-label="Cantidad"><button class="p" data-a="mas" data-v="${id}" aria-label="Agregar uno">+</button>${quitar ? `<button class="r" data-a="quitar" data-v="${id}" aria-label="Sacar producto">✕</button>` : ''}`;
const categorias = () => [...new Set(D.productos.map((p) => p.cat))].sort();

function listaProductos() {
  const coincide = D.productos.filter((p) => limpio(p.nombre).includes(limpio(q)));
  const visibles = coincide.filter((p) => cat === 'Todas' || p.cat === cat).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const fuera = q ? coincide.length - visibles.length : 0;
  return (fuera ? `<button data-a="cat" data-v="Todas">Ver ${fuera} resultado(s) en otras categorías</button>` : '') +
    (visibles.map((p) => `<div class="card fila"><div class="n"><strong>${esc(p.nombre)}</strong><div class="chico">${esc(p.cat)} · ${esc(p.unidad)}</div></div>${contador(p.id, actual().cant[p.id])}</div>`).join('') ||
    '<div class="chico">No hay productos para mostrar.</div>');
}
function listaRepartos() {
  const lista = D.pedidos.filter((o) => limpio(o.cliente).includes(limpio(qc)) && (letra === 'Todas' || limpio(o.cliente)[0].toUpperCase() === letra))
    .sort((a, b) => a.entregado - b.entregado || b.numero - a.numero);
  return lista.map((o) => {
    const estado = o.entregado ? 'Entregado' : Object.keys(falta(o)).length ? 'Pendiente' : 'Comprado';
    return `<div class="card"><div class="fila"><strong class="n">${esc(o.cliente)}</strong><span class="chico">N.º ${o.numero} · ${estado}</span></div>
    <div class="chico">${esc(o.fecha)}${o.dir ? ' · ' + esc(o.dir) : ''}</div>
    <div>${lineas(o.cant, o.items).map((l) => l.n + ' x ' + esc(texto(l))).join(', ')}</div>
    <div class="dos"><button data-a="pdf" data-v="${o.id}">Compartir PDF</button>${o.entregado
      ? `<button class="r" data-a="borrarPedido" data-v="${o.id}">${confirmar === o.id ? 'Tocá otra vez' : 'Borrar'}</button>`
      : `<button data-a="editar" data-v="${o.id}">Revisar / editar</button></div><button class="p" data-a="entregar" data-v="${o.id}">${confirmar === 'e' + o.id ? 'Tocá otra vez para confirmar' : 'Marcar entregado'}`}${o.entregado ? '</button></div>' : '</button>'}</div>`;
  }).join('') || '<div class="chico">No hay pedidos para mostrar.</div>';
}

const pantallas = {
  cliente: () => ['Nuevo pedido', D.vendedor ? 'Vendedor: ' + D.vendedor : 'Poné tu nombre en Ajustes',
    `<label>Nombre completo del cliente<input data-campo="cliente" value="${esc(actual().cliente)}" list="clientes" autocomplete="off"></label>
    <datalist id="clientes">${[...new Set(D.pedidos.map((o) => o.cliente))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${campo('DNI (opcional)', 'dni', 'inputmode="numeric"')}${campo('Dirección (opcional)', 'dir')}
    <button class="p" data-a="ir" data-v="productos">Cargar productos</button>`],
  productos: () => ['Productos', 'Cliente: ' + actual().cliente,
    D.productos.length ? chips(['Todas', ...categorias()], cat, 'cat') + busca('q', q, cat === 'Todas' ? 'Buscar en todos' : 'Buscar en ' + cat) + `<div id="lista" style="display:contents">${listaProductos()}</div>`
      : '<div>Todavía no cargaste productos.</div><button class="p" data-a="ir" data-v="ajustes">Cargar productos en Ajustes</button>'],
  resumen: () => ['' + (edicion ? 'Editar pedido' : 'Revisar pedido'), 'Cliente: ' + actual().cliente,
    (Object.keys(actual().cant).length ? Object.keys(actual().cant).map((id) => {
      const l = lineas({ [id]: 1 }, actual().items)[0];
      return `<div class="card fila"><div class="n">${esc(texto(l))}</div>${contador(id, actual().cant[id], true)}</div>`;
    }).join('') : '<div class="chico">El pedido no tiene productos.</div>') +
    `<label>Observaciones (opcional)<textarea data-campo="obs" rows="2">${esc(actual().obs)}</textarea></label>
    <button class="p" data-a="guardar">${edicion ? 'Guardar cambios' : 'Guardar'} y compartir PDF</button>
    <button data-a="ir" data-v="productos">Agregar productos</button>` +
    (edicion ? `<button data-a="cancelar">Cancelar cambios</button><button class="r" data-a="anular">${confirmar === 'anular' ? 'Tocá otra vez para anular' : 'Anular pedido'}</button>` : '')],
  compras: () => {
    const l = listaCompras();
    return ['Lista de compras', 'Falta comprar para ' + pendientes().length + ' pedido(s)',
      l.map((x) => `<div class="card fila"><div class="n">${esc(texto(x))}</div><strong>${x.n}</strong></div>`).join('') +
      (l.length ? `<button class="p" data-a="pdfCompras">Compartir PDF de compras</button><button data-a="comprado">${confirmar === 'comprado' ? 'Tocá otra vez para confirmar' : 'Marcar todo como comprado'}</button>` : '<div class="chico">No hay nada pendiente de compra.</div>')];
  },
  repartos: () => {
    const letras = [...new Set(D.pedidos.map((o) => limpio(o.cliente)[0].toUpperCase()))].sort();
    return ['Repartos', D.pedidos.length + ' pedido(s)', busca('qc', qc, 'Buscar cliente') + chips(['Todas', ...letras], letra, 'letra') + `<div id="lista" style="display:contents">${listaRepartos()}</div>`];
  },
  ajustes: () => {
    const p = D.productos.find((x) => x.id === editProd) || { nombre: '', cat: '', unidad: '' };
    return ['Ajustes', D.productos.length + ' producto(s)',
      (window.panelNube ? window.panelNube() : '') +
      `<label>Nombre del vendedor<input id="vendedor" value="${esc(D.vendedor)}"></label>
      <h2>${editProd ? 'Editar producto' : 'Nuevo producto'}</h2>
      <label>Nombre<input id="pNombre" value="${esc(p.nombre)}"></label>
      <label>Categoría<input id="pCat" value="${esc(p.cat)}" list="cats"></label>
      <datalist id="cats">${categorias().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <label>Unidad (caja, paquete, kg...)<input id="pUnidad" value="${esc(p.unidad)}"></label>
      <button class="p" data-a="guardarProd">${editProd ? 'Guardar producto' : 'Agregar producto'}</button>
      <h2>Cargar varios de una vez</h2>
      <div class="chico">Un producto por renglón: nombre; categoría; unidad</div>
      <textarea id="varios" rows="4" placeholder="Masitas surtidas; Masitas; caja"></textarea>
      <button data-a="importar">Agregar la lista</button>
      <h2>Copia de seguridad</h2>
      <div class="chico">Los datos viven en este teléfono. Guardá una copia en Drive seguido.</div>
      <button data-a="copia">Compartir copia</button>
      <label>Restaurar una copia (reemplaza todo)<input type="file" id="restaurar" accept=".json,.txt,application/json,text/plain" style="padding:10px"></label>
      <h2>Mis productos</h2>` +
      [...D.productos].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((x) => `<div class="card fila"><div class="n">${esc(x.nombre)}<div class="chico">${esc(x.cat)} · ${esc(x.unidad)}</div></div><button data-a="editProd" data-v="${x.id}" aria-label="Editar">✎</button><button class="r" data-a="borrarProd" data-v="${x.id}" aria-label="Borrar">${confirmar === x.id ? '?' : '✕'}</button></div>`).join('')];
  }
};

function barra() {
  const n = lineas(actual().cant, actual().items).length;
  const b = $('#barra');
  b.hidden = !(vista === 'productos' && (n || edicion));
  b.textContent = 'Ver pedido (' + n + (n === 1 ? ' producto)' : ' productos)');
}
function mostrar() {
  const m = $('#vista'), y = m.scrollTop, anterior = m.dataset.v;
  const [titulo, sub, html] = pantallas[vista]();
  $('#titulo').textContent = titulo; $('#subtitulo').textContent = sub; m.innerHTML = html;
  m.dataset.v = vista; m.scrollTop = anterior === vista ? y : 0;
  barra();
}
function ir(v) {
  if ((v === 'productos' || v === 'resumen') && !actual().cliente.trim()) { vista = 'cliente'; mostrar(); return avisar('Falta el nombre del cliente.'); }
  if (!['productos', 'resumen'].includes(v) && !(v === 'ajustes' && vista === 'productos')) edicion = null;
  vista = v; confirmar = ''; editProd = null; avisar(''); mostrar();
}
/* Pide un segundo toque antes de una acción que no se puede deshacer. */
const seguro = (clave) => { if (confirmar === clave) { confirmar = ''; return true; } confirmar = clave; mostrar(); return false; };
const ponerCant = (id, n) => { actual().cant[id] = n; if (!edicion) guardarDatos(); };
const agregarProducto = (nombre, c, unidad) => {
  if (D.productos.some((p) => limpio(p.nombre) === limpio(nombre) && limpio(p.unidad) === limpio(unidad))) return false;
  const igual = categorias().find((x) => limpio(x) === limpio(c));
  D.productos.push({ id: nuevoId(), nombre, cat: igual || c || 'Varios', unidad });
  return true;
};

const acciones = {
  ir, cat: (v) => { cat = v; mostrar(); }, letra: (v) => { letra = v; mostrar(); },
  borrar: (v) => { if (v === 'q') q = ''; else { qc = ''; letra = 'Todas'; } mostrar(); },
  mas: (id) => { ponerCant(id, Math.min(9999, (actual().cant[id] || 0) + 1)); refrescarCant(id); },
  menos: (id) => { ponerCant(id, Math.max(0, (actual().cant[id] || 0) - 1)); refrescarCant(id); },
  quitar: (id) => { delete actual().cant[id]; if (!edicion) guardarDatos(); mostrar(); },
  guardar: () => {
    const o = actual(), ls = lineas(o.cant, o.items);
    if (!ls.length) return avisar('El pedido no tiene productos.');
    const cant = Object.fromEntries(ls.map((l) => [l.id, l.n]));
    const items = Object.fromEntries(ls.map((l) => [l.id, { nombre: l.nombre, unidad: l.unidad }]));
    const previo = edicion ? D.pedidos.find((x) => x.id === edicion.id) : null;
    const comprado = {};
    if (previo) Object.entries(previo.comprado).forEach(([k, n]) => { comprado[k] = Math.min(n, cant[k] || 0); });
    const pedido = { id: previo ? previo.id : nuevoId(), numero: previo ? previo.numero : D.numero++, fecha: previo ? previo.fecha : new Date().toLocaleDateString('es-AR'),
      cliente: o.cliente.trim(), dni: o.dni, dir: o.dir, obs: o.obs, cant, items, comprado, entregado: false };
    if (previo) D.pedidos[D.pedidos.indexOf(previo)] = pedido; else { D.pedidos.push(pedido); D.borrador = vacio(); }
    guardarDatos(); edicion = null; q = ''; cat = 'Todas'; qc = ''; letra = 'Todas';
    ir('repartos'); avisar('Pedido guardado.'); pdfPedido(pedido);
  },
  editar: (id) => { const o = D.pedidos.find((x) => x.id === id); edicion = JSON.parse(JSON.stringify(o)); q = ''; cat = 'Todas'; vista = 'resumen'; confirmar = ''; mostrar(); },
  cancelar: () => ir('repartos'),
  anular: () => { if (!seguro('anular')) return; D.pedidos = D.pedidos.filter((x) => x.id !== edicion.id); guardarDatos(); ir('repartos'); avisar('Pedido anulado.'); },
  entregar: (id) => { if (!seguro('e' + id)) return; D.pedidos.find((x) => x.id === id).entregado = true; guardarDatos(); mostrar(); },
  borrarPedido: (id) => { if (!seguro(id)) return; D.pedidos = D.pedidos.filter((x) => x.id !== id); guardarDatos(); mostrar(); },
  pdf: (id) => pdfPedido(D.pedidos.find((x) => x.id === id)),
  pdfCompras: () => {
    const hoy = new Date().toLocaleDateString('es-AR');
    compartir(armarPdf('LISTA DE COMPRAS', ['Vendedor: ' + (D.vendedor || '-'), 'Fecha: ' + hoy, 'Pedidos incluidos: ' + pendientes().map((o) => 'N.º ' + o.numero).join(', ')], listaCompras()), 'compras-' + hoy.replace(/\//g, '-') + '.pdf');
  },
  comprado: () => { if (!seguro('comprado')) return; D.pedidos.forEach((o) => { if (!o.entregado) o.comprado = { ...o.cant }; }); guardarDatos(); mostrar(); },
  guardarProd: () => {
    const nombre = $('#pNombre').value.trim(), c = $('#pCat').value.trim(), unidad = $('#pUnidad').value.trim();
    if (!nombre) return avisar('Falta el nombre del producto.');
    if (editProd) Object.assign(D.productos.find((p) => p.id === editProd), { nombre, cat: c || 'Varios', unidad });
    else if (!agregarProducto(nombre, c, unidad)) return avisar('Ese producto ya está cargado.');
    editProd = null; guardarDatos(); mostrar(); avisar('Producto guardado.');
  },
  editProd: (id) => { editProd = id; mostrar(); $('#pNombre').scrollIntoView({ block: 'center' }); },
  borrarProd: (id) => { if (!seguro(id)) return; D.productos = D.productos.filter((p) => p.id !== id); delete D.borrador.cant[id]; guardarDatos(); mostrar(); },
  importar: () => {
    let n = 0;
    $('#varios').value.split('\n').forEach((r) => { const [nombre, c, u] = r.split(';').map((x) => (x || '').trim()); if (nombre && agregarProducto(nombre, c, u)) n++; });
    guardarDatos(); mostrar(); avisar('Se agregaron ' + n + ' producto(s).');
  },
  copia: () => compartir(new Blob([JSON.stringify({ ...D, uid: undefined, sync: undefined })], { type: 'text/plain' }), 'copia-pedidos-' + new Date().toLocaleDateString('es-AR').replace(/\//g, '-') + '.txt')
};

function refrescarCant(id) {
  const i = document.querySelector(`input[data-cant="${id}"]`);
  if (i) i.value = actual().cant[id] || '';
  barra();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (b) acciones[b.dataset.a](b.dataset.v);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.campo) { actual()[t.dataset.campo] = t.value; if (!edicion) guardarDatos(); }
  else if (t.dataset.cant) { t.value = t.value.replace(/\D/g, '').slice(0, 4); ponerCant(t.dataset.cant, Number(t.value)); barra(); }
  else if (t.id === 'q') { q = t.value; $('#lista').innerHTML = listaProductos(); }
  else if (t.id === 'qc') { qc = t.value; $('#lista').innerHTML = listaRepartos(); }
  else if (t.id === 'vendedor') { D.vendedor = t.value; guardarDatos(); }
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'restaurar' || !e.target.files[0]) return;
  try {
    const c = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(c.productos) || !Array.isArray(c.pedidos)) throw new Error('formato');
    if (!confirm('¿Reemplazar todos los datos por los de esta copia?')) return;
    D = { ...inicial(), ...c, uid: D.uid, sync: D.sync }; edicion = null; guardarDatos(); mostrar(); avisar('Copia restaurada.');
  } catch (err) { avisar('Ese archivo no es una copia válida.'); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
mostrar();
