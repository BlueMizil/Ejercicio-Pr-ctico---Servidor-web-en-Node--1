// app.js - Cliente web que consume la API REST del servidor (server.js)

const URL_BASE = 'http://localhost:3000/catalogo';

// Guardamos en memoria qué lista está activa ('peliculas' o 'series')
// y los datos ya traídos, para poder reordenarlos sin volver a pedirlos
// al servidor cada vez que el usuario cambia el criterio de orden.
let tipoActivo = null;
let datosActuales = [];

const cabeceraTabla = document.getElementById('cabeceraTabla');
const cuerpoTabla = document.getElementById('cuerpoTabla');
const controlesOrden = document.getElementById('controlesOrden');
const selectOrden = document.getElementById('selectOrden');
const mensaje = document.getElementById('mensaje');

// Columnas disponibles para ordenar según el tipo de lista.
const OPCIONES_ORDEN = {
  peliculas: [
    { valor: 'nombre', texto: 'Nombre' },
    { valor: 'anio', texto: 'Año' },
    { valor: 'director', texto: 'Director' },
  ],
  series: [
    { valor: 'nombre', texto: 'Nombre' },
    { valor: 'anio', texto: 'Año' },
    { valor: 'temporadas', texto: 'Número de temporadas' },
  ],
};

function mostrarMensaje(texto, esError = false) {
  mensaje.textContent = texto;
  mensaje.style.color = esError ? 'crimson' : 'green';
  setTimeout(() => (mensaje.textContent = ''), 3500);
}

// Pide al servidor la lista de películas o series (GET /catalogo?tipo=...)
async function cargarLista(tipo) {
  try {
    const respuesta = await fetch(`${URL_BASE}?tipo=${tipo}`);
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error || 'Error al cargar la lista');

    tipoActivo = tipo;
    datosActuales = datos;

    llenarSelectorOrden(tipo);
    renderizarTabla();
  } catch (err) {
    mostrarMensaje(err.message, true);
  }
}

// Llena el <select> con las columnas por las que se puede ordenar
// según si la lista activa es de películas o de series.
function llenarSelectorOrden(tipo) {
  controlesOrden.style.display = 'block';
  selectOrden.innerHTML = OPCIONES_ORDEN[tipo]
    .map((op) => `<option value="${op.valor}">${op.texto}</option>`)
    .join('');
}

// Dibuja la tabla completa (cabecera + filas) usando datosActuales,
// ya ordenado por el criterio elegido en el <select>.
function renderizarTabla() {
  const criterio = selectOrden.value || OPCIONES_ORDEN[tipoActivo][0].valor;

  const datosOrdenados = [...datosActuales].sort((a, b) => {
    const valorA = a[criterio];
    const valorB = b[criterio];
    if (typeof valorA === 'number') return valorA - valorB;
    return String(valorA).localeCompare(String(valorB));
  });

  if (tipoActivo === 'peliculas') {
    cabeceraTabla.innerHTML = '<tr><th>Nombre</th><th>Director</th><th>Año</th><th></th></tr>';
    cuerpoTabla.innerHTML = datosOrdenados
      .map(
        (p) => `
      <tr>
        <td>${p.nombre}</td>
        <td>${p.director}</td>
        <td>${p.anio}</td>
        <td><button class="btnEliminar" data-nombre="${p.nombre}" data-tipo="pelicula">Eliminar</button></td>
      </tr>`
      )
      .join('');
  } else {
    cabeceraTabla.innerHTML = '<tr><th>Nombre</th><th>Año</th><th>Temporadas</th><th></th></tr>';
    cuerpoTabla.innerHTML = datosOrdenados
      .map(
        (s) => `
      <tr>
        <td>${s.nombre}</td>
        <td>${s.anio}</td>
        <td>${s.temporadas}</td>
        <td><button class="btnEliminar" data-nombre="${s.nombre}" data-tipo="serie">Eliminar</button></td>
      </tr>`
      )
      .join('');
  }
}

// Envía un POST al servidor con los datos del formulario correspondiente.
async function agregarItem(body) {
  const respuesta = await fetch(URL_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const resultado = await respuesta.json();
  if (!respuesta.ok) throw new Error(resultado.error || 'No se pudo agregar');
  return resultado;
}

// Envía un DELETE al servidor. El nombre y el tipo van como parámetros
// en la URL, tal como lo pide la actividad.
async function eliminarItem(nombre, tipo) {
  const respuesta = await fetch(`${URL_BASE}?tipo=${tipo}&nombre=${encodeURIComponent(nombre)}`, {
    method: 'DELETE',
  });
  const resultado = await respuesta.json();
  if (!respuesta.ok) throw new Error(resultado.error || 'No se pudo eliminar');
  return resultado;
}

// --------------------- EVENTOS ---------------------

document.getElementById('btnPeliculas').addEventListener('click', () => cargarLista('peliculas'));
document.getElementById('btnSeries').addEventListener('click', () => cargarLista('series'));

selectOrden.addEventListener('change', renderizarTabla);

document.getElementById('formPelicula').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  try {
    await agregarItem({
      tipo: 'pelicula',
      nombre: document.getElementById('peliNombre').value,
      director: document.getElementById('peliDirector').value,
      anio: Number(document.getElementById('peliAnio').value),
    });
    mostrarMensaje('Película agregada correctamente');
    evento.target.reset();
    if (tipoActivo === 'peliculas') cargarLista('peliculas');
  } catch (err) {
    mostrarMensaje(err.message, true);
  }
});

document.getElementById('formSerie').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  try {
    await agregarItem({
      tipo: 'serie',
      nombre: document.getElementById('serieNombre').value,
      anio: Number(document.getElementById('serieAnio').value),
      temporadas: Number(document.getElementById('serieTemporadas').value),
    });
    mostrarMensaje('Serie agregada correctamente');
    evento.target.reset();
    if (tipoActivo === 'series') cargarLista('series');
  } catch (err) {
    mostrarMensaje(err.message, true);
  }
});

// Delegación de eventos: como las filas de la tabla se regeneran todo
// el tiempo, escuchamos el click en el <tbody> (que sí existe siempre)
// en vez de agregar un listener a cada botón "Eliminar" por separado.
cuerpoTabla.addEventListener('click', async (evento) => {
  if (!evento.target.classList.contains('btnEliminar')) return;
  const { nombre, tipo } = evento.target.dataset;
  try {
    await eliminarItem(nombre, tipo);
    mostrarMensaje(`"${nombre}" eliminado`);
    cargarLista(tipoActivo);
  } catch (err) {
    mostrarMensaje(err.message, true);
  }
});
