const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = 3000;
const RUTA_PELICULAS = path.join(__dirname, 'data', 'peliculas.txt');
const RUTA_SERIES = path.join(__dirname, 'data', 'series.txt');

const RUTA_PUBLIC = path.join(__dirname, 'public');

// 1.- FUNCIONES AUXILIARES PARA LEER / ESCRIBIR LOS ARCHIVOS

function parsearLineaPelicula(linea, indice) {
  const partes = linea.split(',').map((p) => p.trim());
  return {
    id: indice,
    nombre: partes[0] || '',
    director: partes[1] || '',
    anio: Number(partes[2]) || null,
  };
}

function parsearLineaSerie(linea, indice) {
  const partes = linea.split(',').map((p) => p.trim());
  return {
    id: indice,
    nombre: partes[0] || '',
    anio: Number(partes[1]) || null,
    temporadas: Number(partes[2]) || null,
  };
}

function leerLineasCrudas(ruta) {
  return new Promise((resolve, reject) => {
    fs.readFile(ruta, 'utf-8', (err, contenido) => {
      if (err) {
        if (err.code === 'ENOENT') return resolve([]);
        return reject(err);
      }
      const lineas = contenido
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      resolve(lineas);
    });
  });
}

async function leerArchivo(ruta, parser) {
  const lineas = await leerLineasCrudas(ruta);
  return lineas.map((linea, i) => parser(linea, i));
}

async function agregarLinea(ruta, linea) {
  const lineas = await leerLineasCrudas(ruta);
  lineas.push(linea);
  await escribirLineas(ruta, lineas);
}

function escribirLineas(ruta, lineas) {
  return new Promise((resolve, reject) => {
    fs.writeFile(ruta, lineas.join('\n') + (lineas.length ? '\n' : ''), 'utf-8', (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

// 2.- FUNCIONES PARA RESPONDER JSON Y LEER EL BODY DE UNA PETICIÓN

function enviarJSON(res, statusCode, data) {
  const cuerpo = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(cuerpo);
}

function leerBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(new Error('JSON inválido en el body'));
      }
    });
    req.on('error', reject);
  });
}

// 3.- SERVIR ARCHIVOS ESTÁTICOS

const TIPOS_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function servirArchivoEstatico(req, res, urlPath) {
  const archivo = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const rutaArchivo = path.join(RUTA_PUBLIC, archivo);

  if (!rutaArchivo.startsWith(RUTA_PUBLIC)) {
    return enviarJSON(res, 403, { error: 'Prohibido' });
  }

  fs.readFile(rutaArchivo, (err, contenido) => {
    if (err) {
      return enviarJSON(res, 404, { error: 'Archivo no encontrado' });
    }
    const ext = path.extname(rutaArchivo);
    res.writeHead(200, { 'Content-Type': TIPOS_MIME[ext] || 'application/octet-stream' });
    res.end(contenido);
  });
}

// 4.- LÓGICA DE CADA RUTA

async function manejarGet(req, res, query) {
  const tipo = query.get('tipo');

  if (tipo === 'peliculas') {
    const peliculas = await leerArchivo(RUTA_PELICULAS, parsearLineaPelicula);
    return enviarJSON(res, 200, peliculas);
  }

  if (tipo === 'series') {
    const series = await leerArchivo(RUTA_SERIES, parsearLineaSerie);
    return enviarJSON(res, 200, series);
  }

  return enviarJSON(res, 400, {
    error: "Falta o es inválido el parámetro 'tipo'. Usa ?tipo=peliculas o ?tipo=series",
  });
}

async function manejarPost(req, res) {
  const body = await leerBody(req);

  if (body.tipo === 'pelicula') {
    const { nombre, director, anio } = body;
    if (!nombre || !director || !anio) {
      return enviarJSON(res, 400, { error: 'Faltan campos: nombre, director, anio' });
    }
    const linea = `${nombre}, ${director}, ${anio}`;
    await agregarLinea(RUTA_PELICULAS, linea);
    return enviarJSON(res, 201, { mensaje: 'Película agregada', pelicula: { nombre, director, anio } });
  }

  if (body.tipo === 'serie') {
    const { nombre, anio, temporadas } = body;
    if (!nombre || !anio || !temporadas) {
      return enviarJSON(res, 400, { error: 'Faltan campos: nombre, anio, temporadas' });
    }
    const linea = `${nombre}, ${anio}, ${temporadas}`;
    await agregarLinea(RUTA_SERIES, linea);
    return enviarJSON(res, 201, { mensaje: 'Serie agregada', serie: { nombre, anio, temporadas } });
  }

  return enviarJSON(res, 400, { error: "El body debe incluir 'tipo': 'pelicula' o 'serie'" });
}

async function manejarDelete(req, res, query) {
  const tipo = query.get('tipo');
  const nombre = query.get('nombre');

  if (!nombre || (tipo !== 'pelicula' && tipo !== 'serie')) {
    return enviarJSON(res, 400, {
      error: "Debes indicar ?tipo=pelicula|serie y ?nombre=NombreExacto en la URL",
    });
  }

  const ruta = tipo === 'pelicula' ? RUTA_PELICULAS : RUTA_SERIES;
  const parser = tipo === 'pelicula' ? parsearLineaPelicula : parsearLineaSerie;

  const items = await leerArchivo(ruta, parser);
  const existe = items.some((item) => item.nombre.toLowerCase() === nombre.toLowerCase());

  if (!existe) {
    return enviarJSON(res, 404, { error: `No se encontró "${nombre}" en ${tipo}s` });
  }

  const nuevasLineas = items
    .filter((item) => item.nombre.toLowerCase() !== nombre.toLowerCase())
    .map((item) =>
      tipo === 'pelicula'
        ? `${item.nombre}, ${item.director}, ${item.anio}`
        : `${item.nombre}, ${item.anio}, ${item.temporadas}`
    );

  await escribirLineas(ruta, nuevasLineas);
  return enviarJSON(res, 200, { mensaje: `"${nombre}" eliminado de ${tipo}s` });
}

// 5.- SERVIDOR HTTP

const server = http.createServer((req, res) => {
  const urlCompleta = new URL(req.url, `http://${req.headers.host}`);
  const pathname = urlCompleta.pathname;
  const query = urlCompleta.searchParams;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (pathname !== '/catalogo') {
    if (req.method === 'GET') {
      return servirArchivoEstatico(req, res, pathname);
    }
    return enviarJSON(res, 404, { error: 'Ruta no encontrada' });
  }

  const metodosPermitidos = ['GET', 'POST', 'DELETE'];
  if (!metodosPermitidos.includes(req.method)) {
    return enviarJSON(res, 405, { error: `Método ${req.method} no permitido en /catalogo` });
  }

  const promesa =
    req.method === 'GET'
      ? manejarGet(req, res, query)
      : req.method === 'POST'
      ? manejarPost(req, res)
      : manejarDelete(req, res, query);

  promesa.catch((err) => {
    console.error(err);
    enviarJSON(res, 500, { error: 'Error interno del servidor', detalle: err.message });
  });
});

server.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
