// Buscador fijo de jugadores de Minecraft, compartido por todas las páginas.
(function () {
  'use strict';

  const API = window.API_BASE || '';
  const MAX = 8;
  const T = {
    es: {
      placeholder: 'Nombre del jugador',
      label: 'Buscar jugador de Minecraft',
      loading: 'Buscando jugadores…',
      none: 'No se encontró ningún jugador con ese nombre.',
      direct: 'No aparece en los tops, pero puedes abrir su perfil.',
      directLabel: 'Abrir perfil de Minecraft',
      error: 'No se pudo buscar. Inténtalo de nuevo.',
      short: 'Demasiadas búsquedas. Espera un momento.',
      close: 'Cerrar resultados',
    },
    en: {
      placeholder: 'Player name',
      label: 'Search Minecraft player',
      loading: 'Searching players…',
      none: 'No player was found with that name.',
      direct: 'Not in the rankings, but you can still open this profile.',
      directLabel: 'Open Minecraft profile',
      error: 'Search failed. Please try again.',
      short: 'Too many searches. Wait a moment.',
      close: 'Close results',
    },
  };

  const idioma = () => {
    try { return localStorage.getItem('odissey_lang') === 'en' ? 'en' : 'es'; }
    catch (e) { return 'es'; }
  };
  const t = key => (T[idioma()] || T.es)[key] || '';

  let control = null;
  let input = null;
  let results = null;
  let status = null;
  let timer = null;
  let requestId = 0;

  function mount() {
    if (control && control.isConnected) return true;
    const nav = document.querySelector('nav.nav-bar .nav-inner, .od-header .od-header-inner, nav .nav-inner');
    if (!nav) return false;

    control = document.createElement('div');
    control.className = 'nav-player-search';
    control.setAttribute('role', 'search');
    control.innerHTML =
      '<svg class="nav-player-search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.2-3.2"></path></svg>' +
      '<input class="nav-player-search__input" type="search" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" aria-autocomplete="list" aria-haspopup="listbox">' +
      '<div class="nav-player-search__popup" hidden>' +
        '<div class="nav-player-search__status" role="status" aria-live="polite" hidden></div>' +
        '<div class="buscador-lista" role="listbox"></div>' +
      '</div>';

    input = control.querySelector('input');
    input.placeholder = t('placeholder');
    input.setAttribute('aria-label', t('label'));
    input.setAttribute('aria-expanded', 'false');
    const popup = control.querySelector('.nav-player-search__popup');
    status = control.querySelector('.nav-player-search__status');
    results = control.querySelector('.buscador-lista');
    results.id = 'minecraftPlayerSearchResults';
    input.setAttribute('aria-controls', results.id);
    input.addEventListener('input', alEscribir);
    input.addEventListener('keydown', alPulsar);
    results.addEventListener('click', alPulsarItem);
    document.addEventListener('pointerdown', function (event) {
      if (!control.contains(event.target)) ocultarResultados();
    });

    const accountButton = nav.querySelector('#enterNavBtn');
    if (accountButton && accountButton.parentElement) {
      accountButton.parentElement.insertBefore(control, accountButton);
    } else {
      const actions = nav.querySelector(':scope > .nav-actions, :scope > .flex.items-center.gap-3');
      if (actions) actions.appendChild(control);
      else nav.appendChild(control);
    }
    return true;
  }

  function ocultarResultados() {
    if (!control) return;
    const popup = control.querySelector('.nav-player-search__popup');
    if (popup) popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }

  function mostrarPopup() {
    const popup = control.querySelector('.nav-player-search__popup');
    popup.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function alEscribir() {
    clearTimeout(timer);
    const id = ++requestId;
    const query = input.value.trim();
    results.replaceChildren();
    status.hidden = true;
    if (query.length < 2) { ocultarResultados(); return; }
    mostrarPopup();
    status.textContent = t('loading');
    status.hidden = false;
    timer = setTimeout(function () { buscar(query, id); }, 220);
  }

  function alPulsar(event) {
    if (event.key === 'Escape') { ocultarResultados(); return; }
    if (event.key === 'Enter') {
      const first = results.querySelector('.buscador-item');
      if (first) { event.preventDefault(); abrirPerfil(first.dataset.player); }
    }
  }

  function mensaje(text) {
    results.replaceChildren();
    status.textContent = text;
    status.hidden = false;
    mostrarPopup();
  }

  async function buscar(query, id) {
    try {
      const response = await fetch(API + '/api/minecraft/search?q=' + encodeURIComponent(query), { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (id !== requestId) return;
      if (response.status === 429) return mensaje(t('short'));
      if (!payload || !payload.ok) return mensaje(t('error'));
      const players = Array.isArray(payload.players) ? payload.players : [];
      if (players.length) return pintar(players);
      if (/^[a-zA-Z0-9_]{3,16}$/.test(query)) return perfilDirecto(query);
      mensaje(t('none'));
    } catch (error) {
      if (id === requestId) mensaje(t('error'));
    }
  }

  function crearFoto(nombre) {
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
      inicial.style.backgroundColor = '#64748b';
      inicial.textContent = nombre.charAt(0).toUpperCase();
      foto.replaceChildren(inicial);
    }, { once: true });
    foto.appendChild(avatar);
    return foto;
  }

  function crearItem(nombre, subtitulo, accion) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'buscador-item';
    item.setAttribute('role', 'option');
    item.dataset.player = nombre;
    item.appendChild(crearFoto(nombre));

    const datos = document.createElement('span');
    datos.className = 'buscador-datos';
    const titulo = document.createElement('span');
    titulo.className = 'buscador-nombre';
    titulo.textContent = nombre;
    const detalle = document.createElement('span');
    detalle.className = 'buscador-mc';
    detalle.textContent = subtitulo;
    datos.append(titulo, detalle);
    item.appendChild(datos);

    const ver = document.createElement('span');
    ver.className = 'buscador-ver';
    ver.textContent = accion || 'Ver perfil';
    item.appendChild(ver);
    return item;
  }

  function pintar(players) {
    status.hidden = true;
    const fragment = document.createDocumentFragment();
    players.slice(0, MAX).forEach(function (player) {
      const name = String(player && player.name || '').trim();
      if (name) fragment.appendChild(crearItem(name, 'Jugador de Minecraft'));
    });
    results.replaceChildren(fragment);
    mostrarPopup();
  }

  function perfilDirecto(nombre) {
    status.textContent = t('direct');
    status.hidden = false;
    results.replaceChildren(crearItem(nombre, t('directLabel'), '↗'));
    mostrarPopup();
  }

  function abrirPerfil(nombre) {
    if (nombre) location.href = '/perfil?name=' + encodeURIComponent(nombre);
  }

  function alPulsarItem(event) {
    const item = event.target.closest('.buscador-item');
    if (item) abrirPerfil(item.dataset.player);
  }

  function atajos(event) {
    const target = event.target;
    const escribiendo = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (mount()) input.focus();
    } else if (!escribiendo && event.key === '/') {
      event.preventDefault();
      if (mount()) input.focus();
    }
  }

  function iniciar() {
    document.addEventListener('keydown', atajos);
    let attempts = 0;
    const retry = setInterval(function () {
      if (mount() || ++attempts > 20) clearInterval(retry);
    }, 150);
    mount();
  }

  function abrir() { if (mount()) input.focus(); }
  function cerrar() { ocultarResultados(); if (input) input.blur(); }
  window.OdisseySearch = { abrir: abrir, cerrar: cerrar };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
