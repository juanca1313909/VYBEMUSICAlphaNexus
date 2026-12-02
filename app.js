(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const audio = $('audio');
  const STORE = {
    liked: 'vybe_nexus_liked_v2', recent: 'vybe_nexus_recent_v2', logs: 'vybe_nexus_listen_logs_v2',
    playlists: 'vybe_nexus_playlists_v2', settings: 'vybe_nexus_settings_v2', records: 'vybe_nexus_records_v2', lyrics: 'vybe_nexus_lyrics_v3', playback: 'vybe_playback_state_v41', sleep: 'vybe_sleep_expiry_v41'
  };
  const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
  const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  function openMediaDB() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB no disponible'));
    if (!mediaDbPromise) mediaDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(MEDIA_DB, 1);
      request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', {keyPath:'key'}); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento local'));
    });
    return mediaDbPromise;
  }
  async function saveMedia(key, payload) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('media', 'readwrite');
      tx.objectStore('media').put({key, ...payload});
      tx.oncomplete = () => resolve(true); tx.onerror = () => reject(tx.error);
    });
  }
  async function deleteSavedMedia(key) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('media', 'readwrite');
      tx.objectStore('media').delete(key);
      tx.oncomplete = () => resolve(true); tx.onerror = () => reject(tx.error);
    });
  }
  async function getSavedMedia() {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const request = db.transaction('media', 'readonly').objectStore('media').getAll();
      request.onsuccess = () => resolve(request.result || []); request.onerror = () => reject(request.error);
    });
  }
  async function restoreLocalMedia() {
    try {
      const records = await getSavedMedia();
      const audios = records.filter(r => r.kind === 'audio');
      for (const r of audios) {
        const url = URL.createObjectURL(r.blob); state.localUrls.push(url);
        state.tracks.push({id:r.trackId,title:r.title,artist:r.artist||'Archivo de este dispositivo',audio_url:url,cover_url:placeholder,local:true,added_at:r.addedAt});
      }
      for (const r of records.filter(x => x.kind === 'cover' || x.kind === 'canvas')) {
        const track = state.tracks.find(t => String(t.id) === String(r.trackId));
        if (!track) continue;
        const url = URL.createObjectURL(r.blob); state.localUrls.push(url);
        if (r.kind === 'cover') { track.cover_url = url; track._coverApplied = true; } else { track.canvas_url = url; track._canvasApplied = true; }
      }
      state.mediaRecords = records;
    } catch (err) { console.info('VYBE local media:', err.message); }
  }
  function applySavedTrackExtras() {
    for (const r of state.mediaRecords.filter(x => x.kind === 'cover' || x.kind === 'canvas')) {
      const track = state.tracks.find(t => String(t.id) === String(r.trackId));
      if (!track || track[`_${r.kind}Applied`]) continue;
      const url = URL.createObjectURL(r.blob); state.localUrls.push(url);
      if (r.kind === 'cover') track.cover_url = url; else track.canvas_url = url;
      track[`_${r.kind}Applied`] = true;
    }
  }
  const placeholder = './cover-placeholder.svg';
  const MEDIA_DB = 'vybe_nexus_media_v3';
  let mediaDbPromise = null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const state = {
    tracks: [], queue: [], index: -1, liked: new Set(read(STORE.liked, read('vybe_liked', []))), recent: read(STORE.recent, read('vybe_recent', [])),
    logs: read(STORE.logs, []), playlists: read(STORE.playlists, []), records: read(STORE.records, {snake:0,memory:0,quiz:0,rhythm:0,reflex:0}),
    settings: Object.assign({animations:true,reduceMotion:false,visualizer:true,autoplay:true,quality:'auto',volume:100,shareActivity:false,theme:'purple'}, read(STORE.settings,{})),
    lib: 'all', filter: 'all', shuffle: false, repeat: false, client: null, user: null, profile: null,
    friends: [], currentChat: null, localUrls: [], currentView: 'home', previousView: 'home', listenTimer: null,
    audioContext: null, analyser: null, filters: [], sourceNode: null, vizFrame: null, installPrompt: null, eqGains: Array(10).fill(0), eqPreset: 'flat',
    searchResultUser: null, lyricsOverrides: read(STORE.lyrics, {}),
    publicPlaylists: [], publicPlaylistsLoaded: false, isAdmin: false, isArtist:false, artistAccount:null, isPremium:false, premiumStatusLoaded:false, premiumSubscription:null, badgeVisibility:{}, premiumBadgeVisibility:{}, userRanks:{}, activeProfileId:null, activeProfileData:null, authBootstrappedId:null, authPendingEmail:'', authResendTimer:null, authRecoveryFlow:false, localMediaLoaded:false, upcomingReleases:[], upcomingReleaseTimer:null, homeReleaseCountdownTimer:null, studio: {tracks:[], playlists:[], releases:[], reports:[], admins:[], users:[], phase8Flags:[], phase8Announcements:[], phase8Appeals:[], phase8BlockedWords:[], audit:[], topTracks:[], assets:[], artistAccounts:[], artistRequests:[], supportTickets:[], experiments:[], trashRows:[], systemEvents:[], feedPosts:[], feedComments:[], selectedSongs:new Set(), filter:'all', search:'', role:'', nextOffset:0, totalSongs:0, hasMore:false, releaseTimer:null}, sleepTimer: null, sleepTimerEndsAt: null,
    dj: {mix: [], mood: 'discover', active: false, starting: false, autoNext: true, fade: true, fadeSeconds: 4, transitionStarted: false, fadeInNext: false, timer: null},
    mediaRecords: [], gameCleanup: null, stayInCurrentView: false
  };

  try { state.authPendingEmail = sessionStorage.getItem('vybe_auth_pending_email') || ''; } catch (_) {}
  function persistPendingEmail(email) {
    state.authPendingEmail = String(email || '').trim();
    try { if (state.authPendingEmail) sessionStorage.setItem('vybe_auth_pending_email', state.authPendingEmail); else sessionStorage.removeItem('vybe_auth_pending_email'); } catch (_) {}
  }
  function clearPendingEmail() { persistPendingEmail(''); }
  function toast(message) {
    const node = $('toast'); if (!node) return;
    node.textContent = message; node.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('show'), 2600);
  }
  function fmtTime(seconds) { seconds = Math.max(0, Math.floor(seconds || 0)); return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`; }
  function todayKey(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
  function weekStart(date = new Date()) { const d = new Date(date.getFullYear(), date.getMonth(), date.getDate()); d.setDate(d.getDate() - ((d.getDay()+6)%7)); return d; }
  function weekKey(date = new Date()) { return todayKey(weekStart(date)); }
  function weekLabel(startKey) { const d = new Date(`${startKey}T12:00:00`); const end = new Date(d); end.setDate(end.getDate()+6); return `${d.toLocaleDateString('es-CO',{day:'numeric',month:'short'})} – ${end.toLocaleDateString('es-CO',{day:'numeric',month:'short'})}`; }
  state.dj.autoNext = state.settings.autoplay !== false;
  function currentTrack() { return state.queue[state.index] || null; }
  function closeVYBEDrawer(){
    const backdrop=$('drawerBackdrop'),button=$('drawerOpenBtn'),panel=$('vybeDrawer');
    if(!backdrop)return;backdrop.classList.remove('is-open');backdrop.hidden=true;panel?.setAttribute('aria-hidden','true');button?.setAttribute('aria-expanded','false');document.body.classList.remove('drawer-open');
  }
  function openVYBEDrawer(){
    const backdrop=$('drawerBackdrop'),button=$('drawerOpenBtn'),panel=$('vybeDrawer');
    if(!backdrop)return;renderDrawerProfile();backdrop.hidden=false;requestAnimationFrame(()=>backdrop.classList.add('is-open'));panel?.setAttribute('aria-hidden','false');button?.setAttribute('aria-expanded','true');document.body.classList.add('drawer-open');$('drawerCloseBtn')?.focus();
  }
  function renderDrawerProfile(){
    const p=state.profile||{},u=state.user;const name=p.display_name||p.username||(u?.email?u.email.split('@')[0]:'Mi perfil');
    const userTag=p.username?'@'+p.username:(u?'Cuenta VYBE':'Entra a tu cuenta');
    const title=$('drawerDisplayName'),hint=$('drawerProfileHint'),avatar=$('drawerAvatar'),mini=$('drawerAccountMini'),miniName=$('drawerAccountName'),sub=$('drawerAccountSubtitle'),role=$('drawerRoleLabel');
    if(title)title.textContent=name;if(hint)hint.textContent=userTag;if(miniName)miniName.textContent=p.username?'@'+p.username:'Tu espacio VYBE';if(sub)sub.textContent=u?'Tu música, amigos y descubrimientos':'Inicia sesión para sincronizar tu universo';
    const letter=String(name||'V').trim().slice(0,1).toUpperCase()||'V',src=safeProfileImage(p.avatar_url||'');
    if(avatar)avatar.innerHTML=src?`<img src="${esc(src)}" alt="Foto de perfil">`:esc(letter);if(mini)mini.textContent=letter;
    if(role){const labels={owner:'CREADOR',admin:'ADMIN',catalog_editor:'EDITOR',moderator:'MODERADOR',analyst:'ANALISTA'};role.textContent=labels[state.studio.role]||'';role.hidden=!state.isAdmin;}
    const card=$('drawerProfileCard');if(card)card.classList.toggle('premium-profile-glow',!!state.isPremium);const premiumLabel=$('drawerPremiumState');if(premiumLabel)premiumLabel.hidden=!state.isPremium;
    const studio=$('drawerStudioEntry');if(studio)studio.hidden=!state.isAdmin;const artistEntry=$('drawerArtistEntry');if(artistEntry)artistEntry.hidden=!state.isArtist||(state.featureFlags?.artist_center===false);
    const signout=$('drawerSignOutBtn');if(signout)signout.hidden=!u;
    renderDrawerFriends();
  }
  function renderDrawerFriends(){
    const friends=Array.isArray(state.friends)?state.friends:[];const host=$('drawerFriends'),messages=$('drawerMessages');if(!host||!messages)return;
    host.innerHTML=friends.length?friends.slice(0,6).map(p=>`<button class="drawer-friend" type="button" data-drawer-profile="${esc(p.id)}" title="Ver perfil de ${esc(p.display_name||p.username||'Amigo')}"><span>${esc((p.display_name||p.username||'V').slice(0,1).toUpperCase())}</span><small>${esc(p.display_name||p.username||'Amigo')}</small></button>`).join('')+'<button class="drawer-friend-add" type="button" data-drawer-action="add-friend"><span>＋</span><small>Agregar</small></button>':'<button class="drawer-friend-add" type="button" data-drawer-action="add-friend"><span>＋</span><small>Agregar amigos</small></button>';
    messages.innerHTML=friends.length?friends.slice(0,3).map(p=>`<button class="drawer-message-row" type="button" data-drawer-chat="${esc(p.id)}"><span class="drawer-message-avatar">${esc((p.display_name||p.username||'V').slice(0,1).toUpperCase())}</span><span><b>${esc(p.display_name||p.username||'Amigo')}</b><small>Abrir conversación</small></span><i>›</i></button>`).join(''):'<p>Aún no tienes amigos aquí. Encuentra personas para empezar a conversar.</p>';
  }
  async function openDrawerNotices(){
    closeVYBEDrawer();if(!state.client||!state.user){setModal('<span class="eyebrow">VYBE UPDATES</span><h2>Tus avisos</h2><p class="modal-help">Inicia sesión para consultar los avisos de tu cuenta.</p>');return;}
    setModal('<span class="eyebrow">VYBE UPDATES</span><h2>Tus avisos</h2><p class="modal-help">Cargando novedades…</p>');
    try{const now=new Date().toISOString();const [ann,personal]=await Promise.all([state.client.from('vybe_announcements').select('id,title,body,starts_at,ends_at,created_at').eq('active',true).lte('starts_at',now).order('created_at',{ascending:false}).limit(20),state.client.from('vybe_system_notifications').select('id,title,body,created_at,read_at').order('created_at',{ascending:false}).limit(20)]);if(ann.error)throw ann.error;if(personal.error)throw personal.error;const rows=(ann.data||[]).filter(a=>!a.ends_at||new Date(a.ends_at)>=new Date());const notices=[...rows.map(a=>({...a,kind:'VYBE UPDATE'})),...(personal.data||[]).map(a=>({...a,kind:a.read_at?'NOTIFICACIÓN':'NUEVA NOTIFICACIÓN'}))].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));$('modalContent').innerHTML=`<span class="eyebrow">VYBE UPDATES</span><h2>Tus avisos</h2>${notices.length?notices.map(a=>`<article class="drawer-notice"><small>${esc(a.kind)}</small><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${a.created_at?new Date(a.created_at).toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'}):'VYBE MUSIC'}</small></article>`).join(''):'<p class="modal-help">No tienes avisos nuevos por ahora.</p>'}`;}catch(err){$('modalContent').innerHTML=`<span class="eyebrow">VYBE UPDATES</span><h2>Tus avisos</h2><p class="modal-help">No se pudieron cargar los avisos: ${esc(err.message||'Error de conexión')}</p>`;}
  }
  function handleDrawerAction(action){
    closeVYBEDrawer();if(action==='profile'){state.activeProfileId=state.user?.id||null;showView('profile');return;}
    if(action==='social'){showView('social');return;}
    if(action==='premium'){showView('premium');return;}
    if(action==='stats'){showView('stats');return;}if(action==='recent'){state.lib='recent';showView('library');return;}
    if(action==='privacy'||action==='settings'){showView('settings');return;}if(action==='notices'){openDrawerNotices();return;}
    if(action==='activity'){showView('social');setTimeout(()=>$('notesFeed')?.scrollIntoView({behavior:'smooth',block:'start'}),120);return;}
    if(action==='messages'){showView('social');setTimeout(()=>$('vybeMessagesSection')?.scrollIntoView({behavior:'smooth',block:'start'}),150);return;}
    if(action==='add-friend'){showView('social');setTimeout(()=>$('friendSearch')?.focus(),150);return;}
    if(action==='studio'){if(state.isAdmin)showView('studio');else toast('Tu cuenta no tiene autorización para VYBE Studio.');return;}
    if(action==='artist-center'){if(state.isArtist)showView('artistCenter');else toast('Tu cuenta no tiene acceso al Artist Center.');return;}
    if(action==='support'){openSupportModal();return;}
    if(action==='signout'){signOut();return;}
  }
  function showView(name) {
    if(name==='studio'&&!state.isAdmin){closeVYBEDrawer();toast('VYBE Studio es un espacio privado para cuentas autorizadas.');return;}
    if(name==='artistCenter'&&(!state.isArtist||state.featureFlags?.artist_center===false)){closeVYBEDrawer();toast('Artist Center solo está disponible para artistas autorizados y cuando está activado.');return;}
    if(state.featureFlags){if(name==='social'&&state.featureFlags.social===false){toast('VYBE Social está temporalmente pausado.');name='home';}if(name==='arcade'&&state.featureFlags.arcade===false){toast('VYBE Arcade está temporalmente pausado.');name='home';}if(name==='dj'&&state.featureFlags.ai_dj===false){toast('AI DJ está temporalmente pausado.');name='home';}if(state.featureFlags.maintenance===true&&state.studio.role!=='owner'&&!['home','profile','settings'].includes(name)){toast('VYBE está en mantenimiento.');name='home';}}
    if (name !== 'arcade' && state.gameCleanup) { state.gameCleanup(); state.gameCleanup = null; state.stayInCurrentView = false; }
    if (name === 'back') name = state.previousView || 'home';
    if (!$(`${name}View`)) name = 'home';
    if (name === 'player') state.previousView = state.currentView === 'player' ? state.previousView : state.currentView;
    else if (state.currentView !== 'player') state.previousView = state.currentView;
    state.currentView = name;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `${name}View`));
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    $('miniPlayer').classList.toggle('hidden', name === 'player' || !currentTrack());
    if (name === 'profile') renderVYBEProfile(state.activeProfileId || state.user?.id);
    if (name === 'library') renderLibrary();
    if (name === 'stats') renderStats();
    if (name === 'social') refreshSocialUI();
    if (name === 'dj') renderDJ();
    if (name === 'studio') { renderStudioAccess(); if (state.isAdmin) loadStudioDashboard(); }
    if (name === 'artistCenter') loadArtistCenter();
    if (name === 'premium') { loadPremiumStatus().then(renderPremiumView); }
    window.scrollTo({top:0, behavior: state.settings.reduceMotion ? 'auto' : 'smooth'});
  }
  function trackById(id) { return state.tracks.find(t => String(t.id) === String(id)); }
  function trackCard(t) {
    const cover = esc(t.cover_url || placeholder);
    return `<button class="track-card" data-play="${esc(t.id)}"><span class="cover-wrap"><img src="${cover}" alt="" loading="lazy"><i>▶</i></span><b>${esc(t.title)}</b><small>${esc(t.artist || 'Artista desconocido')}</small></button>`;
  }
  function trackRow(t) {
    return `<div class="track-row"><img src="${esc(t.cover_url || placeholder)}" alt=""><div class="track-info"><b>${esc(t.title)}</b><small>${esc(t.artist || 'Artista desconocido')}${t.local ? ' · Archivo local' : ''}</small></div><button class="row-action" data-play="${esc(t.id)}" title="Reproducir">▶</button><button class="row-action" data-like="${esc(t.id)}" title="Favorito">${state.liked.has(String(t.id))?'♥':'♡'}</button><button class="row-action" data-add-playlist="${esc(t.id)}" title="Añadir a playlist">＋</button></div>`;
  }
  function recommendedTracks(limit=12) {
    if(!state.tracks.length)return [];
    const artistScore=new Map(),genreScore=new Map(),songScore=new Map();
    for(const log of state.logs){const seconds=Number(log.seconds)||0;if(log.artist)artistScore.set(log.artist,(artistScore.get(log.artist)||0)+seconds);if(log.songId)songScore.set(String(log.songId),(songScore.get(String(log.songId))||0)+seconds);}
    for(const t of state.tracks){const g=String(t.genre||'').toLowerCase();if(g)genreScore.set(g,(genreScore.get(g)||0)+(artistScore.get(t.artist)||0));}
    return [...state.tracks].sort((a,b)=>{
      const score=t=>((artistScore.get(t.artist)||0)*1.3)+(songScore.get(String(t.id))||0)*.25+(state.liked.has(String(t.id))?450:0)+(t.is_featured?120:0)+(genreScore.get(String(t.genre||'').toLowerCase())||0)*.08;
      return score(b)-score(a);
    }).slice(0,limit);
  }
  function renderHome() {
    const tracks = [...state.tracks].sort((a,b)=>Number(!!b.is_featured)-Number(!!a.is_featured)).slice(0,30);
    $('topTracks').innerHTML = tracks.length ? tracks.map(trackCard).join('') : '<p class="empty">Tu catálogo está conectado. Cuando agregues canciones a Supabase, aparecerán aquí.</p>';
    const recents = state.recent.map(id => trackById(id)).filter(Boolean).slice(0,12);
    $('recentTracks').innerHTML = recents.length ? recents.map(trackCard).join('') : '<p class="empty">Las canciones que reproduzcas aparecerán aquí.</p>';
    const picks=recommendedTracks(12); $('forYouTracks').innerHTML=picks.length?picks.map(trackCard).join(''):'<p class="empty">Cuando haya canciones en el catálogo, aparecerán recomendaciones aquí.</p>';
    renderWeeklyHome();
  }
  function renderSearch(query = '') {
    const q = query.toLocaleLowerCase('es');
    let tracks = state.tracks.filter(t => `${t.title} ${t.artist || ''} ${t.album || ''}`.toLocaleLowerCase('es').includes(q));
    if (state.filter === 'local') tracks = tracks.filter(t => t.local);
    if (state.filter === 'liked') tracks = tracks.filter(t => state.liked.has(String(t.id)));
    $('searchCaption').textContent = `${tracks.length} RESULTADO${tracks.length===1?'':'S'} · CATÁLOGO VYBE`;
    $('searchResults').innerHTML = tracks.length ? tracks.map(trackRow).join('') : '<p class="empty">No encontramos canciones. Prueba otra búsqueda o importa música local.</p>';
  }
  function renderLibrary() {
    let tracks = state.tracks;
    if (state.lib === 'liked') tracks = tracks.filter(t => state.liked.has(String(t.id)));
    if (state.lib === 'local') tracks = tracks.filter(t => t.local);
    if (state.lib === 'recent') tracks = state.recent.map(id => trackById(id)).filter(Boolean);
    if (state.lib === 'playlists') tracks = [];
    $('libraryTracks').innerHTML = state.lib === 'playlists' ? '' : (tracks.length ? tracks.map(trackRow).join('') : '<p class="empty">Todavía no hay canciones en esta sección.</p>');
    $('playlistList').innerHTML = state.playlists.length ? state.playlists.map((p,i) => `<div class="playlist-row"><div class="playlist-art">♫</div><div><b>${esc(p.name)}</b><small>${p.tracks.length} canciones · ${p.savedPublic?'Pública guardada':p.collaborator?'Colaborador':p.remote?'En la nube':'En este dispositivo'}</small></div><button class="row-action" data-open-playlist="${i}">Abrir</button>${p.remote&&!p.collaborator?`<button class="row-action" data-invite-collab="${i}" title="Invitar colaborador">♧</button>`:''}<button class="row-action" data-share-playlist="${i}">↗</button></div>`).join('') : (state.lib === 'playlists' ? '<p class="empty">Crea tu primera playlist con el botón «Nueva playlist».</p>' : '');
    if (state.lib !== 'playlists' && state.playlists.length) $('playlistList').innerHTML = `<div class="subheading">TUS PLAYLISTS</div>${$('playlistList').innerHTML}`;
    renderPublicPlaylists();
  }
  function renderPublicPlaylists(){
    const host=$('publicPlaylistList');if(!host)return;
    if(!state.client){host.innerHTML='<p class="empty">Conecta Supabase para descubrir las playlists públicas.</p>';return;}
    if(!state.publicPlaylists.length){host.innerHTML=state.publicPlaylistsLoaded?'<p class="empty">Todavía no hay playlists públicas disponibles.</p>':'<p class="empty">Cargando playlists públicas…</p>';return;}
    host.innerHTML=state.publicPlaylists.map(p=>{
      const first=p.tracks?.[0],cover=first?.cover_url||placeholder;
      const owned=state.user&&p.user_id===state.user.id;
      const saved=state.playlists.some(x=>x.savedPublic&&String(x.sourceId)===String(p.id));
      return `<article class="public-playlist-card"><div class="public-playlist-art" style="background-image:linear-gradient(180deg,#08060a12,#08060ad9),url('${esc(cover)}')"><span>${p.is_featured?'✦ DESTACADA':'VYBE PLAYLIST'}</span></div><div class="public-playlist-copy"><b>${esc(p.name||'Playlist sin nombre')}</b><small>${(p.tracks||[]).length} canciones · ${owned?'Tu playlist':'Pública'}</small><p>${esc(p.description||'Descubre esta selección musical.')}</p><div class="public-playlist-actions"><button class="primary-btn" data-open-public-playlist="${esc(p.id)}">▶ Abrir</button><button class="secondary-btn" data-save-public-playlist="${esc(p.id)}" ${saved?'disabled':''}>${saved?'✓ Guardada':'＋ Guardar'}</button></div></div></article>`;
    }).join('');
  }
  function renderQueue() { const list = state.queue; $('queueList').innerHTML = list.length ? list.map((t,i)=>`<div class="track-row ${i===state.index?'queue-active':''}"><img src="${esc(t.cover_url||placeholder)}" alt=""><div class="track-info"><b>${esc(t.title)}</b><small>${esc(t.artist||'')}</small></div><button class="row-action" data-queue-play="${i}">▶</button></div>`).join('') : '<p class="empty">La cola está vacía.</p>'; }

  function appendListenSeconds(seconds) {
    const t = currentTrack(); if (!t || !Number.isFinite(seconds) || seconds <= 0) return;
    const playedAt=new Date().toISOString();
    const entry = {date:todayKey(), week:weekKey(), seconds, songId:String(t.id), title:t.title, artist:t.artist||'Artista desconocido', playedAt};
    state.logs.push(entry);
    // Keep a useful local history without unbounded growth.
    if (state.logs.length > 12000) state.logs = state.logs.slice(-12000);
    write(STORE.logs, state.logs);
    renderWeeklyHome(); renderStreak();
    if (state.currentView === 'stats') renderStats();
    if (state.user && state.client && !t.local && /^[0-9a-f-]{36}$/i.test(String(t.id))) {
      state.client.from('listening_sessions').insert({user_id:state.user.id,song_id:t.id,song_title:t.title,artist:t.artist||'',listened_seconds:seconds,played_at:playedAt}).then(({error})=>{if(error) console.info('VYBE stats sync:',error.message);});
    }
  }
  function currentWeekLogs() { const key = weekKey(); return state.logs.filter(x => x.week === key); }
  function weekMetrics(logs) {
    const seconds = logs.reduce((n,x)=>n+(Number(x.seconds)||0),0);
    const songCounts = new Map(), artistCounts = new Map(), days = new Set();
    for (const x of logs) { songCounts.set(x.title,(songCounts.get(x.title)||0)+(Number(x.seconds)||0)); artistCounts.set(x.artist,(artistCounts.get(x.artist)||0)+(Number(x.seconds)||0)); days.add(x.date); }
    const top = map => [...map.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0] || '—';
    return {seconds, minutes:Math.floor(seconds/60), songs:new Set(logs.map(x=>x.songId)).size, topSong:top(songCounts), topArtist:top(artistCounts), days:days.size};
  }
  function makeBars(target, logs) {
    const nodes = target; if (!nodes) return;
    const base = weekStart(); const vals = Array(7).fill(0);
    logs.forEach(x=>{const date=new Date(`${x.date}T12:00:00`);const idx=Math.round((date-base)/86400000);if(idx>=0&&idx<7)vals[idx]+=Number(x.seconds)||0;});
    const max = Math.max(1,...vals);
    nodes.innerHTML = vals.map((v,i)=>`<span class="bar-slot"><i style="height:${Math.max(5,Math.round(v/max*100))}%" title="${Math.round(v/60)} min"></i></span>`).join('');
  }
  function streakMetrics() {
    const active = new Set(state.logs.map(x => x.date).filter(Boolean));
    const today = new Date();
    const key = d => todayKey(d);
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate()-1);
    let cursor = active.has(key(today)) ? today : (active.has(key(yesterday)) ? yesterday : null);
    let count = 0;
    if (cursor) { while (active.has(key(cursor)) && count < 3650) { count++; cursor = new Date(cursor); cursor.setDate(cursor.getDate()-1); } }
    const days = [];
    for (let i=6;i>=0;i--) { const d=new Date(today); d.setDate(d.getDate()-i); days.push({key:key(d),label:['D','L','M','M','J','V','S'][d.getDay()],on:active.has(key(d))}); }
    return {count,days,activeToday:active.has(key(today))};
  }
  function renderStreak() {
    const el=$('streakDays'); if(!el)return;
    const m=streakMetrics(); $('streakCount').textContent=String(m.count);
    $('streakMessage').textContent=m.activeToday?'¡Racha activa! Vuelve mañana para mantenerla.':m.count?'No dejes apagar tu racha: escucha algo hoy.':'Tu primera reproducción de 15 segundos inicia la racha.';
    el.innerHTML=m.days.map(d=>`<span class="streak-day ${d.on?'done':''}" title="${d.key}"><i>${d.on?'✓':'·'}</i><small>${d.label}</small></span>`).join('');
  }

  function renderWeeklyHome() {
    const logs=currentWeekLogs(), m=weekMetrics(logs);
    $('homeWeeklyMinutes').textContent=m.minutes.toLocaleString('es-CO');
    $('homeWeekRange').textContent=`Semana del ${weekLabel(weekKey())}`;
    makeBars($('homeWeekBars'),logs);
  }
  function summarizeLogs(logs){
    const seconds=logs.reduce((n,x)=>n+(Number(x.seconds)||0),0),songs=new Set(logs.map(x=>String(x.songId||x.title))).size,days=new Set(logs.map(x=>x.date).filter(Boolean)).size;
    const artists=new Map(),titles=new Map();for(const x of logs){const a=x.artist||'Artista desconocido',t=x.title||'Canción';artists.set(a,(artists.get(a)||0)+(Number(x.seconds)||0));titles.set(t,(titles.get(t)||0)+(Number(x.seconds)||0));}
    const top=m=>[...m.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||'—';
    return {minutes:Math.floor(seconds/60),songs,days,topArtist:top(artists),topSong:top(titles)};
  }
  async function loadUpcomingReleases() {
    if(!state.client||!state.user)return;
    const {data,error}=await state.client.from('vybe_releases').select('id,release_type,title,artist,cover_url,scheduled_at,time_zone,status').eq('status','scheduled').gt('scheduled_at',new Date().toISOString()).order('scheduled_at',{ascending:true}).limit(4);
    if(error){console.info('VYBE upcoming releases:',error.message);return;}
    state.upcomingReleases=await hydrateTrackRows((data||[]).map(r=>({...r,audio_url:null,canvas_url:null})));
    renderUpcomingReleases();
  }
  function renderUpcomingReleases(){
    const section=$('upcomingReleaseShelf'),host=$('upcomingReleaseList');if(!section||!host)return;
    const rows=(state.upcomingReleases||[]).filter(r=>r.status==='scheduled'&&new Date(r.scheduled_at)>Date.now());
    section.hidden=!rows.length;
    host.innerHTML=rows.map(r=>{
      const target=new Date(r.scheduled_at).getTime(),parts=countdownParts(target),labels=['DÍAS','HRS','MIN','SEG'];
      return `<article class="home-release-card"><img src="${esc(r.cover_url||placeholder)}" alt="" loading="lazy"><div class="home-release-copy"><span class="eyebrow">PRÓXIMO ESTRENO · ${r.release_type==='album'?'ÁLBUM':'SENCILLO'}</span><b>${esc(r.title)}</b><small>${esc(r.artist)} · ${new Date(r.scheduled_at).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})}</small><div class="home-release-clock" data-home-release-countdown="${target}">${parts.map((n,i)=>`<span><b>${String(n).padStart(2,'0')}</b><small>${labels[i]}</small></span>`).join('')}</div></div></article>`;
    }).join('');
  }
  function tickHomeReleaseCountdowns(){
    document.querySelectorAll('[data-home-release-countdown]').forEach(el=>{
      const target=Number(el.dataset.homeReleaseCountdown),parts=countdownParts(target),labels=['DÍAS','HRS','MIN','SEG'];
      el.innerHTML=parts.map((n,i)=>`<span><b>${String(n).padStart(2,'0')}</b><small>${labels[i]}</small></span>`).join('');
    });
  }
  async function checkDueHomeReleases(){
    if(!state.user||!state.client)return;
    const due=(state.upcomingReleases||[]).some(r=>r.status==='scheduled'&&new Date(r.scheduled_at).getTime()<=Date.now());
    if(due){await reloadActiveCatalog();await loadUpcomingReleases();toast('¡Nuevo lanzamiento disponible en VYBE!');}
    else tickHomeReleaseCountdowns();
  }
  function startHomeReleaseWatcher(){
    if(state.upcomingReleaseTimer)clearInterval(state.upcomingReleaseTimer);
    if(state.homeReleaseCountdownTimer)clearInterval(state.homeReleaseCountdownTimer);
    state.homeReleaseCountdownTimer=setInterval(tickHomeReleaseCountdowns,1000);
    state.upcomingReleaseTimer=setInterval(()=>{if(document.visibilityState==='visible')checkDueHomeReleases().catch(err=>console.info('VYBE release refresh:',err.message));},15000);
  }
  function renderStats() {
    const logs=currentWeekLogs(), m=weekMetrics(logs);
    $('statsMinutes').textContent=m.minutes.toLocaleString('es-CO'); $('statsWeekLabel').textContent=`Semana del ${weekLabel(weekKey())}`;
    $('statsSongs').textContent=m.songs; $('statsArtist').textContent=m.topArtist; $('statsTrack').textContent=m.topSong; $('statsDays').textContent=`${m.days}/7`;
    makeBars($('weekBars'),logs);
    const groups = new Map(); state.logs.forEach(x=>{if(!groups.has(x.week))groups.set(x.week,[]);groups.get(x.week).push(x);});
    const past=[...groups.entries()].filter(([key])=>key!==weekKey()).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,state.isPremium?52:8);
    $('weeklyArchive').innerHTML=past.length?past.map(([key,items])=>{const a=weekMetrics(items);return `<div class="archive-row"><div><b>${weekLabel(key)}</b><small>${a.topArtist} · ${a.days} días activos</small></div><strong>${a.minutes} min</strong></div>`;}).join(''):'<p class="empty">Cuando termine tu primera semana, aquí aparecerá tu historial. El contador se reinicia automáticamente cada lunes.</p>';
    const recent=state.recent.map(id=>trackById(id)).filter(Boolean).slice(0,8);
    $('statsRecent').innerHTML=recent.length?recent.map(trackRow).join(''):'<p class="empty">Aún no hay reproducciones recientes.</p>';
    const now=new Date(),monthKey=todayKey(now).slice(0,7),yearKey=String(now.getFullYear());
    const monthLogs=state.logs.filter(x=>(x.date||'').startsWith(monthKey)),yearLogs=state.logs.filter(x=>(x.date||'').startsWith(yearKey));
    const mm=summarizeLogs(monthLogs),ym=summarizeLogs(yearLogs);
    $('wrappedMonthMinutes').textContent=mm.minutes.toLocaleString('es-CO');$('wrappedMonthTop').textContent=monthLogs.length?`Artista top: ${mm.topArtist} · ${mm.songs} canciones diferentes`:'Tu mes musical está comenzando.';
    $('wrappedYearMinutes').textContent=ym.minutes.toLocaleString('es-CO');$('wrappedYearTop').textContent=yearLogs.length?`Artista top: ${ym.topArtist} · ${ym.songs} canciones diferentes`:'Tu año musical está comenzando.';
  }
  function shareWrapped(period){
    const now=new Date(),monthKey=todayKey(now).slice(0,7),yearKey=String(now.getFullYear());
    const logs=state.logs.filter(x=>period==='month'?(x.date||'').startsWith(monthKey):(x.date||'').startsWith(yearKey));
    const m=summarizeLogs(logs),label=period==='month'?now.toLocaleDateString('es-CO',{month:'long',year:'numeric'}):yearKey;
    shareText(`VYBE Wrapped · ${label}`,`💜 Mi VYBE Wrapped · ${label}
