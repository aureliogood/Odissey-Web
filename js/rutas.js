// =============================================================
//  rutas.js - URLs "bonitas" con ?i=N
// -------------------------------------------------------------
//  GitHub Pages sirve cada pagina con su nombre (/wiki, /tienda...).
//  Este script cambia lo que se ve en la barra de direcciones por
//  /?i=N, donde N identifica la pagina. La pagina real no cambia:
//  solo se reescribe la URL visible.
//
//  Si alguien abre /?i=N directamente (marcador, enlace compartido,
//  recarga), se le redirige a la pagina real y esta vuelve a mostrar
//  /?i=N.
//
//  Se carga en el <head> para poder redirigir cuanto antes, pero la
//  reescritura de la URL se hace al final (DOMContentLoaded + 0) para
//  que los demas scripts lean todavia la ruta real.
// =============================================================
(function () {
  'use strict';

  var PAGINAS = [
    { i: 1,  ruta: '/' },
    { i: 2,  ruta: '/wiki' },
    { i: 3,  ruta: '/reglas' },
    { i: 4,  ruta: '/staff' },
    { i: 5,  ruta: '/tienda' },
    { i: 6,  ruta: '/noticias' },
    { i: 7,  ruta: '/eventos' },
    { i: 8,  ruta: '/galeria' },
    { i: 9,  ruta: '/baneos' },
    { i: 21, ruta: '/estadisticas' },
    { i: 10, ruta: '/soporte' },
    { i: 11, ruta: '/reportes' },
    { i: 12, ruta: '/postulaciones' },
    { i: 13, ruta: '/perfil' },
    { i: 14, ruta: '/privacidad' },
    { i: 15, ruta: '/terminos' },
    { i: 16, ruta: '/bots' },
    { i: 17, ruta: '/launcher' },
    { i: 18, ruta: '/staffverificar' },
    { i: 19, ruta: '/admin' },
    { i: 20, ruta: '/gracias' }
  ];

  var INDICE_POR_RUTA = Object.create(null);
  var RUTA_POR_INDICE = Object.create(null);
  PAGINAS.forEach(function (p) {
    RUTA_POR_INDICE[p.i] = p.ruta;
    INDICE_POR_RUTA[p.ruta] = p.i;
    if (p.ruta === '/') INDICE_POR_RUTA['/index.html'] = p.i;
    else INDICE_POR_RUTA[p.ruta + '.html'] = p.i;
  });

  // Deja la ruta en la forma canonica: sin .html, sin /index.html y sin
  // barra final (salvo la raiz).
  function normalizar(pathname) {
    var p = String(pathname || '/');
    if (/\/index\.html$/i.test(p)) p = p.replace(/\/index\.html$/i, '/');
    else p = p.replace(/\.html$/i, '');
    if (p.length > 1) p = p.replace(/\/+$/, '');
    return p || '/';
  }

  // Parametros actuales menos "i" y menos los que se pidan quitar.
  function querySin(quitar) {
    var sp = new URLSearchParams(location.search || '');
    sp.delete('i');
    (quitar || []).forEach(function (k) { sp.delete(k); });
    var s = sp.toString();
    return s ? '&' + s : '';
  }

  var ruta = normalizar(location.pathname);
  var indice = INDICE_POR_RUTA[ruta] || 0;

  // Disponible para el resto de scripts (auth, analitica, baneos, perfil...).
  window.ODISSEY_PAGINA = ruta;
  window.ODISSEY_INDICE = indice;

  window.ODISSEY_URL = function (quitar) {
    if (!indice) return null;
    return '/?i=' + indice + querySin(quitar) + (location.hash || '');
  };

  window.ODISSEY_APLICAR_URL = function () {
    var url = window.ODISSEY_URL();
    if (!url) return;
    try { history.replaceState(history.state, '', url); } catch (e) { }
  };

  // URL visible equivalente a la pagina actual, quitando los parametros que
  // se pidan. La usan los scripts que antes hacian
  // history.replaceState(..., location.pathname) y asi no pierden el "?i=".
  window.ODISSEY_URL_VISIBLE = function (quitar) {
    var url = window.ODISSEY_URL(quitar);
    return url || (location.pathname + location.search + location.hash);
  };

  // 1) Entrada directa por /?i=N: ir a la pagina real (salvo la home).
  try {
    var pedido = parseInt(new URLSearchParams(location.search || '').get('i') || '', 10);
    if (ruta === '/' && pedido && RUTA_POR_INDICE[pedido] && RUTA_POR_INDICE[pedido] !== '/') {
      location.replace(RUTA_POR_INDICE[pedido] + '?i=' + pedido + querySin() + (location.hash || ''));
      return;
    }
  } catch (e) { }

  // 2) Reescritura visible, al final para no alterar la ruta que leen
  //    los scripts durante la carga.
  function aplicar() {
    if (!indice) return;
    var actual = new URLSearchParams(location.search || '').get('i');
    if (location.pathname === '/' && actual === String(indice)) return;
    window.ODISSEY_APLICAR_URL();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(aplicar, 0);
    });
  } else {
    setTimeout(aplicar, 0);
  }
})();
