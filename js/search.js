// ===================================================================
// search.js - Buscador de jugadores.
//
// Se carga en todas las paginas y hace tres cosas:
//   1. anade el boton "Buscar" al menu (si la pagina tiene menu)
//   2. monta la ventana de busqueda
//   3. busca nombres Minecraft contra /api/minecraft/search y abre su ficha
//
// Va en un archivo aparte y no repetido en 13 HTML para que el menu, el
// estilo y el atajo de teclado se cambien en un solo sitio.
// Se abre con Ctrl+K / Cmd+K y con "/" cuando no se esta escribiendo.
// ===================================================================
(function () {
  'use strict';

  const API = window.API_BASE || '';
  const MAX = 8;

  const T = {
    es: {
      title: 'Buscar jugadores',
      placeholder: 'Nombre del jugador de Minecraft...',
      hint: 'Busca jugadores del servidor por su nombre de Minecraft.',
      none: 'No se encontró ningún jugador con ese nombre de Minecraft.',
      direct: 'No aparece en los tops, pero puedes abrir su perfil de Minecraft.',
      directLabel: 'Abrir perfil de Minecraft',
      error: 'No se pudo buscar. Intentalo de nuevo.',
      loading: 'Buscando jugadores...',
      short: 'demasiadas busquedas, espera un momento',
      close: 'Cerrar',
    },
    en: {
      title: 'Find players',
      placeholder: 'Minecraft player name...',
      hint: 'Search server players by their Minecraft name.',
      none: 'No Minecraft player was found with that name.',
      direct: 'This player is not in the rankings, but you can still open the Minecraft profile.',
      directLabel: 'Open Minecraft profile',
      error: 'Search failed. Please try again.',
      loading: 'Searching for players...',
      short: 'too many searches, wait a moment',
      close: 'Close',
    }
  };

  function idioma() {
    try { return localStorage.getItem('odissey_lang') === 'en' ? 'en' : 'es'; } catch (e) { return 'es'; }
  }
  function t(k) { return (T[idioma()] || T.es)[k] || ''; }
  let modal = null;
  let input = null;
  let resultados = null;
  let estado = null;
  let cronometro = null;
  let peticion = 0;

  // ---------- Ventana ----------
  function crear() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'buscador-fondo';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', t('title'));
    modal.hidden = true;
    modal.innerHTML =
      '<div class="buscador-caja">' +
        '<div class="buscador-cabecera">' +
          '<svg class="buscador-lupa" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>' +
          '<input type="search" class="buscador-input" autocomplete="off" spellcheck="false" enterkeyhint="search">' +
          '<button type="button" class="buscador-cerrar" aria-label="Cerrar">&times;</button>' +
        '</div>' +
        '<p class="buscador-pista"></p>' +
        '<div class="buscador-estado" hidden></div>' +
        '<div class="buscador-lista" role="listbox"></div>' +
      '</div>';
    document.body.appendChild(modal);

    input = modal.querySelector('.buscador-input');
    resultados = modal.querySelector('.buscador-lista');
    estado = modal.querySelector('.buscador-estado');
    modal.querySelector('.buscador-pista').textContent = t('hint');
    modal.querySelector('.buscador-cerrar').addEventListener('click', cerrar);
    modal.addEventListener('click', e => { if (e.target === modal) cerrar(); });
    resultados.addEventListener('click', alPulsarItem);
    input.addEventListener('input', alEscribir);
    input.addEventListener('keydown', alPulsar);
  }

  function abrir() {
    crear();
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    pintarIdioma();
    input.value = '';
    resultados.innerHTML = '';
    estado.hidden = true;
    // Foco al final: en iOS se abre el teclado solo con focus().
    setTimeout(() => { try { input.focus(); } catch (e) {} }, 30);
  }

  function cerrar() {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  function pintarIdioma() {
    if (!modal) return;
    modal.querySelector('.buscador-pista').textContent = t('hint');
    modal.querySelector('.buscador-cerrar').setAttribute('aria-label', t('close'));
    modal.setAttribute('aria-label', t('title'));
    input.placeholder = t('placeholder');
  }

  // ---------- Busqueda ----------
  function alEscribir() {
    clearTimeout(cronometro);
    peticion++;
    const q = input.value.trim();
    if (q.length < 2) {
      resultados.innerHTML = '';
      estado.hidden = true;
      return;
    }
    // 250ms: no se lanza una peticion por cada tecla.
    cronometro = setTimeout(() => buscar(q), 250);
  }

  function alPulsar(e) {
    if (e.key === 'Escape') { cerrar(); return; }
    if (e.key !== 'Enter') return;
    const primero = resultados.querySelector('.buscador-item');
    if (primero) { e.preventDefault(); abrirPerfil(primero.dataset.player); }
  }

  function mensaje(texto) {
    resultados.innerHTML = '';
    estado.textContent = texto;
    estado.hidden = false;
  }

  async function buscar(q) {
    const mine = peticion;
    estado.textContent = t('loading');
    estado.hidden = false;
    try {
      const r = await fetch(API + '/api/minecraft/search?q=' + encodeURIComponent(q), { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (mine !== peticion) return;          // hay una busqueda mas nueva
      if (r.status === 429) return mensaje(t('short'));
      if (!j || !j.ok) return mensaje(t('error'));
      const lista = Array.isArray(j.players) ? j.players : [];
      if (!lista.length) {
        if (/^[a-zA-Z0-9_]{3,16}$/.test(q)) return perfilDirecto(q);
        return mensaje(t('none'));
      }
      pintar(lista);
    } catch (err) {
      if (mine === peticion) mensaje(t('error'));
    }
  }

  function pintar(lista) {
    estado.hidden = true;
    const fragmento = document.createDocumentFragment();
    lista.slice(0, MAX).forEach(jugador => {
      const nombre = String(jugador && jugador.name || '').trim();
      if (!nombre) return;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'buscador-item';
      item.setAttribute('role', 'option');
      item.dataset.player = nombre;

      const foto = document.createElement('span');
      foto.className = 'buscador-foto';
      const avatar = document.createElement('img');
      avatar.className = 'buscador-avatar';
      avatar.alt = '';
      avatar.loading = 'lazy';
      avatar.src = 'https://mc-heads.net/avatar/' + encodeURIComponent(nombre) + '/64';
      avatar.addEventListener('error', function () {
        const inicial = document.createElement('span');
        inicial.className = 'buscador-inicial';
        inicial.style.backgroundColor = 'var(--brand-gold)';
        inicial.textContent = nombre.charAt(0).toUpperCase();
        foto.replaceChildren(inicial);
      }, { once: true });
      foto.appendChild(avatar);

      const datos = document.createElement('span');
      datos.className = 'buscador-datos';
      const titulo = document.createElement('span');
      titulo.className = 'buscador-nombre';
      titulo.textContent = nombre;
      const subtitulo = document.createElement('span');
      subtitulo.className = 'buscador-mc';
      subtitulo.textContent = 'Jugador de Minecraft';
      datos.append(titulo, subtitulo);

      const ver = document.createElement('span');
      ver.className = 'buscador-ver';
      ver.textContent = 'Ver perfil';
      item.append(foto, datos, ver);
      fragmento.appendChild(item);
    });
    resultados.replaceChildren(fragmento);
  }

  function perfilDirecto(nombre) {
    estado.textContent = t('direct');
    estado.hidden = false;
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'buscador-item';
    item.setAttribute('role', 'option');
    item.dataset.player = nombre;
    const datos = document.createElement('span');
    datos.className = 'buscador-datos';
    const titulo = document.createElement('span');
    titulo.className = 'buscador-nombre';
    titulo.textContent = nombre;
    const subtitulo = document.createElement('span');
    subtitulo.className = 'buscador-mc';
    subtitulo.textContent = t('directLabel');
    const ver = document.createElement('span');
    ver.className = 'buscador-ver';
    ver.textContent = '↗';
    datos.append(titulo, subtitulo);
    item.append(datos, ver);
    resultados.replaceChildren(item);
  }

  function abrirPerfil(nombre) {
    if (!nombre) return;
    location.href = '/perfil?name=' + encodeURIComponent(nombre);
  }

  // Un solo listener en la lista en vez de uno por resultado: los resultados
  // se repintan en cada busqueda y asi no hay que volver a engancharlos.
  function alPulsarItem(e) {
    const item = e.target.closest ? e.target.closest('.buscador-item') : null;
    if (item) abrirPerfil(item.dataset.player);
  }

  // ---------- Boton del menu ----------
  function boton() {
    return '<button type="button" class="nav-pill__link js-buscar" title="Ctrl+K">' +
      '<svg class="nav-pill__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>' +
      '<span>' + t('title') + '</span></button>';
  }

  /* El boton va en la pastilla de navegacion (.nav-pill), que es donde
     estan los demas enlaces en todas las paginas. Antes se buscaba
     #menuDropdown, un desplegable que ya no existe en ningun HTML, asi que
     el boton nunca se insertaba y el buscador solo se abria con Ctrl+K.
     En movil se anade tambien al panel que construye dala-nav.js, para que
     no desaparezca al plegarse la barra. */
  function montarBoton() {
    if (document.querySelector('.js-buscar')) return true;

    const pastilla = document.querySelector('.nav-pill');
    if (pastilla) {
      pastilla.insertAdjacentHTML('beforeend', boton());
      enganchar();
      return true;
    }

    const panel = document.getElementById('navMenuPanel');
    if (panel) {
      const lista = panel.querySelector('.menu-panel__list');
      if (lista) {
        lista.insertAdjacentHTML('beforeend', boton());
        enganchar();
        return true;
      }
    }
    return false;
  }

  function enganchar() {
    document.querySelectorAll('.js-buscar').forEach(b => {
      if (b.dataset.listo === '1') return;
      b.dataset.listo = '1';
      b.addEventListener('click', () => {
        // Si el panel de movil estaba abierto, se cierra antes de abrir
        // el buscador: si no, el buscador se queda detras del panel.
        if (typeof closeMenu === 'function') { try { closeMenu(); } catch (e) { console.warn('[search] closeMenu fallo', e); } }
        abrir();
      });
    });
  }

  // ---------- Atajos ----------
  function atajos(e) {
    const dentro = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA'
      || e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      modal && !modal.hidden ? cerrar() : abrir();
      return;
    }
    if (dentro || modal && !modal.hidden) return;
    if (e.key === '/') { e.preventDefault(); abrir(); }
  }

  function alCargar() {
    document.addEventListener('keydown', atajos);

    /* La barra de navegacion la escribe el HTML de cada pagina, pero el
       panel de movil lo construye dala-nav.js al pulsar el boton de menu.
       Si el boton no cabe todavia (el script entra antes que el DOM) se
       reintenta un rato. Antes se reintentaba 21 veces sin parar y siempre
       fallando, porque buscaba un contenedor que no existe en ninguna
       pagina: eran 3 segundos de temporizadores por visita. */
    let intentos = 0;
    const reloj = setInterval(() => {
      if (montarBoton() || ++intentos > 20) clearInterval(reloj);
    }, 150);
    montarBoton();

    /* El panel de movil lo crea dala-nav.js la primera vez que se pulsa el
       boton de menu, es decir despues de que esto ya haya terminado. Se
       vigila su aparicion para meter tambien el boton ahi, o en el movil
       el buscador desapareceria al plegar la barra. */
    if (window.MutationObserver && !document.getElementById('navMenuPanel')) {
      // El nombre es "vigila" con un espacio delante: escribiendolo
      // junto se crea una variable que no existe y la linea siguiente
      // lanza un ReferenceError, que tumba este script entero.
      const vigila = new MutationObserver(() => {
        if (montarBoton()) vigila.disconnect();
      });
      vigila.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => vigila.disconnect(), 60000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', alCargar);
  } else {
    alCargar();
  }

  // API minima para que otras partes (o el propio menu) abran el buscador.
  window.OdisseySearch = { abrir, cerrar };
})();