🎧 ${m.minutes} minutos escuchados
🎤 Artista top: ${m.topArtist}
♫ Canción top: ${m.topSong}
🎵 ${m.songs} canciones · ${m.days} días activos
#VYBEMUSIC`);
  }
  const VYBE_PREMIUM_PRICE_COP=2500;
  function moneyCOP(value){return new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(value)||0);}
  async function loadPremiumStatus(){
    state.isPremium=false;state.premiumSubscription=null;
    if(!state.client||!state.user){state.premiumStatusLoaded=true;document.body.classList.remove('is-premium');return false;}
    try{
      const {data,error}=await state.client.from('vybe_premium_subscriptions').select('status,starts_at,ends_at,provider').eq('user_id',state.user.id).maybeSingle();
      if(error)throw error;state.premiumSubscription=data||null;
      state.isPremium=!!data&&data.status==='active'&&new Date(data.ends_at).getTime()>Date.now();
    }catch(err){console.info('VYBE Premium status:',err.message);state.isPremium=false;state.premiumSubscription=null;}
    state.premiumStatusLoaded=true;
    if(!state.isPremium&&String(state.settings.theme||'').startsWith('premium_')){state.settings.theme='purple';write(STORE.settings,state.settings);}
    document.body.classList.toggle('is-premium',state.isPremium);
    applySettings();renderDrawerProfile();return state.isPremium;
  }
  function renderPremiumView(){
    const status=$('premiumStatusMessage'),title=$('premiumMembershipTitle'),detail=$('premiumMembershipDetail'),buy=$('premiumBuyBtn');
    if(!status||!buy)return;
    if(!state.user){status.textContent='Inicia sesión para consultar o activar tu membresía.';buy.textContent='Inicia sesión para continuar';buy.disabled=false;return;}
    if(state.isPremium&&state.premiumSubscription){const end=new Date(state.premiumSubscription.ends_at);status.textContent=`Premium activo · vence ${end.toLocaleDateString('es-CO',{day:'numeric',month:'long',year:'numeric'})}`;title.textContent='Tu Premium está activo';detail.textContent=`Disponible hasta ${end.toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})}. No se renueva automáticamente.`;buy.textContent='Ampliar 1 mes · $2.500';}else{status.textContent='Todavía no hay una membresía activa.';title.textContent='Aún no tienes Premium';detail.textContent='Activa un mes cuando quieras. Tu acceso comenzará cuando el pago quede confirmado.';buy.textContent='Comprar 1 mes · $2.500';}
  }
  function loadWompiWidget(){return new Promise((resolve,reject)=>{if(window.WidgetCheckout){resolve();return;}const existing=document.querySelector('script[data-vybe-wompi]');if(existing){existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',()=>reject(new Error('No se pudo cargar el checkout de pagos.')),{once:true});return;}const script=document.createElement('script');script.src='https://checkout.wompi.co/widget.js';script.async=true;script.dataset.vybeWompi='1';script.onload=resolve;script.onerror=()=>reject(new Error('No se pudo cargar el checkout de pagos.'));document.head.appendChild(script);});}
  async function startPremiumCheckout(){
    if(!state.client||!state.user){toast('Inicia sesión para comprar VYBE Premium.');showAuthGate('login');return;}
    const button=$('premiumBuyBtn');if(button){button.disabled=true;button.textContent='Preparando pago…';}
    try{
      const {data,error}=await state.client.auth.getSession();if(error)throw error;const token=data?.session?.access_token;if(!token)throw new Error('Tu sesión expiró. Inicia sesión otra vez.');
      const response=await fetch('/.netlify/functions/create-premium-checkout',{method:'POST',headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({plan:'month_1'})});
      const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||'No está configurado el servicio de pagos.');
      await loadWompiWidget();if(!window.WidgetCheckout)throw new Error('El checkout de Wompi no está disponible.');
      const checkout=new window.WidgetCheckout({currency:'COP',amountInCents:payload.amountInCents,reference:payload.reference,publicKey:payload.publicKey,signature:{integrity:payload.integrity},redirectUrl:payload.redirectUrl});
      checkout.open(()=>{const message=$('premiumStatusMessage');if(message)message.textContent='Pago enviado. Estamos esperando la confirmación segura del proveedor; tu Premium se activará automáticamente cuando llegue el aviso verificado.';toast('Pago enviado. Espera la confirmación segura de Wompi.');setTimeout(()=>loadPremiumStatus().then(renderPremiumView),2500);});
    }catch(err){toast(err.message||'No se pudo iniciar el pago.');const message=$('premiumStatusMessage');if(message)message.textContent=err.message||'No se pudo iniciar el pago.';}
    finally{if(button){button.disabled=false;renderPremiumView();}}
  }
  async function refreshPremiumView(){if(!state.user){renderPremiumView();return;}const button=$('premiumRefreshBtn');if(button){button.disabled=true;button.textContent='Consultando…';}await loadPremiumStatus();renderPremiumView();if(button){button.disabled=false;button.textContent='Comprobar estado';}toast(state.isPremium?'Membresía Premium activa.':'Estado actualizado.');}

  function shareText(title,text) {
    if (navigator.share) navigator.share({title,text}).catch(()=>{});
    else if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(()=>toast('Texto copiado para compartir')).catch(()=>toast('No se pudo copiar en este navegador'));
    else toast('La función de compartir no está disponible en este navegador.');
  }
  function shareWeekly() {
    const m=weekMetrics(currentWeekLogs());
    const text=`💜 Mi VYBE Wrapped semanal\n🎧 ${m.minutes} minutos escuchados\n🎤 Artista top: ${m.topArtist}\n♫ Canción top: ${m.topSong}\n🔥 ${m.days} días con música\n#VYBEMUSIC`;
    shareText('Mi VYBE Wrapped',text);
  }

  function savePlaybackState(){try{write(STORE.playback,{ids:state.queue.filter(t=>!t.local).map(t=>String(t.id)),currentId:currentTrack()?.local?null:String(currentTrack()?.id||''),position:Number(audio.currentTime)||0,updatedAt:Date.now()});}catch(_){}}
  function restorePlaybackState(){try{const saved=read(STORE.playback,null);if(!saved?.ids?.length)return;const map=new Map(state.tracks.map(t=>[String(t.id),t]));const queue=saved.ids.map(id=>map.get(String(id))).filter(Boolean);if(!queue.length)return;state.queue=queue;state.index=Math.max(0,queue.findIndex(t=>String(t.id)===String(saved.currentId)));updatePlayer();renderQueue();}catch(err){console.info('VYBE queue restore:',err.message);}}
  function setCurrentTrack(t, queue = state.tracks) {
    state.queue = [...queue]; state.index = state.queue.findIndex(x=>String(x.id)===String(t.id));
    if (state.index < 0) { state.queue.unshift(t); state.index=0; }
    updatePlayer(); savePlaybackState();
  }
  function rememberTrack(t) {
    state.recent=[String(t.id),...state.recent.filter(id=>String(id)!==String(t.id))].slice(0,60);
    write(STORE.recent,state.recent);
  }
  function updateMediaSession(t) {
    if (!('mediaSession' in navigator) || !t) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title || 'VYBE MUSIC', artist: t.artist || 'Artista desconocido',
        album: 'VYBE MUSIC NEXUS',
        artwork: t.cover_url ? [{src: t.cover_url, sizes: '512x512', type: 'image/jpeg'}] : []
      });
      const actions = {
        play: () => audio.play().catch(()=>{}), pause: () => audio.pause(),
        previoustrack: () => prevTrack(), nexttrack: () => nextTrack(),
        seekbackward: d => { audio.currentTime=Math.max(0,audio.currentTime-(d.seekOffset||10)); },
        seekforward: d => { audio.currentTime=Math.min(audio.duration||audio.currentTime+10,audio.currentTime+(d.seekOffset||10)); },
        seekto: d => { if(Number.isFinite(d.seekTime)) audio.currentTime=d.seekTime; }
      };
      for (const [name, fn] of Object.entries(actions)) { try { navigator.mediaSession.setActionHandler(name, fn); } catch (_) {} }
      navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
    } catch (err) { console.info('VYBE Media Session:', err.message); }
  }
  function syncMediaPosition() {
    if (!('mediaSession' in navigator)) return;
    try { if (Number.isFinite(audio.duration) && audio.duration > 0) navigator.mediaSession.setPositionState({duration:audio.duration, playbackRate:audio.playbackRate||1, position:Math.min(audio.currentTime,audio.duration)}); } catch (_) {}
    try { navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'; } catch (_) {}
  }
  function updatePlayer() {
    const t=currentTrack(); if(!t)return;
    $('playerTitle').textContent=t.title; $('playerArtist').textContent=t.artist||'Artista desconocido';
    $('playerCover').src=t.cover_url||placeholder; $('miniCover').src=t.cover_url||placeholder;
    $('playerArtWrap')?.classList.toggle('is-playing',!audio.paused);
    $('miniTitle').textContent=t.title; $('miniArtist').textContent=t.artist||'Artista desconocido';
    updateMediaSession(t);
    $('likeBtn').textContent=state.liked.has(String(t.id))?'♥':'♡';
    syncPlaybackButtons();
    const video=$('playerCanvas');
    video.loop=true; video.muted=true; video.playsInline=true; video.setAttribute('playsinline','');
    const source=t.canvas_url||'';
    const changed=video.dataset.vybeSource!==source;
    if(source){
      $('canvasTag').textContent='VYBE CANVAS · LOOP';
      $('canvasTag').classList.add('show');
      $('playerArtWrap').classList.add('has-canvas');
      if(changed){
        video.pause(); video.classList.remove('visible'); $('playerCover').classList.remove('covered');
        video.dataset.vybeSource=source; video.src=source; video.load();
      }
      if(!audio.paused && video.readyState>=2) video.play().catch(()=>{});
    }else{
      $('canvasTag').textContent='VYBE MOTION ART';
      $('canvasTag').classList.add('show');
      $('playerArtWrap').classList.remove('has-canvas');
      if(changed || video.hasAttribute('src')){
        video.pause(); video.removeAttribute('src'); video.dataset.vybeSource=''; video.load();
      }
      video.classList.remove('visible'); $('playerCover').classList.remove('covered');
    }
    renderLyrics(t); renderQueue();
  }
  async function setupAudioGraph() {
    if(state.audioContext) { if(state.audioContext.state==='suspended') await state.audioContext.resume(); return true; }
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return false;
    try {
      const ctx=new AC(), source=ctx.createMediaElementSource(audio), analyser=ctx.createAnalyser(); analyser.fftSize=256;
      const freqs=[31,62,125,250,500,1000,2000,4000,8000,16000]; let prev=source;
      state.filters=freqs.map(freq=>{const f=ctx.createBiquadFilter();f.type='peaking';f.frequency.value=freq;f.Q.value=1;f.gain.value=0;prev.connect(f);prev=f;return f;});
      prev.connect(analyser); analyser.connect(ctx.destination); state.audioContext=ctx;state.analyser=analyser;state.sourceNode=source;
      state.filters.forEach((f,i)=>{f.gain.value=state.eqGains[i]||0;});
      document.querySelectorAll('.eq-slider').forEach((slider,i)=>{slider.value=state.eqGains[i]||0;$(`eqVal${i}`).textContent=slider.value;});
      startVisualizer(); return true;
    } catch(err) { console.warn('VYBE audio graph unavailable',err); toast('Audio PRO no disponible con esta fuente; el reproductor normal sigue activo.'); return false; }
  }
  function startVisualizer() {
    if(state.vizFrame) cancelAnimationFrame(state.vizFrame);
    const canvas=$('audioVisualizer'), ctx=canvas.getContext('2d');
    const draw=()=>{
      const w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);
      if(!state.settings.visualizer){state.vizFrame=requestAnimationFrame(draw);return;}
      const data=new Uint8Array(state.analyser?.frequencyBinCount||32);
      if(state.analyser)state.analyser.getByteFrequencyData(data);
      const bars=42, gap=5, bw=(w-gap*(bars-1))/bars;
      for(let i=0;i<bars;i++){
        const val=state.analyser ? data[Math.min(data.length-1,Math.floor(i/bars*data.length))]/255 : (audio.paused?0.04:0.14+Math.abs(Math.sin(Date.now()/250+i))*0.18);
        const bh=Math.max(3,val*(h-6));const x=i*(bw+gap),y=(h-bh)/2;
        const grad=ctx.createLinearGradient(0,y,0,y+bh);grad.addColorStop(0,'#d6c1ff');grad.addColorStop(1,'#7746df');ctx.fillStyle=grad;
        ctx.beginPath();ctx.roundRect(x,y,bw,bh,4);ctx.fill();
      }
      state.vizFrame=requestAnimationFrame(draw);
    }; draw();
  }
  function applyPreset(name) {
    const map={flat:[0,0,0,0,0,0,0,0,0,0],bass:[6,5,4,2,0,0,0,0,0,0],vocal:[-2,-1,0,2,4,4,2,0,-1,-2],bright:[-1,-1,0,0,1,2,3,4,4,3],warm:[3,2,1,1,0,-1,-1,-1,0,1]};
    const gains=map[name]||map.flat;state.eqGains=[...gains];state.eqPreset=name;
    state.filters.forEach((f,i)=>{if(f&&state.audioContext)f.gain.setTargetAtTime(gains[i],state.audioContext.currentTime,.04);});
    document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('selected',b.dataset.preset===name));
    document.querySelectorAll('.eq-slider').forEach((s,i)=>{s.value=gains[i];const label=$(`eqVal${i}`);if(label)label.textContent=gains[i];});
  }
  function buildEqualizer() {
    const freqs=['31','62','125','250','500','1k','2k','4k','8k','16k'];
    $('eqBands').innerHTML=freqs.map((f,i)=>`<label class="eq-band"><span id="eqVal${i}">0</span><input class="eq-slider" data-band="${i}" type="range" min="-12" max="12" step="1" value="0"><small>${f}</small></label>`).join('');
    $('eqBands').querySelectorAll('[data-band]').forEach(s=>s.addEventListener('input',async()=>{await setupAudioGraph();const i=Number(s.dataset.band);state.eqGains[i]=Number(s.value);state.eqPreset='custom';if(state.filters[i]&&state.audioContext)state.filters[i].gain.setTargetAtTime(Number(s.value),state.audioContext.currentTime,.04);$(`eqVal${i}`).textContent=s.value;document.querySelectorAll('[data-preset]').forEach(b=>b.classList.remove('selected'));}));
  }
  async function playTrack(id, queue = state.tracks, options = {}) {
    const continuingDJ = state.dj.active && queue === state.queue;
    const startingDJ = state.dj.starting;
    state.dj.active = !!(continuingDJ || startingDJ); state.dj.starting = false;
    const t=state.tracks.find(x=>String(x.id)===String(id)) || queue.find(x=>String(x.id)===String(id)); if(!t)return;
    if(state.user&&state.client){try{await hydrateTrackMedia(t);}catch(err){console.warn('VYBE signed media:',err);toast('No se pudo preparar el archivo privado. Comprueba los permisos de Storage.');return;}}
    if(state.pendingSeconds){appendListenSeconds(state.pendingSeconds);state.pendingSeconds=0;}
    setCurrentTrack(t,queue);
    if(!t.audio_url){toast('Esta pista todavía no tiene una dirección de audio.');return;}
    try {
      state.stayInCurrentView=!!options.keepView; await setupAudioGraph(); audio.src=t.audio_url; audio.load();
      if(state.dj.fadeInNext) audio.volume=0; else audio.volume=(state.settings.volume??100)/100;
      await audio.play(); rememberTrack(t); if(!options.keepView) showView('player');
      $('playBtn').textContent='Ⅱ';$('miniPlayBtn').textContent='Ⅱ';
      const video=$('playerCanvas');if(t.canvas_url)video.play().catch(()=>{});
      write(STORE.recent,state.recent);renderHome();
    } catch(err) { state.dj.fadeInNext=false; audio.volume=(state.settings.volume??100)/100; console.error(err); toast('No se pudo reproducir. Revisa el enlace de audio y sus permisos CORS.'); }
  }
  function togglePlay() {
    if(!audio.src){toast('Primero selecciona una canción.');return;}
    if(audio.paused)setupAudioGraph().then(()=>audio.play().catch(()=>toast('No se pudo iniciar la reproducción.')));else audio.pause();
  }
  function nextTrack() {
    if(!state.queue.length)return;
    let n=state.index;
    if(state.shuffle && state.queue.length>1){while(n===state.index)n=Math.floor(Math.random()*state.queue.length);}
    else n=(state.index+1)%state.queue.length;
    const t=state.queue[n];if(t)playTrack(t.id,state.queue,{keepView:state.stayInCurrentView});
  }
  function prevTrack() {
    if(audio.currentTime>3){audio.currentTime=0;return;}
    if(!state.queue.length)return;const n=(state.index-1+state.queue.length)%state.queue.length;const t=state.queue[n];if(t)playTrack(t.id,state.queue,{keepView:state.stayInCurrentView});
  }
  function toggleLike(id) {
    const key=String(id);if(state.liked.has(key))state.liked.delete(key);else state.liked.add(key);
    write(STORE.liked,[...state.liked]);renderLibrary();renderSearch($('searchInput').value);updatePlayer();
    const t=trackById(id);if(state.user && state.client && t && !t.local && /^[0-9a-f-]{36}$/i.test(key)){
      const task=state.liked.has(key)?state.client.from('user_favorites').upsert({user_id:state.user.id,song_id:t.id},{onConflict:'user_id,song_id'}):state.client.from('user_favorites').delete().eq('user_id',state.user.id).eq('song_id',t.id);
      task.then(({error})=>{if(error)console.info('VYBE favorite sync:',error.message);});syncTaste(t.id);
    }
  }
  function getTrackEnergy(t) {
    const text = `${t.genre||''} ${t.title||''} ${t.artist||''}`.toLowerCase();
    if (/metal|hardcore|techno|drum|bass|dance|electro|regga|perreo|trap|urbano|fitness|workout/.test(text)) return 5;
    if (/rock|pop|hip|hop|rap|reggaeton|urb|latin|salsa|merengue|afro|house/.test(text)) return 4;
    if (/indie|alternative|r&b|soul|funk|acoustic/.test(text)) return 3;
    if (/jazz|lofi|lo-fi|ambient|acoustic|piano|classical|bolero/.test(text)) return 2;
    if (/sleep|meditation|relax|chill|calm/.test(text)) return 1;
    return 3;
  }
  function moodScore(t, mood, targetEnergy, prompt) {
    const text = `${t.title||''} ${t.artist||''} ${t.genre||''} ${t.album||''}`.toLowerCase();
    const energy = getTrackEnergy(t); let score = 12 - Math.abs(energy-targetEnergy)*3;
    const maps = {
      discover: ['new','indie','alternative','latin','pop','electronic','hip','rap'],
      energy: ['trap','reggaeton','dance','electro','rock','hip','rap','salsa','afro','workout'],
      focus: ['lofi','lo-fi','ambient','instrumental','piano','jazz','classical','acoustic'],
      chill: ['chill','relax','lofi','lo-fi','soul','acoustic','ambient','r&b','bolero'],
      night: ['night','noche','r&b','soul','trap','ambient','chill','electronic'],
      party: ['party','dance','reggaeton','salsa','merengue','house','pop','urbano','afro'],
      romance: ['love','amor','romance','bolero','soul','r&b','acoustic','bachata']
    };
    for (const word of (maps[mood]||[])) if (text.includes(word)) score += 3;
    const promptWords = String(prompt||'').toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(w=>w.length>3);
    for (const word of promptWords) if (text.includes(word)) score += 2;
    const artistPlays = state.logs.filter(x=>x.artist===t.artist).length;
    score += Math.min(artistPlays, 5) * 0.3;
    return score;
  }
  function buildDJMix() {
    const available = state.tracks.filter(t=>t.audio_url);
    if (!available.length) { toast('Importa música local o conecta canciones en Supabase para crear tu sesión.'); return; }
    const mood = $('djMood').value, energy = Number($('djEnergy').value), minutes = Number($('djDuration').value), prompt = $('djPrompt').value.trim();
    const wanted = Math.min(available.length, Math.max(1, Math.ceil(minutes*60/205)));
    const remaining = available.map(t=>({track:t,score:moodScore(t,mood,energy,prompt)+Math.random()*1.8}));
    const mix=[]; let lastArtist=''; let lastGenre='';
    while (remaining.length && mix.length<wanted) {
      remaining.sort((a,b)=>{
        const aPenalty=(a.track.artist===lastArtist?5:0)+(a.track.genre===lastGenre?1.5:0);
        const bPenalty=(b.track.artist===lastArtist?5:0)+(b.track.genre===lastGenre?1.5:0);
        return (b.score-bPenalty)-(a.score-aPenalty);
      });
      const pick=remaining.shift().track; mix.push(pick); lastArtist=pick.artist||''; lastGenre=pick.genre||'';
    }
    state.dj.mix=mix; state.dj.mood=mood; state.dj.active=false;
    const labels={discover:'Descubrimiento',energy:'Energía',focus:'Enfoque',chill:'Relax',night:'Noche',party:'Fiesta',romance:'Romántico'};
    $('djMixTitle').textContent=`${labels[mood]||'Tu'} Session`;
    $('djMixMeta').textContent=`${mix.length} pistas · ${minutes} min objetivo · intensidad ${energy}/5 · orden inteligente local`;
    $('djMixList').innerHTML=mix.map((t,i)=>`<div class="track-row dj-track-row"><span class="dj-track-index">${String(i+1).padStart(2,'0')}</span><img src="${esc(t.cover_url||placeholder)}" alt=""><div class="track-info"><b>${esc(t.title)}</b><small>${esc(t.artist||'Artista desconocido')} · ${esc(t.genre||'VYBE selection')}</small></div><button class="row-action" data-dj-play="${i}" title="Reproducir desde aquí">▶</button></div>`).join('');
    $('djPlayBtn').disabled=false; $('djShareBtn').disabled=false;
    $('djInsight').textContent=`VYBE ha organizado ${mix.length} canciones para una sesión ${labels[mood].toLowerCase()}. El orden prioriza energía compatible y evita repetir artista de forma consecutiva cuando el catálogo lo permite.`;
    $('djTrackCount').textContent=`${available.length} pistas listas`;
    toast('Tu set inteligente está preparado.');
  }
  function renderDJ() {
    $('djTrackCount').textContent=`${state.tracks.filter(t=>t.audio_url).length} pistas disponibles`;
    $('djEnergyValue').textContent=`${$('djEnergy').value} / 5`;
    $('djFadeValue').textContent=`${$('djFadeSeconds').value} s`;
    $('djAutoNext').checked=state.dj.autoNext; $('djFadeToggle').checked=state.dj.fade;
    if (state.dj.mix.length && !$('djMixList').children.length) buildDJMix();
  }
  function playDJMix(startIndex=0) {
    if (!state.dj.mix.length) { buildDJMix(); if (!state.dj.mix.length) return; }
    const mix=state.dj.mix.slice(); state.dj.active=true; state.dj.transitionStarted=false; state.dj.fadeInNext=false;
    state.shuffle=false; $('shuffleBtn').classList.remove('control-active');
    const first=mix[Math.max(0,Math.min(startIndex,mix.length-1))];
    state.dj.starting=true; playTrack(first.id,mix);
    toast(`VYBE AI DJ · ${mix.length} pistas en sesión`);
  }
  function handleDJTransition() {
    if (!state.dj.active || !state.dj.fade || state.dj.transitionStarted || audio.paused || !Number.isFinite(audio.duration)) return;
    if (state.index < 0 || state.index >= state.queue.length-1) return;
    const seconds = Math.max(2, Number(state.dj.fadeSeconds)||4);
    if (audio.duration-audio.currentTime > seconds) return;
    state.dj.transitionStarted=true;
    const target=Number(state.settings.volume??100)/100, started=performance.now(), duration=seconds*1000;
    clearInterval(state.dj.timer);
    state.dj.timer=setInterval(()=>{
      if (audio.paused) { clearInterval(state.dj.timer);state.dj.timer=null;state.dj.transitionStarted=false;audio.volume=target;return; }
      const progress=Math.min(1,(performance.now()-started)/duration);audio.volume=target*(1-progress);
      if (progress>=1) {clearInterval(state.dj.timer);state.dj.timer=null;state.dj.fadeInNext=true;audio.pause();nextTrack();}
    },80);
  }
  function fadeInDJ() {
    const target=Number(state.settings.volume??100)/100; let start=performance.now(); const duration=850;
    clearInterval(state.dj.timer);
    state.dj.timer=setInterval(()=>{if(audio.paused){clearInterval(state.dj.timer);state.dj.timer=null;return;}const p=Math.min(1,(performance.now()-start)/duration);audio.volume=target*p;if(p>=1){clearInterval(state.dj.timer);state.dj.timer=null;}},40);
  }
  function editCurrentLyrics() {
    const t=currentTrack(); if(!t){toast('Selecciona una canción primero.');return;}
    const raw=state.lyricsOverrides[String(t.id)]??t.lyrics_lrc??t.lyrics??'';
    setModal(`<span class="eyebrow">VYBE LYRICS STUDIO</span><h2>Editar letras sincronizadas</h2><p class="modal-help">Pega tus letras propias. Para sincronizar, usa una línea por marca de tiempo: [00:12.50]Texto de la línea.</p><textarea id="lyricsEditor" class="lyrics-editor" rows="10" maxlength="12000" placeholder="[00:00.00]Primera línea
[00:05.00]Segunda línea">${esc(raw)}</textarea><div class="modal-actions"><button class="secondary-btn" id="lyricsClearBtn">Limpiar</button><button class="primary-btn" id="lyricsSaveBtn">Guardar letras</button></div>`);
  }
  function renderLyrics(t) {
    const raw=state.lyricsOverrides[String(t.id)]??t.lyrics_lrc??t.lyrics??''; const lines=parseLyrics(raw);
    $('lyricsLines').innerHTML=lines.length?lines.map((l,i)=>`<p data-lyric="${i}">${esc(l.text)}</p>`).join(''):'<p>Las letras aparecerán cuando estén incluidas en la canción en Supabase. Puedes guardar texto simple o formato LRC con marcas de tiempo.</p>';
    $('lyricsStatus').textContent=lines.some(x=>x.time!==null)?'SINCRONIZABLE':'LETRAS'; if($('lyricsCinema')?.classList.contains('open'))renderCinemaLyrics();
  }
  function parseLyrics(raw) {
    if(!raw)return[];const out=[];String(raw).split(/\r?\n/).forEach(line=>{const m=line.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/);if(m){out.push({time:Number(m[1])*60+Number(m[2])+Number(`0.${m[3]||0}`),text:m[4].trim()});}else if(line.trim())out.push({time:null,text:line.trim()});});return out;
  }

  function openLyricsCinema(){
    const t=currentTrack(); if(!t){toast('Selecciona una canción primero.');return;}
    $('lyricsCinema').classList.add('open');$('lyricsCinema').setAttribute('aria-hidden','false');
    $('cinemaTrackTitle').textContent=t.title||'VYBE MUSIC';$('cinemaTrackArtist').textContent=t.artist||'Artista';
    $('lyricsCinemaBackdrop').style.backgroundImage=`url("${String(t.cover_url||'./cover-placeholder.svg').replace(/"/g,'%22')}")`;
    renderCinemaLyrics(); syncCinemaLyrics(); syncPlaybackButtons(); updateCinemaProgress();
  }
  function closeLyricsCinema(){$('lyricsCinema').classList.remove('open');$('lyricsCinema').setAttribute('aria-hidden','true');}
  function renderCinemaLyrics(){
    const t=currentTrack();if(!t)return;const raw=state.lyricsOverrides[String(t.id)]??t.lyrics_lrc??t.lyrics??'';
    const lines=parseLyrics(raw);
    $('lyricsCinemaLines').innerHTML=lines.length?lines.map((l,i)=>`<p data-cinema-lyric="${i}" class="${i===0?'lyric-active':'lyric-dim'}">${esc(l.text)}</p>`).join(''):'<p class="lyric-dim">Agrega la letra de esta canción</p><p class="lyric-active">Haz que cada canción cuente.</p><p class="lyric-dim">Pulsa “Editar letra” para comenzar</p>';
  }
  function syncCinemaLyrics(){
    if(!$('lyricsCinema').classList.contains('open'))return;
    const t=currentTrack();if(!t)return;
    const lines=parseLyrics(state.lyricsOverrides[String(t.id)]??t.lyrics_lrc??t.lyrics??'');
    const timed=lines.filter(x=>x.time!==null);if(!timed.length)return;
    let idx=0;for(let i=0;i<timed.length;i++){if(timed[i].time<=audio.currentTime)idx=i;else break;}
    const nodes=$('lyricsCinemaLines').querySelectorAll('[data-cinema-lyric]');
    nodes.forEach((n,i)=>{n.classList.toggle('lyric-active',i===idx);n.classList.toggle('lyric-dim',i!==idx);});
    const active=$('lyricsCinemaLines').querySelector('.lyric-active');if(active)active.scrollIntoView({block:'center',behavior:'smooth'});
  }
  function syncPlaybackButtons(){
    const playing=!audio.paused&&!audio.ended;
    for(const id of ['playBtn','miniPlayBtn','lyricsCinemaPlay']){
      const node=$(id);if(!node)continue;node.textContent=playing?'Ⅱ':'▶';
      node.setAttribute('aria-label',playing?'Pausar':'Reproducir');node.setAttribute('aria-pressed',String(playing));
      node.classList.toggle('is-playing',playing);
    }
    $('playerArtWrap')?.classList.toggle('is-playing',playing);
    if($('lyricsCinema')?.classList.contains('open'))$('lyricsCinema').classList.toggle('audio-playing',playing);
  }
  function updateCinemaProgress(){
    if(!$('lyricsCinema')?.classList.contains('open'))return;
    const dur=audio.duration||0,cur=audio.currentTime||0;
    $('cinemaCurrent').textContent=fmtTime(cur);$('cinemaDuration').textContent=fmtTime(dur);
    $('cinemaSeek').value=dur?cur/dur*100:0;
    syncPlaybackButtons();
  }
  function syncLyrics() {
    const t=currentTrack();if(!t)return;const lines=parseLyrics(state.lyricsOverrides[String(t.id)]??t.lyrics_lrc??t.lyrics??'').filter(x=>x.time!==null);if(!lines.length)return;
    let idx=0;for(let i=0;i<lines.length;i++){if(lines[i].time<=audio.currentTime)idx=i;else break;}
    const nodes=$('lyricsLines').querySelectorAll('[data-lyric]');nodes.forEach((n,i)=>n.classList.toggle('active',i===idx));const active=$('lyricsLines').querySelector('.active');if(active&&$('lyricsPanel').classList.contains('show'))active.scrollIntoView({block:'center',behavior:'smooth'});
  }
  async function createPlaylist() {
    const name=prompt('¿Cómo se llamará tu playlist?');if(!name||!name.trim())return;
    let p={id:`local-${Date.now()}`,name:name.trim().slice(0,50),tracks:[],remote:false,share_code:null};
    if(state.user&&state.client){const code=(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/-/g,'').slice(0,24);const {data,error}=await state.client.from('playlists').insert({user_id:state.user.id,name:p.name,is_public:true,share_code:code}).select('id,share_code').single();if(!error){p={...p,id:data.id,remote:true,share_code:data.share_code};}else toast('Playlist local creada. Para compartirla desde la nube ejecuta la migración SQL.');}
    state.playlists.unshift(p);write(STORE.playlists,state.playlists);renderLibrary();toast(p.remote?'Playlist compartible creada. Añade canciones con ＋.':'Playlist creada en este dispositivo. Añade canciones con ＋.');if(p.remote)loadCloudPlaylists();
  }
  async function addTrackToPlaylist(id) {
    const t=trackById(id);if(!t)return;
    if(!state.playlists.length){toast('Primero crea una playlist en Biblioteca.');return;}
    const choices=state.playlists.map((p,i)=>`${i+1}. ${p.name}`).join('\n');const value=prompt(`Añadir «${t.title}» a qué playlist:\n${choices}\nEscribe el número.`);const i=Number(value)-1;const p=state.playlists[i];if(!p)return;
    if(!p.tracks.includes(String(id)))p.tracks.push(String(id));
    if(p.remote && state.client && /^[0-9a-f-]{36}$/i.test(String(id))){const {error}=await state.client.from('playlist_tracks').upsert({playlist_id:p.id,song_id:id,position:p.tracks.length-1});if(error)toast('Se guardó localmente; revisa la tabla playlist_tracks.');}
    write(STORE.playlists,state.playlists);renderLibrary();toast('Añadida a '+p.name);if(p.remote)loadCloudPlaylists();
  }
  function openPlaylist(index) {
    const p=state.playlists[index];if(!p)return;const tracks=p.tracks.map(trackById).filter(Boolean);
    if(!tracks.length){toast('Esta playlist todavía no tiene canciones. Usa ＋ en una canción para agregarla.');return;}
    playTrack(tracks[0].id,tracks);toast(`Reproduciendo ${p.name}`);
  }
  function sharePlaylist(index) {
    const p=state.playlists[index];if(!p)return;const list=p.tracks.map(id=>trackById(id)?.title).filter(Boolean).slice(0,20);
    const link=p.share_code?`${location.origin}${location.pathname}?playlist=${encodeURIComponent(p.share_code)}`:'';
    shareText(`Playlist ${p.name} · VYBE MUSIC`,`💜 ${p.name}\n${list.map((x,i)=>`${i+1}. ${x}`).join('\n')||'Playlist creada en VYBE'}${link?'\n\nEscúchala en VYBE: '+link:''}\n#VYBEMUSIC`);
  }

  async function loadCloudPlaylists(){
    if(!state.client)return;
    try{
      const publicReq=state.client.from('playlists').select('*').eq('is_public',true).order('is_featured',{ascending:false}).order('created_at',{ascending:false}).limit(100);
      const ownReq=state.user?state.client.from('playlists').select('*').eq('user_id',state.user.id).order('is_featured',{ascending:false}).order('created_at',{ascending:false}).limit(100):Promise.resolve({data:[],error:null});
      const collabReq=state.user?state.client.from('playlist_collaborators').select('playlist_id,role').eq('user_id',state.user.id):Promise.resolve({data:[],error:null});
      const [pub,own,collab]=await Promise.all([publicReq,ownReq,collabReq]);
      if(pub.error)throw pub.error;if(own.error)console.info('VYBE own playlists:',own.error.message);if(collab.error)console.info('VYBE collaborator playlists:',collab.error.message);
      const all=new Map();for(const p of [...(pub.data||[]),...(own.data||[])])all.set(String(p.id),p);
      const collabIds=(collab.data||[]).map(x=>x.playlist_id).filter(Boolean).filter(id=>!all.has(String(id)));
      if(collabIds.length){const extra=await state.client.from('playlists').select('*').in('id',collabIds);if(!extra.error)for(const p of extra.data||[])all.set(String(p.id),{...p,_collaborator:true});}
      for(const p of all.values())if((collab.data||[]).some(x=>String(x.playlist_id)===String(p.id)))p._collaborator=true;
      const rows=[...all.values()],ids=rows.map(x=>x.id);let links=[];
      if(ids.length){const res=await state.client.from('playlist_tracks').select('playlist_id,song_id,position').in('playlist_id',ids).order('position',{ascending:true});if(res.error)throw res.error;links=res.data||[];}
      const missing=[...new Set(links.map(x=>String(x.song_id)).filter(id=>!trackById(id)))];
      if(missing.length){const cfg=window.VYBE_CONFIG||{},res=await state.client.from(cfg.tableName||'songs').select('*').in('id',missing);if(!res.error){const signed=await hydrateTrackRows((res.data||[]).filter(t=>t.audio_url&&t.is_active!==false));state.tracks.push(...signed.map(t=>({...t,title:t.title||'Sin título',artist:t.artist||'Artista desconocido',cover_url:t.cover_url||placeholder})));}}
      const mapped=rows.map(p=>({...p,trackIds:links.filter(x=>String(x.playlist_id)===String(p.id)).sort((a,b)=>(a.position??0)-(b.position??0)).map(x=>String(x.song_id)),tracks:links.filter(x=>String(x.playlist_id)===String(p.id)).sort((a,b)=>(a.position??0)-(b.position??0)).map(x=>trackById(x.song_id)).filter(Boolean)}));
      state.publicPlaylists=mapped.filter(p=>p.is_public===true);state.publicPlaylistsLoaded=true;
      if(state.user){const owned=mapped.filter(p=>String(p.user_id)===String(state.user.id)||p._collaborator);const locals=state.playlists.filter(p=>!p.remote);state.playlists=[...owned.map(p=>({id:p.id,name:p.name,tracks:p.trackIds,remote:true,collaborator:!!p._collaborator&&String(p.user_id)!==String(state.user.id),share_code:p.share_code,description:p.description})),...locals];write(STORE.playlists,state.playlists);}
      renderLibrary();renderHome();
    }catch(err){state.publicPlaylistsLoaded=true;console.info('VYBE public playlists:',err.message);renderPublicPlaylists();}
  }
  async function openPublicPlaylist(id){
    const p=state.publicPlaylists.find(x=>String(x.id)===String(id));if(!p)return;
    let tracks=(p.trackIds||[]).map(trackById).filter(t=>t&&t.audio_url);
    if(!tracks.length){toast('Esta playlist todavía no tiene canciones disponibles.');return;}
    await playTrack(tracks[0].id,tracks);toast(`Reproduciendo ${p.name}`);
  }
  function savePublicPlaylist(id){
    const p=state.publicPlaylists.find(x=>String(x.id)===String(id));if(!p)return;
    if(state.playlists.some(x=>x.savedPublic&&String(x.sourceId)===String(p.id))){toast('Esta playlist ya está guardada.');return;}
    state.playlists.unshift({id:`saved-public-${p.id}`,sourceId:p.id,name:p.name,tracks:[...(p.trackIds||[])],remote:false,savedPublic:true,share_code:p.share_code||null});
    write(STORE.playlists,state.playlists);renderLibrary();toast('Playlist guardada en tu biblioteca.');
  }
  async function loadCloudFavorites(){
    if(!state.client||!state.user)return;
    try{
      const localRows=[...state.liked].filter(id=>/^[0-9a-f-]{36}$/i.test(id)).map(song_id=>({user_id:state.user.id,song_id}));
      if(localRows.length){const pushed=await state.client.from('user_favorites').upsert(localRows,{onConflict:'user_id,song_id'});if(pushed.error)console.info('VYBE favorite upload:',pushed.error.message);}
      const {data,error}=await state.client.from('user_favorites').select('song_id').eq('user_id',state.user.id).limit(1000);if(error)throw error;
      for(const row of data||[])state.liked.add(String(row.song_id));write(STORE.liked,[...state.liked]);renderHome();renderLibrary();
    }catch(err){console.info('VYBE favorites cloud:',err.message);}
  }
  async function syncCloudHistory(){
    if(!state.client||!state.user)return;
    try{const {data,error}=await state.client.from('listening_sessions').select('song_id,song_title,artist,listened_seconds,played_at').eq('user_id',state.user.id).order('played_at',{ascending:false}).limit(1500);if(error)throw error;
      const merged=[...state.logs],seen=new Set(merged.filter(x=>x.playedAt).map(x=>`${x.songId}|${x.playedAt}`));
      for(const row of data||[]){const dt=new Date(row.played_at);if(Number.isNaN(dt.getTime()))continue;const playedAt=dt.toISOString(),key=`${row.song_id||row.song_title}|${playedAt}`;if(seen.has(key))continue;seen.add(key);merged.push({date:todayKey(dt),week:weekKey(dt),seconds:Number(row.listened_seconds)||0,songId:String(row.song_id||row.song_title),title:row.song_title||'Canción',artist:row.artist||'Artista desconocido',playedAt});}
      state.logs=merged.slice(-12000);write(STORE.logs,state.logs);renderStats();renderWeeklyHome();renderStreak();
    }catch(err){console.info('VYBE history cloud:',err.message);}
  }
  function audioDuration(file){
    return new Promise(resolve=>{const url=URL.createObjectURL(file),probe=new Audio();let done=false;const finish=value=>{if(done)return;done=true;URL.revokeObjectURL(url);resolve(Number.isFinite(value)&&value>0?Math.round(value):null);};probe.addEventListener('loadedmetadata',()=>finish(probe.duration),{once:true});probe.addEventListener('error',()=>finish(null),{once:true});probe.src=url;setTimeout(()=>finish(null),10000);});
  }
  function cleanFileName(name){return String(name||'media').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,90)||'media';}
  const STUDIO_MAX_AUDIO = 48 * 1024 * 1024;
  const STUDIO_MAX_IMAGE = 8 * 1024 * 1024;
  const STUDIO_MAX_CANVAS = 20 * 1024 * 1024;
  const STUDIO_CHUNK_THRESHOLD = 6 * 1024 * 1024;
  function studioStatus(message, kind='info') {
    const node=$('studioStatus'); if(!node)return;
    node.textContent=message; node.dataset.kind=kind;
  }
  function studioFileType(file, kind) {
    const name=String(file?.name||'').toLowerCase(), type=String(file?.type||'').toLowerCase();
    const ext=(list)=>list.some(x=>name.endsWith(x));
    if(kind==='audio') return ['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/opus','audio/wav','audio/x-wav','audio/flac','audio/x-flac','audio/webm'].includes(type) || ext(['.mp3','.m4a','.aac','.ogg','.opus','.wav','.flac','.weba']);
    if(kind==='image') return ['image/jpeg','image/png','image/webp'].includes(type) || ext(['.jpg','.jpeg','.png','.webp']);
    if(kind==='video') return ['video/mp4','video/webm'].includes(type) || ext(['.mp4','.webm']);
    return false;
  }
  function studioContentType(file, kind) {
    const name=String(file?.name||'').toLowerCase();
    const byExt={'.mp3':'audio/mpeg','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.opus':'audio/opus','.wav':'audio/wav','.flac':'audio/flac','.weba':'audio/webm','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm'};
    const ext=Object.keys(byExt).find(x=>name.endsWith(x));
    return ext?byExt[ext]:(file.type||'application/octet-stream');
  }
  function studioPublicUrl(bucket,path) {
    // This is a canonical storage reference only. Private buckets are resolved to short-lived signed URLs before display/playback.
    return state.client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }
  function studioStorageReference(publicUrl) {
    try {
      const cfg=window.VYBE_CONFIG||{},url=new URL(publicUrl),base=new URL(cfg.supabaseUrl);
      if(url.origin!==base.origin)return null;
      const markers=['/storage/v1/object/public/','/storage/v1/object/sign/','/storage/v1/object/authenticated/'];
      let marker=markers.find(m=>url.pathname.includes(m));if(!marker)return null;
      const rest=url.pathname.slice(url.pathname.indexOf(marker)+marker.length),slash=rest.indexOf('/');
      if(slash<1)return null;const bucket=rest.slice(0,slash),path=decodeURIComponent(rest.slice(slash+1));
      return ['audio','covers','canvas'].includes(bucket)&&path?{bucket,path}:null;
    } catch(_) { return null; }
  }
  async function signedStorageUrl(ref) {
    if(!ref||!state.client||!state.user)return null;
    const {data,error}=await state.client.storage.from(ref.bucket).createSignedUrl(ref.path,21600);
    if(error)throw error;return data?.signedUrl||null;
  }
  async function hydrateTrackMedia(track,force=false) {
    if(!track||!state.client||!state.user)return track;
    if(!force&&track._signedUntil>Date.now()+5*60*1000)return track;
    const fields=[['audio','audio_url'],['cover','cover_url'],['canvas','canvas_url']];
    const refs={};
    for(const [kind,field] of fields){
      const original=track[`_${kind}Canonical`]||track[field];
      track[`_${kind}Canonical`]=original;
      refs[kind]=studioStorageReference(original);
      if(refs[kind]){
        try{track[field]=await signedStorageUrl(refs[kind]);}
        catch(err){console.info('VYBE signed media:',err.message);track[field]=null;}
      }else track[field]=original;
    }
    track.cover_url=track.cover_url||placeholder;track.canvas_url=track.canvas_url||null;
    track._storageRefs=refs;track._signedUntil=Date.now()+5.8*60*60*1000;return track;
  }
  async function hydrateTrackRows(rows) {
    const tracks=(rows||[]).map(row=>({...row}));
    if(!tracks.length||!state.client||!state.user)return tracks;
    const specs=[['audio','audio_url'],['covers','cover_url'],['canvas','canvas_url']];
    for(const [bucket,field] of specs){
      const jobs=[];
      tracks.forEach((track,index)=>{
        const kind=bucket==='covers'?'cover':bucket;
        const original=track[`_${kind}Canonical`]||track[field];
        track[`_${kind}Canonical`]=original;
        const ref=studioStorageReference(original);
        if(ref&&ref.bucket===bucket)jobs.push({index,path:ref.path,kind});
        else if(original)track[field]=original;
      });
      if(!jobs.length)continue;
      const unique=[...new Set(jobs.map(j=>j.path))];
      try{
        const {data,error}=await state.client.storage.from(bucket).createSignedUrls(unique,21600);
        if(error)throw error;
        const signedByPath=new Map((data||[]).map(item=>[item.path,item.signedUrl||null]));
        for(const job of jobs){const url=signedByPath.get(job.path);tracks[job.index][field]=url||(bucket==='covers'?placeholder:null);}
      }catch(err){
        console.info('VYBE batch signing:',bucket,err.message);
        for(const job of jobs){try{const url=await signedStorageUrl({bucket,path:job.path});tracks[job.index][field]=url||(bucket==='covers'?placeholder:null);}catch(_){tracks[job.index][field]=bucket==='covers'?placeholder:null;}}
      }
    }
    for(const track of tracks){
      track.cover_url=track.cover_url||placeholder;track.canvas_url=track.canvas_url||null;
      track._storageRefs={audio:studioStorageReference(track._audioCanonical),cover:studioStorageReference(track._coverCanonical),canvas:studioStorageReference(track._canvasCanonical)};
      track._signedUntil=Date.now()+5.8*60*60*1000;
    }
    return tracks;
  }
  async function studioUploadObject(bucket,file,path,onProgress) {
    const cfg=window.VYBE_CONFIG||{};
    if(file.size>STUDIO_CHUNK_THRESHOLD && !window.tus?.Upload) throw new Error('No está disponible la carga reanudable. Comprueba tu conexión y recarga VYBE.');
    if(file.size>STUDIO_CHUNK_THRESHOLD && window.tus?.Upload) {
      const sessionResult=await state.client.auth.getSession();
      const session=sessionResult?.data?.session;
      if(!session?.access_token) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
      const base=String(cfg.supabaseUrl||'').replace(/\/$/,'');
      const projectRef=(base.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co$/i)||[])[1];
      const endpoint=projectRef?`https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`:`${base}/storage/v1/upload/resumable`;
      await new Promise((resolve,reject)=>{
        const upload=new window.tus.Upload(file,{
          endpoint,retryDelays:[0,3000,5000,10000,20000],
          headers:{authorization:`Bearer ${session.access_token}`,apikey:cfg.supabaseAnonKey,'x-upsert':'false'},
          uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
          metadata:{bucketName:bucket,objectName:path,contentType:studioContentType(file,bucket),cacheControl:'3600'},
          onError:reject,
          onProgress:(sent,total)=>onProgress?.(Math.round(sent/total*100)),
          onSuccess:resolve
        });
        upload.start();
      });
    } else {
      const {error}=await state.client.storage.from(bucket).upload(path,file,{upsert:false,contentType:studioContentType(file,bucket),cacheControl:'3600'});
      if(error)throw error;
      onProgress?.(100);
    }
    return {path,url:studioPublicUrl(bucket,path)};
  }
  function studioPath(folder,file) { return `${folder}/${cleanFileName(file.name)}`; }
  async function publishStudioSong(event){
    event?.preventDefault();const form=$('studioUploadForm');if(!form)return;
    if(!state.client||!state.user||!state.isAdmin){toast('Esta cuenta no tiene permisos de VYBE Studio.');return;}
    const title=$('studioTitle').value.trim(),artist=$('studioArtist').value.trim(),album=$('studioAlbum').value.trim(),genre=$('studioGenre').value.trim();
    const audioFile=$('studioAudioFile').files?.[0],coverFile=$('studioCoverFile').files?.[0],canvasFile=$('studioCanvasFile')?.files?.[0],lyricsLrc=$('studioLyricsLrc').value.trim();
    if(!title||!artist||!audioFile){toast('Completa título, artista y archivo de audio.');return;}
    if(!studioFileType(audioFile,'audio')||audioFile.size>STUDIO_MAX_AUDIO){toast('Audio no válido o supera 48 MB.');return;}
    if(coverFile&&(!studioFileType(coverFile,'image')||coverFile.size>STUDIO_MAX_IMAGE)){toast('La portada debe ser JPG, PNG o WebP y máximo 8 MB.');return;}
    if(canvasFile&&(!studioFileType(canvasFile,'video')||canvasFile.size>STUDIO_MAX_CANVAS)){toast('Canvas debe ser MP4/WebM y máximo 20 MB.');return;}
    const button=$('studioPublishBtn'),uploaded=[];button.disabled=true;button.textContent='Publicando…';
    const folder=`studio/${Date.now()}-${cleanFileName(artist)}-${Math.random().toString(36).slice(2,8)}`;
    try{
      studioStatus('Subiendo audio a Supabase Storage…');
      const audio=await studioUploadObject('audio',audioFile,studioPath(folder,audioFile),pct=>studioStatus(`Subiendo audio… ${pct}%`));uploaded.push({bucket:'audio',path:audio.path});
      let coverUrl=placeholder,canvasUrl=null;
      if(coverFile){studioStatus('Subiendo portada…');const cover=await studioUploadObject('covers',coverFile,studioPath(folder,coverFile),pct=>studioStatus(`Subiendo portada… ${pct}%`));uploaded.push({bucket:'covers',path:cover.path});coverUrl=cover.url;}
      if(canvasFile){studioStatus('Subiendo Canvas…');const canvas=await studioUploadObject('canvas',canvasFile,studioPath(folder,canvasFile),pct=>studioStatus(`Subiendo Canvas… ${pct}%`));uploaded.push({bucket:'canvas',path:canvas.path});canvasUrl=canvas.url;}
      studioStatus('Registrando la canción en el catálogo…');
      const row={title,artist,album:album||null,genre:genre||null,audio_url:audio.url,cover_url:coverUrl,canvas_url:canvasUrl,duration_seconds:await audioDuration(audioFile),lyrics_lrc:lyricsLrc||null,is_featured:$('studioFeatured').checked,is_active:true,source_filename:audioFile.name};
      const cfg=window.VYBE_CONFIG||{},result=await state.client.from(cfg.tableName||'songs').insert(row).select('*').single();if(result.error)throw result.error;
      const signedTrack=await hydrateTrackMedia({...result.data},true);state.tracks.unshift({...signedTrack,cover_url:signedTrack.cover_url||placeholder});renderAll();await studioLogAction('publish_song','song',result.data.id,{title,artist,filename:audioFile.name});form.reset();studioStatus('¡Canción publicada correctamente!','success');toast('Canción publicada en VYBE.');
      await loadStudioDashboard();
    }catch(err){
      console.error('VYBE Studio upload:',err);
      for(const item of uploaded.reverse()) await state.client.storage.from(item.bucket).remove([item.path]).catch(()=>{});
      studioStatus(`No se pudo publicar: ${err.message||'revisa permisos y límites de Storage'}`,'error');toast(`Error de publicación: ${err.message||'revisa Supabase'}`);
    }finally{button.disabled=false;button.textContent='Subir y publicar en VYBE ↗';}
  }
  async function publishStudioBatch(event){
    event?.preventDefault();
    if(!state.client||!state.user||!state.isAdmin){toast('Esta cuenta no tiene permisos de VYBE Studio.');return;}
    const files=Array.from($('studioBatchAudioFiles')?.files||[]),artist=$('studioBatchArtist')?.value.trim(),album=$('studioBatchAlbum')?.value.trim(),genre=$('studioBatchGenre')?.value.trim(),coverFile=$('studioBatchCoverFile')?.files?.[0];
    if(!files.length||!artist){toast('Selecciona canciones y escribe el artista.');return;}
    if(files.some(f=>!studioFileType(f,'audio')||f.size>STUDIO_MAX_AUDIO)){toast('Todos los audios deben ser válidos y pesar máximo 48 MB.');return;}
    if(coverFile&&(!studioFileType(coverFile,'image')||coverFile.size>STUDIO_MAX_IMAGE)){toast('Portada no válida o supera 8 MB.');return;}
    const btn=$('studioBatchBtn');btn.disabled=true;let ok=0,failed=0,sharedCoverUrl=placeholder;const cfg=window.VYBE_CONFIG||{};
    try{
      if(coverFile){const path=`studio/batch-${Date.now()}/${cleanFileName(coverFile.name)}`;const cover=await studioUploadObject('covers',coverFile,path);sharedCoverUrl=cover.url;}
      for(let i=0;i<files.length;i++){
        const file=files[i],folder=`studio/batch-${Date.now()}-${i}-${Math.random().toString(36).slice(2,6)}`;let audioAsset=null;
        try{
          studioStatus(`Lote: ${i+1}/${files.length} · Subiendo ${file.name}`);
          audioAsset=await studioUploadObject('audio',file,studioPath(folder,file),pct=>studioStatus(`Lote ${i+1}/${files.length} · ${file.name} · ${pct}%`));
          const title=file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();
          const row={title:title.slice(0,120)||'Sin título',artist,album:album||null,genre:genre||null,audio_url:audioAsset.url,cover_url:sharedCoverUrl,duration_seconds:await audioDuration(file),is_featured:false,is_active:true,source_filename:file.name};
          const result=await state.client.from(cfg.tableName||'songs').insert(row).select('*').single();if(result.error)throw result.error;
          const signedTrack=await hydrateTrackMedia({...result.data},true);state.tracks.unshift({...signedTrack,cover_url:signedTrack.cover_url||placeholder});ok++;await studioLogAction('batch_publish_song','song',result.data.id,{filename:file.name,title:row.title});
        }catch(err){failed++;if(audioAsset?.path)await state.client.storage.from('audio').remove([audioAsset.path]).catch(()=>{});console.warn('VYBE batch item:',file.name,err);}
      }
      renderAll();await loadStudioDashboard();$('studioBatchForm').reset();studioStatus(`Lote finalizado: ${ok} publicadas, ${failed} con error.`,failed?'error':'success');toast(`Lote terminado: ${ok} canciones publicadas.`);
    }catch(err){console.error('VYBE batch upload:',err);studioStatus(`No se pudo completar el lote: ${err.message}`,'error');toast(`Error en la importación: ${err.message}`);}finally{btn.disabled=false;}
  }
  function localDateTimeValue(date){const d=new Date(date);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);}
  let releaseCoverPreviewUrl=null;
  function updateReleaseCoverPreview(){
    const input=$('studioReleaseCover'),file=input?.files?.[0],host=$('studioReleaseCoverPreview'),img=$('studioReleaseCoverPreviewImg'),name=$('studioReleaseCoverPreviewName');
    if(releaseCoverPreviewUrl){URL.revokeObjectURL(releaseCoverPreviewUrl);releaseCoverPreviewUrl=null;}
    if(!file||!host||!img||!name){if(host)host.hidden=true;return;}
    if(!studioFileType(file,'image')||file.size>STUDIO_MAX_IMAGE){host.hidden=true;toast('La portada debe ser JPG, PNG o WebP y máximo 8 MB.');if(input)input.value='';return;}
    releaseCoverPreviewUrl=URL.createObjectURL(file);img.src=releaseCoverPreviewUrl;name.textContent=`${file.name} · ${(file.size/1024/1024).toFixed(1)} MB`;host.hidden=false;
  }
  function getSelectedReleaseSongIds(){return Array.from(document.querySelectorAll('#studioReleaseSongPicker [data-release-song]:checked')).map(input=>input.value).filter(Boolean);}
  function updateReleaseSelectionSummary(){
    const count=getSelectedReleaseSongIds().length,node=$('studioReleaseSelectionSummary');
    if(node)node.textContent=`${count} ${count===1?'canción seleccionada':'canciones seleccionadas'}`;
    const hint=$('studioReleaseSongsHint');if(hint)hint.textContent=($('studioReleaseType')?.value||'single')==='album'?'Un álbum necesita al menos dos canciones del mismo artista.':'Un sencillo debe contener exactamente una canción.';
  }
  function filterReleaseSongPicker(){
    const q=($('studioReleaseSongSearch')?.value||'').trim().toLocaleLowerCase('es');
    document.querySelectorAll('[data-release-song-row]').forEach(row=>{row.hidden=!!q&&!row.dataset.searchText.includes(q);});
  }
  function populateReleaseSongPicker(){
    const host=$('studioReleaseSongPicker');if(!host)return;const keep=new Set(getSelectedReleaseSongIds());
    const rows=state.studio.tracks.filter(t=>!t.deleted_at&&t.is_active!==false&&t.id&&!t.release_id);
    host.innerHTML=rows.length?rows.map(t=>{const title=String(t.title||'Sin título'),artist=String(t.artist||'Artista');return `<label class="release-song-option" data-release-song-row data-search-text="${esc((title+' '+artist).toLocaleLowerCase('es'))}"><input type="checkbox" data-release-song value="${esc(t.id)}" ${keep.has(String(t.id))?'checked':''}><span><b>${esc(title)}</b><small>${esc(artist)}</small></span><i>✓</i></label>`;}).join(''):'<p class="studio-empty">No hay canciones disponibles sin otro lanzamiento asociado. Sube canciones primero.</p>';
    filterReleaseSongPicker();updateReleaseSelectionSummary();
  }
  function releaseTypeChanged(){
    const type=$('studioReleaseType')?.value||'single';
    if(type==='single'){const selected=Array.from(document.querySelectorAll('#studioReleaseSongPicker [data-release-song]:checked'));selected.slice(1).forEach(input=>input.checked=false);}
    updateReleaseSelectionSummary();updateReleasePreview();
  }
  function updateReleasePreview(){
    const title=$('studioReleaseTitle')?.value.trim()||'Prepara tu lanzamiento',artist=$('studioReleaseArtist')?.value.trim()||'Artista por confirmar',dateValue=$('studioReleaseAt')?.value;
    if($('releasePreviewTitle'))$('releasePreviewTitle').textContent=title;
    const type=$('studioReleaseType')?.value==='album'?'ÁLBUM':'SENCILLO',tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Zona local';
    if($('releasePreviewMeta'))$('releasePreviewMeta').textContent=`${type} · ${artist} · ${getSelectedReleaseSongIds().length} pistas · ${dateValue?new Date(dateValue).toLocaleString('es-CO'):'elige la fecha de estreno'}`;
    if($('studioReleaseTimezone'))$('studioReleaseTimezone').textContent=`${tz} · Se guardará el instante exacto para todos los oyentes.`;
    const host=$('releasePreviewCountdown');if(!host)return;
    if(!dateValue){host.innerHTML=['DÍAS','HRS','MIN','SEG'].map(label=>`<span><b>--</b><small>${label}</small></span>`).join('<i>:</i>');return;}
    const target=new Date(dateValue).getTime(),remain=target-Date.now();
    const vals=remain>0?[Math.floor(remain/86400000),Math.floor(remain/3600000)%24,Math.floor(remain/60000)%60,Math.floor(remain/1000)%60]:[0,0,0,0];
    const labels=['DÍAS','HRS','MIN','SEG'];host.innerHTML=vals.map((v,i)=>`<span><b>${String(v).padStart(i===0?2:2,'0')}</b><small>${labels[i]}</small></span>${i<3?'<i>:</i>':''}`).join('');
  }
  async function submitStudioRelease(event){
    event?.preventDefault();if(!state.client||!state.user||!studioCan(['owner','admin','catalog_editor'])){toast('No tienes permisos para programar lanzamientos.');return;}
    const type=$('studioReleaseType').value,title=$('studioReleaseTitle').value.trim(),artist=$('studioReleaseArtist').value.trim(),description=$('studioReleaseDescription').value.trim(),dateValue=$('studioReleaseAt').value,selected=getSelectedReleaseSongIds(),coverFile=$('studioReleaseCover')?.files?.[0]||null;
    if(!title||!artist||!dateValue){toast('Completa nombre, artista y fecha/hora.');return;}
    if(coverFile&&(!studioFileType(coverFile,'image')||coverFile.size>STUDIO_MAX_IMAGE)){toast('La portada debe ser JPG, PNG o WebP y máximo 8 MB.');return;}
    if(selected.length<1||(type==='single'&&selected.length!==1)||(type==='album'&&selected.length<2)){toast(type==='single'?'Selecciona exactamente una canción.':'Un álbum debe tener al menos dos canciones.');return;}
    const when=new Date(dateValue);if(Number.isNaN(when.getTime())||when.getTime()<=Date.now()){toast('El estreno debe programarse en una fecha futura.');return;}
    const selectedRows=selected.map(id=>state.studio.tracks.find(t=>String(t.id)===String(id))).filter(Boolean);
    if(selectedRows.length!==selected.length||selectedRows.some(t=>t.deleted_at||t.is_active===false)){toast('Hay canciones que ya no están disponibles. Actualiza el catálogo y vuelve a seleccionar.');return;}
    if(type==='album'&&selectedRows.some(t=>String(t.artist||'').trim().toLowerCase()!==artist.trim().toLowerCase())){toast('Para un álbum, todas las canciones seleccionadas deben corresponder al artista indicado.');return;}
    const btn=$('studioReleaseSubmit');btn.disabled=true;btn.textContent='Programando estreno…';let uploadedCover=null;
    try{
      let coverUrl=null;
      if(coverFile){const folder=`studio/releases/${Date.now()}-${Math.random().toString(36).slice(2,8)}`;studioStatus('Subiendo portada del estreno…');uploadedCover=await studioUploadObject('covers',coverFile,studioPath(folder,coverFile),pct=>studioStatus(`Portada del estreno… ${pct}%`));coverUrl=uploadedCover.url;}
      studioStatus('Guardando fecha, hora y canciones del estreno…');
      const {data,error}=await state.client.rpc('vybe_schedule_release_v2',{p_release_type:type,p_title:title,p_artist:artist,p_description:description||null,p_cover_url:coverUrl,p_scheduled_at:when.toISOString(),p_time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',p_song_ids:selected});
      if(error)throw error;await studioLogAction('schedule_release',type==='album'?'album':'single',data,{title,artist,scheduled_at:when.toISOString(),song_ids:selected,custom_cover:!!coverUrl});
      $('studioReleaseForm').reset();updateReleaseCoverPreview();populateReleaseSongPicker();releaseTypeChanged();await loadStudioDashboard();await reloadActiveCatalog();studioStatus(`Lanzamiento programado: ${title}`,'success');toast('¡Estreno programado! El cronómetro ya está activo.');uploadedCover=null;
    }catch(err){if(uploadedCover?.path)await state.client.storage.from('covers').remove([uploadedCover.path]).catch(()=>{});console.error('VYBE release scheduling:',err);studioStatus(`No se pudo programar: ${err.message}`,'error');toast(`Error al programar: ${err.message}`);}
    finally{btn.disabled=false;btn.textContent='Programar estreno ↗';}
  }
  function countdownParts(target){const ms=Math.max(0,target-Date.now());return [Math.floor(ms/86400000),Math.floor(ms/3600000)%24,Math.floor(ms/60000)%60,Math.floor(ms/1000)%60];}
  function renderReleaseCard(r){
    const target=new Date(r.scheduled_at).getTime(),released=target<=Date.now()||r.status==='published',cancelled=r.status==='cancelled';
    const songs=Number(r.song_count)||0,meta=`${r.artist||'Artista'} · ${songs} ${songs===1?'canción':'canciones'}`;
    const nums=(released||cancelled)?[0,0,0,0]:countdownParts(target),labels=['DÍAS','HRS','MIN','SEG'];
    const countdownAttr=(!released&&!cancelled)?`data-release-countdown="${target}"`:'';
    const canManage=!released&&!cancelled&&studioCan(['owner','admin','catalog_editor']);
    return `<article class="release-card" data-release-card="${esc(r.id)}"><div class="release-card-top"><img class="release-card-art" src="${esc(r.cover_url||placeholder)}" alt="" loading="lazy"><div class="release-card-copy"><b>${esc(r.title)}</b><small>${esc(meta)}</small><small>${new Date(r.scheduled_at).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})} · ${esc(r.time_zone||'hora local')}</small></div><span class="release-type-pill">${r.release_type==='album'?'ÁLBUM':'SINGLE'}</span></div><div class="release-card-clock" ${countdownAttr}>${nums.map((n,i)=>`<span><b>${String(n).padStart(2,'0')}</b><small>${labels[i]}</small></span>`).join('')}</div><div class="release-card-bottom"><small>${cancelled?'Cancelado':released?'ESTRENO DISPONIBLE':'ESTRENO PROGRAMADO'}</small><div class="release-card-actions">${canManage?`<button type="button" data-release-edit="${esc(r.id)}">Cambiar fecha</button><button type="button" data-release-publish="${esc(r.id)}">Publicar ahora</button><button type="button" class="release-danger" data-release-cancel="${esc(r.id)}">Cancelar</button>`:''}</div></div></article>`;
  }
  function tickReleaseCountdowns(){document.querySelectorAll('[data-release-countdown]').forEach(host=>{const target=Number(host.dataset.releaseCountdown),parts=countdownParts(target),labels=['DÍAS','HRS','MIN','SEG'];host.innerHTML=parts.map((v,i)=>`<span><b>${String(v).padStart(2,'0')}</b><small>${labels[i]}</small></span>`).join('');if(target<=Date.now()){const card=host.closest('.release-card');const label=card?.querySelector('.release-card-bottom small');if(label)label.textContent='ESTRENO DISPONIBLE';const actions=card?.querySelector('.release-card-actions');if(actions)actions.innerHTML='';}});updateReleasePreview();}
  async function loadStudioReleases(){
    if(!state.client||!state.isAdmin)return;const {data,error}=await state.client.from('vybe_releases').select('id,release_type,title,artist,description,cover_url,scheduled_at,time_zone,status,created_at').order('scheduled_at',{ascending:true}).limit(100);if(error)throw error;
    const ids=(data||[]).map(r=>r.id);let counts={};
    if(ids.length){const {data:links,error:linkError}=await state.client.from('vybe_release_tracks').select('release_id,song_id,position').in('release_id',ids).order('position',{ascending:true});if(linkError)throw linkError;for(const l of links||[])counts[l.release_id]=(counts[l.release_id]||0)+1;}
    const signedReleases=await hydrateTrackRows((data||[]).map(r=>({...r,audio_url:null,canvas_url:null})));state.studio.releases=signedReleases.map(r=>({...r,song_count:counts[r.id]||0}));renderStudioReleases();populateReleaseSongPicker();
  }
  function renderStudioReleases(){
    const host=$('studioReleaseList');if(!host)return;const rows=state.studio.releases||[];
    const sorted=[...rows].sort((a,b)=>new Date(a.scheduled_at)-new Date(b.scheduled_at));host.innerHTML=sorted.length?sorted.map(renderReleaseCard).join(''):'<p class="studio-empty">Todavía no hay estrenos programados. Crea tu primer lanzamiento arriba.</p>';
    if(state.studio.releaseTimer)clearInterval(state.studio.releaseTimer);state.studio.releaseTimer=setInterval(tickReleaseCountdowns,1000);tickReleaseCountdowns();
  }
  async function studioPublishReleaseNow(id){if(!studioCan(['owner','admin','catalog_editor']))return;try{const {error}=await state.client.rpc('vybe_publish_release_now',{p_release_id:id});if(error)throw error;await studioLogAction('publish_release_now','release',id,{});toast('Lanzamiento publicado.');await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo publicar el estreno: ${err.message}`);}}
  async function studioCancelRelease(id){if(!studioCan(['owner','admin','catalog_editor']))return;if(!confirm('¿Cancelar este lanzamiento? Sus canciones quedarán archivadas y ya no aparecerán en el catálogo.'))return;try{const {error}=await state.client.rpc('vybe_cancel_release',{p_release_id:id});if(error)throw error;await studioLogAction('cancel_release','release',id,{});toast('Lanzamiento cancelado.');await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo cancelar el lanzamiento: ${err.message}`);}}
  function studioShowReschedule(id){
    if(!studioCan(['owner','admin','catalog_editor'])){toast('No tienes permiso para cambiar fechas de estrenos.');return;}
    const release=state.studio.releases.find(r=>String(r.id)===String(id));if(!release)return;
    const card=document.querySelector(`[data-release-card="${CSS.escape(String(id))}"]`),host=card?.querySelector('.release-card-actions');if(!host)return;
    const min=localDateTimeValue(new Date(Date.now()+60000)),value=localDateTimeValue(new Date(release.scheduled_at));
    host.innerHTML=`<input class="release-reschedule-input" type="datetime-local" min="${min}" value="${value}" data-release-new-date="${esc(id)}" aria-label="Nueva fecha de estreno"><button type="button" data-release-save-date="${esc(id)}">Guardar</button><button type="button" data-release-cancel-edit="${esc(id)}">Cerrar</button>`;
  }
  async function studioSaveReschedule(id){
    if(!studioCan(['owner','admin','catalog_editor']))return;
    const input=document.querySelector(`[data-release-new-date="${CSS.escape(String(id))}"]`),value=input?.value;
    const when=value?new Date(value):null;if(!when||Number.isNaN(when.getTime())||when.getTime()<=Date.now()){toast('Elige una fecha y hora futura.');return;}
    try{
      const {error}=await state.client.rpc('vybe_reschedule_release',{p_release_id:id,p_scheduled_at:when.toISOString(),p_time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});if(error)throw error;
      await studioLogAction('reschedule_release','release',id,{scheduled_at:when.toISOString()});toast('Fecha del lanzamiento actualizada.');await loadStudioDashboard();await loadUpcomingReleases();
    }catch(err){toast(`No se pudo cambiar la fecha: ${err.message}`);}
  }
  function studioScheduleSong(id){const item=state.studio.tracks.find(x=>String(x.id)===String(id));if(!item)return;if(item.release_id){studioShowReschedule(item.release_id);return;}$('studioReleaseType').value='single';if($('studioReleaseSongSearch'))$('studioReleaseSongSearch').value='';filterReleaseSongPicker();releaseTypeChanged();$('studioReleaseTitle').value=item.title||'';$('studioReleaseArtist').value=item.artist||'';const option=document.querySelector(`#studioReleaseSongPicker [data-release-song][value="${CSS.escape(String(id))}"]`);if(option)option.checked=true;updateReleaseSelectionSummary();const suggested=new Date(Date.now()+24*60*60*1000);$('studioReleaseAt').value=localDateTimeValue(suggested);updateReleasePreview();$('studioReleaseForm').scrollIntoView({behavior:'smooth',block:'center'});$('studioReleaseTitle').focus();toast('Completa la fecha y confirma el estreno.');}
  const STUDIO_ROLE_LABELS={owner:'CREADOR',admin:'Administrador',catalog_editor:'Editor musical',moderator:'MODERADOR',analyst:'Analista'};
  function studioCan(roles){return roles.includes(state.studio.role);}
  function renderStudioAccess(){
    const locked=$('studioLocked'),panel=$('studioAdminPanel');if(!locked||!panel)return;
    locked.hidden=!!state.isAdmin;panel.hidden=!state.isAdmin;
    const tag=$('studioRoleTag');if(tag)tag.textContent=STUDIO_ROLE_LABELS[state.studio.role]||'Equipo VYBE';
    document.querySelectorAll('[data-studio-roles]').forEach(node=>{const allowed=String(node.dataset.studioRoles||'').split(',').map(x=>x.trim());node.hidden=!allowed.includes(state.studio.role);});
    renderDrawerProfile();
  }
  async function checkStudioAccess(){
    state.isAdmin=false;state.studio.role='';if(!state.client||!state.user){renderStudioAccess();return;}
    try{const {data,error}=await state.client.from('vybe_admins').select('user_id,role').eq('user_id',state.user.id).maybeSingle();if(error)throw error;const role=String(data?.role||'');state.studio.role=['owner','admin','catalog_editor','moderator','analyst'].includes(role)?role:'';state.isAdmin=!!data&&!!state.studio.role;}
    catch(err){console.info('VYBE Studio access:',err.message);state.isAdmin=false;state.studio.role='';}
    renderStudioAccess();if(state.isAdmin&&state.currentView==='studio')loadStudioDashboard();
  }
  async function checkArtistAccess(){
    state.isArtist=false;state.artistAccount=null;if(!state.client||!state.user){renderDrawerProfile();return;}
    try{const {data,error}=await state.client.from('vybe_artist_accounts').select('id,user_id,artist_name,status,created_at').eq('user_id',state.user.id).eq('status','active').maybeSingle();if(error)throw error;state.artistAccount=data||null;state.isArtist=!!data;}
    catch(err){console.info('VYBE Artist Center access:',err.message);state.artistAccount=null;state.isArtist=false;}
    renderDrawerProfile();
  }
  async function loadArtistCenter(){
    if(!state.client||!state.user||!state.isArtist||!state.artistAccount)return;
    const h=$('artistCenterHeader');if(h)h.innerHTML=`<div class="profile-card"><div class="profile-avatar">♫</div><div class="profile-copy"><span class="eyebrow">ARTIST CENTER PRIVADO</span><b>${esc(state.artistAccount.artist_name)}</b><small>Cuenta de artista autorizada</small></div><span class="studio-pill is-on">ACTIVO</span></div>`;
    const [songs,requests]=await Promise.all([
      state.client.from('songs').select('id,title,album,genre,is_active,created_at').eq('artist',state.artistAccount.artist_name).is('deleted_at',null).order('created_at',{ascending:false}).limit(100),
      state.client.from('vybe_artist_requests').select('id,request_type,subject,message,status,created_at,staff_note').eq('artist_user_id',state.user.id).order('created_at',{ascending:false}).limit(50)
    ]);
    const sh=$('artistCenterSongs'),rh=$('artistCenterRequests');if(songs.error){if(sh)sh.innerHTML=`<p class="studio-empty">No se pudo consultar el catálogo: ${esc(songs.error.message)}</p>`;}else if(sh){sh.innerHTML=(songs.data||[]).length?songs.data.map(s=>`<article class="studio-module-row"><div><b>${esc(s.title)}</b><small>${esc(s.album||'Sencillo')} · ${esc(s.genre||'Sin género')} · ${s.is_active===false?'Archivada':'Publicada'}</small></div></article>`).join(''):'<p class="studio-empty">Aún no hay canciones vinculadas a este nombre de artista.</p>';}
    if(requests.error){if(rh)rh.innerHTML=`<p class="studio-empty">No se pudieron cargar tus solicitudes: ${esc(requests.error.message)}</p>`;}else if(rh){rh.innerHTML=(requests.data||[]).length?requests.data.map(r=>`<article class="studio-module-row"><div><b>${esc(r.subject)}</b><small>${esc(r.request_type)} · ${esc(r.status)} · ${new Date(r.created_at).toLocaleDateString('es-CO')}${r.staff_note?' · Respuesta: '+esc(r.staff_note):''}</small><small>${esc(r.message)}</small></div></article>`).join(''):'<p class="studio-empty">Todavía no has enviado solicitudes.</p>';}
    studioMetric('artistSongCount',songs.data?.length??'—');studioMetric('artistRequestCount',(requests.data||[]).filter(r=>!['resolved','rejected'].includes(r.status)).length);
  }
  async function submitArtistRequest(event){event.preventDefault();if(!state.client||!state.user||!state.isArtist)return;const request={artist_user_id:state.user.id,artist_account_id:state.artistAccount.id,artist_name:state.artistAccount.artist_name,request_type:$('artistRequestType').value,subject:$('artistRequestSubject').value.trim(),message:$('artistRequestMessage').value.trim()};if(!request.subject||!request.message)return;try{const {error}=await state.client.from('vybe_artist_requests').insert(request);if(error)throw error;$('artistRequestForm').reset();toast('Solicitud enviada al equipo VYBE.');await loadArtistCenter();}catch(err){toast('No se pudo enviar la solicitud: '+err.message);}}
  function studioMetric(id,value){const node=$(id);if(node)node.textContent=String(value??'—');}
  function renderStudioTracks(){
    const host=$('studioCatalogList');if(!host)return;
    const q=(state.studio.search||'').toLocaleLowerCase('es');
    const rows=state.studio.tracks.filter(t=>{
      const deleted=!!t.deleted_at,active=t.is_active!==false,featured=!!t.is_featured,scheduled=!!t.scheduled_at&&new Date(t.scheduled_at)>new Date();
      let pass=state.studio.filter==='trash'?deleted:!deleted&&(state.studio.filter==='all'||(state.studio.filter==='published'&&active&&!scheduled)||(state.studio.filter==='archived'&&!active)||(state.studio.filter==='featured'&&featured)||(state.studio.filter==='scheduled'&&scheduled));
      return pass&&(!q||`${t.title} ${t.artist} ${t.album||''} ${t.genre||''}`.toLocaleLowerCase('es').includes(q));
    });
    host.innerHTML=rows.length?rows.map(t=>{
      const scheduled=!!t.scheduled_at&&new Date(t.scheduled_at)>new Date();
      const status=t.deleted_at?'En papelera':scheduled?'Programada':t.is_active===false?'Archivada':'Publicada';
      const pill=t.deleted_at?'is-off':scheduled?'studio-scheduled':t.is_active===false?'is-off':'is-on';
      const canEdit=studioCan(['owner','admin','catalog_editor']),canPurge=studioCan(['owner','admin']);
      const actions=!canEdit?'':t.deleted_at?`<button data-studio-restore="${esc(t.id)}">Restaurar</button>${canPurge?`<button class="studio-danger" data-studio-purge="${esc(t.id)}">Borrar definitivo</button>`:''}`:`<button data-studio-edit="${esc(t.id)}">Editar</button><button data-studio-feature="${esc(t.id)}">${t.is_featured?'Quitar destaque':'Destacar'}</button><button data-studio-schedule="${esc(t.id)}">${scheduled?'Cambiar fecha':'Programar'}</button><button data-studio-active="${esc(t.id)}">${t.is_active===false?'Republicar':'Despublicar'}</button><button class="studio-danger" data-studio-delete="${esc(t.id)}">Papelera</button>`;
      const selectBox=canEdit&&!t.deleted_at?`<input class="studio-select-song" type="checkbox" data-studio-select-song="${esc(t.id)}" ${state.studio.selectedSongs.has(String(t.id))?'checked':''} aria-label="Seleccionar ${esc(t.title)}">`:'';
      return `<article class="studio-item">${selectBox}<img src="${esc(t.cover_url||placeholder)}" alt="" loading="lazy"><div class="studio-item-info"><b>${esc(t.title)}</b><small>${esc(t.artist)}${t.album?` · ${esc(t.album)}`:''}</small><span class="studio-pill ${pill}">${status}${t.is_featured?' · Destacada':''}</span>${scheduled?`<small>Publicación: ${new Date(t.scheduled_at).toLocaleString('es-CO')}</small>`:''}</div><div class="studio-item-actions">${actions}</div></article>`;
    }).join(''):'<p class="studio-empty">No hay canciones para este filtro en los registros cargados.</p>';
    const count=$('studioCatalogCount');if(count)count.textContent=`${state.studio.tracks.length} de ${state.studio.totalSongs||state.studio.tracks.length} registros cargados`;
    const more=$('studioLoadMoreBtn');if(more)more.hidden=!state.studio.hasMore;const selected=$('studioSelectedCount');if(selected)selected.textContent=`${state.studio.selectedSongs.size} seleccionadas`;
  }
  function renderStudioPlaylists(){
    const host=$('studioPlaylistList');if(!host)return;
    host.innerHTML=state.studio.playlists.length?state.studio.playlists.map(p=>`<article class="studio-admin-row"><div><b>${esc(p.name||'Playlist sin nombre')}</b><small>${p.is_public?'Pública':'Privada'}${p.is_featured?' · Destacada':''}</small></div><button data-studio-playlist-public="${esc(p.id)}">${p.is_public?'Hacer privada':'Hacer pública'}</button><button data-studio-playlist-feature="${esc(p.id)}">${p.is_featured?'Quitar destaque':'Destacar'}</button></article>`).join(''):'<p class="studio-empty">Todavía no hay playlists.</p>';
  }
  async function saveStudioReportNote(reportId){if(!studioCan(['owner','admin','moderator']))return;const input=document.querySelector(`[data-studio-report-note="${CSS.escape(reportId)}"]`),note=input?.value.trim();if(!note){toast('Escribe la nota interna.');return;}const {error}=await state.client.from('vybe_moderation_notes').insert({report_id:reportId,author_id:state.user.id,note});if(error){toast(`No se pudo guardar la nota: ${error.message}`);return;}input.value='';toast('Nota interna guardada.');await studioLogAction('moderation_note','report',reportId,{note_length:note.length});}
  function renderStudioReports(){
    const host=$('studioReportsList');if(!host)return;
    const labels={open:'Abierto',reviewing:'En revisión',resolved:'Resuelto',dismissed:'Descartado'};
    host.innerHTML=state.studio.reports.length?state.studio.reports.map(r=>`<article class="studio-admin-row studio-report"><div><b>${esc(r.reason||'Reporte')} · ${esc(r.reporter_name||'Usuario')}</b><small>Reportado: ${esc(r.reported_name||'Usuario')} · ${esc(r.details||'Sin detalles')} · ${r.created_at?new Date(r.created_at).toLocaleDateString('es-CO'):''}</small><span class="studio-pill">${labels[r.status]||'Abierto'}</span>${r.notes?.length?`<small class="studio-internal-notes">Notas internas: ${r.notes.map(n=>esc(n.note)).join(' · ')}</small>`:''}</div>${studioCan(['owner','admin','moderator'])?`<div class="studio-report-controls"><select data-studio-report-status="${esc(r.id)}"><option value="open" ${r.status==='open'?'selected':''}>Abierto</option><option value="reviewing" ${r.status==='reviewing'?'selected':''}>En revisión</option><option value="resolved" ${r.status==='resolved'?'selected':''}>Resuelto</option><option value="dismissed" ${r.status==='dismissed'?'selected':''}>Descartado</option></select><input type="text" maxlength="1500" placeholder="Nota interna de moderación…" data-studio-report-note="${esc(r.id)}"><button type="button" class="secondary-btn" data-studio-note-save="${esc(r.id)}">Guardar nota</button></div>`:''}</article>`).join(''):'<p class="studio-empty">No hay reportes pendientes.</p>';
  }
  function renderStudioFeedModeration(){
    const posts=$('studioFeedPosts'),comments=$('studioFeedComments');
    if(posts)posts.innerHTML=state.studio.feedPosts.length?state.studio.feedPosts.map(x=>`<article class="studio-admin-row"><div><b>${esc(x.user_name||x.user_id||'Usuario')} · ${x.is_hidden?'Oculta':'Visible'}</b><small>${esc(x.body)} · ${new Date(x.created_at).toLocaleString('es-CO')}</small></div><button data-studio-hide-post="${esc(x.id)}">${x.is_hidden?'Mostrar':'Ocultar'}</button></article>`).join(''):'<p class="studio-empty">No hay publicaciones para revisar.</p>';
    if(comments)comments.innerHTML=state.studio.feedComments.length?state.studio.feedComments.map(x=>`<article class="studio-admin-row"><div><b>${esc(x.user_name||x.user_id||'Usuario')} · ${x.is_hidden?'Oculto':'Visible'}</b><small>${esc(x.body)} · ${new Date(x.created_at).toLocaleString('es-CO')}</small></div><button data-studio-hide-comment="${esc(x.id)}">${x.is_hidden?'Mostrar':'Ocultar'}</button></article>`).join(''):'<p class="studio-empty">No hay comentarios para revisar.</p>';
  }
  function renderStudioUsers(){
    const host=$('studioUsersList');if(!host)return;const q=($('studioUsersSearch')?.value||'').trim().toLowerCase(),filter=$('studioUsersFilter')?.value||'all';
    const list=state.studio.users.filter(u=>{const text=[u.username,u.display_name,u.email].join(' ').toLowerCase();if(q&&!text.includes(q))return false;if(filter==='verified'&&!u.email_confirmed_at)return false;if(filter==='unverified'&&u.email_confirmed_at)return false;if(['creator','moderator','client'].includes(filter)&&u.rank!==filter)return false;if(filter==='suspended'&&u.account_status!=='suspended')return false;if(filter==='blocked'&&u.account_status!=='blocked')return false;return true;});
    host.innerHTML=list.length?list.map(u=>`<article class="studio-user-card"><div class="studio-user-main"><span class="studio-user-avatar">${esc((u.display_name||u.username||'V').slice(0,1).toUpperCase())}</span><div><b>${esc(u.display_name||u.username||'Usuario')} ${rankBadgeMarkup(u.rank,u.user_id)}</b><small>@${esc(u.username||'sin_usuario')} · ${esc(u.email||'correo no disponible')}</small><small>Registro: ${u.created_at?new Date(u.created_at).toLocaleDateString('es-CO'):'—'} · Último acceso: ${u.last_sign_in_at?new Date(u.last_sign_in_at).toLocaleString('es-CO'):'Nunca'}</small><span class="studio-user-status ${u.email_confirmed_at?'verified':'unverified'}">${u.email_confirmed_at?'Correo verificado':'Correo sin verificar'} · ${esc(u.account_status||'active')}</span></div></div><div class="studio-user-controls"><label>Rango<select data-studio-user-rank="${esc(u.user_id)}"><option value="client" ${u.rank==='client'?'selected':''}>CLIENTE</option><option value="moderator" ${u.rank==='moderator'?'selected':''}>MODERADOR</option><option value="creator" disabled ${u.rank==='creator'?'selected':''}>CREADOR (protegido)</option></select></label><button class="secondary-btn" data-studio-rank-save="${esc(u.user_id)}">Guardar rango</button><label>Estado<select data-studio-user-status="${esc(u.user_id)}"><option value="active" ${u.account_status==='active'?'selected':''}>Activo</option><option value="suspended" ${u.account_status==='suspended'?'selected':''}>Suspendido</option><option value="blocked" ${u.account_status==='blocked'?'selected':''}>Bloqueado</option></select></label><button class="secondary-btn" data-studio-status-save="${esc(u.user_id)}">Aplicar estado</button><button class="secondary-btn" data-profile-open="${esc(u.user_id)}">Ver perfil</button></div></article>`).join(''):'<p class="studio-empty">No hay usuarios para este filtro.</p>';
  }
  async function studioSaveUserRank(id){if(!studioCan(['owner']))return;const select=document.querySelector(`[data-studio-user-rank="${CSS.escape(id)}"]`);const rank=select?.value;if(!rank)return;if(!confirm(`¿Cambiar el rango de esta cuenta a ${rank.toUpperCase()}?`))return;try{const {error}=await state.client.rpc('vybe_assign_user_rank',{p_user_id:id,p_rank:rank});if(error)throw error;await studioLogAction('assign_public_rank','user',id,{rank});toast('Rango actualizado.');const users=await state.client.rpc('vybe_studio_users',{p_limit:250});if(users.error)throw users.error;state.studio.users=users.data||[];renderStudioUsers();}catch(err){toast(`No se pudo cambiar el rango: ${err.message}`);}}
  async function studioSaveUserStatus(id){if(!studioCan(['owner']))return;const select=document.querySelector(`[data-studio-user-status="${CSS.escape(id)}"]`),status=select?.value;if(!status)return;const reason=prompt('Motivo interno (opcional):')||'';if(!confirm(`¿Aplicar el estado ${status.toUpperCase()} a esta cuenta?`))return;try{const {error}=await state.client.rpc('vybe_studio_set_account_status',{p_user_id:id,p_status:status,p_reason:reason});if(error)throw error;toast('Estado interno actualizado.');const users=await state.client.rpc('vybe_studio_users',{p_limit:250});if(users.error)throw users.error;state.studio.users=users.data||[];renderStudioUsers();}catch(err){toast(`No se pudo cambiar el estado: ${err.message}`);}}
  function renderStudioAdmins(){
    const host=$('studioStaffList');if(!host)return;
    host.innerHTML=state.studio.admins.length?state.studio.admins.map(a=>`<article class="studio-admin-row"><div><b>${esc(a.display_name||a.username||a.user_id)}</b><small>@${esc(a.username||'sin_usuario')} · ${esc(STUDIO_ROLE_LABELS[a.role]||a.role)}</small></div>${a.role==='owner'?'<span class="studio-role">Propietario protegido</span>':`<button class="studio-danger" data-studio-remove-admin="${esc(a.user_id)}">Retirar acceso</button>`}</article>`).join(''):'<p class="studio-empty">No hay miembros administrativos.</p>';
  }
  function renderStudioAudit(){const host=$('studioAuditList');if(!host)return;host.innerHTML=state.studio.audit.length?state.studio.audit.map(a=>`<article class="studio-admin-row studio-audit"><div><b>${esc(a.action)} · ${esc(a.entity)}</b><small>${esc(a.admin_name||a.admin_id)} · ${new Date(a.created_at).toLocaleString('es-CO')} · ${esc(a.entity_id||'')}</small></div></article>`).join(''):'<p class="studio-empty">Todavía no hay acciones registradas.</p>';}
  function renderStudioTopTracks(){const host=$('studioTopTracks');if(!host)return;host.innerHTML=state.studio.topTracks.length?state.studio.topTracks.map((t,i)=>`<article class="studio-admin-row"><div><b>${i+1}. ${esc(t.song_title||'Canción')}</b><small>${esc(t.artist||'')} · ${Math.floor((Number(t.listened_seconds)||0)/60)} min acumulados · ${Number(t.listen_blocks)||0} bloques de escucha</small></div></article>`).join(''):'<p class="studio-empty">Aún no hay datos agregados suficientes.</p>';}
  async function studioLogAction(action,entity,entityId,details={}){try{if(!state.client||!state.user||!state.isAdmin)return;const {error}=await state.client.from('vybe_admin_audit').insert({admin_id:state.user.id,action,entity,entity_id:String(entityId??''),details});if(error)console.info('VYBE audit:',error.message);}catch(err){console.info('VYBE audit:',err.message);}}
  async function loadStudioMore(){
    if(!state.client||!state.isAdmin||!state.studio.hasMore)return;
    const btn=$('studioLoadMoreBtn');if(btn){btn.disabled=true;btn.textContent='Cargando…';}
    try{const from=state.studio.nextOffset,to=from+99;const {data,error,count}=await state.client.from('songs').select('id,title,artist,album,genre,audio_url,cover_url,canvas_url,duration_seconds,lyrics_lrc,is_featured,is_active,scheduled_at,deleted_at,release_id,source_filename,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).range(from,to);if(error)throw error;state.studio.tracks.push(...await hydrateTrackRows(data||[]));state.studio.nextOffset=to+1;state.studio.totalSongs=count??state.studio.totalSongs;state.studio.hasMore=state.studio.nextOffset<state.studio.totalSongs;renderStudioTracks();}catch(err){toast(`No se pudieron cargar más canciones: ${err.message}`);}finally{if(btn){btn.disabled=false;btn.textContent='Cargar más canciones';}}
  }
  const PHASE8_FLAG_LABELS={social:'VYBE Social',arcade:'VYBE Arcade',ai_dj:'AI DJ',maintenance:'Modo mantenimiento',artist_center:'VYBE Artist Center',support:'VYBE Support',experiments:'VYBE Experiments'};
function renderPhase8Flags(){const hosts=[$('phase8FeatureFlags'),$('studioAdvancedFeatureFlags')].filter(Boolean);if(!hosts.length)return;const markup=state.studio.phase8Flags.length?state.studio.phase8Flags.map(f=>`<label class="setting-row phase8-flag-row"><span><b>${esc(PHASE8_FLAG_LABELS[f.flag]||f.flag)}</b><small>${f.flag==='maintenance'?'Muestra aviso de mantenimiento a los usuarios':'Activar o pausar esta sección de VYBE'}</small></span><input type="checkbox" data-phase8-flag="${esc(f.flag)}" ${f.enabled?'checked':''}></label>`).join(''):'<p class="studio-empty">No se pudieron cargar los interruptores. Comprueba la migración de Fase 8 y 5.5.</p>';hosts.forEach(h=>h.innerHTML=markup);}
  function renderPhase8Announcements(){const host=$('phase8AnnouncementsList');if(!host)return;host.innerHTML=state.studio.phase8Announcements.length?state.studio.phase8Announcements.map(a=>`<article class="studio-admin-row"><div><b>${esc(a.title)}</b><small>${esc(a.body)} · ${a.active?'Activo':'Pausado'}</small></div><button data-phase8-announcement-toggle="${esc(a.id)}" data-active="${a.active?'1':'0'}">${a.active?'Pausar':'Activar'}</button></article>`).join(''):'<p class="studio-empty">Todavía no hay anuncios.</p>';}
  function renderPhase8Appeals(){const host=$('phase8AppealsList');if(!host)return;host.innerHTML=state.studio.phase8Appeals.length?state.studio.phase8Appeals.map(a=>`<article class="studio-admin-row"><div><b>${esc(a.subject)}</b><small>${esc(a.message)} · ${a.created_at?new Date(a.created_at).toLocaleString('es-CO'):''}</small></div><select data-phase8-appeal-status="${esc(a.id)}"><option value="new" ${a.status==='new'?'selected':''}>Nuevo</option><option value="reviewing" ${a.status==='reviewing'?'selected':''}>En revisión</option><option value="resolved" ${a.status==='resolved'?'selected':''}>Resuelto</option><option value="rejected" ${a.status==='rejected'?'selected':''}>Rechazado</option></select></article>`).join(''):'<p class="studio-empty">No hay apelaciones pendientes.</p>';}
  function renderPhase8BlockedWords(){const host=$('phase8BlockedWordsList');if(!host)return;host.innerHTML=state.studio.phase8BlockedWords.length?state.studio.phase8BlockedWords.map(w=>`<article class="studio-admin-row"><div><b>${esc(w.phrase)}</b><small>${w.active?'Activa':'Pausada'}</small></div><button data-phase8-word-toggle="${esc(w.id)}" data-active="${w.active?'1':'0'}">${w.active?'Pausar':'Activar'}</button><button class="studio-danger" data-phase8-word-remove="${esc(w.id)}">Eliminar</button></article>`).join(''):'<p class="studio-empty">Lista de palabras vacía.</p>';}
  function formatBytes(bytes){const n=Number(bytes)||0;if(!n)return '0 B';const units=['B','KB','MB','GB','TB'];const i=Math.min(units.length-1,Math.floor(Math.log(n)/Math.log(1024)));return `${(n/Math.pow(1024,i)).toFixed(i>1?1:0)} ${units[i]}`;}
  async function loadPhase8Metrics(){if(!state.client||!studioCan(['owner','admin','analyst']))return;const {data,error}=await state.client.rpc('vybe_phase8_metrics');if(error)throw error;const m=data||{};for(const [id,value] of [['phase8UsersTotal',m.users_total],['phase8UsersVerified',m.users_verified],['phase8UsersNew',m.users_new_7d],['phase8UsersActive',m.users_active_7d],['phase8Minutes',m.listened_minutes_7d],['phase8Storage',formatBytes(m.storage_bytes)]])if($(id))$(id).textContent=Number.isFinite(Number(value))?Number(value).toLocaleString('es-CO'):String(value??'—');}
  async function loadPhase8StudioPanels(){if(!state.client||!state.isAdmin)return;const role=state.studio.role;const jobs=[];if(studioCan(['owner']))jobs.push(state.client.from('vybe_feature_flags').select('*').order('flag'),state.client.from('vybe_announcements').select('*').order('created_at',{ascending:false}).limit(30),state.client.from('vybe_blocked_words').select('*').order('phrase'));if(studioCan(['owner','admin','moderator']))jobs.push(state.client.from('vybe_moderation_appeals').select('*').order('created_at',{ascending:false}).limit(50));let i=0;try{if(studioCan(['owner'])){const flags=await jobs[i++];if(!flags.error)state.studio.phase8Flags=flags.data||[];const announcements=await jobs[i++];if(!announcements.error)state.studio.phase8Announcements=announcements.data||[];const words=await jobs[i++];if(!words.error)state.studio.phase8BlockedWords=words.data||[];}if(studioCan(['owner','admin','moderator'])){const appeals=await jobs[i++];if(!appeals.error)state.studio.phase8Appeals=appeals.data||[];}renderPhase8Flags();renderPhase8Announcements();renderPhase8BlockedWords();renderPhase8Appeals();}catch(err){console.info('VYBE phase 8 Studio:',err.message);}if(studioCan(['owner','admin','analyst'])){try{await loadPhase8Metrics();}catch(err){console.info('VYBE phase 8 metrics:',err.message);}}}
  async function loadHomeAnnouncements(){if(!state.client||!state.user)return;const host=$('homeAnnouncements');if(!host)return;try{const {data,error}=await state.client.from('vybe_announcements').select('id,title,body,starts_at,ends_at').eq('active',true).lte('starts_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(3);if(error)throw error;host.innerHTML=(data||[]).map(a=>`<article class="home-announcement"><span class="eyebrow">VYBE UPDATE</span><b>${esc(a.title)}</b><p>${esc(a.body)}</p></article>`).join('');host.hidden=!(data||[]).length;}catch(err){host.hidden=true;console.info('VYBE announcements:',err.message);}}
  async function loadFeatureFlags(){if(!state.client||!state.user)return;try{const {data,error}=await state.client.from('vybe_feature_flags').select('flag,enabled,message');if(error)throw error;const flags={};for(const f of data||[])flags[f.flag]=f.enabled;state.featureFlags=flags;const socialOff=flags.social===false,arcadeOff=flags.arcade===false,djOff=flags.ai_dj===false;const artistOff=flags.artist_center===false;const artistEntry=$('drawerArtistEntry');if(artistEntry)artistEntry.hidden=!state.isArtist||artistOff;document.querySelectorAll('[data-drawer-action="support"]').forEach(n=>n.hidden=flags.support===false);document.querySelectorAll('[data-go="social"],[data-modal-go="social"],[data-drawer-action="social"]').forEach(n=>n.hidden=socialOff);document.querySelectorAll('[data-go="arcade"],[data-view="arcade"]').forEach(n=>n.hidden=arcadeOff);document.querySelectorAll('[data-go="dj"],[data-view="dj"],[data-modal-go="dj"]').forEach(n=>n.hidden=djOff);if(arcadeOff&&state.currentView==='arcade')showView('home');if(djOff&&state.currentView==='dj')showView('home');if(artistOff&&state.currentView==='artistCenter')showView('home');if(flags.support===false){document.querySelectorAll('[data-drawer-action="support"]').forEach(n=>n.hidden=true);}const banner=$('homeMaintenanceBanner');if(flags.maintenance===true&&state.studio.role!=='owner'){if(!banner){const el=document.createElement('div');el.id='homeMaintenanceBanner';el.className='home-announcement maintenance';el.innerHTML='<b>VYBE está en mantenimiento</b><p>Algunas funciones pueden estar temporalmente pausadas.</p>';$('homeAnnouncements')?.before(el);}}else banner?.remove();}catch(err){console.info('VYBE feature flags:',err.message);}}
  async function savePhase8Flag(flag,enabled){if(!studioCan(['owner']))return;const {error}=await state.client.from('vybe_feature_flags').upsert({flag,enabled,updated_by:state.user.id,updated_at:new Date().toISOString()},{onConflict:'flag'});if(error){toast('No se pudo guardar: '+error.message);return;}const found=state.studio.phase8Flags.find(x=>x.flag===flag);if(found)found.enabled=enabled;else state.studio.phase8Flags.push({flag,enabled});renderPhase8Flags();await loadFeatureFlags();await studioLogAction('feature_flag','feature',flag,{enabled});toast('Función actualizada.');}
  async function togglePhase8Announcement(id,active){const {error}=await state.client.from('vybe_announcements').update({active}).eq('id',id);if(error){toast(error.message);return;}await loadPhase8StudioPanels();await loadHomeAnnouncements();toast(active?'Anuncio activado.':'Anuncio pausado.');}
  async function updatePhase8Appeal(id,status){const {error}=await state.client.from('vybe_moderation_appeals').update({status,updated_at:new Date().toISOString()}).eq('id',id);if(error)toast(error.message);else{toast('Apelación actualizada.');await loadPhase8StudioPanels();}}
  async function togglePhase8Word(id,active){const {error}=await state.client.from('vybe_blocked_words').update({active}).eq('id',id);if(error)toast(error.message);else await loadPhase8StudioPanels();}
  async function addPhase8BlockedWord(event){event.preventDefault();if(!studioCan(['owner']))return;const phrase=$('phase8BlockedWordInput').value.trim().toLowerCase();if(phrase.length<2){toast('Escribe al menos dos caracteres.');return;}const {error}=await state.client.from('vybe_blocked_words').insert({phrase,created_by:state.user.id});if(error){toast('No se pudo añadir: '+error.message);return;}$('phase8BlockedWordForm').reset();await loadPhase8StudioPanels();toast('Palabra añadida al filtro.');}
  async function addPhase8Announcement(event){event.preventDefault();if(!studioCan(['owner']))return;const title=$('phase8AnnouncementTitle').value.trim(),body=$('phase8AnnouncementBody').value.trim();if(!title||!body)return;const {error}=await state.client.from('vybe_announcements').insert({title,body,created_by:state.user.id,active:true});if(error){toast('No se pudo publicar: '+error.message);return;}$('phase8AnnouncementForm').reset();await loadPhase8StudioPanels();await loadHomeAnnouncements();toast('Anuncio publicado en Inicio.');}
  async function exportStudioUsersCSV(){if(!studioCan(['owner']))return;try{const {data,error}=await state.client.rpc('vybe_studio_users',{p_limit:500});if(error)throw error;const rows=data||[];const cols=['user_id','email','username','display_name','created_at','last_sign_in_at','email_confirmed_at','rank','account_status'];const quote=v=>`"${String(v??'').replace(/"/g,'""')}"`;const csv=[cols.join(','),...rows.map(r=>cols.map(c=>quote(r[c])).join(','))].join('\r\n');downloadStudioBlob(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),`vybe-usuarios-${new Date().toISOString().slice(0,10)}.csv`);toast(`Exportados ${rows.length} usuarios.`);await studioLogAction('export_users_csv','users','all',{rows:rows.length});}catch(err){toast('No se pudo exportar: '+err.message);}}

  async function loadStudioDashboard(){
    if(!state.client||!state.user||!state.isAdmin)return;
    const refresh=$('studioRefreshBtn');if(refresh)refresh.disabled=true;
    studioStatus('Actualizando el centro de administración…');
    try{
      const canCatalog=studioCan(['owner','admin','catalog_editor','analyst']);
      const jobs=[
        canCatalog?state.client.from('songs').select('id,title,artist,album,genre,audio_url,cover_url,canvas_url,duration_seconds,lyrics_lrc,is_featured,is_active,scheduled_at,deleted_at,release_id,source_filename,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).range(0,99):Promise.resolve({data:[],error:null,count:0}),
        state.client.rpc('vybe_admin_metrics'),
        state.client.from('vybe_admin_audit').select('id,admin_id,action,entity,entity_id,details,created_at').order('created_at',{ascending:false}).limit(30)
      ];
      const canPlaylist=studioCan(['owner','admin']),canReports=studioCan(['owner','admin','moderator','analyst']),canTop=studioCan(['owner','admin','analyst']),isOwner=studioCan(['owner']);
      jobs.push(canPlaylist?state.client.from('playlists').select('id,name,user_id,is_public,is_featured,created_at').order('created_at',{ascending:false}).limit(100):Promise.resolve({data:[],error:null}));
      jobs.push(canReports?state.client.from('user_reports').select('id,reporter_id,reported_user_id,reason,details,status,created_at').order('created_at',{ascending:false}).limit(50):Promise.resolve({data:[],error:null}));
      const canModerate=studioCan(['owner','admin','moderator']);
      jobs.push(canModerate?state.client.from('feed_posts').select('id,user_id,body,created_at,is_hidden,moderation_note').order('created_at',{ascending:false}).limit(30):Promise.resolve({data:[],error:null}));
      jobs.push(canModerate?state.client.from('feed_post_comments').select('id,post_id,user_id,body,created_at,is_hidden,moderation_note').order('created_at',{ascending:false}).limit(40):Promise.resolve({data:[],error:null}));
      jobs.push(canTop?state.client.rpc('vybe_admin_top_tracks',{p_days:30}):Promise.resolve({data:[],error:null}));
      jobs.push(isOwner?state.client.from('vybe_admins').select('user_id,role,created_at').order('created_at',{ascending:true}):Promise.resolve({data:[],error:null}));
      jobs.push(state.client.from('vybe_releases').select('id,release_type,title,artist,description,cover_url,scheduled_at,time_zone,status,created_at').order('scheduled_at',{ascending:true}).limit(100));
      const [songs,metrics,audit,playlists,reports,feedPosts,feedComments,topTracks,admins,releases]=await Promise.all(jobs);
      for(const r of [songs,metrics,audit,playlists,reports,feedPosts,feedComments,topTracks,admins,releases])if(r.error)throw r.error;
      state.studio.tracks=await hydrateTrackRows(songs.data||[]);state.studio.nextOffset=100;state.studio.totalSongs=songs.count??state.studio.tracks.length;state.studio.hasMore=state.studio.nextOffset<state.studio.totalSongs;
      state.studio.playlists=playlists.data||[];state.studio.reports=reports.data||[];state.studio.feedPosts=feedPosts.data||[];state.studio.feedComments=feedComments.data||[];state.studio.audit=audit.data||[];state.studio.topTracks=topTracks.data||[];state.studio.admins=admins.data||[];state.studio.releases=(releases.data||[]);
      const releaseIds=state.studio.releases.map(r=>r.id);if(releaseIds.length){const links=await state.client.from('vybe_release_tracks').select('release_id,song_id').in('release_id',releaseIds);if(links.error)throw links.error;const counts={};for(const link of links.data||[])counts[link.release_id]=(counts[link.release_id]||0)+1;state.studio.releases=state.studio.releases.map(r=>({...r,song_count:counts[r.id]||0}));}
      const m=metrics.data||{};
      studioMetric('studioMetricSongs',m.songs_total??state.studio.totalSongs);studioMetric('studioMetricPublished',m.songs_published??'—');studioMetric('studioMetricPlaylists',m.playlists_total??state.studio.playlists.length);studioMetric('studioMetricMinutes',m.listened_minutes_30d??'—');studioMetric('studioMetricListeners',m.listeners_30d??'—');studioMetric('studioMetricReports',m.reports_open??state.studio.reports.length);
      {const ids=[...new Set([...state.studio.reports.flatMap(r=>[r.reporter_id,r.reported_user_id]),...state.studio.feedPosts.map(r=>r.user_id),...state.studio.feedComments.map(r=>r.user_id)].filter(Boolean))];if(ids.length){const profiles=await state.client.from('profiles').select('id,username,display_name').in('id',ids);const map=new Map((profiles.data||[]).map(p=>[p.id,p.display_name||p.username||'Usuario']));state.studio.reports=state.studio.reports.map(r=>({...r,reporter_name:map.get(r.reporter_id)||'Usuario',reported_name:map.get(r.reported_user_id)||'Usuario'}));state.studio.feedPosts=state.studio.feedPosts.map(r=>({...r,user_name:map.get(r.user_id)||'Usuario'}));state.studio.feedComments=state.studio.feedComments.map(r=>({...r,user_name:map.get(r.user_id)||'Usuario'}));}}
      if(canReports&&state.studio.reports.length){try{const reportIds=state.studio.reports.map(r=>r.id);const notes=await state.client.from('vybe_moderation_notes').select('id,report_id,note,author_id,created_at').in('report_id',reportIds).order('created_at',{ascending:false});if(!notes.error){const byReport=new Map();for(const n of notes.data||[]){if(!byReport.has(n.report_id))byReport.set(n.report_id,[]);byReport.get(n.report_id).push(n);}state.studio.reports=state.studio.reports.map(r=>({...r,notes:byReport.get(r.id)||[]}));}}catch(noteErr){console.info('VYBE moderation notes:',noteErr.message);}}
      if(isOwner&&state.studio.admins.length){const ids=state.studio.admins.map(a=>a.user_id);const profiles=await state.client.from('profiles').select('id,username,display_name').in('id',ids);const map=new Map((profiles.data||[]).map(p=>[p.id,p]));state.studio.admins=state.studio.admins.map(a=>({...a,...map.get(a.user_id)}));}
      if(state.studio.audit.length){const ids=[...new Set(state.studio.audit.map(a=>a.admin_id))];const profiles=await state.client.from('profiles').select('id,username,display_name').in('id',ids);const map=new Map((profiles.data||[]).map(p=>[p.id,p.display_name||p.username||'Equipo VYBE']));state.studio.audit=state.studio.audit.map(a=>({...a,admin_name:map.get(a.admin_id)||'Equipo VYBE'}));}
      if(isOwner){try{const users=await state.client.rpc('vybe_studio_users',{p_limit:250});if(users.error)throw users.error;state.studio.users=users.data||[];renderStudioUsers();}catch(usersErr){state.studio.users=[];const usersHost=$('studioUsersList');if(usersHost)usersHost.innerHTML=`<p class="studio-empty">Directorio no disponible: ${esc(usersErr.message)}. Ejecuta VYBE_PHASE_8_PROFILE_RANKS_ADMIN.sql.</p>`;}}
      await loadPhase8StudioPanels();
      await loadAdvancedStudioModules();
      renderStudioTracks();renderStudioPlaylists();renderStudioReports();renderStudioFeedModeration();renderStudioAdmins();renderStudioAudit();renderStudioTopTracks();populateReleaseSongPicker();renderStudioReleases();studioStatus('Centro de administración actualizado.','success');
    }catch(err){console.error('VYBE Studio dashboard:',err);studioStatus(`No se pudo cargar el panel: ${err.message||'revisa la migración NEXUS 4.1'}`,'error');toast('No se pudo actualizar VYBE Studio. Ejecuta la migración 4.1 y vuelve a intentarlo.');}
    finally{if(refresh)refresh.disabled=false;}
  }
  async function runStudioHealth(){
    const host=$('studioHealth');if(!host||!state.client||!state.isAdmin)return;host.dataset.state='loading';host.innerHTML='<span class="studio-health-dot"></span><span>Comprobando base de datos y sesión…</span>';
    const started=performance.now();try{const [db,metrics]=await Promise.all([state.client.from('vybe_admin_audit').select('id',{head:true,count:'exact'}),state.client.rpc('vybe_admin_metrics')]);if(db.error)throw db.error;if(metrics.error)throw metrics.error;const ms=Math.round(performance.now()-started);host.dataset.state='ok';host.innerHTML=`<span class="studio-health-dot"></span><span>Base de datos: conectada · Auth: activa · Rol: ${esc(STUDIO_ROLE_LABELS[state.studio.role]||state.studio.role)} · Respuesta: ${ms} ms</span>`;studioLogAction('health_check','system','supabase',{response_ms:ms});}catch(err){host.dataset.state='error';host.innerHTML=`<span class="studio-health-dot"></span><span>Comprobación fallida: ${esc(err.message||'Error de conexión')}</span>`;}
  }
  // VYBE 5.5 · módulos avanzados
  function moduleMessage(hostId,msg){const h=$(hostId);if(h)h.innerHTML=`<p class="studio-empty">${esc(msg)}</p>`;}
  async function listStudioBucket(bucket,maxFiles=160){
    const out=[];const walk=async(prefix='',depth=0)=>{if(out.length>=maxFiles||depth>3)return;const {data,error}=await state.client.storage.from(bucket).list(prefix,{limit:100,sortBy:{column:'created_at',order:'desc'}});if(error)throw error;for(const entry of data||[]){if(out.length>=maxFiles)break;const path=prefix?`${prefix}/${entry.name}`:entry.name;const isFolder=entry.id===null&&(!entry.metadata||Object.keys(entry.metadata).length===0);if(isFolder){if(depth<3)await walk(path,depth+1);continue;}out.push({bucket,path,name:entry.name,created_at:entry.created_at||entry.updated_at||null,size:Number(entry.metadata?.size)||0,mime:entry.metadata?.mimetype||entry.metadata?.contentType||''});}};await walk();return out;
  }
  function renderStudioAssets(){const host=$('studioAssetsList');if(!host)return;const rows=state.studio.assets||[];host.innerHTML=rows.length?rows.map(a=>`<article class="studio-module-row"><div><b>${esc(a.name)}</b><small>${esc(a.bucket)} · ${esc(a.path)} · ${formatBytes(a.size)}${a.created_at?' · '+new Date(a.created_at).toLocaleDateString('es-CO'):''}</small></div><button type="button" class="studio-preview-btn" data-asset-preview="${esc(a.bucket)}" data-asset-path="${esc(a.path)}">Vista previa</button></article>`).join(''):'<p class="studio-empty">No se encontraron archivos en los buckets accesibles.</p>';}
  async function loadStudioAssets(){if(!studioCan(['owner','admin','catalog_editor']))return;const host=$('studioAssetsList');if(host)host.innerHTML='<p class="studio-empty">Escaneando almacenamiento…</p>';try{const buckets=await Promise.all(['audio','covers','canvas'].map(async b=>({bucket:b,rows:await listStudioBucket(b)})));state.studio.assets=buckets.flatMap(x=>x.rows);for(const [id,b] of [['assetAudioCount','audio'],['assetCoverCount','covers'],['assetCanvasCount','canvas']])studioMetric(id,state.studio.assets.filter(x=>x.bucket===b).length);studioMetric('assetTotalSize',formatBytes(state.studio.assets.reduce((n,x)=>n+x.size,0)));renderStudioAssets();await studioLogAction('asset_inventory','storage','audio-covers-canvas',{files:state.studio.assets.length});}catch(err){moduleMessage('studioAssetsList','No se pudo listar Storage: '+err.message);}}
  async function uploadStudioAsset(e){e.preventDefault();if(!studioCan(['owner','admin','catalog_editor']))return;const bucket=$('studioAssetBucket').value,file=$('studioAssetFile').files?.[0];if(!file)return;const kind=bucket==='audio'?'audio':bucket==='covers'?'image':'video',max=bucket==='audio'?STUDIO_MAX_AUDIO:bucket==='covers'?STUDIO_MAX_IMAGE:STUDIO_MAX_CANVAS;if(!studioFileType(file,kind)||file.size>max){toast(`Archivo no válido para ${bucket} o supera el límite de ${formatBytes(max)}.`);return;}const btn=$('studioAssetUploadForm').querySelector('button[type=submit]');if(btn){btn.disabled=true;btn.textContent='Subiendo…';}try{const folder=`studio/assets/${bucket}/${new Date().toISOString().slice(0,10)}`;const asset=await studioUploadObject(bucket,file,studioPath(folder,file),pct=>{if(btn)btn.textContent=`Subiendo ${pct}%`;});await studioLogAction('upload_asset','storage',asset.path,{bucket,size:file.size,name:file.name});$('studioAssetUploadForm').reset();await loadStudioAssets();toast('Archivo subido a Storage. Vincúlalo desde el editor si corresponde.');}catch(err){toast('No se pudo subir el recurso: '+err.message);}finally{if(btn){btn.disabled=false;btn.textContent='Subir a Storage';}}}
  async function previewStudioAsset(bucket,path){if(!['audio','covers','canvas'].includes(bucket)||!state.client)return;try{const {data,error}=await state.client.storage.from(bucket).createSignedUrl(path,600);if(error)throw error;const url=data?.signedUrl;if(!url)throw new Error('No se generó el enlace firmado.');let media='';if(bucket==='covers')media=`<img class="studio-asset-preview" src="${esc(url)}" alt="Vista previa">`;else if(bucket==='audio')media=`<audio class="studio-asset-preview" controls src="${esc(url)}"></audio>`;else media=`<video class="studio-asset-preview" controls playsinline src="${esc(url)}"></video>`;setModal(`<span class="eyebrow">VYBE ASSET MANAGER · ${esc(bucket.toUpperCase())}</span><h2>${esc(path.split('/').pop())}</h2>${media}<p class="modal-help">Enlace privado temporal: caduca en 10 minutos.</p>`);}catch(err){toast('No se pudo abrir el archivo: '+err.message);}}
  async function loadStudioArtists(){if(!studioCan(['owner','admin']))return;const [accounts,requests]=await Promise.all([state.client.from('vybe_artist_accounts').select('id,user_id,artist_name,status,created_at').order('created_at',{ascending:false}).limit(200),state.client.from('vybe_artist_requests').select('id,artist_user_id,artist_name,request_type,subject,message,status,staff_note,created_at').order('created_at',{ascending:false}).limit(80)]);if(accounts.error)throw accounts.error;if(requests.error)throw requests.error;state.studio.artistAccounts=accounts.data||[];state.studio.artistRequests=requests.data||[];renderStudioArtists();}
  function renderStudioArtists(){const a=$('studioArtistAccounts'),r=$('studioArtistRequests');if(a)a.innerHTML=state.studio.artistAccounts.length?state.studio.artistAccounts.map(x=>`<article class="studio-module-row"><div><b>${esc(x.artist_name)}</b><small>Usuario: ${esc(x.user_id)} · ${esc(x.status)}</small></div>${x.status==='active'?`<button class="studio-danger" data-artist-revoke="${esc(x.id)}">Retirar</button>`:`<button data-artist-activate="${esc(x.id)}">Reactivar</button>`}</article>`).join(''):'<p class="studio-empty">No hay artistas autorizados todavía.</p>';if(r)r.innerHTML=state.studio.artistRequests.length?state.studio.artistRequests.map(x=>`<article class="studio-module-row"><div><b>${esc(x.subject)}</b><small>${esc(x.artist_name||'Artista')} · ${esc(x.request_type)} · ${new Date(x.created_at).toLocaleString('es-CO')}</small><small>${esc(x.message)}</small><small>Estado: ${esc(x.status)}</small><input maxlength="500" placeholder="Nota para el artista" data-artist-note="${esc(x.id)}" value="${esc(x.staff_note||'')}"></div><select data-artist-request-status="${esc(x.id)}"><option value="new" ${x.status==='new'?'selected':''}>Nueva</option><option value="reviewing" ${x.status==='reviewing'?'selected':''}>En revisión</option><option value="resolved" ${x.status==='resolved'?'selected':''}>Resuelta</option><option value="rejected" ${x.status==='rejected'?'selected':''}>Rechazada</option></select><button data-artist-request-save="${esc(x.id)}">Guardar</button></article>`).join(''):'<p class="studio-empty">No hay solicitudes de artistas.</p>';}
  async function assignStudioArtist(e){e.preventDefault();if(!studioCan(['owner','admin']))return;const username=$('studioArtistUsername').value.trim().replace(/^@/,'').toLowerCase(),artistName=$('studioArtistName').value.trim();try{const profile=await state.client.from('profiles').select('id').eq('username',username).maybeSingle();if(profile.error)throw profile.error;if(!profile.data)throw new Error('No se encontró ese usuario.');const {error}=await state.client.from('vybe_artist_accounts').upsert({user_id:profile.data.id,artist_name:artistName,status:'active',created_by:state.user.id},{onConflict:'user_id'});if(error)throw error;$('studioArtistAssignForm').reset();await studioLogAction('grant_artist_access','artist',profile.data.id,{artist_name:artistName});await loadStudioArtists();toast('Artist Center autorizado.');}catch(err){toast('No se pudo autorizar: '+err.message);}}
  async function saveArtistRequest(id){if(!studioCan(['owner','admin']))return;const status=document.querySelector(`[data-artist-request-status="${CSS.escape(id)}"]`)?.value,note=document.querySelector(`[data-artist-note="${CSS.escape(id)}"]`)?.value||'';try{const {error}=await state.client.from('vybe_artist_requests').update({status,staff_note:note,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('artist_request_update','artist_request',id,{status});await loadStudioArtists();toast('Solicitud actualizada.');}catch(err){toast('No se pudo actualizar: '+err.message);}}
  async function loadStudioSupport(){if(!studioCan(['owner','admin','moderator']))return;const {data,error}=await state.client.from('vybe_support_tickets').select('id,user_id,subject,category,message,status,priority,created_at,updated_at').order('created_at',{ascending:false}).limit(80);if(error)throw error;state.studio.supportTickets=data||[];const ids=state.studio.supportTickets.map(x=>x.id);if(ids.length){const r=await state.client.from('vybe_support_replies').select('id,ticket_id,sender_id,body,is_staff,created_at').in('ticket_id',ids).order('created_at',{ascending:false}).limit(200);if(!r.error){const map=new Map();for(const row of r.data||[]){if(!map.has(row.ticket_id))map.set(row.ticket_id,[]);map.get(row.ticket_id).push(row);}state.studio.supportTickets=state.studio.supportTickets.map(t=>({...t,replies:map.get(t.id)||[]}));}}renderStudioSupport();}
  function renderStudioSupport(){const host=$('studioSupportTickets');if(!host)return;host.innerHTML=state.studio.supportTickets.length?state.studio.supportTickets.map(t=>`<article class="studio-module-row"><div><b>${esc(t.subject)}</b><small>${esc(t.category)} · ${esc(t.priority)} · ${new Date(t.created_at).toLocaleString('es-CO')} · ${esc(t.user_id)}</small><small>${esc(t.message)}</small>${(t.replies||[]).slice(0,3).map(r=>`<small>${r.is_staff?'VYBE Support':'Usuario'}: ${esc(r.body)}</small>`).join('')}<div class="studio-support-reply"><input maxlength="1200" placeholder="Responder al usuario…" data-support-reply="${esc(t.id)}"><button type="button" data-support-send="${esc(t.id)}">Responder</button></div></div><select data-support-status="${esc(t.id)}"><option value="new" ${t.status==='new'?'selected':''}>Nueva</option><option value="in_progress" ${t.status==='in_progress'?'selected':''}>En proceso</option><option value="resolved" ${t.status==='resolved'?'selected':''}>Resuelta</option><option value="closed" ${t.status==='closed'?'selected':''}>Cerrada</option></select></article>`).join(''):'<p class="studio-empty">No hay solicitudes de soporte.</p>';}
  async function openSupportModal(){if(!state.user||!state.client){setModal('<span class="eyebrow">VYBE SUPPORT</span><h2>Ayuda y soporte</h2><p class="modal-help">Inicia sesión para enviar una solicitud al equipo VYBE.</p>');return;}let tickets=[];try{const q=await state.client.from('vybe_support_tickets').select('id,subject,status,created_at,updated_at').eq('user_id',state.user.id).order('created_at',{ascending:false}).limit(8);if(!q.error)tickets=q.data||[];}catch(_){}const ticketMarkup=tickets.length?tickets.map(t=>`<article class="drawer-notice"><b>${esc(t.subject)}</b><small>${esc(t.status)} · ${new Date(t.created_at).toLocaleDateString('es-CO')}</small></article>`).join(''):'<p class="modal-help">Todavía no has enviado solicitudes.</p>';setModal(`<span class="eyebrow">VYBE SUPPORT</span><h2>¿En qué podemos ayudarte?</h2><form id="vybeSupportForm" class="studio-form"><label class="field-label">Categoría<select id="vybeSupportCategory"><option value="account">Cuenta y acceso</option><option value="music">Música y reproducción</option><option value="artist">Artist Center</option><option value="social">Social y mensajes</option><option value="other">Otra consulta</option></select></label><label class="field-label">Asunto<input id="vybeSupportSubject" maxlength="140" required placeholder="Resume tu consulta"></label><label class="field-label">Mensaje<textarea id="vybeSupportMessage" maxlength="1800" rows="4" required placeholder="Describe lo que ocurrió…"></textarea></label><button type="submit" class="primary-btn full-btn">Enviar solicitud</button><p class="hint">No incluyas contraseñas, códigos de verificación ni datos de pago.</p></form><div class="section-head"><div><h2>Mis solicitudes recientes</h2></div></div>${ticketMarkup}`);} 

  async function submitSupportTicket(e){e.preventDefault();if(!state.user||!state.client)return;const row={user_id:state.user.id,category:$('vybeSupportCategory').value,subject:$('vybeSupportSubject').value.trim(),message:$('vybeSupportMessage').value.trim(),priority:state.isPremium?'high':'normal'};if(!row.subject||!row.message)return;try{const {error}=await state.client.from('vybe_support_tickets').insert(row);if(error)throw error;$('modalBackdrop').classList.remove('show');toast('Solicitud enviada. El equipo VYBE la revisará.');}catch(err){toast('No se pudo enviar: '+err.message);}}
  async function sendSupportReply(id){if(!studioCan(['owner','admin','moderator']))return;const input=document.querySelector(`[data-support-reply="${CSS.escape(id)}"]`),body=input?.value.trim();if(!body)return;try{const {error}=await state.client.from('vybe_support_replies').insert({ticket_id:id,sender_id:state.user.id,body,is_staff:true});if(error)throw error;const update=await state.client.from('vybe_support_tickets').update({status:'in_progress',updated_at:new Date().toISOString()}).eq('id',id);if(update.error)throw update.error;input.value='';await studioLogAction('support_reply','support_ticket',id,{});await loadStudioSupport();toast('Respuesta enviada.');}catch(err){toast('No se pudo responder: '+err.message);}}
  async function updateSupportStatus(id,status){if(!studioCan(['owner','admin','moderator']))return;try{const {error}=await state.client.from('vybe_support_tickets').update({status,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('support_status','support_ticket',id,{status});toast('Estado actualizado.');}catch(err){toast('No se pudo cambiar el estado: '+err.message);}}
  async function loadStudioCampaignHistory(){if(!studioCan(['owner','admin']))return;const host=$('studioCampaignHistory');if(host)host.innerHTML='<p class="studio-empty">Cargando historial…</p>';try{const {data,error}=await state.client.from('vybe_admin_audit').select('action,entity_id,details,created_at,admin_id').eq('action','send_segmented_notification').order('created_at',{ascending:false}).limit(30);if(error)throw error;if(host)host.innerHTML=(data||[]).length?data.map(x=>`<article class="studio-module-row"><div><b>Segmento: ${esc(x.entity_id||'all')}</b><small>${Number(x.details?.count)||0} destinatarios · ${new Date(x.created_at).toLocaleString('es-CO')}</small></div></article>`).join(''):'<p class="studio-empty">Todavía no hay campañas registradas.</p>';}catch(err){moduleMessage('studioCampaignHistory','No se pudo cargar el historial: '+err.message);}}
  async function sendStudioCampaign(e){e.preventDefault();if(!studioCan(['owner','admin']))return;const title=$('studioCampaignTitle').value.trim(),body=$('studioCampaignBody').value.trim(),target=$('studioCampaignTarget').value,ids=($('studioCampaignIds').value.match(/[0-9a-f-]{36}/gi)||[]);if(target==='selected'&&!ids.length){toast('Añade al menos un UUID válido.');return;}try{const {data,error}=await state.client.rpc('vybe_send_segmented_notification',{p_title:title,p_body:body,p_target_type:target,p_user_ids:target==='selected'?ids:null});if(error)throw error;$('studioCampaignForm').reset();$('studioCampaignIdsWrap').hidden=true;$('studioCampaignResult').textContent=`Notificación enviada a ${Number(data)||0} cuenta(s).`;await studioLogAction('send_notification','notifications',target,{recipients:Number(data)||0});await loadStudioCampaignHistory();toast('Campaña enviada.');}catch(err){toast('No se pudo enviar la campaña: '+err.message);}}
  async function loadStudioExperiments(){if(!studioCan(['owner','admin']))return;const {data,error}=await state.client.from('vybe_experiments').select('*').order('created_at',{ascending:false}).limit(100);if(error)throw error;state.studio.experiments=data||[];renderStudioExperiments();}
  function renderStudioExperiments(){const host=$('studioExperimentsList');if(!host)return;host.innerHTML=state.studio.experiments.length?state.studio.experiments.map(x=>`<article class="studio-module-row"><div><b>${esc(x.name)} · ${esc(x.experiment_key)}</b><small>${esc(x.description||'Sin descripción')} · ${x.rollout_percent}% · ${x.enabled?'Activa':'Pausada'}</small></div><button data-experiment-check="${esc(x.experiment_key)}">Probar mi cohorte</button><button data-experiment-toggle="${esc(x.id)}" data-active="${x.enabled?'1':'0'}">${x.enabled?'Pausar':'Activar'}</button></article>`).join(''):'<p class="studio-empty">No hay experimentos definidos.</p>';}
  async function addStudioExperiment(e){e.preventDefault();if(!studioCan(['owner','admin']))return;const key=$('studioExperimentKey').value.trim(),name=$('studioExperimentName').value.trim();if(!/^[a-z0-9_-]{2,50}$/.test(key)){toast('La clave debe usar 2–50 caracteres: minúsculas, números, guion o guion bajo.');return;}try{const row={experiment_key:key,name,description:$('studioExperimentDescription').value.trim()||null,rollout_percent:Number($('studioExperimentPercent').value),enabled:$('studioExperimentEnabled').checked,created_by:state.user.id,updated_at:new Date().toISOString()};const {error}=await state.client.from('vybe_experiments').insert(row);if(error)throw error;$('studioExperimentForm').reset();$('studioExperimentPercent').value='10';$('studioExperimentPercentLabel').textContent='10%';await loadStudioExperiments();await studioLogAction('create_experiment','experiment',key,{rollout_percent:row.rollout_percent});toast('Experimento creado.');}catch(err){toast('No se pudo crear: '+err.message);}}
  async function testStudioExperiment(key){try{const {data,error}=await state.client.rpc('vybe_experiment_check',{p_experiment_key:key});if(error)throw error;const r=data||{};toast(`Prueba ${key}: ${r.in_cohort?'ESTÁS EN EL GRUPO':'FUERA DEL GRUPO'} · bucket ${r.bucket??'—'} · ${r.rollout_percent??0}%`);}catch(err){toast('No se pudo comprobar el experimento: '+err.message);}}
  async function loadStudioTrash(){if(!studioCan(['owner','admin','catalog_editor']))return;const {data,error}=await state.client.from('songs').select('id,title,artist,album,deleted_at,audio_url,cover_url,canvas_url').not('deleted_at','is',null).order('deleted_at',{ascending:false}).limit(100);if(error)throw error;state.studio.trashRows=data||[];const host=$('studioTrashList');if(host)host.innerHTML=state.studio.trashRows.length?state.studio.trashRows.map(t=>`<article class="studio-module-row"><div><b>${esc(t.title)}</b><small>${esc(t.artist)} · Papelera desde ${new Date(t.deleted_at).toLocaleString('es-CO')}</small></div><button data-trash-restore="${esc(t.id)}">Restaurar archivada</button>${studioCan(['owner','admin'])?`<button class="studio-danger" data-trash-purge="${esc(t.id)}">Borrar definitivo</button>`:''}</article>`).join(''):'<p class="studio-empty">La papelera está vacía.</p>';}
  async function restoreTrashSong(id){const item=state.studio.trashRows.find(x=>String(x.id)===String(id));if(!item)return;try{const {error}=await state.client.from('songs').update({deleted_at:null,is_active:false,scheduled_at:null,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('restore_song','song',id,{title:item.title});await loadStudioTrash();await loadStudioDashboard();toast('Canción restaurada como archivada.');}catch(err){toast('No se pudo restaurar: '+err.message);}}
  async function runAdvancedSystemMonitor(){if(!studioCan(['owner','admin','analyst']))return;const host=$('studioMonitorSummary');if(host){host.dataset.state='loading';host.textContent='Comprobando conexión, sesión y buckets…';}const started=performance.now();const checks=[];try{const db=await state.client.from('vybe_admin_audit').select('id',{head:true,count:'exact'});if(db.error)throw db.error;checks.push('Base de datos OK');}catch(e){checks.push('Base de datos: '+e.message);}const bucketResults=[];for(const b of ['audio','covers','canvas']){try{const {data,error}=await state.client.storage.from(b).list('',{limit:100});if(error)throw error;bucketResults.push({bucket:b,count:(data||[]).length,state:'OK'});}catch(e){bucketResults.push({bucket:b,count:null,state:'Error: '+e.message});}}const mh=$('studioMonitorBuckets');if(mh)mh.innerHTML=bucketResults.map(x=>`<article class="studio-module-stat"><small>${esc(x.bucket.toUpperCase())}</small><b>${x.count===null?'—':x.count+' entradas'}</b><small>${esc(x.state)}</small></article>`).join('');const events=await state.client.from('vybe_system_events').select('id,event_type,summary,created_at,user_id').order('created_at',{ascending:false}).limit(30);if(events.error){moduleMessage('studioSystemEvents','No se pudo leer el registro de errores: '+events.error.message);}else{state.studio.systemEvents=events.data||[];const el=$('studioSystemEvents');if(el)el.innerHTML=state.studio.systemEvents.length?state.studio.systemEvents.map(x=>`<article class="studio-module-row"><div><b>${esc(x.event_type)}</b><small>${esc(x.summary)} · ${new Date(x.created_at).toLocaleString('es-CO')}</small></div></article>`).join(''):'<p class="studio-empty">No hay errores reportados por la aplicación.</p>';}
    const ms=Math.round(performance.now()-started),bad=bucketResults.filter(x=>x.count===null).length; if(host){host.dataset.state=bad?'error':'ok';host.innerHTML=`<span class="studio-health-dot"></span><span>${checks.join(' · ')} · ${bad} bucket(s) con problema · Respuesta ${ms} ms · ${new Date().toLocaleString('es-CO')}</span>`;}await studioLogAction('system_diagnostic','system','storage',{buckets:bucketResults,response_ms:ms});}
  async function logClientSystemEvent(type,summary){if(!state.client||!state.user)return;const now=Date.now();if(now-(window.__vybeLastErrorLog||0)<15000)return;window.__vybeLastErrorLog=now;const safe=String(summary||'Error sin detalle').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[correo]').slice(0,500);try{await state.client.from('vybe_system_events').insert({user_id:state.user.id,event_type:String(type).slice(0,40),summary:safe,context:{view:state.currentView}});}catch(_){} }
  async function loadAdvancedStudioModules(){if(!state.client||!state.isAdmin)return;const jobs=[];if(studioCan(['owner','admin']))jobs.push(loadStudioArtists(),loadStudioExperiments(),loadStudioCampaignHistory());if(studioCan(['owner','admin','moderator']))jobs.push(loadStudioSupport());if(studioCan(['owner','admin','catalog_editor']))jobs.push(loadStudioTrash(),loadStudioAssets());await Promise.allSettled(jobs);}
  async function fetchAllStudioSongs(){
    const rows=[];let offset=0;const pageSize=1000;const cfg=window.VYBE_CONFIG||{};
    while(true){const {data,error,count}=await state.client.from(cfg.tableName||'songs').select('id,title,artist,album,genre,is_featured,is_active,scheduled_at,deleted_at,audio_url,cover_url,canvas_url,duration_seconds,lyrics_lrc,source_filename,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+pageSize-1);if(error)throw error;const page=data||[];rows.push(...page);offset+=page.length;if(!page.length||page.length<pageSize||(count!==null&&offset>=count))break;if(rows.length>100000)throw new Error('El catálogo supera el límite de exportación desde el navegador. Usa una copia de base de datos desde Supabase.');}
    return rows;
  }
  function downloadStudioBlob(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  async function exportStudioCatalog(){
    if(!state.client||!state.isAdmin){toast('Inicia sesión como administrador.');return;}
    const btn=$('studioExportBtn');if(btn)btn.disabled=true;
    try{const rows=await fetchAllStudioSongs();if(!rows.length){toast('El catálogo está vacío.');return;}
      const cols=['id','title','artist','album','genre','is_featured','is_active','scheduled_at','deleted_at','audio_url','cover_url','canvas_url','duration_seconds','lyrics_lrc','source_filename','created_at','updated_at'];
      const q=v=>`"${String(v??'').replace(/"/g,'""')}"`;const csv=[cols.join(','),...rows.map(r=>cols.map(c=>q(r[c])).join(','))].join('\r\n');downloadStudioBlob(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),`vybe-catalogo-${new Date().toISOString().slice(0,10)}.csv`);toast(`Exportadas ${rows.length} canciones.`);await studioLogAction('export_csv','catalog','all',{rows:rows.length});
    }catch(err){toast(`No se pudo exportar el catálogo: ${err.message}`);}finally{if(btn)btn.disabled=false;}
  }
  async function exportStudioBackupManifest(){
    if(!state.client||!state.isAdmin){toast('Inicia sesión como administrador.');return;}
    const btn=$('studioBackupBtn');if(btn)btn.disabled=true;
    try{const songs=await fetchAllStudioSongs();let playlists=[];if(studioCan(['owner','admin'])){const result=await state.client.from('playlists').select('id,user_id,name,description,is_public,is_featured,share_code,created_at,updated_at').order('created_at',{ascending:false});if(result.error)throw result.error;playlists=result.data||[];}
      const manifest={product:'VYBE MUSIC',edition:'NEXUS CONTROL 4.1',created_at:new Date().toISOString(),backup_type:'metadata_inventory_only',includes_binary_media:false,notice:'Este archivo contiene metadatos y URLs. No incluye los archivos de audio, portadas ni Canvas. Respaldar los objetos de Storage por separado desde Supabase.',songs,playlists};
      downloadStudioBlob(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}),`vybe-inventario-${new Date().toISOString().slice(0,10)}.json`);toast(`Inventario creado: ${songs.length} canciones y ${playlists.length} playlists.`);await studioLogAction('export_inventory','backup_manifest','all',{songs:songs.length,playlists:playlists.length});
    }catch(err){toast(`No se pudo crear el inventario: ${err.message}`);}finally{if(btn)btn.disabled=false;}
  }
  function downloadStudioCsvTemplate(){const csv='filename,title,artist,album,genre,is_featured,lyrics_lrc\r\nmi-cancion.mp3,Mi canción,Artista,Álbum,Urbano,false,"[00:00.00]Primera línea"\r\n';const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vybe-import-template.csv';a.click();URL.revokeObjectURL(url);}
  function parseStudioCsv(text){const rows=[];let row=[],field='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(c==='"'&&quoted&&n==='"'){field+='"';i++;}else if(c==='"'){quoted=!quoted;}else if(c===','&&!quoted){row.push(field);field='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&n==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';}else field+=c;}row.push(field);if(row.some(x=>x.trim()))rows.push(row);if(rows.length<2)throw new Error('El CSV no tiene filas de datos.');const headers=rows.shift().map(x=>x.trim().toLowerCase());if(!headers.includes('filename')||!headers.includes('title')||!headers.includes('artist'))throw new Error('El CSV necesita las columnas filename, title y artist.');return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||'').trim()])));}
  async function publishStudioManifest(event){
    event.preventDefault();if(!state.client||!state.isAdmin||!studioCan(['owner','admin','catalog_editor'])){toast('No tienes permiso para importar catálogo.');return;}
    const csvFile=$('studioManifestCsv').files?.[0],files=Array.from($('studioManifestAudios').files||[]);if(!csvFile||!files.length)return;
    const btn=$('studioManifestBtn');btn.disabled=true;let ok=0,failed=0;
    try{const rows=parseStudioCsv(await csvFile.text()),map=new Map(rows.map(r=>[r.filename.toLowerCase(),r]));for(let i=0;i<files.length;i++){const file=files[i],meta=map.get(file.name.toLowerCase());let uploadedAsset=null;try{if(!meta)throw new Error('No aparece en el CSV');if(!meta.title||!meta.artist)throw new Error('Faltan título o artista');if(!studioFileType(file,'audio')||file.size>STUDIO_MAX_AUDIO)throw new Error('Formato o tamaño no válido');const folder=`studio/manifest-${Date.now()}-${i}-${Math.random().toString(36).slice(2,7)}`;studioStatus(`CSV ${i+1}/${files.length}: ${file.name}`);const asset=await studioUploadObject('audio',file,studioPath(folder,file),pct=>studioStatus(`CSV ${i+1}/${files.length} · ${pct}%`));uploadedAsset=asset;const payload={title:meta.title.slice(0,120),artist:meta.artist.slice(0,120),album:(meta.album||'').slice(0,120)||null,genre:(meta.genre||'').slice(0,60)||null,is_featured:/^(1|true|si|sí|yes)$/i.test(meta.is_featured||''),audio_url:asset.url,cover_url:placeholder,lyrics_lrc:meta.lyrics_lrc||null,duration_seconds:await audioDuration(file),is_active:true,source_filename:file.name};const {error}=await state.client.from('songs').insert(payload);if(error)throw error;ok++;await studioLogAction('import_song','song',file.name,{filename:file.name,title:payload.title});}catch(err){failed++;if(uploadedAsset?.path)await state.client.storage.from('audio').remove([uploadedAsset.path]).catch(()=>{});console.warn('VYBE CSV import:',file.name,err.message);}}await loadStudioDashboard();await reloadActiveCatalog();studioStatus(`Importación CSV terminada: ${ok} correctas, ${failed} con error.`,failed?'error':'success');toast(`Importación: ${ok} publicadas · ${failed} fallidas.`);if(!failed)$('studioManifestForm').reset();}catch(err){studioStatus(`CSV: ${err.message}`,'error');toast(err.message);}finally{btn.disabled=false;}
  }
  async function runStudioBulk(action){
    if(!studioCan(['owner','admin','catalog_editor'])){toast('No tienes permiso para acciones masivas.');return;}
    const ids=[...state.studio.selectedSongs];if(!ids.length){toast('Selecciona canciones primero.');return;}
    const labels={feature:'destacar',publish:'publicar',archive:'despublicar',trash:'mover a papelera'};
    if(!confirm(`¿${labels[action]} ${ids.length} canciones seleccionadas?`))return;
    const now=new Date().toISOString();const patch=action==='feature'?{is_featured:true}:action==='publish'?{is_active:true,deleted_at:null,scheduled_at:null}:action==='archive'?{is_active:false,scheduled_at:null}:{is_active:false,deleted_at:now,scheduled_at:null};
    try{const {error}=await state.client.from('songs').update({...patch,updated_at:now}).in('id',ids);if(error)throw error;await studioLogAction('bulk_'+action,'songs',ids.join(','),{count:ids.length});state.studio.selectedSongs.clear();toast(`Acción aplicada a ${ids.length} canciones.`);await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo completar la acción masiva: ${err.message}`);}
  }
  async function studioModerateContent(table,id,isHidden){
    if(!studioCan(['owner','admin','moderator']))return;const note=isHidden?'Oculto desde VYBE Studio':null;
    try{const {error}=await state.client.from(table).update({is_hidden:isHidden,moderation_note:note}).eq('id',id);if(error)throw error;await studioLogAction(isHidden?'hide_content':'restore_content',table,id,{});toast(isHidden?'Contenido ocultado.':'Contenido restaurado.');await loadStudioDashboard();}catch(err){toast(`No se pudo moderar: ${err.message}`);}
  }
  async function loadStudioAdmins(){if(!studioCan(['owner']))return;const {data,error}=await state.client.from('vybe_admins').select('user_id,role,created_at').order('created_at',{ascending:true});if(error)throw error;state.studio.admins=data||[];const ids=state.studio.admins.map(a=>a.user_id);if(ids.length){const p=await state.client.from('profiles').select('id,username,display_name').in('id',ids);const map=new Map((p.data||[]).map(x=>[x.id,x]));state.studio.admins=state.studio.admins.map(a=>({...a,...map.get(a.user_id)}));}renderStudioAdmins();}
  async function studioAddAdmin(event){event.preventDefault();if(!studioCan(['owner']))return;const username=$('studioStaffUsername').value.trim().replace(/^@/,'').toLowerCase(),role=$('studioStaffRole').value;if(!username)return;try{const {data,error}=await state.client.from('profiles').select('id,username').eq('username',username).maybeSingle();if(error)throw error;if(!data)throw new Error('No existe ese usuario. Debe registrarse primero en VYBE.');const result=await state.client.rpc('vybe_set_admin_role',{p_user_id:data.id,p_role:role});if(result.error)throw result.error;await studioLogAction('grant_role','admin',data.id,{username,role});$('studioStaffForm').reset();await loadStudioAdmins();toast('Permisos guardados correctamente.');}catch(err){toast(`No se pudo asignar el rol: ${err.message}`);}}
  async function studioRemoveAdmin(id){if(!studioCan(['owner'])||!confirm('¿Retirar el acceso administrativo de esta cuenta?'))return;try{const {error}=await state.client.rpc('vybe_remove_admin',{p_user_id:id});if(error)throw error;await studioLogAction('revoke_role','admin',id,{});await loadStudioAdmins();toast('Acceso retirado.');}catch(err){toast(`No se pudo retirar: ${err.message}`);}}
  function openStudioEdit(id){
    const t=state.studio.tracks.find(x=>String(x.id)===String(id));if(!t)return;
    setModal(`<span class="eyebrow">VYBE STUDIO · CATÁLOGO</span><h2>Editar canción</h2><form id="studioEditForm" class="studio-form"><label class="field-label">Título<input name="title" maxlength="120" required value="${esc(t.title)}"></label><label class="field-label">Artista<input name="artist" maxlength="120" required value="${esc(t.artist)}"></label><label class="field-label">Álbum<input name="album" maxlength="120" value="${esc(t.album||'')}"></label><label class="field-label">Género<input name="genre" maxlength="60" value="${esc(t.genre||'')}"></label><label class="field-label">Letras LRC<textarea name="lyrics_lrc" rows="5" maxlength="12000">${esc(t.lyrics_lrc||'')}</textarea></label><label class="field-label">Reemplazar audio (opcional)<input name="audio_file" type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac"></label><label class="field-label">Reemplazar portada (opcional)<input name="cover_file" type="file" accept="image/png,image/jpeg,image/webp"></label><label class="field-label">Reemplazar Canvas (opcional)<input name="canvas_file" type="file" accept="video/mp4,video/webm"></label><button class="primary-btn full-btn" type="submit">Guardar cambios</button></form>`);
    $('studioEditForm').addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget,fd=new FormData(form),payload={title:String(fd.get('title')||'').trim(),artist:String(fd.get('artist')||'').trim(),album:String(fd.get('album')||'').trim()||null,genre:String(fd.get('genre')||'').trim()||null,lyrics_lrc:String(fd.get('lyrics_lrc')||'').trim()||null,updated_at:new Date().toISOString()};
      if(!payload.title||!payload.artist){toast('Título y artista son obligatorios.');return;}
      const audioFile=fd.get('audio_file'),coverFile=fd.get('cover_file'),canvasFile=fd.get('canvas_file'),uploaded=[];const btn=form.querySelector('button[type=submit]');btn.disabled=true;
      try{
        const folder=`studio/edit-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
        if(audioFile instanceof File&&audioFile.size){if(!studioFileType(audioFile,'audio')||audioFile.size>STUDIO_MAX_AUDIO)throw new Error('Audio no válido o supera 48 MB.');const asset=await studioUploadObject('audio',audioFile,studioPath(folder,audioFile));uploaded.push({bucket:'audio',path:asset.path});payload.audio_url=asset.url;payload.source_filename=audioFile.name;payload.duration_seconds=await audioDuration(audioFile);}
        if(coverFile instanceof File&&coverFile.size){if(!studioFileType(coverFile,'image')||coverFile.size>STUDIO_MAX_IMAGE)throw new Error('Portada no válida o supera 8 MB.');const asset=await studioUploadObject('covers',coverFile,studioPath(folder,coverFile));uploaded.push({bucket:'covers',path:asset.path});payload.cover_url=asset.url;}
        if(canvasFile instanceof File&&canvasFile.size){if(!studioFileType(canvasFile,'video')||canvasFile.size>STUDIO_MAX_CANVAS)throw new Error('Canvas no válido o supera 20 MB.');const asset=await studioUploadObject('canvas',canvasFile,studioPath(folder,canvasFile));uploaded.push({bucket:'canvas',path:asset.path});payload.canvas_url=asset.url;}
        const {error}=await state.client.from('songs').update(payload).eq('id',id);if(error)throw error;await studioLogAction('edit_song','song',id,{fields:Object.keys(payload)});$('modalBackdrop').classList.remove('show');toast('Canción actualizada.');await loadStudioDashboard();await reloadActiveCatalog();
      }catch(err){for(const item of uploaded)await state.client.storage.from(item.bucket).remove([item.path]).catch(()=>{});toast(`No se pudo guardar: ${err.message}`);btn.disabled=false;}
    });
  }
  async function reloadActiveCatalog(){
    const cfg=window.VYBE_CONFIG||{};const {data,error}=await state.client.from(cfg.tableName||'songs').select('*').order('created_at',{ascending:false}).limit(500);if(error)throw error;
    const locals=state.tracks.filter(t=>t.local);const signed=await hydrateTrackRows((data||[]).filter(x=>x.audio_url&&x.is_active!==false&&!x.deleted_at));state.tracks=[...signed.map((x,i)=>({...x,id:x.id??`remote-${i}`,title:x.title||'Sin título',artist:x.artist||'Artista desconocido',cover_url:x.cover_url||placeholder})),...locals];applySavedTrackExtras();renderAll();
  }
  async function studioDeleteSong(id){
    const item=state.studio.tracks.find(x=>String(x.id)===String(id));if(!item)return;
    if(!confirm(`¿Mover “${item.title}” a la papelera? Podrás restaurarla después.`))return;
    try{const {error}=await state.client.from('songs').update({is_active:false,deleted_at:new Date().toISOString(),scheduled_at:null,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('trash_song','song',id,{title:item.title});toast('Canción movida a la papelera.');await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo mover a papelera: ${err.message}`);}
  }
  async function studioRestoreSong(id){const item=state.studio.tracks.find(x=>String(x.id)===String(id));if(!item)return;try{const {error}=await state.client.from('songs').update({deleted_at:null,is_active:false,scheduled_at:null,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('restore_song','song',id,{title:item.title});toast('Canción restaurada como archivada. Puedes republicarla cuando quieras.');await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo restaurar: ${err.message}`);}}
  async function studioPurgeSong(id){if(!studioCan(['owner','admin'])){toast('Solo propietarios y administradores pueden borrar definitivamente.');return;}const item=state.studio.tracks.find(x=>String(x.id)===String(id));if(!item||!item.deleted_at)return;if(!confirm(`Borrado definitivo de “${item.title}”. Esta acción no se puede deshacer. ¿Continuar?`))return;try{const {error}=await state.client.from('songs').delete().eq('id',id);if(error)throw error;const refs=[item.audio_url,item.cover_url,item.canvas_url].filter(Boolean).map(studioStorageReference).filter(Boolean);for(const ref of refs){const result=await state.client.storage.from(ref.bucket).remove([ref.path]);if(result.error)console.warn('No se pudo limpiar Storage:',result.error.message);}await studioLogAction('purge_song','song',id,{title:item.title});toast('Canción eliminada definitivamente.');await loadStudioDashboard();await reloadActiveCatalog();}catch(err){toast(`No se pudo eliminar: ${err.message}`);}}
  async function studioUpdateSong(id,patch,message){
    if(!studioCan(['owner','admin','catalog_editor'])){toast('No tienes permiso para editar canciones.');return;}
    try{const {error}=await state.client.from('songs').update({...patch,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('update_song','song',id,{fields:Object.keys(patch)});toast(message);await loadStudioDashboard();await reloadActiveCatalog();}
    catch(err){toast(`No se pudo actualizar: ${err.message}`);}
  }
  async function studioUpdatePlaylist(id,patch,message){
    if(!studioCan(['owner','admin'])){toast('No tienes permiso para administrar playlists.');return;}
    try{const {error}=await state.client.from('playlists').update({...patch,updated_at:new Date().toISOString()}).eq('id',id);if(error)throw error;await studioLogAction('update_playlist','playlist',id,{fields:Object.keys(patch)});toast(message);await loadStudioDashboard();await loadCloudPlaylists();}
    catch(err){toast(`No se pudo actualizar playlist: ${err.message}`);}
  }
  async function studioUpdateReport(id,status){
    if(!studioCan(['owner','admin','moderator'])){toast('No tienes permiso para moderar reportes.');return;}
    try{const {error}=await state.client.from('user_reports').update({status}).eq('id',id);if(error)throw error;await studioLogAction('moderate_report','report',id,{status});toast('Estado del reporte actualizado.');await loadStudioDashboard();}
    catch(err){toast(`No se pudo actualizar el reporte: ${err.message}`);}
  }

  function authGateMessage(message,kind='info'){
    const node=$('authGateMessage');if(!node)return;node.textContent=message||'';node.dataset.kind=kind;node.hidden=!message;
  }
  function showAuthGate(screen='welcome',message='',kind='info'){
    document.body.classList.add('auth-locked');const gate=$('authGate');if(gate)gate.hidden=false;
    document.querySelectorAll('[data-auth-screen]').forEach(node=>node.hidden=node.dataset.authScreen!==screen);
    authGateMessage(message,kind);
    if(screen==='verify'&&$('authPendingEmail'))$('authPendingEmail').textContent=state.authPendingEmail||'tu correo';
    if(screen==='login'&&state.authPendingEmail&&$('vybeLoginEmail'))$('vybeLoginEmail').value=state.authPendingEmail;
  }
  function hideAuthGate(){const gate=$('authGate');if(gate)gate.hidden=true;document.body.classList.remove('auth-locked');authGateMessage('');}
  function authErrorSpanish(error){
    const raw=String(error?.message||error||'Error desconocido').toLowerCase();
    if(/invalid login credentials|invalid credentials/.test(raw))return 'Correo o contraseña incorrectos. Comprueba tus datos e inténtalo otra vez.';
    if(/email not confirmed|email_not_confirmed/.test(raw))return 'Tu correo todavía no está confirmado. Revisa el mensaje que te enviamos.';
    if(/user already registered/.test(raw))return 'Esta cuenta ya existe. Inicia sesión o recupera tu contraseña.';
    if(/password should be at least|weak password/.test(raw))return 'La contraseña debe tener al menos 8 caracteres y ser más segura.';
    if(/rate limit|too many requests/.test(raw))return 'Has realizado demasiados intentos. Espera un momento y vuelve a intentarlo.';
    if(/network|fetch/.test(raw))return 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.';
    if(/redirect_to|redirect url/.test(raw))return 'La dirección de retorno no está autorizada. Revisa Authentication → URL Configuration en Supabase.';
    if(/provider is not enabled|unsupported provider/.test(raw))return 'Google todavía no está activado en Supabase. Revisa Authentication → Providers → Google.';
    return 'No pudimos completar la operación. Revisa tus datos e inténtalo otra vez.';
  }
  function getAuthRedirect(){return `${location.origin}${location.pathname}`;}
  function passwordScore(value){let n=0;const p=String(value||'');if(p.length>=8)n++;if(p.length>=12)n++;if(/[a-z]/.test(p)&&/[A-Z]/.test(p))n++;if(/\d/.test(p))n++;if(/[^A-Za-z0-9]/.test(p))n++;return Math.min(4,n);}
  function updatePasswordStrength(){const p=$('vybeSignupPassword')?.value||'',score=passwordScore(p),bar=$('authStrengthBar'),label=$('authStrengthText');if(bar){bar.style.width=`${score*25}%`;bar.style.background=['#e06479','#e49d61','#e5cf73','#73d7a5','#62d8ba'][score];}if(label)label.textContent=p.length<8?'Mínimo 8 caracteres':(['','Débil','Básica','Buena','Fuerte'][score]||'Fuerte');}
  async function checkUsernameAvailable(username){
    const {data,error}=await state.client.rpc('vybe_username_available',{p_username:username});
    if(error){if(/function .* does not exist|schema cache/i.test(error.message))throw new Error('Falta ejecutar la migración VYBE ID 5.0 en Supabase.');throw error;}
    return data===true;
  }
  async function vybeRegister(event){
    event?.preventDefault();if(!state.client){authGateMessage('No se pudo conectar con Supabase. Revisa supabase-config.js.','error');return;}
    const username=$('vybeSignupUsername').value.trim().toLowerCase(),email=$('vybeSignupEmail').value.trim(),password=$('vybeSignupPassword').value,confirmPassword=$('vybeSignupConfirm').value;
    if(!/^[a-z0-9_]{3,20}$/.test(username)){authGateMessage('El usuario debe tener entre 3 y 20 caracteres: letras, números o guion bajo.','error');return;}
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){authGateMessage('Escribe una dirección de correo válida.','error');return;}
    if(password.length<8){authGateMessage('La contraseña debe tener al menos 8 caracteres.','error');return;}
    if(passwordScore(password)<2){authGateMessage('Mejora la contraseña combinando letras y números o símbolos.','error');return;}
    if(password!==confirmPassword){authGateMessage('Las contraseñas no coinciden.','error');return;}
    const btn=$('vybeSignupForm').querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='Creando cuenta…';
    try{
      const available=await checkUsernameAvailable(username);if(!available){authGateMessage('Ese nombre de usuario ya está ocupado. Prueba otro.','error');return;}
      const {data,error}=await state.client.auth.signUp({email,password,options:{data:{username,display_name:username},emailRedirectTo:getAuthRedirect()}});
      if(error)throw error;
      persistPendingEmail(email);
      if(data?.session&&data?.user&&(data.user.email_confirmed_at||data.user.confirmed_at)){
        await processAuthSession(data.session,'SIGNED_IN');toast('Cuenta creada. ¡Bienvenido a VYBE!');
      }else{
        showAuthGate('verify','Te enviamos un correo de confirmación. Revisa también spam.','success');startAuthResendCooldown(60);
      }
    }catch(err){authGateMessage(err.message==='Falta ejecutar la migración VYBE ID 5.0 en Supabase.'?err.message:authErrorSpanish(err),'error');}
    finally{btn.disabled=false;btn.textContent='Crear mi cuenta';}
  }
  async function vybeLogin(event){
    event?.preventDefault();if(!state.client){authGateMessage('No se pudo conectar con Supabase.','error');return;}
    const email=$('vybeLoginEmail').value.trim(),password=$('vybeLoginPassword').value;
    if(!email||!password){authGateMessage('Escribe tu correo y contraseña.','error');return;}
    const btn=$('vybeLoginForm').querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='Entrando…';
    try{const {data,error}=await state.client.auth.signInWithPassword({email,password});if(error)throw error;if(!data.session)throw new Error('No se creó una sesión. Confirma tu correo si tu cuenta es nueva.');await processAuthSession(data.session,'SIGNED_IN');authGateMessage('');toast('Sesión iniciada. ¡Bienvenido de vuelta!');}
    catch(err){if(/email not confirmed|email_not_confirmed/i.test(String(err?.message||''))){persistPendingEmail(email);showAuthGate('verify','Tu cuenta existe, pero todavía falta confirmar este correo.','error');startAuthResendCooldown(60,true);}else authGateMessage(authErrorSpanish(err),'error');}
    finally{btn.disabled=false;btn.textContent='Entrar a VYBE';}
  }
  async function vybeGoogleLogin(){if(!state.client){authGateMessage('No se pudo conectar con Supabase.','error');return;}const btn=$('authGoogleBtn');btn.disabled=true;try{const {error}=await state.client.auth.signInWithOAuth({provider:'google',options:{redirectTo:getAuthRedirect(),queryParams:{access_type:'offline',prompt:'select_account'}}});if(error)throw error;}catch(err){authGateMessage(authErrorSpanish(err),'error');btn.disabled=false;}}
  function startAuthResendCooldown(seconds=60,reuseExisting=false){clearInterval(state.authResendTimer);let until=0;try{const saved=Number(sessionStorage.getItem('vybe_auth_resend_until')||0);if(reuseExisting&&saved>Date.now())until=saved;}catch(_){}if(!until)until=Date.now()+seconds*1000;try{sessionStorage.setItem('vybe_auth_resend_until',String(until));}catch(_){}const tick=()=>{const remain=Math.max(0,Math.ceil((until-Date.now())/1000)),btn=$('authResendBtn');if(btn){btn.disabled=remain>0;btn.textContent=remain>0?`Reenviar correo · ${remain}s`:'Reenviar correo';}if(remain<=0){clearInterval(state.authResendTimer);state.authResendTimer=null;}};tick();state.authResendTimer=setInterval(tick,1000);}
  async function vybeResendConfirmation(){const email=state.authPendingEmail;if(!email){authGateMessage('No tenemos un correo pendiente. Vuelve al registro.','error');return;}const btn=$('authResendBtn');if(btn?.disabled)return;try{const {error}=await state.client.auth.resend({type:'signup',email,options:{emailRedirectTo:getAuthRedirect()}});if(error)throw error;authGateMessage('Si la cuenta sigue pendiente, Supabase enviará otro correo. Revisa tu bandeja de entrada.','success');startAuthResendCooldown(60);}catch(err){authGateMessage(authErrorSpanish(err),'error');}}
  async function vybeForgotPassword(event){event?.preventDefault();const email=$('vybeForgotEmail').value.trim();if(!email){authGateMessage('Escribe tu correo electrónico.','error');return;}try{const {error}=await state.client.auth.resetPasswordForEmail(email,{redirectTo:getAuthRedirect()});if(error)throw error;authGateMessage('Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.','success');}catch(err){authGateMessage(authErrorSpanish(err),'error');}}
  async function vybeResetPassword(event){event?.preventDefault();const password=$('vybeResetPassword').value,confirmation=$('vybeResetConfirm').value;if(password.length<8){authGateMessage('La contraseña debe tener al menos 8 caracteres.','error');return;}if(password!==confirmation){authGateMessage('Las contraseñas no coinciden.','error');return;}try{const {error}=await state.client.auth.updateUser({password});if(error)throw error;state.authRecoveryFlow=false;clearPendingEmail();await state.client.auth.signOut();showAuthGate('login','Contraseña actualizada. Inicia sesión con tu nueva contraseña.','success');}catch(err){authGateMessage(authErrorSpanish(err),'error');}}
  async function processAuthSession(session,eventName=''){
    if(eventName==='PASSWORD_RECOVERY'){state.authRecoveryFlow=true;showAuthGate('reset');return;}
    if(state.authRecoveryFlow&&session?.user){showAuthGate('reset');return;}
    if(!session?.user){
      state.user=null;state.profile=null;state.isAdmin=false;state.isArtist=false;state.artistAccount=null;state.isPremium=false;state.premiumSubscription=null;state.premiumStatusLoaded=false;state.badgeVisibility={};state.premiumBadgeVisibility={};document.body.classList.remove('is-premium');state.authBootstrappedId=null;
      try{audio.pause();audio.removeAttribute('src');audio.load();}catch(_){}
      state.localUrls.forEach(url=>{try{URL.revokeObjectURL(url);}catch(_){}});state.localUrls=[];state.mediaRecords=[];state.localMediaLoaded=false;
      state.tracks=[];state.queue=[];state.index=-1;state.upcomingReleases=[];if(state.upcomingReleaseTimer)clearInterval(state.upcomingReleaseTimer);if(state.homeReleaseCountdownTimer)clearInterval(state.homeReleaseCountdownTimer);if(state.studio.releaseTimer)clearInterval(state.studio.releaseTimer);renderAll();
      state.authRecoveryFlow=false;showAuthGate(state.authPendingEmail?'verify':'welcome');if(state.authPendingEmail)startAuthResendCooldown(60,true);refreshSocialUI();renderStudioAccess();return;
    }
    const user=session.user,provider=user.app_metadata?.provider;
    const googleVerified=provider==='google'&&(user.identities||[]).some(i=>i.provider==='google'&&(i.identity_data?.email_verified===true||i.identity_data?.verified===true));
    if(!(user.email_confirmed_at||user.confirmed_at||googleVerified)){
      persistPendingEmail(user.email||state.authPendingEmail);showAuthGate('verify','Confirma tu correo antes de entrar a VYBE.','error');startAuthResendCooldown(60);return;
    }
    try{const accountState=await state.client.rpc('vybe_my_account_status');if(!accountState.error&&['suspended','blocked'].includes(accountState.data)){await state.client.auth.signOut();showAuthGate('welcome',accountState.data==='blocked'?'Esta cuenta está bloqueada en VYBE.':'Esta cuenta está suspendida en VYBE.','error');return;}}catch(err){console.info('VYBE account status:',err.message);}
    state.authRecoveryFlow=false;clearPendingEmail();try{sessionStorage.removeItem('vybe_auth_resend_until');}catch(_){}state.user=user;hideAuthGate();
    if(state.authBootstrappedId===user.id){refreshSocialUI();return;}
    state.authBootstrappedId=user.id;
    if(!state.localMediaLoaded){await restoreLocalMedia();state.localMediaLoaded=true;}
    setConnection('Conectando VYBE…','warn');
    try{
      const cfg=window.VYBE_CONFIG||{},result=await state.client.from(cfg.tableName||'songs').select('*').order('created_at',{ascending:false}).limit(500);
      if(result.error)throw result.error;
      const localTracks=state.tracks.filter(t=>t.local),signed=await hydrateTrackRows((result.data||[]).filter(x=>x.audio_url&&x.is_active!==false&&!x.deleted_at));
      state.tracks=[...signed.map((x,i)=>({...x,id:x.id??`remote-${i}`,title:x.title||'Sin título',artist:x.artist||'Artista desconocido',cover_url:x.cover_url||placeholder})),...localTracks];
      applySavedTrackExtras();
      setConnection('Supabase conectado','online');restorePlaybackState();renderAll();
    }catch(err){console.error('VYBE catalog:',err);setConnection('Sesión activa · catálogo sin conexión','warn');renderAll();toast(`Tu sesión está activa, pero no se pudo cargar el catálogo: ${err.message}`);}
    try{await loadMyProfile();await Promise.all([checkStudioAccess(),checkArtistAccess(),loadPremiumStatus(),loadCloudFavorites(),syncCloudHistory()]);const premiumReturn=new URLSearchParams(location.search).get('premium');if(premiumReturn==='return'){toast('Estamos verificando tu pago. Premium se activa cuando llegue la confirmación segura.');const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('premium');history.replaceState({},'',cleanUrl.href);if(state.currentView==='premium')renderPremiumView();}await loadCloudPlaylists();}catch(err){console.info('VYBE startup:',err.message);}
    const params=new URLSearchParams(location.search),shared=params.get('playlist'),profileId=params.get('profile');if(shared)loadSharedPlaylist(shared);if(profileId&&profileId!==state.user.id){state.activeProfileId=profileId;showView('profile');}
    await loadUpcomingReleases().catch(err=>console.info('VYBE release calendar:',err.message));await Promise.all([loadHomeAnnouncements(),loadFeatureFlags()]);startHomeReleaseWatcher();refreshSocialUI();renderAll();
  }
  async function initializeSupabase(){
    const c=window.VYBE_CONFIG||{},url=String(c.supabaseUrl||'').replace(/\/rest\/v1\/?$/,'').replace(/\/$/,''),key=String(c.supabaseAnonKey||'');
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key.startsWith('sb_publishable_')&&!key.startsWith('eyJ')){setConnection('Supabase sin configurar','warn');showAuthGate('welcome','VYBE necesita una configuración Supabase válida para iniciar sesión.','error');return;}
    if(!window.supabase?.createClient){setConnection('Supabase JS no disponible','warn');showAuthGate('welcome','No se pudo cargar el servicio de acceso. Revisa tu conexión.','error');return;}
    try{
      state.client=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
      state.client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>processAuthSession(session,event).catch(err=>{console.error('VYBE auth state:',err);showAuthGate('welcome',authErrorSpanish(err),'error');}),0);});
      const {data,error}=await state.client.auth.getSession();if(error)throw error;
      if(data?.session)await processAuthSession(data.session,'INITIAL_SESSION');else{state.user=null;setConnection('Esperando acceso','warn');showAuthGate(state.authPendingEmail?'verify':'welcome');if(state.authPendingEmail)startAuthResendCooldown(60,true);}
    }catch(err){console.error('VYBE Supabase/Auth:',err);setConnection('Error de acceso','warn');showAuthGate('welcome',authErrorSpanish(err),'error');}
  }
  async function signUp(){showAuthGate('signup');}
  async function signIn(){showAuthGate('login');}
  async function signOut(){if(state.client){state.authRecoveryFlow=false;const {error}=await state.client.auth.signOut();if(error)toast(authErrorSpanish(error));else toast('Sesión cerrada.');}}
  function setConnection(text,kind) { const b=$('connectionBadge');b.className=`connection-badge ${kind}`;b.innerHTML=`<i></i>${esc(text)}`; }
  const VYBE_RANKS={creator:{label:'CREADOR',alt:'Creador verificado',src:'./badges/insignia-creador.svg'},moderator:{label:'MODERADOR',alt:'Moderador verificado',src:'./badges/insignia-moderador.svg'},client:{label:'CLIENTE',alt:'Cliente',src:''}};
  function safeProfileImage(value){try{const u=new URL(String(value||''),location.href);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch(_){return '';}}
  function rankBadgeMarkup(rank,userId=null){const r=VYBE_RANKS[rank]||VYBE_RANKS.client;if(userId&&state.badgeVisibility[userId]===false)return '';return r.src?`<img class="vybe-rank-badge ${rank==='creator'?'rank-creator':'rank-moderator'}" src="${r.src}" alt="${esc(r.alt)}" aria-label="${esc(r.alt)}" title="${esc(r.alt)}">`:'';}
  function premiumBadgeMarkup(userId){if(!state.isPremium||userId!==state.user?.id||state.premiumBadgeVisibility[userId]===false)return '';return '<span class="premium-inline-badge" aria-label="Membresía VYBE Premium activa">✦ PREMIUM</span>';}
  async function loadUserRanks(ids=[]){if(!state.client||!ids.length)return;const unique=[...new Set(ids.filter(Boolean))];unique.forEach(id=>{if(!(id in state.badgeVisibility))state.badgeVisibility[id]=true;});
    const [roles,prefs]=await Promise.all([
      state.client.from('vybe_user_roles').select('user_id,rank').in('user_id',unique),
      state.client.from('vybe_badge_preferences').select('user_id,show_badge,show_premium_badge').in('user_id',unique)
    ]);
    if(roles.error)console.info('VYBE ranks:',roles.error.message);else for(const row of roles.data||[])state.userRanks[row.user_id]=row.rank||'client';
    if(prefs.error)console.info('VYBE badge preferences:',prefs.error.message);else for(const row of prefs.data||[]){state.badgeVisibility[row.user_id]=row.show_badge!==false;state.premiumBadgeVisibility[row.user_id]=row.show_premium_badge!==false;}
  }
  async function setRankBadgeVisibility(visible){if(!state.client||!state.user)return;try{const {error}=await state.client.from('vybe_badge_preferences').upsert({user_id:state.user.id,show_badge:!!visible,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error;state.badgeVisibility[state.user.id]=!!visible;toast(visible?'Insignia visible en VYBE.':'Insignia oculta. Tu rango y permisos no cambian.');renderVYBEProfile(state.user.id);refreshSocialUI();renderDrawerProfile();}catch(err){toast('No se pudo cambiar la visibilidad: '+err.message);}}
  async function setPremiumBadgeVisibility(visible){if(!state.client||!state.user||!state.isPremium)return;try{const {error}=await state.client.from('vybe_badge_preferences').upsert({user_id:state.user.id,show_premium_badge:!!visible,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error;state.premiumBadgeVisibility[state.user.id]=!!visible;toast(visible?'Insignia Premium visible.':'Insignia Premium oculta.');renderVYBEProfile(state.user.id);}catch(err){toast('No se pudo cambiar la insignia Premium: '+err.message);}}

  function profileAvatarMarkup(profile,size='large'){
    const url=safeProfileImage(profile.avatar_url),letter=(profile.display_name||profile.username||'V').trim().slice(0,1).toUpperCase()||'V';
    return `<div class="profile-avatar-photo ${size}">${url?`<img crossorigin="anonymous" src="${esc(url)}" alt="Foto de ${esc(profile.display_name||profile.username||'usuario')}" loading="lazy">`:`<span>${esc(letter)}</span>`}</div>`;
  }
  function profilePlaylistCover(p){const url=safeProfileImage(p.cover_url||p.image_url);return url?`<img src="${esc(url)}" alt="" loading="lazy">`:'<span class="playlist-cover-fallback"><i>♫</i><i>✦</i><i>♪</i><i>◈</i></span>';}
  function applyProfileDominantColor(hero,image){
    if(!hero||!image)return;
    const sample=()=>{try{const canvas=document.createElement('canvas');canvas.width=24;canvas.height=24;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,24,24);const data=ctx.getImageData(0,0,24,24).data;let r=0,g=0,b=0,n=0;for(let i=0;i<data.length;i+=4){if(data[i+3]<100)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}if(!n)return; r=Math.round(r/n);g=Math.round(g/n);b=Math.round(b/n);const max=Math.max(r,g,b),min=Math.min(r,g,b);const scale=max>175?0.78:1;hero.style.setProperty('--profile-dominant',`rgb(${Math.round(r*scale)},${Math.round(g*scale)},${Math.round(b*scale)})`);}catch(_){/* CORS: mantiene el degradado VYBE predeterminado. */}};
    if(image.complete&&image.naturalWidth)sample();else image.addEventListener('load',sample,{once:true});
  }
  async function openProfilePlaylistMenu(playlistId){
    try{const {data:p,error}=await state.client.from('playlists').select('id,name,user_id,share_code,is_public').eq('id',playlistId).maybeSingle();if(error)throw error;if(!p)return;const canSave=p.user_id!==state.user.id;setModal(`<span class="eyebrow">VYBE PLAYLIST</span><h2>${esc(p.name||'Playlist')}</h2>${canSave?'<button class="modal-option" id="profileSavePlaylist">＋ Guardar en mi biblioteca</button>':'<button class="modal-option" data-modal-go="library">♫ Abrir mi biblioteca</button>'}${p.share_code?'<button class="modal-option" id="profileCopyPlaylist">▣ Copiar enlace</button>':''}`);const save=$('profileSavePlaylist');if(save)save.onclick=async()=>{const {error}=await state.client.from('vybe_playlist_saves').insert({playlist_id:p.id,user_id:state.user.id});if(error){toast(error.code==='23505'?'Ya guardaste esta playlist.':error.message);return;}toast('Playlist guardada.');$('modalBackdrop').classList.remove('show');if(state.activeProfileId)renderVYBEProfile(state.activeProfileId);};const copy=$('profileCopyPlaylist');if(copy)copy.onclick=async()=>{const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('playlist',p.share_code);try{await navigator.clipboard.writeText(url.href);toast('Enlace copiado.');}catch(_){prompt('Copia el enlace:',url.href);} $('modalBackdrop').classList.remove('show');};}catch(err){toast(`No se pudieron abrir las opciones: ${err.message}`);}
  }
  async function openProfilePlaylist(playlistId){
    if(!state.client||!state.user)return;
    try{const {data:rows,error}=await state.client.from('playlist_tracks').select('song_id,position').eq('playlist_id',playlistId).order('position',{ascending:true});if(error)throw error;const queue=(rows||[]).map(x=>state.tracks.find(t=>String(t.id)===String(x.song_id))).filter(Boolean);if(!queue.length){toast('Esta playlist no tiene canciones disponibles en tu catálogo.');return;}await playTrack(queue[0].id,queue);}
    catch(err){toast(`No se pudo abrir la playlist: ${err.message}`);}
  }
  async function renderVYBEProfile(userId){
    const host=$('profileBody');if(!host)return;
    if(!state.user||!state.client){host.innerHTML='<div class="profile-empty"><h2>Inicia sesión para ver perfiles</h2><p>Tu perfil, seguidores y playlists estarán disponibles con tu cuenta VYBE.</p><button class="primary-btn" data-go="social">Ir a VYBE ID</button></div>';return;}
    const targetId=userId||state.user.id,isSelf=targetId===state.user.id;state.activeProfileId=targetId;
    host.innerHTML='<div class="profile-loading"><span class="profile-loading-orb">V</span><b>Preparando perfil…</b></div>';
    try{
      if(!isSelf){const blocked=await state.client.rpc('vybe_blocked_by_either_user',{other_user:targetId});if(blocked.error)throw blocked.error;if(blocked.data===true){host.innerHTML='<div class="profile-empty"><h2>Este perfil no está disponible</h2><p>Puede que el usuario haya bloqueado esta cuenta o que no tengas acceso.</p><button class="secondary-btn" data-go="back">Volver</button></div>';return;}}
      const {data:profile,error}=await state.client.from('profiles').select('*').eq('id',targetId).maybeSingle();if(error)throw error;if(!profile||profile.profile_visible===false){host.innerHTML='<div class="profile-empty"><h2>Perfil privado</h2><p>Este usuario no permite mostrar su perfil.</p><button class="secondary-btn" data-go="back">Volver</button></div>';return;}
      state.activeProfileData=profile;await loadUserRanks([targetId]);const rank=state.userRanks[targetId]||'client';
      const [followCounts,followStatus]=await Promise.all([
        state.client.rpc('vybe_profile_follow_counts',{p_profile_id:targetId}),
        isSelf?Promise.resolve({data:null,error:null}):state.client.from('vybe_follows').select('follower_id').eq('follower_id',state.user.id).eq('following_id',targetId).maybeSingle()
      ]);
      if(followCounts.error)throw followCounts.error;
      const countRow=(followCounts.data||[])[0]||{};const followersCount=Number(countRow.followers_count)||0,followingCount=Number(countRow.following_count)||0,isFollowing=!!followStatus.data;
      let playlists=[];
      if(isSelf||profile.show_playlists!==false){const res=await state.client.from('playlists').select('*').eq('user_id',targetId).eq('is_public',true).order('created_at',{ascending:false}).limit(12);if(!res.error)playlists=res.data||[];}
      let saveCounts={};if(playlists.length){const ids=playlists.map(x=>x.id);const saved=await state.client.rpc('vybe_playlist_save_counts',{p_playlist_ids:ids});if(!saved.error)for(const row of saved.data||[])saveCounts[row.playlist_id]=Number(row.save_count)||0;}
      let artists=[];
      if(isSelf|| (profile.share_activity===true&&profile.show_recent_artists!==false)){
        const res=await state.client.from('listening_sessions').select('artist,song_title,listened_seconds,played_at').eq('user_id',targetId).order('played_at',{ascending:false}).limit(200);
        if(!res.error){const agg=new Map();for(const row of res.data||[]){const name=(row.artist||'Artista desconocido').trim();const old=agg.get(name)||{name,seconds:0,plays:0};old.seconds+=Number(row.listened_seconds)||0;old.plays++;agg.set(name,old);}artists=[...agg.values()].sort((a,b)=>b.seconds-a.seconds).slice(0,8);}
      }
      const followerLine=profile.show_followers!==false?`<strong>${followersCount.toLocaleString('es-CO')}</strong> seguidores <span>·</span> <strong>${followingCount.toLocaleString('es-CO')}</strong> siguiendo`:'<span class="profile-private-counts">Seguidores y seguidos ocultos</span>';
      const cover=safeProfileImage(profile.cover_url),avatar=profileAvatarMarkup(profile);
      const actions=isSelf?`<button class="profile-outline-btn" id="profileEditBtn">Editar</button><button class="profile-icon-btn" id="profileSettingsBtn" aria-label="Configuración">⚙</button><button class="profile-icon-btn" id="profileMoreBtn" aria-label="Más opciones">⋮</button>`:`<button class="profile-outline-btn ${isFollowing?'is-following':''}" id="profileFollowBtn" data-following="${isFollowing?'1':'0'}">${isFollowing?'Siguiendo':'Seguir'}</button><button class="profile-outline-btn" id="profileMessageBtn">Mensaje</button><button class="profile-icon-btn" id="profileMoreBtn" aria-label="Más opciones">⋮</button>`;
      const playlistRows=playlists.length?playlists.map(p=>`<article class="profile-playlist-row"><button class="profile-playlist-open" type="button" data-profile-playlist="${esc(p.id)}"><span class="profile-playlist-cover">${profilePlaylistCover(p)}</span><span class="profile-playlist-copy"><b>${esc(p.name||'Playlist sin nombre')}</b><small>${Number(saveCounts[p.id]||0).toLocaleString('es-CO')} veces guardada</small></span></button><button class="profile-row-menu" type="button" data-profile-playlist-menu="${esc(p.id)}" aria-label="Más opciones de playlist">⋮</button></article>`).join(''):'<p class="profile-section-empty">Todavía no hay playlists públicas.</p>';
      const artistRows=artists.length?artists.map(a=>`<div class="profile-artist-row"><span class="profile-artist-avatar">♫</span><span><b>${esc(a.name)}</b><small>${Math.floor(a.seconds/60).toLocaleString('es-CO')} min escuchados</small></span></div>`).join(''):'<p class="profile-section-empty">Aún no hay actividad musical compartida.</p>';
      host.innerHTML=`<div class="profile-hero ${cover?'has-profile-cover':''} ${isSelf&&state.isPremium?'is-premium-profile':''}">${cover?`<img class="profile-cover-image" src="${esc(cover)}" alt="" loading="lazy">`:''}<div class="profile-hero-shade"></div><div class="profile-hero-content">${avatar}<div class="profile-identity"><div class="profile-name-line"><h1>${esc(profile.display_name||profile.username||'Usuario VYBE')}</h1>${rankBadgeMarkup(rank,targetId)}${isSelf?premiumBadgeMarkup(targetId):''}</div><span class="profile-handle">@${esc(profile.username||'vybe_user')}</span><p class="profile-follow-count">${followerLine}</p></div></div><div class="profile-action-row">${actions}</div></div>
        ${profile.bio?`<p class="profile-bio">${esc(profile.bio)}</p>`:''}
        <section class="profile-section"><div class="profile-section-head"><h2>Playlists</h2>${isSelf?'<button class="profile-manage-btn" data-go="library">✎ Administrar</button>':''}</div>${profile.show_playlists===false&&!isSelf?'<p class="profile-section-empty">Este usuario mantiene sus playlists privadas.</p>':`<div class="profile-playlists">${playlistRows}</div>`}<button class="profile-view-all" data-go="library">Ver todas las playlists</button></section>
        <section class="profile-section"><div class="profile-section-head"><h2>Artistas escuchados recientemente</h2></div>${profile.show_recent_artists===false&&!isSelf?'<p class="profile-section-empty">Este usuario mantiene oculta su actividad reciente.</p>':`<div class="profile-artists">${artistRows}</div>`}<button class="profile-view-all" data-go="stats">Ver todos los artistas</button></section>
        ${isSelf?`<section class="profile-section profile-privacy"><div class="profile-section-head"><h2>Privacidad del perfil</h2><span class="eyebrow">SOLO TÚ PUEDES CAMBIAR ESTO</span></div><label class="setting-row"><span><b>Mostrar playlists públicas</b><small>Permitir que otros vean tus listas públicas</small></span><input type="checkbox" data-profile-privacy="show_playlists" ${profile.show_playlists!==false?'checked':''}></label><label class="setting-row"><span><b>Mostrar artistas recientes</b><small>Compartir un resumen de artistas que escuchas</small></span><input type="checkbox" data-profile-privacy="show_recent_artists" ${profile.show_recent_artists!==false?'checked':''}></label><label class="setting-row"><span><b>Mostrar seguidores y siguiendo</b><small>Ocultar o mostrar los contadores del perfil</small></span><input type="checkbox" data-profile-privacy="show_followers" ${profile.show_followers!==false?'checked':''}></label>${['creator','moderator'].includes(rank)?`<label class="setting-row"><span><b>Mostrar mi insignia de rango</b><small>Solo oculta el distintivo visual; conserva tu rango y permisos.</small></span><input type="checkbox" data-badge-visibility ${state.badgeVisibility[targetId]!==false?'checked':''}></label>`:''}${isSelf&&state.isPremium?`<label class="setting-row"><span><b>Mostrar insignia Premium</b><small>Control visual independiente de tu rango de usuario.</small></span><input type="checkbox" data-premium-badge-visibility ${state.premiumBadgeVisibility[targetId]!==false?'checked':''}></label>`:''}</section>`:''}
        <div class="profile-footer-actions">${isSelf?'<button class="secondary-btn" data-go="settings">Configuración general</button><button class="secondary-btn" data-go="social">VYBE Social</button>':'<button class="secondary-btn" data-go="social">Volver a amigos</button>'}</div>`;
      $('profileStickyName').textContent=profile.display_name||profile.username||'Perfil';
      const image=host.querySelector('.profile-avatar-photo img');if(image){applyProfileDominantColor(host.querySelector('.profile-hero'),image);image.addEventListener('error',()=>{image.parentElement.innerHTML=`<span>${esc((profile.display_name||profile.username||'V').slice(0,1).toUpperCase())}</span>`;},{once:true});}
      const coverImage=host.querySelector('.profile-cover-image');if(coverImage)coverImage.addEventListener('error',()=>coverImage.remove(),{once:true});
    }catch(err){console.error('VYBE profile:',err);host.innerHTML=`<div class="profile-empty"><h2>No se pudo abrir el perfil</h2><p>${esc(err.message||'Comprueba la migración de Fase 8.')}</p><button class="secondary-btn" data-go="back">Volver</button></div>`;}
  }
  async function editVYBEProfile(){const p=state.activeProfileData||state.profile;if(!p||!state.user)return;setModal(`<span class="eyebrow">VYBE ID · PERFIL</span><h2>Editar perfil</h2><form id="vybeProfileEditForm" class="studio-form"><label class="field-label">Nombre visible<input name="display_name" maxlength="40" required value="${esc(p.display_name||p.username||'')}"></label><label class="field-label">Foto de perfil · URL HTTPS<input name="avatar_url" type="url" maxlength="500" placeholder="https://…" value="${esc(p.avatar_url||'')}"></label><label class="field-label">Imagen de portada · URL HTTPS<input name="cover_url" type="url" maxlength="500" placeholder="https://…" value="${esc(p.cover_url||'')}"></label><label class="field-label">Biografía<textarea name="bio" rows="3" maxlength="180">${esc(p.bio||'')}</textarea></label><button class="primary-btn full-btn" type="submit">Guardar perfil</button></form>`);$('vybeProfileEditForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget),name=String(f.get('display_name')||'').trim(),avatar=String(f.get('avatar_url')||'').trim(),cover=String(f.get('cover_url')||'').trim();if(!name){toast('Escribe un nombre visible.');return;}if((avatar&&!safeProfileImage(avatar))||(cover&&!safeProfileImage(cover))){toast('Las imágenes deben usar una URL http o https válida.');return;}const payload={display_name:name,avatar_url:avatar||null,cover_url:cover||null,bio:String(f.get('bio')||'').trim()||null};const {error}=await state.client.from('profiles').update(payload).eq('id',state.user.id);if(error){toast('No se pudo guardar: '+error.message);return;}state.profile={...state.profile,...payload};state.activeProfileData=state.profile;$('modalBackdrop').classList.remove('show');toast('Perfil actualizado.');renderVYBEProfile(state.user.id);});}
  async function toggleVYBEFollow(){const id=state.activeProfileId;if(!id||id===state.user?.id)return;const following=$('profileFollowBtn')?.dataset.following==='1';const result=following?await state.client.from('vybe_follows').delete().eq('follower_id',state.user.id).eq('following_id',id):await state.client.from('vybe_follows').insert({follower_id:state.user.id,following_id:id});if(result.error){toast('No se pudo actualizar el seguimiento: '+result.error.message);return;}toast(following?'Dejaste de seguir este perfil.':'Ahora sigues este perfil.');renderVYBEProfile(id);}
  function profileMoreMenu(){const id=state.activeProfileId,isSelf=id===state.user?.id;setModal(`<span class="eyebrow">VYBE PROFILE</span><h2>Opciones del perfil</h2><button class="modal-option" id="vybeShareProfile">↗ Compartir perfil</button><button class="modal-option" id="vybeCopyProfile">▣ Copiar enlace</button>${isSelf?'':`<button class="modal-option" id="vybeBlockProfile">⊘ Bloquear usuario</button><button class="modal-option" id="vybeReportProfile">⚑ Reportar perfil</button>`}`);}
  async function handleProfileMenuAction(action){const id=state.activeProfileId;if(!id)return;const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('profile',id);if(action==='copy'){try{await navigator.clipboard.writeText(url.href);toast('Enlace del perfil copiado.');}catch(_){prompt('Copia el enlace del perfil:',url.href);}}else if(action==='share'){if(navigator.share){try{await navigator.share({title:'Perfil VYBE',text:'Mira este perfil en VYBE MUSIC',url:url.href});}catch(_){}}else{await handleProfileMenuAction('copy');}}else if(action==='block'){if(!confirm('¿Bloquear este usuario? Ya no podrán abrirse sus perfiles entre ambas cuentas.'))return;const {error}=await state.client.from('user_blocks').insert({blocker_id:state.user.id,blocked_id:id});if(error)toast('No se pudo bloquear: '+error.message);else{toast('Usuario bloqueado.');showView('social');}}else if(action==='report'){const reason=prompt('Motivo: spam, acoso, contenido_inapropiado, suplantacion u otro.');if(!reason)return;const normalized=reason.trim().toLowerCase().replaceAll(' ','_');if(!['spam','acoso','contenido_inapropiado','suplantacion','otro'].includes(normalized)){toast('Motivo no válido.');return;}const details=prompt('Detalles opcionales (máximo 500 caracteres).')||null;const {error}=await state.client.from('user_reports').insert({reporter_id:state.user.id,reported_user_id:id,reason:normalized,details});if(error)toast(error.message);else toast('Reporte enviado. Gracias por ayudar a cuidar VYBE.');}}
  async function setProfilePrivacy(field,value){if(!state.user||!['show_playlists','show_recent_artists','show_followers'].includes(field))return;const {error}=await state.client.from('profiles').update({[field]:!!value}).eq('id',state.user.id);if(error){toast('No se pudo guardar la privacidad: '+error.message);renderVYBEProfile(state.user.id);return;}state.profile={...state.profile,[field]:!!value};state.activeProfileData=state.profile;toast('Privacidad actualizada.');renderVYBEProfile(state.user.id);}

  async function loadMyProfile() {
    if(!state.client||!state.user)return;
    const {data,error}=await state.client.from('profiles').select('*').eq('id',state.user.id).maybeSingle();
    if(error){console.info('Profile table:',error.message);return;}
    state.profile=data;
    renderDrawerProfile();
    await loadUserRanks([state.user.id]);
    if(data){$('myDisplayName').textContent=data.display_name||data.username||'Mi perfil';$('myUsername').textContent='@'+(data.username||'usuario');$('myAvatar').textContent=(data.display_name||data.username||'V').slice(0,1).toUpperCase();$('shareActivityToggle').checked=!!data.share_activity;state.settings.shareActivity=!!data.share_activity;write(STORE.settings,state.settings);}
    refreshSocialUI();
    if(state.user) await loadSocial();
    renderNotes();
  }
  function refreshSocialUI() {
    const logged=!!state.user;if($('authPanel'))$('authPanel').hidden=true;$('socialContent').hidden=!logged;
    if(logged&&state.profile){$('myDisplayName').textContent=state.profile.display_name||state.profile.username||'Mi perfil';$('myUsername').textContent='@'+(state.profile.username||'usuario');}
  }
  async function searchFriend() {
    if(!state.user||!state.client){toast('Inicia sesión primero.');return;}
    const username=$('friendSearch').value.trim().replace(/^@/,'').toLowerCase();if(!username)return;
    const {data,error}=await state.client.from('profiles').select('id,username,display_name').eq('username',username).limit(1);
    if(error){toast('No se pudo buscar: '+error.message);return;}
    const p=data?.[0];if(!p){$('friendSearchResult').innerHTML='<p class="empty">No encontramos ese usuario.</p>';return;}
    if(p.id===state.user.id){$('friendSearchResult').innerHTML='<p class="empty">Ese es tu propio perfil.</p>';return;}
    state.searchResultUser=p;await loadUserRanks([p.id]);$('friendSearchResult').innerHTML=`<div class="person-row"><div class="profile-avatar small-avatar">${esc((p.display_name||p.username||'V').slice(0,1).toUpperCase())}</div><div><b>${esc(p.display_name||p.username)} ${rankBadgeMarkup(state.userRanks[p.id]||'client',p.id)}</b><small>@${esc(p.username)}</small></div><button class="secondary-btn" data-profile-open="${esc(p.id)}">Ver perfil</button><button class="primary-btn" id="sendRequestBtn">Agregar</button></div>`;
    if($('sendRequestBtn'))$('sendRequestBtn').onclick=sendFriendRequest;
  }
  async function sendFriendRequest() {
    const p=state.searchResultUser;if(!p||!state.client||!state.user)return;
    const {error}=await state.client.from('friend_requests').insert({sender_id:state.user.id,receiver_id:p.id,status:'pending'});
    if(error)toast(error.code==='23505'?'Ya existe una solicitud.':error.message);else toast('Solicitud enviada.');
    $('friendSearchResult').innerHTML='';$('friendSearch').value='';
  }
  async function loadSocial() {
    if(!state.user||!state.client)return;
    const uid=state.user.id;
    const [req,friendship]=await Promise.all([
      state.client.from('friend_requests').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`).order('created_at',{ascending:false}).limit(50),
      state.client.from('friendships').select('*').or(`user_low.eq.${uid},user_high.eq.${uid}`).limit(100)
    ]);
    if(req.error)console.info(req.error.message); if(friendship.error)console.info(friendship.error.message);
    const incoming=(req.data||[]).filter(r=>r.receiver_id===uid&&r.status==='pending');
    const accepted=(friendship.data||[]).map(f=>f.user_low===uid?f.user_high:f.user_low);
    const ids=[...new Set([...accepted,...incoming.map(r=>r.sender_id)])];
    let profiles=[];if(ids.length){const result=await state.client.from('profiles').select('id,username,display_name').in('id',ids);profiles=result.data||[];}await loadUserRanks(ids);
    state.friends=(friendship.data||[]).map(f=>{const id=f.user_low===uid?f.user_high:f.user_low;return profiles.find(p=>p.id===id)||{id,username:'usuario',display_name:'Amigo'};});
    renderDrawerFriends();
    $('friendRequests').innerHTML=incoming.length?incoming.map(r=>{const p=profiles.find(x=>x.id===r.sender_id)||{};return `<div class="person-row"><div><b>${esc(p.display_name||p.username||'Usuario')} ${rankBadgeMarkup(state.userRanks[p.id]||'client',p.id)}</b><small>@${esc(p.username||'')}</small></div><button class="secondary-btn" data-profile-open="${esc(p.id||r.sender_id)}">Ver perfil</button><button class="primary-btn" data-accept-request="${esc(r.id)}" data-peer="${esc(r.sender_id)}">Aceptar</button></div>`;}).join(''):'<p class="empty">No tienes solicitudes pendientes.</p>';
    $('friendsList').innerHTML=state.friends.length?state.friends.map(p=>`<div class="person-row"><div class="profile-avatar small-avatar">${esc((p.display_name||p.username||'V').slice(0,1).toUpperCase())}</div><div><b>${esc(p.display_name||p.username)} ${rankBadgeMarkup(state.userRanks[p.id]||'client',p.id)}</b><small>@${esc(p.username||'')}</small></div><button class="secondary-btn" data-profile-open="${esc(p.id)}">Ver perfil</button><button class="secondary-btn" data-chat-friend="${esc(p.id)}">Chatear</button><button class="row-action" data-block-friend="${esc(p.id)}" title="Bloquear">⊘</button><button class="row-action" data-report-friend="${esc(p.id)}" title="Reportar">⚑</button></div>`).join(''):'<p class="empty">Todavía no tienes amigos agregados.</p>';
    const options='<option value="">Selecciona un amigo</option>'+state.friends.map(p=>`<option value="${esc(p.id)}">${esc(p.display_name||p.username||'Amigo')}</option>`).join('');
    $('fusionFriend').innerHTML=options;$('chatFriend').innerHTML=options;
  }
  async function acceptRequest(requestId,peerId) {
    const {error}=await state.client.from('friend_requests').update({status:'accepted'}).eq('id',requestId).eq('receiver_id',state.user.id);
    if(error){toast(error.message);return;}
    const [low,high]=[state.user.id,peerId].sort();const ins=await state.client.from('friendships').upsert({user_low:low,user_high:high},{onConflict:'user_low,user_high'});
    if(ins.error)toast(ins.error.message);else toast('¡Ahora son amigos!');await loadSocial();
  }
  async function openChat(friendId) {
    const friend=state.friends.find(p=>p.id===friendId);if(!friend)return;
    state.currentChat=friend;await loadUserRanks([friendId,state.user.id]);$('chatFriend').value=friendId;$('chatMessages').innerHTML=`<div class="chat-profile-link"><button type="button" data-profile-open="${esc(friendId)}">Ver perfil de ${esc(friend.display_name||friend.username||'amigo')} ${rankBadgeMarkup(state.userRanks[friendId]||'client',friendId)}</button></div><p class="empty">Cargando conversación…</p>`;
    if(state.chatChannel)state.client.removeChannel(state.chatChannel);
    state.chatChannel=state.client.channel(`vybe-chat-${state.user.id}-${friendId}`).on('postgres_changes',{event:'INSERT',schema:'public',table:'direct_messages'},payload=>{const m=payload.new;if((m.sender_id===state.user.id&&m.recipient_id===friendId)||(m.sender_id===friendId&&m.recipient_id===state.user.id))loadChat();}).subscribe();
    await loadChat();$('chatInput').focus();
  }
  async function loadChat() {
    if(!state.currentChat||!state.user)return;
    const uid=state.user.id,peer=state.currentChat.id;
    const {data,error}=await state.client.from('direct_messages').select('*').or(`sender_id.eq.${uid},recipient_id.eq.${uid}`).order('created_at',{ascending:true}).limit(200);
    if(error){$('chatMessages').innerHTML=`<p class="empty">No se pudo cargar el chat. Ejecuta el SQL adicional. ${esc(error.message)}</p>`;return;}
    const rows=(data||[]).filter(m=>(m.sender_id===uid&&m.recipient_id===peer)||(m.sender_id===peer&&m.recipient_id===uid));
    $('chatMessages').innerHTML=rows.length?rows.map(m=>`<div class="chat-bubble ${m.sender_id===uid?'mine':''}"><p>${esc(m.body)}</p><small>${new Date(m.created_at).toLocaleString('es-CO',{hour:'2-digit',minute:'2-digit'})}</small></div>`).join(''):'<p class="empty">Saluda a tu amigo y compartan su música favorita.</p>';
    $('chatMessages').scrollTop=$('chatMessages').scrollHeight;
  }
  async function sendMessage() {
    const body=$('chatInput').value.trim();if(!body||!state.currentChat||!state.user)return;
    if(body.length>500){toast('Máximo 500 caracteres.');return;}
    const {error}=await state.client.from('direct_messages').insert({sender_id:state.user.id,recipient_id:state.currentChat.id,body});
    if(error){toast('No se pudo enviar. Comprueba que la amistad esté aceptada y ejecuta el SQL adicional.');return;}
    $('chatInput').value='';await loadChat();
  }
  async function blockFriend(id) {
    if(!confirm('¿Bloquear a este usuario? No podrá enviarte mensajes.'))return;
    const {error}=await state.client.from('user_blocks').insert({blocker_id:state.user.id,blocked_id:id});
    if(error)toast(error.message);else{toast('Usuario bloqueado.');await loadSocial();}
  }
  async function reportFriend(id) {
    const reason=prompt('Motivo del reporte: spam, acoso, contenido_inapropiado, suplantacion u otro.');
    if(!reason)return;
    const allowed=['spam','acoso','contenido_inapropiado','suplantacion','otro'];
    const normalized=reason.trim().toLowerCase().replaceAll(' ','_');
    if(!allowed.includes(normalized)){toast('Usa uno de los motivos indicados.');return;}
    const details=prompt('Detalles opcionales (máximo 500 caracteres) o déjalo vacío.')||null;
    const {error}=await state.client.from('user_reports').insert({reporter_id:state.user.id,reported_user_id:id,reason:normalized,details});
    if(error)toast('No se pudo enviar el reporte. Ejecuta la migración SQL.');else toast('Reporte enviado. Gracias por ayudar a cuidar VYBE.');
  }
  async function syncTaste(songId) {
    if(!state.user||!state.client||!state.profile?.share_activity)return;
    const row={user_id:state.user.id,song_id:songId};
    if(state.liked.has(String(songId)))await state.client.from('music_taste_shares').upsert(row,{onConflict:'user_id,song_id'});
    else await state.client.from('music_taste_shares').delete().eq('user_id',state.user.id).eq('song_id',songId);
  }
  async function createFusion() {
    const friendId=$('fusionFriend').value;if(!friendId||!state.user){toast('Selecciona un amigo.');return;}
    const friend=state.friends.find(p=>p.id===friendId);const {data,error}=await state.client.from('music_taste_shares').select('song_id').eq('user_id',friendId).limit(100);
    if(error){$('fusionResult').innerHTML='<p class="empty">No se pudieron leer los gustos compartidos. Pídele a tu amigo activar «Compartir actividad» y ejecuta el SQL adicional.</p>';return;}
    const theirs=(data||[]).map(x=>String(x.song_id));const mine=[...state.liked];const ids=[...new Set([...mine,...theirs])];
    const picks=ids.map(trackById).filter(Boolean);if(!picks.length){$('fusionResult').innerHTML='<p class="empty">Todavía no hay suficientes favoritos compartidos. Ambos deben guardar canciones y activar compartir actividad.</p>';return;}
    const name=`VYBE Fusion · ${friend?.display_name||friend?.username||'Amigo'}`;
    const p={id:`local-${Date.now()}`,name,tracks:picks.map(x=>String(x.id)),remote:false};state.playlists.unshift(p);write(STORE.playlists,state.playlists);renderLibrary();
    $('fusionResult').innerHTML=`<div class="fusion-card"><b>✨ ${esc(name)}</b><small>${picks.length} canciones mezcladas según favoritos compartidos.</small><button class="secondary-btn" id="playFusionBtn">Reproducir Fusion</button></div>`;
    if($('playFusionBtn'))$('playFusionBtn').onclick=()=>playTrack(picks[0].id,picks);toast('¡Fusion creada!');
  }
  async function loadSharedPlaylist(code) {
    if(!state.client)return;
    const {data,error}=await state.client.from('playlists').select('id,name').eq('share_code',code).eq('is_public',true).maybeSingle();
    if(error||!data){toast('No encontramos esa playlist compartida.');return;}
    const {data:rows}=await state.client.from('playlist_tracks').select('song_id,position').eq('playlist_id',data.id).order('position');
    const tracks=(rows||[]).map(r=>trackById(r.song_id)).filter(Boolean);
    if(tracks.length){setCurrentTrack(tracks[0],tracks);showView('player');toast(`Playlist compartida: ${data.name}`);}else toast('La playlist no tiene canciones disponibles en este catálogo.');
  }

  function buildGameRecords() {
    state.records.reflex=Number(state.records.reflex)||0;
    $('arcadeRecords').textContent=`Snake ${state.records.snake||0} · Memory ${state.records.memory||0} · Quiz ${state.records.quiz||0} · Rhythm ${state.records.rhythm||0} · Reflex ${state.records.reflex||0}`;
  }
  function saveRecord(name,score) { state.records[name]=Math.max(Number(state.records[name])||0,score); write(STORE.records,state.records); buildGameRecords(); }
  function stopCurrentGame() { if(state.gameCleanup){state.gameCleanup();state.gameCleanup=null;} }
  function startGame(name) {
    stopCurrentGame();
    const stage=$('gameStage');
    if(name==='snake') {
      stage.innerHTML='<div class="game-kicker">VYBE ARCADE / 01</div><h2>🐍 Snake Music Run</h2><p>Recoge cada nota: cada manzana cambia a la siguiente canción de tu biblioteca. La serpiente acelera a medida que avanzas.</p><canvas id="snakeCanvas" width="360" height="360" class="snake-canvas" aria-label="Tablero de Snake"></canvas><div class="snake-hud"><b id="snakeScore">000</b><span id="snakeNowPlaying">Prepara tu siguiente track</span><span id="snakeLevel">LEVEL 01</span></div><div class="dpad"><button data-dir="up" aria-label="Arriba">↑</button><div><button data-dir="left" aria-label="Izquierda">←</button><button data-dir="down" aria-label="Abajo">↓</button><button data-dir="right" aria-label="Derecha">→</button></div></div><div class="game-actions"><button class="primary-btn" id="snakeStart">▶ Iniciar partida</button><button class="secondary-btn" id="snakePause" disabled>Ⅱ Pausar</button></div><p class="hint">También puedes deslizar sobre el tablero. Usa los botones del teléfono si lo prefieres.</p>';
      initSnake();
    } else if(name==='memory') {
      const icons=['🎧','🎵','🎤','🎹','🎚️','💿','🎛️','🔊'];
      const cards=[...icons,...icons].sort(()=>Math.random()-.5);
      stage.innerHTML=`<div class="game-kicker">VYBE ARCADE / 02</div><h2>Memory Frequencies</h2><p>Encuentra las ocho parejas de símbolos musicales con el menor número de intentos.</p><div class="memory-grid memory-grid-pro">${cards.map((v,i)=>`<button class="memory-card" data-card="${i}" data-value="${v}" aria-label="Carta ${i+1}"><span>V</span></button>`).join('')}</div><p id="memoryStatus" class="game-status">0 / 8 parejas · 0 intentos</p>`;
      let open=[],matches=0,tries=0,lock=false,pending=null;
      state.gameCleanup=()=>{if(pending)clearTimeout(pending);};
      stage.querySelectorAll('.memory-card').forEach(b=>b.onclick=()=>{
        if(lock||b.classList.contains('matched')||b.classList.contains('revealed'))return;
        b.classList.add('revealed');b.querySelector('span').textContent=b.dataset.value;open.push(b);
        if(open.length===2){tries++;lock=true;const same=open[0].dataset.value===open[1].dataset.value;
          if(same){open.forEach(x=>x.classList.add('matched'));matches++;open=[];lock=false;$('memoryStatus').textContent=`${matches} / 8 parejas · ${tries} intentos`;if(matches===8){saveRecord('memory',Math.max(1,180-tries));toast('¡Memory completado!');}}
          else pending=setTimeout(()=>{open.forEach(x=>{x.classList.remove('revealed');x.querySelector('span').textContent='V';});open=[];lock=false;$('memoryStatus').textContent=`${matches} / 8 parejas · ${tries} intentos`;pending=null;},720);
        }
      });
    } else if(name==='quiz') {
      const bank=[
        ['¿Qué formato suele conservar audio sin pérdida?','FLAC',['MP3','FLAC','AAC']],['¿Qué significa BPM?','Beats por minuto',['Bytes por minuto','Beats por minuto','Bajos por mezcla']],['¿Cuántas notas tiene una escala cromática?','12',['7','8','12']],['¿Qué elemento muestra la intensidad de frecuencias?','Visualizador',['Portada','Visualizador','Playlist']],['¿Qué unidad mide la frecuencia?','Hertz',['Watt','Hertz','Volt']],['¿Qué es un remix?','Una nueva versión de una canción',['Una portada','Una nueva versión de una canción','Un formato de imagen']],['¿Qué hace el ecualizador?','Ajusta bandas de frecuencia',['Cambia la portada','Ajusta bandas de frecuencia','Acelera internet']],['¿Qué es una lista de reproducción?','Una colección de pistas',['Un cable','Una colección de pistas','Un ecualizador']],['¿Qué significa estéreo?','Dos canales de audio',['Un solo canal','Dos canales de audio','Audio sin volumen']],['¿Qué tecnología se usa para audio web procesado?','Web Audio API',['Canvas API','Web Audio API','Map API']]
      ];
      const qs=bank.sort(()=>Math.random()-.5).slice(0,8);let score=0,i=0,locked=false,advanceTimer=null;
      state.gameCleanup=()=>clearTimeout(advanceTimer);
      function draw(){
        if(i>=qs.length){stage.innerHTML=`<div class="game-kicker">VYBE QUIZ / RESULTADO</div><h2>${score>=6?'Nivel maestro':'Buena sesión'} · ${score}/${qs.length}</h2><p>${score>=6?'Tu oído digital está afinado.':'Sigue jugando y aumenta tu conocimiento musical.'}</p><button class="primary-btn" id="quizAgain">↻ Volver a jugar</button>`;saveRecord('quiz',score);if($('quizAgain'))$('quizAgain').onclick=()=>startGame('quiz');return;}
        const q=qs[i];locked=false;stage.innerHTML=`<div class="game-kicker">VYBE QUIZ / ${String(i+1).padStart(2,'0')} DE ${qs.length}</div><div class="quiz-progress"><i style="width:${i/qs.length*100}%"></i></div><h2>${q[0]}</h2><div class="quiz-options">${q[2].map(a=>`<button class="game-action quiz-answer">${a}</button>`).join('')}</div><p class="game-status">Puntuación: ${score}</p>`;
        stage.querySelectorAll('.quiz-answer').forEach(b=>b.onclick=()=>{if(locked)return;locked=true;const ok=b.textContent===q[1];if(ok){score++;b.classList.add('correct');}else{b.classList.add('incorrect');stage.querySelectorAll('.quiz-answer').forEach(x=>{if(x.textContent===q[1])x.classList.add('correct');});}advanceTimer=setTimeout(()=>{i++;draw();},520);});
      } draw();
    } else if(name==='reflex') {
      stage.innerHTML='<div class="game-kicker">VYBE ARCADE / 04</div><h2>Reflex Pulse</h2><p>Espera la señal y toca tan pronto cambie. Cinco rondas calculan tu mejor reacción media.</p><button class="game-action" id="reflexStart">Iniciar prueba</button><button class="reflex-pad waiting" id="reflexPad" disabled>ESPERA LA SEÑAL</button><h2 id="reflexResult">—</h2><p id="reflexHint" class="hint">Tu mejor reacción quedará guardada.</p>';
      let ready=false,started=0,timer=null,round=0,total=0,best=Infinity;
      state.gameCleanup=()=>clearTimeout(timer);
      if($('reflexStart'))$('reflexStart').onclick=()=>{clearTimeout(timer);ready=false;$('reflexPad').disabled=true;$('reflexPad').textContent='ESPERA LA SEÑAL';$('reflexPad').className='reflex-pad waiting';$('reflexResult').textContent=`Ronda ${Math.min(round+1,5)} / 5`;$('reflexHint').textContent='No pulses antes de tiempo.';timer=setTimeout(()=>{ready=true;started=performance.now();$('reflexPad').disabled=false;$('reflexPad').textContent='¡AHORA!';$('reflexPad').className='reflex-pad ready';},1000+Math.random()*2600);};
      if($('reflexPad'))$('reflexPad').onclick=()=>{if(!ready){clearTimeout(timer);$('reflexHint').textContent='Anticipaste la señal. Vuelve a iniciar la ronda.';return;}const ms=Math.round(performance.now()-started);ready=false;round++;total+=ms;best=Math.min(best,ms);$('reflexResult').textContent=`${ms} ms · ${round}/5`;$('reflexHint').textContent=ms<250?'Reacción excelente.':ms<360?'Muy buen tiempo.':'Puedes mejorar en la siguiente ronda.';$('reflexPad').disabled=true;$('reflexPad').textContent='RONDA COMPLETADA';$('reflexPad').className='reflex-pad waiting';if(round===5){const avg=Math.round(total/5);$('reflexResult').textContent=`Media: ${avg} ms`;saveRecord('reflex',Math.max(0,1200-avg));$('reflexHint').textContent=`Mejor reacción: ${best} ms · Pulsa iniciar para repetir.`;round=0;total=0;best=Infinity;}};
    } else {
      stage.innerHTML='<div class="game-kicker">VYBE ARCADE / 05</div><h2>Rhythm Reactor</h2><p>Marca el pulso de forma estable durante 15 toques. Cuanto más constante seas, mayor será tu precisión.</p><div class="rhythm-meter"><i id="rhythmNeedle"></i></div><button class="rhythm-pad" id="beatTap">TOCAR EL BEAT</button><h2 id="beatScore">0%</h2><p id="beatHint" class="hint">Toca 15 veces a un ritmo constante.</p>';
      let times=[],finished=false;if($('beatTap'))$('beatTap').onclick=()=>{if(finished)return;const now=performance.now();times.push(now);$('beatScore').textContent=`${times.length}/15`;if(times.length>=4){const diffs=times.slice(1).map((x,i)=>x-times[i]);const avg=diffs.reduce((a,b)=>a+b,0)/diffs.length;const variance=diffs.reduce((a,b)=>a+Math.abs(b-avg),0)/diffs.length;const score=Math.max(0,Math.min(100,Math.round(100-variance/3)));$('rhythmNeedle').style.transform=`rotate(${(score/100)*160-80}deg)`;$('beatHint').textContent=score>=85?'Pulso preciso. Mantén la vibra.':score>=60?'Buen ritmo. Sigue así.':'Busca intervalos más constantes.';$('beatScore').textContent=`${score}% · ${times.length}/15`;}
        if(times.length===15){finished=true;const diffs=times.slice(1).map((x,i)=>x-times[i]);const avg=diffs.reduce((a,b)=>a+b,0)/diffs.length;const variance=diffs.reduce((a,b)=>a+Math.abs(b-avg),0)/diffs.length;const score=Math.max(0,Math.min(100,Math.round(100-variance/3)));saveRecord('rhythm',score);$('beatHint').textContent=`Ronda terminada · precisión ${score}%.`;$('beatTap').textContent='↻ Jugar otra vez';if($('beatTap'))$('beatTap').onclick=()=>startGame('rhythm');}};
    }
    buildGameRecords();
  }
  function initSnake() {
    const canvas=$('snakeCanvas'),ctx=canvas.getContext('2d');
    const size=18,cell=20,board=size*cell;
    let snake=[{x:5,y:9},{x:4,y:9},{x:3,y:9}],food={x:12,y:9},dir={x:1,y:0},nextDir={x:1,y:0},score=0,timer=null,paused=false,stepMs=155;
    const playable=()=>state.tracks.filter(t=>!!t.audio_url);
    const chooseSong=()=>{
      const songs=playable();if(!songs.length){$('snakeNowPlaying').textContent='Importa canciones para activar el cambio musical.';return;}
      const current=currentTrack();let idx=songs.findIndex(t=>String(t.id)===String(current?.id));const next=songs[(idx+1+songs.length)%songs.length];
      $('snakeNowPlaying').textContent=`♫ ${next.title} · ${next.artist||'VYBE'}`;
      playTrack(next.id,songs,{keepView:true});
    };
    const spawnFood=()=>{let p;do{p={x:Math.floor(Math.random()*size),y:Math.floor(Math.random()*size)};}while(snake.some(s=>s.x===p.x&&s.y===p.y));return p;};
    const draw=()=>{
      const g=ctx.createLinearGradient(0,0,board,board);g.addColorStop(0,'#100b1c');g.addColorStop(1,'#090711');ctx.fillStyle=g;ctx.fillRect(0,0,board,board);
      ctx.strokeStyle='rgba(194,160,255,.075)';ctx.lineWidth=1;for(let i=0;i<=size;i++){ctx.beginPath();ctx.moveTo(i*cell,0);ctx.lineTo(i*cell,board);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*cell);ctx.lineTo(board,i*cell);ctx.stroke();}
      ctx.save();ctx.shadowColor='#b88cff';ctx.shadowBlur=16;ctx.fillStyle='#cdb4ff';ctx.font='bold 19px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('♫',food.x*cell+cell/2,food.y*cell+cell/2);ctx.restore();
      snake.forEach((p,i)=>{ctx.save();ctx.shadowColor=i?'#8e65e8':'#d4c2ff';ctx.shadowBlur=i?6:14;const grad=ctx.createLinearGradient(p.x*cell,p.y*cell,(p.x+1)*cell,(p.y+1)*cell);grad.addColorStop(0,i?'#9d79f0':'#f1eaff');grad.addColorStop(1,i?'#55359b':'#9b70e9');ctx.fillStyle=grad;ctx.beginPath();ctx.roundRect(p.x*cell+2,p.y*cell+2,cell-4,cell-4,6);ctx.fill();ctx.restore();});
    };
    const setDirection=d=>{if(d.x!==-dir.x||d.y!==-dir.y)nextDir=d;};
    const step=()=>{
      if(paused)return;dir=nextDir;const head={x:snake[0].x+dir.x,y:snake[0].y+dir.y};
      const eating=head.x===food.x&&head.y===food.y;const body=eating?snake:snake.slice(0,-1);
      if(head.x<0||head.y<0||head.x>=size||head.y>=size||body.some(p=>p.x===head.x&&p.y===head.y)){
        clearInterval(timer);timer=null;$('snakePause').disabled=true;$('snakePause').textContent='Ⅱ Pausar';saveRecord('snake',score);toast(`Partida terminada · ${score} notas recogidas.`);return;
      }
      snake.unshift(head);
      if(eating){score++;$('snakeScore').textContent=String(score).padStart(3,'0');$('snakeLevel').textContent=`LEVEL ${String(Math.floor(score/5)+1).padStart(2,'0')}`;chooseSong();food=spawnFood();stepMs=Math.max(78,155-score*4);clearInterval(timer);timer=setInterval(step,stepMs);}
      else snake.pop();draw();
    };
    const start=()=>{clearInterval(timer);snake=[{x:5,y:9},{x:4,y:9},{x:3,y:9}];food=spawnFood();dir={x:1,y:0};nextDir={x:1,y:0};score=0;stepMs=155;paused=false;$('snakeScore').textContent='000';$('snakeLevel').textContent='LEVEL 01';$('snakePause').disabled=false;$('snakePause').textContent='Ⅱ Pausar';draw();timer=setInterval(step,stepMs);};
    if($('snakeStart'))$('snakeStart').onclick=start;
    if($('snakePause'))$('snakePause').onclick=()=>{if(!timer)return;paused=!paused;$('snakePause').textContent=paused?'▶ Continuar':'Ⅱ Pausar';$('snakeLevel').textContent=paused?'PAUSA':`LEVEL ${String(Math.floor(score/5)+1).padStart(2,'0')}`;};
    const dirs={up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};
    canvas.parentElement.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>setDirection(dirs[b.dataset.dir]));
    const keyHandler=e=>{const map={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',w:'up',s:'down',a:'left',d:'right'};const key=map[e.key];if(key&&$('snakeCanvas')){e.preventDefault();setDirection(dirs[key]);}};
    document.addEventListener('keydown',keyHandler);
    let pointer=null;
    const touchStart=e=>{const p=e.touches[0];pointer={x:p.clientX,y:p.clientY};};
    const touchEnd=e=>{if(!pointer)return;const p=e.changedTouches[0],dx=p.clientX-pointer.x,dy=p.clientY-pointer.y;if(Math.max(Math.abs(dx),Math.abs(dy))>18)setDirection(Math.abs(dx)>Math.abs(dy)?(dx>0?dirs.right:dirs.left):(dy>0?dirs.down:dirs.up));pointer=null;};
    canvas.addEventListener('touchstart',touchStart,{passive:true});canvas.addEventListener('touchend',touchEnd,{passive:true});
    state.gameCleanup=()=>{clearInterval(timer);document.removeEventListener('keydown',keyHandler);canvas.removeEventListener('touchstart',touchStart);canvas.removeEventListener('touchend',touchEnd);};
    if(currentTrack())$('snakeNowPlaying').textContent=`♫ ${currentTrack().title} · actual`;else $('snakeNowPlaying').textContent='Cada nota recogida cambia la canción.';
    draw();
  }

  function renderAll() {
    renderHome();
    renderSearch($('searchInput').value || '');
    renderLibrary();
    renderStats();
    renderDJ();
    buildGameRecords();
  }

  function applySettings() {
    document.body.classList.toggle('no-ambient',!state.settings.animations||state.settings.reduceMotion);
    document.body.classList.toggle('reduce-motion',state.settings.reduceMotion);
    document.body.classList.toggle('is-premium',!!state.isPremium);
    if(state.premiumStatusLoaded&&String(state.settings.theme||'purple').startsWith('premium_')&&!state.isPremium)state.settings.theme='purple';
    document.documentElement.dataset.theme = state.settings.theme || 'purple';
    $('animationsToggle').checked=!!state.settings.animations;$('reduceMotionToggle').checked=!!state.settings.reduceMotion;
    $('visualizerToggle').checked=!!state.settings.visualizer;$('autoplayToggle').checked=!!state.settings.autoplay;
    $('qualitySelect').value=state.settings.quality||'auto';$('volumeSlider').value=state.settings.volume??100;$('volumeLabel').textContent=`${state.settings.volume??100}%`;
    $('shareActivityToggle').checked=!!state.settings.shareActivity;
    $('themeSelect').value=state.settings.theme||'purple'; audio.volume=(state.settings.volume??100)/100;
  }
  function saveSettings() { write(STORE.settings,state.settings);applySettings(); }
  async function clearCache() {
    if('serviceWorker'in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.unregister()));}
    if('caches'in window){const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));}
    toast('Caché actualizada. Recargando…');setTimeout(()=>location.reload(),600);
  }
  function setModal(html) {$('modalContent').innerHTML=html;$('modalBackdrop').classList.add('show');}

  // Micro-interactions: tactile press + expanding light ripple for all actionable buttons.
  document.addEventListener('pointerdown', e=>{
    const button=e.target.closest('button');
    if(!button||button.disabled||state.settings.reduceMotion)return;
    const rect=button.getBoundingClientRect();
    const ripple=document.createElement('span');ripple.className='button-ripple';
    ripple.style.left=`${e.clientX-rect.left}px`;ripple.style.top=`${e.clientY-rect.top}px`;
    button.querySelector('.button-ripple')?.remove();button.appendChild(ripple);
    ripple.addEventListener('animationend',()=>ripple.remove(),{once:true});
  },{passive:true});

  // VYBE Notes and local clip previews. Cloud publishing requires a dedicated moderated backend.
  const notesKey='vybe_notes_local_v1', notesRead=()=>{try{return JSON.parse(localStorage.getItem(notesKey)||'[]')}catch{return[]}};
  async function renderNotes(){
    const local=notesRead().map(n=>({...n,local:true})); let remote=[];
    if(state.client&&state.user){
      try{
        const {data,error}=await state.client.from('feed_posts').select('id,user_id,body,created_at').order('created_at',{ascending:false}).limit(30);
        if(error)throw error;
        const posts=data||[], ids=[...new Set(posts.map(n=>n.user_id))], postIds=posts.map(n=>n.id);
        let profiles=[],likes=[],comments=[];
        if(ids.length){const pr=await state.client.from('profiles').select('id,display_name,username').in('id',ids);if(!pr.error)profiles=pr.data||[];}
        await loadUserRanks(ids);
        if(postIds.length){
          const [lr,cr]=await Promise.all([
            state.client.from('feed_post_likes').select('post_id,user_id').in('post_id',postIds),
            state.client.from('feed_post_comments').select('id,post_id,user_id,body,created_at').in('post_id',postIds).order('created_at',{ascending:true})
          ]);
          if(!lr.error)likes=lr.data||[];else console.info('VYBE feed likes:',lr.error.message);
          if(!cr.error)comments=cr.data||[];else console.info('VYBE feed comments:',cr.error.message);
        }
        const commentIds=[...new Set(comments.map(c=>c.user_id).filter(Boolean))];
        const missingCommentIds=commentIds.filter(id=>!ids.includes(id));
        if(missingCommentIds.length){const pr=await state.client.from('profiles').select('id,display_name,username').in('id',missingCommentIds);if(!pr.error)profiles.push(...(pr.data||[]));}
        await loadUserRanks(commentIds);
        remote=posts.map(n=>{const profile=profiles.find(x=>x.id===n.user_id);return {id:n.id,userId:n.user_id,text:n.body,time:new Date(n.created_at).toLocaleString('es-CO',{dateStyle:'short',timeStyle:'short'}),author:profile?.display_name||profile?.username||'Usuario VYBE',likes:likes.filter(x=>x.post_id===n.id).length,liked:likes.some(x=>x.post_id===n.id&&x.user_id===state.user.id),comments:comments.filter(x=>x.post_id===n.id).map(c=>{const cp=profiles.find(x=>x.id===c.user_id);return {...c,author:cp?.display_name||cp?.username||'Usuario VYBE'};})};});
      }catch(err){console.info('VYBE feed cloud:',err.message);}
    }
    const cards=remote.map(n=>`<article class="note-bubble" data-post-card="${esc(n.id)}"><b><button type="button" class="feed-author-link" data-profile-open="${esc(n.userId)}">${esc(n.author)} ${rankBadgeMarkup(state.userRanks[n.userId]||'client',n.userId)}</button> · ${esc(n.time)}</b><p>${esc(n.text)}</p><div class="feed-actions"><button type="button" data-feed-like="${esc(n.id)}" class="feed-action ${n.liked?'is-liked':''}">${n.liked?'♥':'♡'} <span>${n.likes}</span></button><button type="button" data-feed-comments="${esc(n.id)}" class="feed-action">💬 <span>${n.comments.length}</span></button></div><div class="feed-comments">${n.comments.map(c=>`<div class="feed-comment"><b><button type="button" class="feed-author-link" data-profile-open="${esc(c.user_id)}">${esc(c.author)} ${rankBadgeMarkup(state.userRanks[c.user_id]||'client',c.user_id)}</button></b><span>${esc(c.body)}</span></div>`).join('')}<div class="feed-comment-compose"><input maxlength="300" placeholder="Escribe un comentario..." data-comment-input="${esc(n.id)}"><button type="button" data-comment-send="${esc(n.id)}">Enviar</button></div></div></article>`);
    const localCards=local.map(n=>`<div class="note-bubble"><b>${esc(n.author||'Tu publicación')} · ${esc(n.time||'Ahora')} · Este dispositivo</b><p>${esc(n.text)}</p></div>`);
    const arr=[...cards,...localCards].slice(0,40);
    $('notesFeed').innerHTML=arr.length?arr.join(''):'<p class="empty">El feed está listo. Publica tu primera vibra.</p>';
  }
  if($('publishNoteBtn'))$('publishNoteBtn').onclick=async()=>{const v=$('noteInput')?.value.trim();if(!v){toast('Escribe algo para tu publicación.');return;}if(!state.client||!state.user){toast('Inicia sesión para publicar en la nube.');return;}const {error}=await state.client.from('feed_posts').insert({user_id:state.user.id,body:v});if(error){toast('No se pudo publicar: '+error.message);return;}$('noteInput').value='';toast('¡Publicación compartida en VYBE FEED!');await renderNotes();};
  if($('addClipBtn'))if($('addClipBtn'))$('addClipBtn').onclick=()=>$('clipFileInput').click();
  if($('clipFileInput'))if($('clipFileInput'))$('clipFileInput').onchange=e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;if(!f.type.startsWith('video/')){toast('Selecciona un vídeo.');return;}if(f.size>35*1024*1024){toast('El clip debe pesar menos de 35 MB.');return;}const url=URL.createObjectURL(f);const card=document.createElement('div');card.className='clip-card';const v=document.createElement('video');v.src=url;v.controls=true;v.playsInline=true;v.loop=true;const cap=document.createElement('p');cap.textContent=f.name;card.append(v,cap);$('clipsFeed').prepend(card);toast('Vista previa local creada. Aún no se ha publicado.');};
  if($('notesFeed'))renderNotes();

  // Delegated actions keep dynamically-rendered cards functional.
  document.addEventListener('click', async e=>{
    const feedLike=e.target.closest('[data-feed-like]');
    if(feedLike){
      if(!state.client||!state.user){toast('Inicia sesión para dar Me gusta.');return;}
      const postId=feedLike.dataset.feedLike;feedLike.disabled=true;
      const {data:existing,error:findError}=await state.client.from('feed_post_likes').select('id').eq('post_id',postId).eq('user_id',state.user.id).maybeSingle();
      if(findError){toast('No se pudieron cargar los likes. Ejecuta la migración del Feed.');feedLike.disabled=false;return;}
      const result=existing?await state.client.from('feed_post_likes').delete().eq('id',existing.id):await state.client.from('feed_post_likes').insert({post_id:postId,user_id:state.user.id});
      if(result.error)toast('Error al actualizar Me gusta: '+result.error.message);else await renderNotes();return;
    }
    const commentSend=e.target.closest('[data-comment-send]');
    if(commentSend){
      if(!state.client||!state.user){toast('Inicia sesión para comentar.');return;}
      const postId=commentSend.dataset.commentSend,input=document.querySelector(`[data-comment-input="${postId}"]`),body=input?.value.trim();
      if(!body){toast('Escribe un comentario.');return;}
      commentSend.disabled=true;const {error}=await state.client.from('feed_post_comments').insert({post_id:postId,user_id:state.user.id,body});
      if(error)toast('No se pudo comentar: '+error.message);else{toast('Comentario publicado.');await renderNotes();}return;
    }
    const commentToggle=e.target.closest('[data-feed-comments]');
    if(commentToggle){const card=commentToggle.closest('[data-post-card]');card?.classList.toggle('comments-open');return;}
    const go=e.target.closest('[data-go]');if(go){showView(go.dataset.go);return;}
    const nav=e.target.closest('[data-view]');if(nav){showView(nav.dataset.view);return;}
    const play=e.target.closest('[data-play]');if(play){playTrack(play.dataset.play);return;}
    const like=e.target.closest('[data-like]');if(like){toggleLike(like.dataset.like);return;}
    const lib=e.target.closest('[data-lib]');if(lib){state.lib=lib.dataset.lib;document.querySelectorAll('[data-lib]').forEach(x=>x.classList.toggle('selected',x.dataset.lib===state.lib));renderLibrary();return;}
    const game=e.target.closest('[data-game]');if(game){startGame(game.dataset.game);return;}
    const djPlay=e.target.closest('[data-dj-play]');if(djPlay){playDJMix(Number(djPlay.dataset.djPlay));return;}
    const add=e.target.closest('[data-add-playlist]');if(add){addTrackToPlaylist(add.dataset.addPlaylist);return;}
    const open=e.target.closest('[data-open-playlist]');if(open){openPlaylist(Number(open.dataset.openPlaylist));return;}
    const share=e.target.closest('[data-share-playlist]');if(share){sharePlaylist(Number(share.dataset.sharePlaylist));return;}
    const pubOpen=e.target.closest('[data-open-public-playlist]');if(pubOpen){openPublicPlaylist(pubOpen.dataset.openPublicPlaylist);return;}
    const pubSave=e.target.closest('[data-save-public-playlist]');if(pubSave){savePublicPlaylist(pubSave.dataset.savePublicPlaylist);return;}
    const collaborator=e.target.closest('[data-invite-collab]');if(collaborator){invitePlaylistCollaborator(Number(collaborator.dataset.inviteCollab));return;}
    const qplay=e.target.closest('[data-queue-play]');if(qplay){const i=Number(qplay.dataset.queuePlay),t=state.queue[i];if(t)playTrack(t.id,state.queue);return;}
    const accept=e.target.closest('[data-accept-request]');if(accept){acceptRequest(accept.dataset.acceptRequest,accept.dataset.peer);return;}
    const chat=e.target.closest('[data-chat-friend]');if(chat){openChat(chat.dataset.chatFriend);return;}
    const block=e.target.closest('[data-block-friend]');if(block){blockFriend(block.dataset.blockFriend);return;}
    const report=e.target.closest('[data-report-friend]');if(report){reportFriend(report.dataset.reportFriend);return;}
  });
  $('searchInput').addEventListener('input',e=>renderSearch(e.target.value));
  $('searchFilters').addEventListener('click',e=>{const b=e.target.closest('[data-filter]');if(!b)return;state.filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('selected',x===b));renderSearch($('searchInput').value);});
  if($('importBtn'))$('importBtn').onclick=()=>$('fileInput').click();
  if($('fileInput'))$('fileInput').onchange=async e=>{const files=[...e.target.files||[]];let saved=0;for(const f of files){const id=`local-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;const url=URL.createObjectURL(f);state.localUrls.push(url);const track={id,title:f.name.replace(/\.[^.]+$/,''),artist:'Archivo de este dispositivo',audio_url:url,cover_url:placeholder,local:true};state.tracks.unshift(track);try{await saveMedia(`audio:${id}`,{kind:'audio',trackId:id,title:track.title,artist:track.artist,blob:f,addedAt:new Date().toISOString()});saved++;}catch(err){console.info('Audio no persistido:',err.message);}}renderAll();toast(`${files.length} archivo(s) importados. ${saved===files.length?'Guardados para próximas sesiones.':'Algunos solo estarán disponibles en esta sesión.'}`);e.target.value='';};
  if($('newPlaylistBtn'))$('newPlaylistBtn').onclick=createPlaylist;
  if($('shareLibraryBtn'))$('shareLibraryBtn').onclick=()=>shareText('Mi biblioteca VYBE',`Mi biblioteca de VYBE MUSIC tiene ${state.liked.size} favoritos y ${state.playlists.length} playlists. 💜`);
  if($('shareWeekBtn'))$('shareWeekBtn').onclick=shareWeekly;if($('shareWeekHome'))$('shareWeekHome').onclick=shareWeekly;
  if($('djBuildBtn'))$('djBuildBtn').onclick=buildDJMix; if($('djPlayBtn'))$('djPlayBtn').onclick=()=>playDJMix(0);
  if($('djShareBtn'))$('djShareBtn').onclick=()=>{if(state.dj.mix.length)shareText('Mi VYBE DJ Session',`💜 Mi sesión ${$('djMixTitle').textContent} en VYBE\n${state.dj.mix.map((t,i)=>`${i+1}. ${t.title} — ${t.artist||''}`).join('\n')}\n#VYBEMUSIC`);};
  if($('djEnergy'))$('djEnergy').oninput=e=>$('djEnergyValue').textContent=`${e.target.value} / 5`;
  if($('djFadeSeconds'))$('djFadeSeconds').oninput=e=>{state.dj.fadeSeconds=Number(e.target.value);$('djFadeValue').textContent=`${e.target.value} s`;};
  if($('djAutoNext'))$('djAutoNext').onchange=e=>{state.dj.autoNext=e.target.checked;state.settings.autoplay=e.target.checked;write(STORE.settings,state.settings);toast(e.target.checked?'Continuidad automática activada':'Continuidad automática desactivada');};
  if($('djFadeToggle'))$('djFadeToggle').onchange=e=>{state.dj.fade=e.target.checked;toast(e.target.checked?'Fundido suave activado':'Fundido suave desactivado');};
  $('djPrompt').addEventListener('keydown',e=>{if(e.key==='Enter'){const v=e.target.value.toLowerCase();if(/fiesta|bail|party/.test(v))$('djMood').value='party';else if(/entren|energ|gym|correr/.test(v))$('djMood').value='energy';else if(/dorm|calm|relaj|chill|noche/.test(v))$('djMood').value='chill';else if(/concentr|estudi|trabaj|focus/.test(v))$('djMood').value='focus';else if(/amor|romant/.test(v))$('djMood').value='romance';buildDJMix();}});
  document.querySelectorAll('[data-dj-prompt]').forEach(b=>b.onclick=()=>{$('djPrompt').value=b.dataset.djPrompt;const v=b.dataset.djPrompt.toLowerCase();$('djMood').value=/fiesta/.test(v)?'party':/entren/.test(v)?'energy':/noche/.test(v)?'night':'focus';buildDJMix();});
  $('miniPlayer').addEventListener('click',e=>{if(e.target.closest('button'))return;if(currentTrack())showView('player');});
  if($('playBtn'))$('playBtn').onclick=togglePlay;if($('miniPlayBtn'))$('miniPlayBtn').onclick=togglePlay;if($('nextBtn'))$('nextBtn').onclick=nextTrack;if($('miniNextBtn'))$('miniNextBtn').onclick=nextTrack;if($('prevBtn'))$('prevBtn').onclick=prevTrack;
  if($('shuffleBtn'))$('shuffleBtn').onclick=()=>{state.shuffle=!state.shuffle;$('shuffleBtn').classList.toggle('control-active',state.shuffle);toast(state.shuffle?'Aleatorio activado':'Aleatorio desactivado');};
  if($('repeatBtn'))$('repeatBtn').onclick=()=>{state.repeat=!state.repeat;audio.loop=state.repeat;$('repeatBtn').classList.toggle('control-active',state.repeat);toast(state.repeat?'Repetir canción activado':'Repetición desactivada');};
  if($('likeBtn'))$('likeBtn').onclick=()=>{const t=currentTrack();if(t)toggleLike(t.id);};
  if($('lyricsBtn'))$('lyricsBtn').onclick=()=>$('lyricsPanel').classList.toggle('show');
  if($('lyricsFullBtn'))$('lyricsFullBtn').onclick=openLyricsCinema;
  if($('lyricsCinemaClose'))$('lyricsCinemaClose').onclick=closeLyricsCinema;
  if($('refreshPublicPlaylistsBtn'))$('refreshPublicPlaylistsBtn').onclick=loadCloudPlaylists;
  if($('studioUploadForm'))$('studioUploadForm').addEventListener('submit',publishStudioSong);
  if($('studioBatchForm'))$('studioBatchForm').addEventListener('submit',publishStudioBatch);
  if($('studioManifestForm'))$('studioManifestForm').addEventListener('submit',publishStudioManifest);
  if($('studioReleaseForm'))$('studioReleaseForm').addEventListener('submit',submitStudioRelease);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state.user)checkDueHomeReleases().catch(()=>{});});
  if($('studioReleaseType'))$('studioReleaseType').onchange=releaseTypeChanged;
  ['studioReleaseTitle','studioReleaseArtist','studioReleaseAt'].forEach(id=>{if($(id))$(id).addEventListener('input',updateReleasePreview);});
  if($('studioReleaseAt')){const minRelease=()=>{$('studioReleaseAt').min=localDateTimeValue(new Date(Date.now()+60000));};minRelease();$('studioReleaseAt').addEventListener('focus',minRelease);$('studioReleaseAt').addEventListener('change',()=>{minRelease();updateReleasePreview();});}
  if($('studioReleaseClearBtn'))$('studioReleaseClearBtn').onclick=()=>{$('studioReleaseForm').reset();updateReleaseCoverPreview();if($('studioReleaseSongSearch'))$('studioReleaseSongSearch').value='';populateReleaseSongPicker();releaseTypeChanged();};
  if($('studioReleaseRefreshBtn'))$('studioReleaseRefreshBtn').onclick=()=>loadStudioReleases().catch(err=>toast(`No se pudieron cargar lanzamientos: ${err.message}`));
  if($('studioReleaseSongPicker'))$('studioReleaseSongPicker').addEventListener('change',e=>{const input=e.target.closest('[data-release-song]');if(!input)return;if(($('studioReleaseType').value||'single')==='single'&&input.checked){document.querySelectorAll('#studioReleaseSongPicker [data-release-song]').forEach(x=>{if(x!==input)x.checked=false;});}updateReleaseSelectionSummary();updateReleasePreview();});
  if($('studioReleaseSongSearch'))$('studioReleaseSongSearch').addEventListener('input',filterReleaseSongPicker);
  if($('studioReleaseCover'))$('studioReleaseCover').addEventListener('change',updateReleaseCoverPreview);
  document.querySelectorAll('[data-release-preset]').forEach(btn=>btn.addEventListener('click',()=>{const days=Math.max(1,Number(btn.dataset.releasePreset)||1),date=new Date(Date.now()+days*86400000);date.setSeconds(0,0);$('studioReleaseAt').value=localDateTimeValue(date);updateReleasePreview();}));
  if($('studioAdminPanel'))$('studioAdminPanel').addEventListener('click',e=>{const edit=e.target.closest('[data-release-edit]');if(edit){studioShowReschedule(edit.dataset.releaseEdit);return;}const saveDate=e.target.closest('[data-release-save-date]');if(saveDate){studioSaveReschedule(saveDate.dataset.releaseSaveDate);return;}const cancelEdit=e.target.closest('[data-release-cancel-edit]');if(cancelEdit){renderStudioReleases();return;}const pub=e.target.closest('[data-release-publish]');if(pub){studioPublishReleaseNow(pub.dataset.releasePublish);return;}const cancel=e.target.closest('[data-release-cancel]');if(cancel){studioCancelRelease(cancel.dataset.releaseCancel);return;}});
  if($('authGate')){
    $('authGate').addEventListener('click',e=>{
      const nav=e.target.closest('[data-auth-screen-go]');if(nav){showAuthGate(nav.dataset.authScreenGo);return;}
      const resend=e.target.closest('#authResendBtn');if(resend){vybeResendConfirmation();return;}
      if(e.target.closest('#authConfirmedBtn')){showAuthGate('login','Cuando hayas pulsado el enlace del correo, inicia sesión con tu contraseña.','success');return;}
      if(e.target.closest('#authChangeEmailBtn')){$('vybeSignupEmail').value=state.authPendingEmail||'';$('vybeSignupPassword').value='';$('vybeSignupConfirm').value='';clearPendingEmail();showAuthGate('signup','Escribe el nuevo correo y vuelve a registrarte. La cuenta anterior sin confirmar seguirá pendiente.','info');return;}
      const toggle=e.target.closest('[data-password-toggle]');if(toggle){const input=$(toggle.dataset.passwordToggle);if(input){input.type=input.type==='password'?'text':'password';toggle.textContent=input.type==='password'?'Mostrar':'Ocultar';}}
      if(e.target.closest('#authGoogleBtn'))vybeGoogleLogin();
    });
    if($('vybeSignupForm'))$('vybeSignupForm').addEventListener('submit',vybeRegister);
    if($('vybeLoginForm'))$('vybeLoginForm').addEventListener('submit',vybeLogin);
    if($('vybeForgotForm'))$('vybeForgotForm').addEventListener('submit',vybeForgotPassword);
    if($('vybeResetForm'))$('vybeResetForm').addEventListener('submit',vybeResetPassword);
    if($('vybeSignupPassword'))$('vybeSignupPassword').addEventListener('input',updatePasswordStrength);
  }
  if($('studioCsvTemplateBtn'))$('studioCsvTemplateBtn').onclick=downloadStudioCsvTemplate;
  if($('studioRefreshBtn'))$('studioRefreshBtn').onclick=loadStudioDashboard;
  if($('studioLoadMoreBtn'))$('studioLoadMoreBtn').onclick=loadStudioMore;
  if($('studioExportBtn'))$('studioExportBtn').onclick=exportStudioCatalog;if($('studioBackupBtn'))$('studioBackupBtn').onclick=exportStudioBackupManifest;
  if($('studioHealthBtn'))$('studioHealthBtn').onclick=runStudioHealth;
  if($('studioAssetsRefreshBtn'))$('studioAssetsRefreshBtn').onclick=loadStudioAssets;if($('studioAssetUploadForm'))$('studioAssetUploadForm').addEventListener('submit',uploadStudioAsset);if($('studioArtistsRefreshBtn'))$('studioArtistsRefreshBtn').onclick=loadStudioArtists;if($('studioArtistAssignForm'))$('studioArtistAssignForm').addEventListener('submit',assignStudioArtist);if($('studioNotificationsRefreshBtn'))$('studioNotificationsRefreshBtn').onclick=loadStudioCampaignHistory;if($('studioCampaignTarget'))$('studioCampaignTarget').onchange=e=>$('studioCampaignIdsWrap').hidden=e.target.value!=='selected';if($('studioCampaignForm'))$('studioCampaignForm').addEventListener('submit',sendStudioCampaign);if($('studioFeatureRefreshBtn'))$('studioFeatureRefreshBtn').onclick=loadPhase8StudioPanels;if($('studioSupportRefreshBtn'))$('studioSupportRefreshBtn').onclick=loadStudioSupport;if($('studioTrashRefreshBtn'))$('studioTrashRefreshBtn').onclick=loadStudioTrash;if($('studioMonitorRunBtn'))$('studioMonitorRunBtn').onclick=()=>runAdvancedSystemMonitor().catch(err=>toast('Diagnóstico: '+err.message));if($('studioExperimentsRefreshBtn'))$('studioExperimentsRefreshBtn').onclick=loadStudioExperiments;if($('studioExperimentForm'))$('studioExperimentForm').addEventListener('submit',addStudioExperiment);if($('studioExperimentPercent'))$('studioExperimentPercent').oninput=e=>$('studioExperimentPercentLabel').textContent=e.target.value+'%';if($('artistRequestForm'))$('artistRequestForm').addEventListener('submit',submitArtistRequest);if($('artistCenterRefreshBtn'))$('artistCenterRefreshBtn').onclick=loadArtistCenter;
  if($('studioStaffForm'))$('studioStaffForm').addEventListener('submit',studioAddAdmin);
  if($('studioSearch'))$('studioSearch').oninput=e=>{state.studio.search=e.target.value;renderStudioTracks();};
  if($('studioFilter'))$('studioFilter').onchange=e=>{state.studio.filter=e.target.value;renderStudioTracks();};
  if($('studioAdminPanel'))$('studioAdminPanel').addEventListener('click',e=>{
    const edit=e.target.closest('[data-studio-edit]');if(edit){openStudioEdit(edit.dataset.studioEdit);return;}
    const feature=e.target.closest('[data-studio-feature]');if(feature){const t=state.studio.tracks.find(x=>String(x.id)===feature.dataset.studioFeature);if(t)studioUpdateSong(t.id,{is_featured:!t.is_featured},t.is_featured?'Se quitó el destaque.':'Canción destacada.');return;}
    const active=e.target.closest('[data-studio-active]');if(active){const t=state.studio.tracks.find(x=>String(x.id)===active.dataset.studioActive);if(t){const next=t.is_active===false;if(confirm(next?'¿Volver a publicar esta canción?':'¿Despublicar esta canción del catálogo?'))studioUpdateSong(t.id,{is_active:next,scheduled_at:null},next?'Canción publicada de nuevo.':'Canción despublicada.');}return;}
    const del=e.target.closest('[data-studio-delete]');if(del){studioDeleteSong(del.dataset.studioDelete);return;}
    const restore=e.target.closest('[data-studio-restore]');if(restore){studioRestoreSong(restore.dataset.studioRestore);return;}
    const purge=e.target.closest('[data-studio-purge]');if(purge){studioPurgeSong(purge.dataset.studioPurge);return;}
    const schedule=e.target.closest('[data-studio-schedule]');if(schedule){studioScheduleSong(schedule.dataset.studioSchedule);return;}
    const publishNow=e.target.closest('[data-studio-publish-now]');if(publishNow){studioUpdateSong(publishNow.dataset.studioPublishNow,{is_active:true,deleted_at:null,scheduled_at:null},'Lanzamiento publicado ahora.');return;}
    const rmAdmin=e.target.closest('[data-studio-remove-admin]');if(rmAdmin){studioRemoveAdmin(rmAdmin.dataset.studioRemoveAdmin);return;}
    const playlistPublic=e.target.closest('[data-studio-playlist-public]');if(playlistPublic){const item=state.studio.playlists.find(x=>String(x.id)===playlistPublic.dataset.studioPlaylistPublic);if(item)studioUpdatePlaylist(item.id,{is_public:!item.is_public},item.is_public?'Playlist privada.':'Playlist pública.');return;}
    const playlistFeature=e.target.closest('[data-studio-playlist-feature]');if(playlistFeature){const item=state.studio.playlists.find(x=>String(x.id)===playlistFeature.dataset.studioPlaylistFeature);if(item)studioUpdatePlaylist(item.id,{is_featured:!item.is_featured},item.is_featured?'Se quitó el destaque.':'Playlist destacada.');}
  });
  if($('studioAdminPanel'))$('studioAdminPanel').addEventListener('change',e=>{const select=e.target.closest('[data-studio-report-status]');if(select)studioUpdateReport(select.dataset.studioReportStatus,select.value);const check=e.target.closest('[data-studio-select-song]');if(check){if(check.checked)state.studio.selectedSongs.add(String(check.dataset.studioSelectSong));else state.studio.selectedSongs.delete(String(check.dataset.studioSelectSong));const count=$('studioSelectedCount');if(count)count.textContent=`${state.studio.selectedSongs.size} seleccionadas`;}});
  if($('studioBulkFeatureBtn'))$('studioBulkFeatureBtn').onclick=()=>runStudioBulk('feature');
  if($('studioBulkPublishBtn'))$('studioBulkPublishBtn').onclick=()=>runStudioBulk('publish');
  if($('studioBulkArchiveBtn'))$('studioBulkArchiveBtn').onclick=()=>runStudioBulk('archive');
  if($('studioBulkTrashBtn'))$('studioBulkTrashBtn').onclick=()=>runStudioBulk('trash');
  if($('studioAdminPanel'))$('studioAdminPanel').addEventListener('click',e=>{const post=e.target.closest('[data-studio-hide-post]');if(post){const item=state.studio.feedPosts.find(x=>String(x.id)===post.dataset.studioHidePost);if(item)studioModerateContent('feed_posts',item.id,!item.is_hidden);return;}const comment=e.target.closest('[data-studio-hide-comment]');if(comment){const item=state.studio.feedComments.find(x=>String(x.id)===comment.dataset.studioHideComment);if(item)studioModerateContent('feed_post_comments',item.id,!item.is_hidden);}});
  if($('shareMonthWrapped'))$('shareMonthWrapped').onclick=()=>shareWrapped('month');
  if($('shareYearWrapped'))$('shareYearWrapped').onclick=()=>shareWrapped('year');
  if($('sleepTimerOpenBtn'))$('sleepTimerOpenBtn').onclick=()=>openSleepTimer();
  if($('lyricsCinemaPlay'))$('lyricsCinemaPlay').onclick=()=>audio.paused?audio.play().catch(()=>toast('No se pudo iniciar el audio.')):audio.pause();
  if($('lyricsCinemaPrev'))$('lyricsCinemaPrev').onclick=()=>$('prevBtn').click();
  if($('lyricsCinemaNext'))$('lyricsCinemaNext').onclick=()=>$('nextBtn').click();
  if($('cinemaSeek'))$('cinemaSeek').oninput=e=>{if(audio.duration)audio.currentTime=audio.duration*Number(e.target.value)/100;};
  if($('cinemaEdit'))$('cinemaEdit').onclick=editCurrentLyrics;
  if($('lyricsCinemaMore'))$('lyricsCinemaMore').onclick=()=>toast('Usa Editar letra para personalizar la sincronización.');
  $('lyricsCinema').addEventListener('click',e=>{if(e.target===$('lyricsCinema'))closeLyricsCinema();});
if($('editLyricsBtn'))$('editLyricsBtn').onclick=editCurrentLyrics;if($('queueBtn'))$('queueBtn').onclick=()=>$('queuePanel').classList.toggle('show');if($('eqBtn'))$('eqBtn').onclick=()=>$('eqPanel').classList.toggle('show');
  if($('coverImportBtn'))$('coverImportBtn').onclick=()=>{if(!currentTrack()){toast('Selecciona una canción primero.');return;}$('coverFileInput').click();};
  if($('canvasImportBtn'))$('canvasImportBtn').onclick=()=>{if(!currentTrack()){toast('Selecciona una canción primero.');return;}$('canvasFileInput').click();};
  if($('coverFileInput'))$('coverFileInput').onchange=async e=>{
    const f=e.target.files?.[0],t=currentTrack();e.target.value='';if(!f||!t)return;
    if(!f.type.startsWith('image/')){toast('Selecciona una imagen JPG, PNG o WebP.');return;}
    if(f.size>15*1024*1024){toast('La portada debe pesar menos de 15 MB para cuidar el almacenamiento.');return;}
    const url=URL.createObjectURL(f);state.localUrls.push(url);t.cover_url=url;
    try{await saveMedia(`cover:${t.id}`,{kind:'cover',trackId:String(t.id),blob:f});state.mediaRecords.push({kind:'cover',trackId:String(t.id),blob:f});toast('Portada guardada para esta canción en este dispositivo.');}
    catch(err){toast('Portada aplicada solo durante esta sesión.');}
    updatePlayer();renderAll();
  };
  if($('canvasFileInput'))$('canvasFileInput').onchange=async e=>{
    const f=e.target.files?.[0],t=currentTrack();e.target.value='';if(!f||!t)return;
    if(!f.type.startsWith('video/')){toast('Selecciona un vídeo MP4 o WebM.');return;}
    if(f.size>60*1024*1024){toast('El vídeo supera 60 MB. Usa un clip más corto y ligero.');return;}
    const url=URL.createObjectURL(f);state.localUrls.push(url);t.canvas_url=url;
    try{await saveMedia(`canvas:${t.id}`,{kind:'canvas',trackId:String(t.id),blob:f});state.mediaRecords.push({kind:'canvas',trackId:String(t.id),blob:f});toast('Canvas guardado. Se reproducirá en bucle con esta canción.');}
    catch(err){toast('Canvas aplicado solo durante esta sesión.');}
    updatePlayer();const v=$('playerCanvas');v.loop=true;v.muted=true;if(!audio.paused)v.play().catch(()=>{});
  };
  if($('canvasDemoBtn'))$('canvasDemoBtn').onclick=()=>{
    const t=currentTrack();if(!t){toast('Reproduce o selecciona una canción para probar Canvas.');return;}
    t.canvas_url='./assets/vybe-motion-demo.mp4';updatePlayer();
    const video=$('playerCanvas');video.loop=true;video.muted=true;video.play().catch(()=>toast('Tu navegador no pudo iniciar el vídeo demo.'));
    toast('VYBE Motion Art activado. Puedes reemplazarlo con tu propio vídeo.');
  };
  if($('canvasRemoveBtn'))$('canvasRemoveBtn').onclick=async()=>{
    const t=currentTrack();if(!t){toast('Selecciona una canción primero.');return;}
    if(!t.canvas_url){toast('Esta canción no tiene un Canvas personalizado.');return;}
    const old=t.canvas_url;t.canvas_url='';
    try{await deleteSavedMedia(`canvas:${t.id}`);state.mediaRecords=state.mediaRecords.filter(r=>!(r.kind==='canvas'&&String(r.trackId)===String(t.id)));}
    catch(err){console.info('Canvas removal:',err.message);}
    const v=$('playerCanvas');v.pause();v.removeAttribute('src');v.dataset.vybeSource='';v.load();
    if(old.startsWith('blob:')){URL.revokeObjectURL(old);state.localUrls=state.localUrls.filter(x=>x!==old);}
    updatePlayer();toast('Canvas eliminado de esta canción.');
  };
  function openSleepTimer(){
    setModal('<span class="eyebrow">VYBE SLEEP TIMER</span><h2>Temporizador de apagado</h2><p class="modal-help">La música se pausará automáticamente.</p><div class="sleep-timer-options"><button class="modal-option" data-sleep-minutes="15">15 minutos</button><button class="modal-option" data-sleep-minutes="30">30 minutos</button><button class="modal-option" data-sleep-minutes="45">45 minutos</button><button class="modal-option" data-sleep-minutes="60">1 hora</button><button class="modal-option" data-sleep-minutes="90">90 minutos</button><button class="modal-option" data-sleep-minutes="0">Cancelar temporizador</button></div>');
  }
  function setSleepTimer(minutes){
    clearTimeout(state.sleepTimer);state.sleepTimer=null;state.sleepTimerEndsAt=null;
    if(!minutes){localStorage.removeItem(STORE.sleep);toast('Temporizador cancelado.');return;}
    state.sleepTimerEndsAt=Date.now()+minutes*60000;localStorage.setItem(STORE.sleep,String(state.sleepTimerEndsAt));state.sleepTimer=setTimeout(()=>{audio.pause();state.sleepTimer=null;state.sleepTimerEndsAt=null;localStorage.removeItem(STORE.sleep);toast('Temporizador finalizado. Música pausada.');},minutes*60000);toast(`La música se pausará en ${minutes} minutos.`);
  }
  function restoreSleepTimer(){const end=Number(localStorage.getItem(STORE.sleep)||0);if(!end)return;const remaining=end-Date.now();if(remaining<=0){localStorage.removeItem(STORE.sleep);return;}state.sleepTimerEndsAt=end;state.sleepTimer=setTimeout(()=>{audio.pause();state.sleepTimer=null;state.sleepTimerEndsAt=null;localStorage.removeItem(STORE.sleep);toast('Temporizador finalizado. Música pausada.');},remaining);}
  if($('playerMoreBtn'))$('playerMoreBtn').onclick=()=>setModal('<span class="eyebrow">VYBE PLAYER</span><h2>Opciones de reproducción</h2><button class="modal-option" id="shareCurrentBtn">↗ Compartir canción</button><button class="modal-option" id="addCurrentBtn">＋ Añadir a playlist</button><button class="modal-option" id="timerBtn">◷ Temporizador de apagado</button>');
  if($('modalClose'))$('modalClose').onclick=()=>$('modalBackdrop').classList.remove('show');if($('modalBackdrop'))$('modalBackdrop').onclick=e=>{if(e.target===$('modalBackdrop'))$('modalBackdrop').classList.remove('show');};
  $('modalContent').addEventListener('click',e=>{if(e.target.id==='lyricsSaveBtn'){const t=currentTrack();if(t){state.lyricsOverrides[String(t.id)]=$('lyricsEditor').value.trim();write(STORE.lyrics,state.lyricsOverrides);renderLyrics(t);$('modalBackdrop').classList.remove('show');toast('Letras guardadas en este dispositivo.');}}if(e.target.id==='lyricsClearBtn')$('lyricsEditor').value='';if(e.target.id==='shareCurrentBtn'){const t=currentTrack();if(t)shareText(t.title,`🎵 ${t.title} — ${t.artist}\nEscuchando en VYBE MUSIC`);$('modalBackdrop').classList.remove('show');}if(e.target.id==='addCurrentBtn'){const t=currentTrack();if(t)addTrackToPlaylist(t.id);$('modalBackdrop').classList.remove('show');}if(e.target.id==='timerBtn'){openSleepTimer();}const sleep=e.target.closest('[data-sleep-minutes]');if(sleep){setSleepTimer(Number(sleep.dataset.sleepMinutes));$('modalBackdrop').classList.remove('show');}});
  if($('seekBar'))$('seekBar').oninput=e=>{if(audio.duration)audio.currentTime=audio.duration*Number(e.target.value)/100;};
  if($('clearQueueBtn'))$('clearQueueBtn').onclick=()=>{state.queue=currentTrack()?[currentTrack()]:[];state.index=0;savePlaybackState();renderQueue();toast('Cola limpiada.');};
  if($('eqResetBtn'))$('eqResetBtn').onclick=()=>applyPreset('flat');document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>applyPreset(b.dataset.preset));
  if($('drawerOpenBtn'))$('drawerOpenBtn').onclick=openVYBEDrawer;
  if($('drawerCloseBtn'))$('drawerCloseBtn').onclick=closeVYBEDrawer;
  if($('drawerBackdrop'))$('drawerBackdrop').addEventListener('click',e=>{if(e.target===$('drawerBackdrop'))closeVYBEDrawer();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('drawerBackdrop')?.hidden)closeVYBEDrawer();});
  if($('drawerBackdrop'))$('drawerBackdrop').addEventListener('click',e=>{const action=e.target.closest('[data-drawer-action]');if(action){handleDrawerAction(action.dataset.drawerAction);return;}const friend=e.target.closest('[data-drawer-profile]');if(friend){closeVYBEDrawer();state.activeProfileId=friend.dataset.drawerProfile;showView('profile');return;}const chat=e.target.closest('[data-drawer-chat]');if(chat){closeVYBEDrawer();showView('social');setTimeout(()=>openChat(chat.dataset.drawerChat),150);return;}});
  document.addEventListener('click',e=>{const jump=e.target.closest('[data-studio-jump]');if(jump){const target=$(jump.dataset.studioJump);if(target&&!jump.hidden){target.scrollIntoView({behavior:state.settings.reduceMotion?'auto':'smooth',block:'start'});}return;}});
  document.addEventListener('click',e=>{const asset=e.target.closest('[data-asset-preview]');if(asset){previewStudioAsset(asset.dataset.assetPreview,asset.dataset.assetPath);return;}const ar=e.target.closest('[data-artist-revoke]');if(ar){if(confirm('¿Retirar el acceso privado de este artista?'))state.client.from('vybe_artist_accounts').update({status:'revoked'}).eq('id',ar.dataset.artistRevoke).then(r=>r.error?toast(r.error.message):loadStudioArtists());return;}const aa=e.target.closest('[data-artist-activate]');if(aa){state.client.from('vybe_artist_accounts').update({status:'active'}).eq('id',aa.dataset.artistActivate).then(r=>r.error?toast(r.error.message):loadStudioArtists());return;}const ars=e.target.closest('[data-artist-request-save]');if(ars){saveArtistRequest(ars.dataset.artistRequestSave);return;}const sr=e.target.closest('[data-support-send]');if(sr){sendSupportReply(sr.dataset.supportSend);return;}const er=e.target.closest('[data-experiment-check]');if(er){testStudioExperiment(er.dataset.experimentCheck);return;}const et=e.target.closest('[data-experiment-toggle]');if(et){const enabled=et.dataset.active!=='1';state.client.from('vybe_experiments').update({enabled,updated_at:new Date().toISOString()}).eq('id',et.dataset.experimentToggle).then(r=>{if(r.error)toast(r.error.message);else{loadStudioExperiments();studioLogAction('toggle_experiment','experiment',et.dataset.experimentToggle,{enabled});}});return;}const tr=e.target.closest('[data-trash-restore]');if(tr){restoreTrashSong(tr.dataset.trashRestore);return;}const tp=e.target.closest('[data-trash-purge]');if(tp){const item=state.studio.trashRows.find(x=>String(x.id)===tp.dataset.trashPurge);if(item){state.studio.tracks=state.studio.tracks.filter(x=>String(x.id)!==String(item.id));state.studio.tracks.push(item);studioPurgeSong(item.id).then(()=>loadStudioTrash());}return;}});
  document.addEventListener('change',e=>{const st=e.target.closest('[data-support-status]');if(st)updateSupportStatus(st.dataset.supportStatus,st.value);});
  if($('profileBtn'))$('profileBtn').onclick=()=>{state.activeProfileId=state.user?.id||null;showView('profile');};
  if($('studioUsersRefreshBtn'))$('studioUsersRefreshBtn').onclick=async()=>{try{const {data,error}=await state.client.rpc('vybe_studio_users',{p_limit:250});if(error)throw error;state.studio.users=data||[];renderStudioUsers();toast('Directorio actualizado.');}catch(err){toast('No se pudo cargar el directorio: '+err.message);}};
  if($('studioUsersSearch'))$('studioUsersSearch').oninput=renderStudioUsers;if($('studioUsersFilter'))$('studioUsersFilter').onchange=renderStudioUsers;
  if($('studioUsersExportBtn'))$('studioUsersExportBtn').onclick=exportStudioUsersCSV;if($('studioPhase8MetricsBtn'))$('studioPhase8MetricsBtn').onclick=()=>loadPhase8Metrics().then(()=>toast('Estadísticas actualizadas.')).catch(err=>toast(err.message));if($('studioPhase8ContentRefreshBtn'))$('studioPhase8ContentRefreshBtn').onclick=()=>loadPhase8StudioPanels();if($('phase8AnnouncementForm'))$('phase8AnnouncementForm').addEventListener('submit',addPhase8Announcement);if($('phase8BlockedWordForm'))$('phase8BlockedWordForm').addEventListener('submit',addPhase8BlockedWord);if($('phase8FeatureFlags'))$('phase8FeatureFlags').addEventListener('change',e=>{const c=e.target.closest('[data-phase8-flag]');if(c)savePhase8Flag(c.dataset.phase8Flag,c.checked);});if($('studioAdvancedFeatureFlags'))$('studioAdvancedFeatureFlags').addEventListener('change',e=>{const c=e.target.closest('[data-phase8-flag]');if(c)savePhase8Flag(c.dataset.phase8Flag,c.checked);});
  if($('profileBody'))$('profileBody').addEventListener('change',e=>{const premiumBadge=e.target.closest('[data-premium-badge-visibility]');if(premiumBadge){setPremiumBadgeVisibility(premiumBadge.checked);return;}const badge=e.target.closest('[data-badge-visibility]');if(badge){setRankBadgeVisibility(badge.checked);return;}const c=e.target.closest('[data-profile-privacy]');if(c)setProfilePrivacy(c.dataset.profilePrivacy,c.checked);});
  if($('profileBody'))$('profileBody').addEventListener('click',async e=>{if(e.target.closest('#profileEditBtn')){editVYBEProfile();return;}if(e.target.closest('#profileSettingsBtn')){showView('settings');return;}if(e.target.closest('#profileMoreBtn')){profileMoreMenu();return;}if(e.target.closest('#profileFollowBtn')){toggleVYBEFollow();return;}if(e.target.closest('#profileMessageBtn')){const friend=state.friends.find(x=>x.id===state.activeProfileId);if(friend){showView('social');openChat(friend.id);}else toast('Agrega primero a esta persona y acepta su solicitud para abrir el chat.');return;}const playlistMenu=e.target.closest('[data-profile-playlist-menu]');if(playlistMenu){openProfilePlaylistMenu(playlistMenu.dataset.profilePlaylistMenu);return;}const playlist=e.target.closest('[data-profile-playlist]');if(playlist){openProfilePlaylist(playlist.dataset.profilePlaylist);}});
  if($('modalContent'))$('modalContent').addEventListener('click',e=>{if(e.target.closest('#vybeCopyProfile')){handleProfileMenuAction('copy');$('modalBackdrop').classList.remove('show');}if(e.target.closest('#vybeShareProfile')){handleProfileMenuAction('share');$('modalBackdrop').classList.remove('show');}if(e.target.closest('#vybeBlockProfile')){handleProfileMenuAction('block');$('modalBackdrop').classList.remove('show');}if(e.target.closest('#vybeReportProfile')){handleProfileMenuAction('report');$('modalBackdrop').classList.remove('show');}});
  document.addEventListener('change',e=>{const appeal=e.target.closest('[data-phase8-appeal-status]');if(appeal)updatePhase8Appeal(appeal.dataset.phase8AppealStatus,appeal.value);});
  document.addEventListener('click',e=>{const note=e.target.closest('[data-studio-note-save]');if(note){saveStudioReportNote(note.dataset.studioNoteSave);return;}const toggleAnn=e.target.closest('[data-phase8-announcement-toggle]');if(toggleAnn){togglePhase8Announcement(toggleAnn.dataset.phase8AnnouncementToggle,toggleAnn.dataset.active!=='1');return;}const toggleWord=e.target.closest('[data-phase8-word-toggle]');if(toggleWord){togglePhase8Word(toggleWord.dataset.phase8WordToggle,toggleWord.dataset.active!=='1');return;}const removeWord=e.target.closest('[data-phase8-word-remove]');if(removeWord){if(confirm('¿Eliminar esta palabra de la lista?'))state.client.from('vybe_blocked_words').delete().eq('id',removeWord.dataset.phase8WordRemove).then(r=>{if(r.error)toast(r.error.message);else loadPhase8StudioPanels();});return;}const ownProfile=e.target.closest('[data-go="profile"],[data-modal-go="profile"]');if(ownProfile){state.activeProfileId=state.user?.id||null;showView('profile');return;}const profile=e.target.closest('[data-profile-open]');if(profile){state.activeProfileId=profile.dataset.profileOpen;showView('profile');return;}const rank=e.target.closest('[data-studio-rank-save]');if(rank){studioSaveUserRank(rank.dataset.studioRankSave);return;}const status=e.target.closest('[data-studio-status-save]');if(status){studioSaveUserStatus(status.dataset.studioStatusSave);return;}});
  $('modalContent').addEventListener('click',e=>{const b=e.target.closest('[data-modal-go]');if(b){const v=b.dataset.modalGo;$('modalBackdrop').classList.remove('show');showView(v);}});
  $('modalContent').addEventListener('submit',e=>{if(e.target.id==='vybeSupportForm')submitSupportTicket(e);});
  if($('signUpBtn'))$('signUpBtn').onclick=signUp;if($('signInBtn'))$('signInBtn').onclick=signIn;if($('signOutBtn'))$('signOutBtn').onclick=signOut;
  if($('friendSearchBtn'))$('friendSearchBtn').onclick=searchFriend;if($('refreshSocialBtn'))$('refreshSocialBtn').onclick=loadSocial;if($('loadChatBtn'))$('loadChatBtn').onclick=()=>{const id=$('chatFriend').value;if(id)openChat(id);else toast('Selecciona un amigo.');};if($('sendChatBtn'))$('sendChatBtn').onclick=sendMessage;$('chatInput').addEventListener('keydown',e=>{if(e.key==='Enter')sendMessage();});if($('fusionBtn'))$('fusionBtn').onclick=createFusion;
  if($('themeSelect'))$('themeSelect').onchange=e=>{const next=e.target.value;if(next.startsWith('premium_')&&!state.isPremium){e.target.value=state.settings.theme||'purple';toast('Ese tema es exclusivo de VYBE Premium.');showView('premium');return;}state.settings.theme=next;saveSettings();};
  if($('premiumBuyBtn'))$('premiumBuyBtn').onclick=startPremiumCheckout;if($('premiumRefreshBtn'))$('premiumRefreshBtn').onclick=refreshPremiumView;
  if($('animationsToggle'))$('animationsToggle').onchange=e=>{state.settings.animations=e.target.checked;saveSettings();};if($('reduceMotionToggle'))$('reduceMotionToggle').onchange=e=>{state.settings.reduceMotion=e.target.checked;saveSettings();};if($('visualizerToggle'))$('visualizerToggle').onchange=e=>{state.settings.visualizer=e.target.checked;saveSettings();};if($('autoplayToggle'))$('autoplayToggle').onchange=e=>{state.settings.autoplay=e.target.checked;saveSettings();};if($('qualitySelect'))$('qualitySelect').onchange=e=>{state.settings.quality=e.target.value;saveSettings();toast('Preferencia guardada. La calidad depende de la fuente.');};if($('volumeSlider'))$('volumeSlider').oninput=e=>{state.settings.volume=Number(e.target.value);saveSettings();};
  if($('shareActivityToggle'))$('shareActivityToggle').onchange=async e=>{state.settings.shareActivity=e.target.checked;saveSettings();if(state.user&&state.client){const {error}=await state.client.from('profiles').update({share_activity:e.target.checked}).eq('id',state.user.id);if(error)toast('Ejecuta el SQL adicional para habilitar compartir gustos.');else{state.profile={...state.profile,share_activity:e.target.checked};if(e.target.checked){for(const id of state.liked){const t=trackById(id);if(t&&!t.local&&/^[0-9a-f-]{36}$/i.test(String(id)))syncTaste(id);}}else{await state.client.from('music_taste_shares').delete().eq('user_id',state.user.id);}}}};
  if($('clearHistoryBtn'))$('clearHistoryBtn').onclick=()=>{if(confirm('¿Borrar el historial de este dispositivo? Las estadísticas semanales locales también se borrarán.')){state.recent=[];state.logs=[];write(STORE.recent,[]);write(STORE.logs,[]);renderAll();renderStats();toast('Historial local borrado.');}};
  if($('clearCacheBtn'))$('clearCacheBtn').onclick=clearCache;if($('installBtn'))$('installBtn').onclick=async()=>{if(state.installPrompt){state.installPrompt.prompt();const choice=await state.installPrompt.userChoice;state.installPrompt=null;toast(choice.outcome==='accepted'?'Instalación iniciada.':'Instalación cancelada.');}else toast('En Chrome: menú ⋮ → Instalar aplicación o Añadir a pantalla de inicio.');};
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();state.installPrompt=e;});
  window.addEventListener('error',e=>{if(typeof logClientSystemEvent==='function')logClientSystemEvent('javascript_error',e.message||'Error JavaScript');});window.addEventListener('unhandledrejection',e=>{const reason=e.reason;const msg=reason?.message||String(reason||'Promesa rechazada');if(typeof logClientSystemEvent==='function')logClientSystemEvent('unhandled_rejection',msg);});
  audio.addEventListener('timeupdate',()=>{if(audio.duration){$('seekBar').value=audio.currentTime/audio.duration*100;$('currentTime').textContent=fmtTime(audio.currentTime);$('duration').textContent=fmtTime(audio.duration);}syncLyrics();syncCinemaLyrics();updateCinemaProgress();handleDJTransition();});
  $('playerCanvas').addEventListener('loadeddata',()=>{const v=$('playerCanvas');if(v.dataset.vybeSource){v.classList.add('visible');$('playerCover').classList.add('covered');$('playerArtWrap').classList.add('has-canvas');if(!audio.paused)v.play().catch(()=>{});}});
  $('playerCanvas').addEventListener('error',()=>{const v=$('playerCanvas');v.classList.remove('visible');$('playerCover').classList.remove('covered');$('playerArtWrap').classList.remove('has-canvas');$('canvasTag').textContent='VYBE MOTION ART';toast('No se pudo abrir ese vídeo. Prueba MP4 (H.264) o WebM optimizado.');});
  audio.addEventListener('play',()=>{syncMediaPosition();syncPlaybackButtons();updateCinemaProgress();if(state.dj.fadeInNext){state.dj.fadeInNext=false;fadeInDJ();}$('miniPlayer').classList.toggle('hidden',state.currentView==='player');const t=currentTrack();if(t?.canvas_url){$('playerCanvas').loop=true;$('playerCanvas').play().catch(()=>{});}if(!state.listenTimer)state.listenTimer=setInterval(()=>{if(!audio.paused&&!audio.ended)state.pendingSeconds=(state.pendingSeconds||0)+1;if((state.pendingSeconds||0)>=15){appendListenSeconds(15);state.pendingSeconds=0;}},1000);});
  audio.addEventListener('pause',()=>{syncMediaPosition();syncPlaybackButtons();updateCinemaProgress();$('playerCanvas').pause();if(state.pendingSeconds){appendListenSeconds(state.pendingSeconds);state.pendingSeconds=0;}clearInterval(state.listenTimer);state.listenTimer=null;});
  audio.addEventListener('ended',()=>{syncMediaPosition();syncPlaybackButtons();updateCinemaProgress();if(state.pendingSeconds){appendListenSeconds(state.pendingSeconds);state.pendingSeconds=0;}if(!state.repeat){if(state.dj.active && state.index>=state.queue.length-1){state.dj.active=false;syncPlaybackButtons();}else if(state.dj.active?state.dj.autoNext:state.settings.autoplay)nextTrack();else{syncPlaybackButtons();}}});
  audio.addEventListener('timeupdate',()=>{syncMediaPosition();if(Math.floor(audio.currentTime)%10===0)savePlaybackState();});
  audio.addEventListener('loadedmetadata',syncMediaPosition);
  audio.addEventListener('error',()=>{if(audio.src)toast('Error al cargar el audio. Comprueba que audio_url sea público y válido.');});
  $('volumeSlider').addEventListener('change',()=>{audio.volume=(state.settings.volume??100)/100;});
  buildEqualizer();applySettings();buildGameRecords();restoreSleepTimer();renderAll();renderStats();renderStreak();renderDJ();initializeSupabase();startVisualizer();
  if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(err=>console.info('SW:',err)));
})();
