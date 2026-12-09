// Cuenta MC simple (sin correo/contraseña) - Odissey
(function () {
  'use strict';
  var KEY = 'odissey_mc_name';
  function getName() { try { return (localStorage.getItem(KEY) || '').trim(); } catch (e) { return ''; } }
  function setName(v) {
    try { v = (v || '').trim().slice(0, 16); if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {}
    render();
    try { document.dispatchEvent(new CustomEvent('odissey:mcname', { detail: { name: getName() } })); } catch (e) {}
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function avatar(name) { return 'https://mc-heads.net/avatar/' + encodeURIComponent(name) + '/64'; }
  function profileUrl(name) { return '/perfil?name=' + encodeURIComponent(name); }
  function closeMenu() {
    var m = document.getElementById('odAccountMenu');
    if (m) m.classList.remove('is-open');
    var b = document.getElementById('enterNavBtn');
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  function closeNameDialog() {
    var dialog=document.getElementById('odNameDialog');
    if(dialog) dialog.hidden=true;
    document.body.classList.remove('od-name-dialog-open');
  }
  function ensureNameDialog() {
    var dialog=document.getElementById('odNameDialog');
    if(dialog) return dialog;
    dialog=document.createElement('div');
    dialog.id='odNameDialog'; dialog.className='od-name-dialog'; dialog.hidden=true;
    dialog.innerHTML='<section class="od-name-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="odNameDialogTitle" aria-describedby="odNameDialogDescription">'+
      '<h2 id="odNameDialogTitle">¿Cuál es tu nombre de jugador?</h2>'+
      '<p id="odNameDialogDescription">Establece tu nombre para ver tus estadísticas y personalizar tu experiencia.</p>'+
      '<form id="odNameDialogForm" novalidate><label class="od-name-dialog__sr" for="odNameDialogInput">Nombre de Minecraft</label>'+
      '<input id="odNameDialogInput" type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Tu nombre en el servidor">'+
      '<p id="odNameDialogError" class="od-name-dialog__error" aria-live="polite"></p>'+
      '<div class="od-name-dialog__actions"><button type="button" class="od-name-dialog__later" id="odNameDialogLater">Más tarde</button>'+
      '<button type="submit" class="od-name-dialog__save">Guardar</button></div></form></section>';
    document.body.appendChild(dialog);
    dialog.addEventListener('click',function(e){if(e.target===dialog) closeNameDialog();});
    dialog.querySelector('#odNameDialogLater').addEventListener('click',closeNameDialog);
    dialog.querySelector('#odNameDialogForm').addEventListener('submit',function(e){
      e.preventDefault(); var input=dialog.querySelector('#odNameDialogInput'); var error=dialog.querySelector('#odNameDialogError'); var value=(input.value||'').trim();
      if(!/^[A-Za-z0-9_]{3,16}$/.test(value)){error.textContent='Usa de 3 a 16 caracteres: letras, números o _.';input.focus();return;}
      error.textContent='';setName(value);closeNameDialog();window.location.href=profileUrl(value);
    });
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!dialog.hidden)closeNameDialog();});
    return dialog;
  }
  function openNameDialog(value){
    closeMenu(); var dialog=ensureNameDialog(); var input=dialog.querySelector('#odNameDialogInput');
    input.value=value||'';dialog.querySelector('#odNameDialogError').textContent='';dialog.hidden=false;
    document.body.classList.add('od-name-dialog-open');setTimeout(function(){input.focus();input.select();},30);
  }
  function ensureMenu() {
    var menu = document.getElementById('odAccountMenu');
    if (menu) return menu;
    var btn = document.getElementById('enterNavBtn');
    if (!btn) return null;
    var host = btn.closest('.nav-actions') || btn.parentElement;
    if (!host) return null;
    host.style.position = host.style.position || 'relative';
    menu = document.createElement('div');
    menu.id = 'odAccountMenu';
    menu.className = 'od-account-menu';
    menu.setAttribute('role', 'menu');
    host.appendChild(menu);
    document.addEventListener('click', function (e) {
      var m = document.getElementById('odAccountMenu');
      var b = document.getElementById('enterNavBtn');
      if (!m || !m.classList.contains('is-open')) return;
      if (m.contains(e.target) || (b && b.contains(e.target))) return;
      closeMenu();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    return menu;
  }
  function renderMenu() {
    var menu = ensureMenu();
    if (!menu) return;
    var name = getName();
    if (!name) {
      menu.innerHTML = '<div class="od-account-menu__head"><div class="od-account-menu__title">Tu perfil de Minecraft</div><div class="od-account-menu__sub">Añade tu nombre para ver tus estadísticas.</div></div><button type="button" class="od-account-menu__item" id="odAccountAddName">Añadir nombre</button>';
      menu.querySelector('#odAccountAddName').addEventListener('click',function(){openNameDialog('');});
    } else {
      menu.innerHTML =
        '<div class="od-account-menu__head od-account-menu__head--user">' +
          '<img class="od-account-menu__avatar" src="' + esc(avatar(name)) + '" alt="" width="32" height="32" onerror="this.style.display=\'none\'">' +
          '<div><div class="od-account-menu__title">' + esc(name) + '</div><div class="od-account-menu__sub">Cuenta de Minecraft</div></div>' +
        '</div>' +
        '<div class="od-account-menu__actions">' +
          '<a class="od-account-menu__item" role="menuitem" href="' + esc(profileUrl(name)) + '">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="7" r="4"/></svg>' +
            '<span>Ver mi perfil</span></a>' +
          '<button type="button" class="od-account-menu__item" role="menuitem" id="odAccountChange">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
            '<span>Cambiar nombre</span></button>' +
          '<button type="button" class="od-account-menu__item is-danger" role="menuitem" id="odAccountForget">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>' +
            '<span>Olvidar nombre</span></button>' +
        '</div>';
      menu.querySelector('#odAccountChange').addEventListener('click', function () { openNameDialog(getName()); });
      menu.querySelector('#odAccountForget').addEventListener('click', function () { setName(''); closeMenu(); });
    }
  }
  function openMenu() { if(!getName()){openNameDialog('');return;} var menu = ensureMenu(); if (!menu) return; renderMenu(); menu.classList.add('is-open'); var b = document.getElementById('enterNavBtn'); if (b) b.setAttribute('aria-expanded', 'true'); }
  function toggleMenu(e) { if (e) e.preventDefault(); var menu = document.getElementById('odAccountMenu'); if (menu && menu.classList.contains('is-open')) { closeMenu(); return; } openMenu(); }
  function render() {
    var btn = document.getElementById('enterNavBtn'); if (!btn) return;
    var name = getName();
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); btn.onclick = toggleMenu;
    btn.classList.add('od-account-btn'); btn.classList.toggle('is-logged', !!name);
    var avatarEl = document.getElementById('enterNavAvatar');
    var textEl = document.getElementById('enterNavText');
    var badge = document.getElementById('ticketNotifBadge');
    var old = btn.querySelector('.od-account-btn__icon'); if (old) old.remove();
    if (name) {
      if (avatarEl) { avatarEl.src = avatar(name); avatarEl.alt = ''; avatarEl.classList.remove('hidden'); avatarEl.style.width='24px'; avatarEl.style.height='24px'; avatarEl.style.minWidth='24px'; avatarEl.style.borderRadius='4px'; avatarEl.style.objectFit='cover'; avatarEl.style.imageRendering='pixelated'; }
      if (textEl) { textEl.textContent = name; textEl.classList.remove('hidden'); }
      btn.setAttribute('aria-label', 'Cuenta de ' + name); btn.title = name;
    } else {
      if (avatarEl) { avatarEl.classList.add('hidden'); avatarEl.removeAttribute('src'); }
      if (textEl) { textEl.textContent = ''; textEl.classList.add('hidden'); }
      var icon = document.createElement('span'); icon.className = 'od-account-btn__icon'; icon.setAttribute('aria-hidden','true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:20px;height:20px;display:block;"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>';
      btn.insertBefore(icon, btn.firstChild);
      btn.setAttribute('aria-label', 'Entrar'); btn.title = 'Entrar';
    }
    if (badge) badge.classList.add('hidden');
  }
  function lock(name, fn){ try { Object.defineProperty(window, name, { configurable:true, get:function(){ return fn; }, set:function(){} }); } catch(e){ window[name]=fn; } }
  lock('openLoginModal', function(){ openMenu(); });
  lock('closeLoginModal', function(){ closeMenu(); });
  lock('openAccountOrLoginModal', function(){ openMenu(); });
  window.OdisseyAccount = { getName: getName, setName: setName, open: openMenu, close: closeMenu, render: render };
  function boot(){
    render();
    // re-apply because other scripts (auth/index inline) may overwrite button
    var tries=0; var t=setInterval(function(){ tries++; render(); if(tries>20) clearInterval(t); }, 300);
    var btn=document.getElementById('enterNavBtn');
    if(btn && window.MutationObserver){
      new MutationObserver(function(){ /* if something else changed our button, restore */
        var name=getName();
        var hasIcon = !!btn.querySelector('.od-account-btn__icon');
        if(!name && !hasIcon) render();
        if(name && btn.getAttribute('aria-haspopup')!=='menu') render();
      }).observe(btn, {childList:true, attributes:true, subtree:true});
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  document.addEventListener('DOMContentLoaded', function(){ setTimeout(render,0); setTimeout(render,250); setTimeout(render,1000); });
})();
