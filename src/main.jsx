import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { createRoot } from 'react-dom/client';
import { Search, Home, Library, Heart, Play, Pause, SkipBack, SkipForward, Volume2, Plus, Music2, Upload, Menu, X, Download } from 'lucide-react';
import './style.css';
const supabase = createClient('https://kablwbdscgrlcqmbtxfh.supabase.co', 'sb_publishable_qxkN07FR4vnmppgsXMdapw_aUMH5Kf4');

// El catálogo comienza vacío: solo se publicarán pistas con autorización y una URL de audio válida.
const tracks = [];

// Catálogo abierto de Wikimedia Commons: solo pistas con licencias comerciales compatibles
// (CC0, CC BY y CC BY-SA); se excluyen licencias NC/ND y archivos pendientes de revisión.
function cleanCommonsText(value = '') {
  return String(value).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
async function searchCommonsMusic(term = 'music') {
  const normalized = String(term || 'music').trim();
  const searchTerms = [...new Set([
    'filetype:audio ' + normalized,
    normalized,
    'filetype:audio music',
    'music audio'
  ])];
  const found = new Map();
  for (const searchTerm of searchTerms) {
    const searchParams = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: searchTerm,
      srnamespace: '6',
      srlimit: '50',
      format: 'json',
      origin: '*'
    });
    const searchResponse = await fetch('https://commons.wikimedia.org/w/api.php?' + searchParams.toString(), {
      headers: { Accept: 'application/json' }
    });
    if (!searchResponse.ok) continue;
    const searchPayload = await searchResponse.json();
    const results = searchPayload.query?.search || [];
    if (!results.length) continue;
    const pageIds = results.map(item => item.pageid).filter(Boolean);
    const infoParams = new URLSearchParams({
      action: 'query',
      pageids: pageIds.join('|'),
      prop: 'imageinfo|categories',
      iiprop: 'url|mime|extmetadata',
      cllimit: '50',
      format: 'json',
      origin: '*'
    });
    const infoResponse = await fetch('https://commons.wikimedia.org/w/api.php?' + infoParams.toString(), {
      headers: { Accept: 'application/json' }
    });
    if (!infoResponse.ok) continue;
    const infoPayload = await infoResponse.json();
    const pages = Object.values(infoPayload.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata || {};
      const license = cleanCommonsText(meta.LicenseShortName?.value || meta.License?.value || '');
      const licenseUrl = cleanCommonsText(meta.LicenseUrl?.value || '');
      const url = info?.url || '';
      const isAudio = (info?.mime || '').startsWith('audio/') || /\.(ogg|oga|mp3|wav|flac|opus|mid|midi)$/i.test(url);
      const licenseLinkAllowed = /creativecommons\.org\/(licenses\/(by|by-sa)|publicdomain\/zero)/i.test(licenseUrl);
      const notRestricted = !/\b(NC|ND)\b/i.test(license);
      const categories = (page.categories || []).map(item => item.title || '');
      const flagged = categories.some(name => /license review needed|deletion|no permission/i.test(name));
      if (!url || !isAudio || !licenseLinkAllowed || !notRestricted || flagged) continue;
      const artist = cleanCommonsText(meta.Artist?.value || meta.Credit?.value || 'Artista independiente');
      const description = cleanCommonsText(meta.ImageDescription?.value || '');
      const title = cleanCommonsText((page.title || '').replace(/^File:/, '').replace(/\.(ogg|oga|mp3|wav|flac|opus|mid|midi)$/i, ''));
      found.set(page.pageid, {
        id: 'commons-' + page.pageid, title, artist: artist.slice(0, 180),
        album: 'Música libre · Wikimedia Commons',
        genre: normalized.toLowerCase() === 'music' ? 'Internacional' : normalized,
        duration: '—', url, color: 'ocean', license,
        licenseUrl, sourceUrl: info.descriptionurl || ('https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_'))),
        description
      });
    }
    if (found.size >= 12) break;
  }
  return [...found.values()].slice(0, 30);
}
const genres = ['Todos','Popular','Vallenato','Salsa','Merengue','Reguetón','Urbano','Cumbia','Llanera','Carranga','Champeta','Internacional'];
const emptyTrack = { id: 'miusi-empty', title: 'MIUSI K', artist: 'Selecciona una canción', album: 'Tu espacio musical', color: 'green', duration: '—', genre: 'Todos' };
const LIBRARY_DB = 'miusi_k_local_library';
const LIBRARY_STORE = 'audio_files';
function openLocalLibrary() { return new Promise((resolve, reject) => { const request = indexedDB.open(LIBRARY_DB, 1); request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(LIBRARY_STORE)) request.result.createObjectStore(LIBRARY_STORE, {keyPath:'id'}); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
async function saveLocalAudio(file, id) { const db = await openLocalLibrary(); return new Promise((resolve, reject) => { const tx = db.transaction(LIBRARY_STORE, 'readwrite'); tx.objectStore(LIBRARY_STORE).put({id, title:file.name.replace(/\\.[^.]+$/, ''), artist:'Tu dispositivo', album:'Archivos locales', genre:'Internacional', blob:file}); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => { db.close(); reject(tx.error); }; }); }
async function readLocalAudio() { const db = await openLocalLibrary(); return new Promise((resolve, reject) => { const tx = db.transaction(LIBRARY_STORE, 'readonly'); const request = tx.objectStore(LIBRARY_STORE).getAll(); request.onsuccess = () => { const rows = request.result || []; db.close(); resolve(rows.map(row => ({...row, color:'ocean', duration:'—', url:URL.createObjectURL(row.blob)}))); }; request.onerror = () => { db.close(); reject(request.error); }; }); }

function App() {
  const [active, setActive] = useState(emptyTrack);
  const [playing, setPlaying] = useState(false);
  const [tab, setTab] = useState('Inicio');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('Todos');
  const [playbackMessage, setPlaybackMessage] = useState('El catálogo de artistas conocidos está pendiente de un proveedor con licencia para MIUSI K.');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [liked, setLiked] = useState(() => { try { return JSON.parse(localStorage.getItem('miusi_k_favorites') || '[]'); } catch { return []; } });
  const [localTracks, setLocalTracks] = useState([]);
  const [onlineTracks, setOnlineTracks] = useState([]);
  const [commonsTracks, setCommonsTracks] = useState([]);
  const [commonsLoading, setCommonsLoading] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
   const [adminTracks, setAdminTracks] = useState([]);
  const [trackForm, setTrackForm] = useState({title:'',artist:'',album:'',genre:'Internacional',audio_url:'',artwork_url:'',rights_holder:'',license_type:'',permission_reference:'',download_allowed:false});
  const [trackMessage, setTrackMessage] = useState('');
  const [permissionReviewed, setPermissionReviewed] = useState({});
  const [isAdmin, setIsAdmin] = useState(false);
   const audioRef = useRef(null);
  useEffect(() => { supabase.auth.getSession().then(({data}) => setSession(data.session)); const {data: listener} = supabase.auth.onAuthStateChange((_event, current) => setSession(current)); return () => listener.subscription.unsubscribe(); }, []);
  useEffect(() => { let alive = true; async function loadAccount() { if (!session) { setIsAdmin(false); return; } const {error} = await supabase.rpc('miusi_k_admin_list_requests'); if (!alive) return; if (!error) { setIsAdmin(true); const {data: musicRows} = await supabase.from('music_tracks').select('*').order('created_at',{ascending:false}); if (alive) setAdminTracks(musicRows || []); } else setIsAdmin(false); } loadAccount(); return () => {alive = false;}; }, [session]);
  const handleAuth = async (event) => { event.preventDefault(); setAuthMessage('Procesando...'); if (authMode === 'signup') { const {error} = await supabase.auth.signUp({email:email.trim(), password}); setAuthMessage(error ? error.message : 'Cuenta creada. Revisa tu correo para confirmar el registro.'); } else { const {error} = await supabase.auth.signInWithPassword({email:email.trim(), password}); setAuthMessage(error ? error.message : 'Sesión iniciada correctamente.'); if (!error) setAuthOpen(false); } };
   const addMusicTrack = async (event) => {
    event.preventDefault();
    if (!session || !isAdmin) return;
    const values = {...trackForm, title:trackForm.title.trim(), artist:trackForm.artist.trim(), audio_url:trackForm.audio_url.trim(), rights_holder:trackForm.rights_holder.trim(), license_type:trackForm.license_type.trim(), permission_reference:trackForm.permission_reference.trim(),download_allowed:!!trackForm.download_allowed};
    if (!/^https:\/\//i.test(values.audio_url)) { setTrackMessage('La URL del audio debe comenzar por https://'); return; }
    if (!values.permission_reference) { setTrackMessage('Registra una referencia de autorización o licencia antes de guardar.'); return; }
    const {error} = await supabase.from('music_tracks').insert({...values, permission_confirmed:false, status:'pending'});
    if (error) { setTrackMessage('No se pudo guardar: '+error.message); return; }
    const {data} = await supabase.from('music_tracks').select('*').order('created_at',{ascending:false});
    setAdminTracks(data || []);
    setTrackForm({title:'',artist:'',album:'',genre:'Internacional',audio_url:'',artwork_url:'',rights_holder:'',license_type:'',permission_reference:'',download_allowed:false});
    setTrackMessage('Canción registrada como pendiente. Aún no es visible para los oyentes.');
  };
  const reviewMusicTrack = async (track, approve) => {
    if (approve && (!track.permission_reference || !track.rights_holder || !track.license_type)) { setTrackMessage('No se puede publicar: faltan titular, licencia o referencia de autorización.'); return; }
    if (approve && !permissionReviewed[track.id]) { setTrackMessage(track.download_allowed ? 'Antes de publicar, un adulto responsable debe confirmar por escrito que la autorización cubre streaming, uso autorizado y descarga offline en MIUSI K.' : 'Antes de publicar, un adulto responsable debe revisar la autorización escrita y confirmar que cubre streaming en MIUSI K y el uso autorizado.'); return; }
    const {error} = await supabase.from('music_tracks').update({status:approve?'approved':'rejected',permission_confirmed:approve,updated_at:new Date().toISOString()}).eq('id',track.id);
    if (error) { setTrackMessage('No se pudo actualizar: '+error.message); return; }
    const {data} = await supabase.from('music_tracks').select('*').order('created_at',{ascending:false});
    setAdminTracks(data || []);
    setTrackMessage(approve?'Canción publicada en el catálogo.':'Canción rechazada.');
    const {data: publicRows} = await supabase.from('music_tracks').select('id,title,artist,album,genre,duration_seconds,audio_url,artwork_url,download_allowed').eq('status','approved').eq('permission_confirmed',true).order('created_at',{ascending:false});
    if (publicRows) setOnlineTracks(publicRows.map(row=>({id:row.id,title:row.title,artist:row.artist,album:row.album||'Sencillo',genre:row.genre||'Internacional',duration:row.duration_seconds?formatTime(row.duration_seconds):'—',url:row.audio_url,color:'ocean',artwork:row.artwork_url,downloadAllowed:!!row.download_allowed})));
  };
   useEffect(() => { let alive = true; async function loadMusicCatalog() { setCatalogLoading(true); const {data, error} = await supabase.from('music_tracks').select('id,title,artist,album,genre,duration_seconds,audio_url,artwork_url,download_allowed').eq('status','approved').eq('permission_confirmed',true).order('created_at',{ascending:false}); if (!alive) return; if (!error && data) setOnlineTracks(data.map(row => ({id:row.id,title:row.title,artist:row.artist,album:row.album || 'Sencillo',genre:row.genre || 'Internacional',duration:row.duration_seconds ? formatTime(row.duration_seconds) : '—',url:row.audio_url,color:'ocean',artwork:row.artwork_url,downloadAllowed:!!row.download_allowed}))); setCatalogLoading(false); } loadMusicCatalog(); return () => {alive=false;}; }, []);
  useEffect(() => { try { localStorage.setItem('miusi_k_favorites', JSON.stringify(liked)); } catch {} }, [liked]);
  useEffect(() => { let alive = true; readLocalAudio().then(rows => { if (alive) setLocalTracks(rows); }).catch(() => { if (alive) setPlaybackMessage('No se pudo abrir la biblioteca local de este dispositivo.'); }); return () => { alive = false; }; }, []);

  const allTracks = [...onlineTracks, ...commonsTracks, ...tracks, ...localTracks];
  const filtered = useMemo(() => allTracks.filter(t => (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().includes(query.toLowerCase()) && (genre === 'Todos' || t.genre === genre)), [query, localTracks, onlineTracks, commonsTracks, genre]);
  const choose = (track) => {
    setActive(track);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackMessage(track.preview ? 'Vista previa de aproximadamente 30 segundos. La canción completa requiere un servicio con licencia de streaming.' : '');
    if (audioRef.current) audioRef.current.pause();
    if (track.url && audioRef.current) {
      audioRef.current.src = track.url;
      audioRef.current.play().catch(() => { setPlaying(false); setPlaybackMessage('No se pudo reproducir este archivo de audio.'); });
    } else {
      setPlaying(false);
      setPlaybackMessage('Esta pista aún no tiene un audio autorizado disponible.');
    }
  };
  const toggle = () => {
    if (!active.url || !audioRef.current) {
      setPlaybackMessage('Todavía no hay audio autorizado para esta pista. Las canciones propias se pueden agregar desde «Agregar música».');
      return;
    }
    if (playing) audioRef.current.pause();
    else audioRef.current.play().catch(() => setPlaybackMessage('No se pudo iniciar la reproducción.'));
  };
  const seek = (value) => {
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = Number(value);
      setCurrentTime(Number(value));
    }
  };
  const formatTime = (value) => {
    if (!Number.isFinite(value)) return '0:00';
    return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
  };
  const downloadTrack = async (track) => { if (!track || !track.downloadAllowed || track.preview || !track.url) { setPlaybackMessage('Esta canción no tiene permiso de descarga offline.'); return; } try { setPlaybackMessage('Preparando descarga…'); const response = await fetch(track.url); if (!response.ok) throw new Error('No fue posible obtener el archivo.'); const blob = await response.blob(); if (!blob.type.startsWith('audio/')) throw new Error('El enlace no entregó un archivo de audio descargable.'); const objectUrl = URL.createObjectURL(blob); const anchor = document.createElement('a'); const safeName = (track.title + ' - ' + track.artist).replace(/[\\/:*?\"<>|]+/g,'_').slice(0,120); anchor.href = objectUrl; anchor.download = safeName + (blob.type.includes('mpeg') ? '.mp3' : blob.type.includes('ogg') ? '.ogg' : blob.type.includes('wav') ? '.wav' : '.audio'); document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 30000); setPlaybackMessage('Descarga iniciada.'); } catch (error) { setPlaybackMessage('No se pudo descargar. El servidor puede bloquear descargas directas o el enlace no ser un archivo de audio compatible.'); } };
  const upload = async (e) => { const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')); e.target.value=''; if (!files.length) { setPlaybackMessage('Selecciona archivos de audio compatibles.'); return; } try { const added = []; for (const [i,file] of files.entries()) { const id = Date.now()+i; await saveLocalAudio(file,id); added.push({id,title:file.name.replace(/\.[^.]+$/, ''),artist:'Tu dispositivo',album:'Archivos locales',genre:'Internacional',color:'ocean',duration:'—',url:URL.createObjectURL(file)}); } setLocalTracks(old => [...old,...added]); if (added[0]) choose(added[0]); setPlaybackMessage(files.length+' archivo(s) guardado(s) en la biblioteca de este dispositivo.'); } catch (error) { setPlaybackMessage('No se pudieron guardar los archivos. Revisa el espacio disponible del dispositivo e inténtalo de nuevo.'); } };
  const discoverCommons = async () => {
    const term = (query.trim() || (genre !== 'Todos' ? genre : 'music')).slice(0, 80);
    setCommonsLoading(true);
    setPlaybackMessage('Buscando música independiente con licencias abiertas…');
    try {
      const found = await searchCommonsMusic(term);
      setCommonsTracks(found);
      setQuery('');
      setPlaybackMessage(found.length
        ? 'Se encontraron ' + found.length + ' pistas. Revisa los créditos y la licencia junto a cada canción.'
        : 'No encontramos pistas verificables para esa búsqueda. Prueba con otro género o término.');
    } catch (error) {
      setPlaybackMessage('No se pudo conectar con el catálogo de música abierta. Inténtalo de nuevo más tarde.');
    } finally { setCommonsLoading(false); }
  };
  const toggleLike = (id) => setLiked(old => old.includes(id) ? old.filter(x=>x!==id) : [...old,id]);
  const playNext = (direction) => { if (!allTracks.length) { setPlaying(false); return; } const i = allTracks.findIndex(t=>t.id===active.id); choose(allTracks[(i+direction+allTracks.length)%allTracks.length]); };
  return <div className="app-shell">
    <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><span className="brand-mark"><Music2 size={22}/></span><span>MIUSI <b>K</b></span><button className="mobile-close" onClick={()=>setMenuOpen(false)}><X/></button></div>
      <nav><button className={tab==='Inicio'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Inicio');setMenuOpen(false)}}><Home/>Inicio</button><button className={tab==='Buscar'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Buscar');setMenuOpen(false)}}><Search/>Buscar</button><button className={tab==='Tu biblioteca'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Tu biblioteca');setMenuOpen(false)}}><Library/>Tu biblioteca</button></nav>
      <div className="side-divider"/><div className="library-head"><span>TU COLECCIÓN</span><button title="Agregar archivos" onClick={()=>document.getElementById('audio-upload').click()}><Plus size={19}/></button></div>
      <button className="playlist-link" onClick={()=>setTab('Favoritos')}><span className="liked-icon"><Heart size={17} fill="currentColor"/></span><span><b>Tus favoritos</b><small>{liked.length} canciones</small></span></button>
      <button className="playlist-link" onClick={()=>setTab('Tu biblioteca')}><span className="playlist-icon"><Music2 size={17}/></span><span><b>Archivos locales</b><small>{localTracks.length} canciones</small></span></button>
      <div className="side-bottom"><small className="legal-note">Reproductor de archivos propios y música disponible con autorización.</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMenuOpen(true)}><Menu/></button><div className="history"><button aria-label="Atrás">‹</button><button aria-label="Adelante">›</button></div><label className="searchbox"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setTab('Buscar')}} placeholder="¿Qué quieres escuchar?"/></label><button className="avatar" onClick={() => {setAuthOpen(true); setAuthMessage("");}}>{session ? "✓" : "K"}</button></header>
      {authOpen && <div className="auth-overlay"><div className="auth-panel"><button className="auth-close" onClick={() => setAuthOpen(false)}>×</button><span className="eyebrow">CUENTA MIUSI K</span><h2>{session ? 'Tu cuenta' : authMode === 'signup' ? 'Crear cuenta' : 'Iniciar sesión'}</h2>{session ? <><p>Sesión iniciada como <b>{session.user.email}</b></p><button className="primary-btn" onClick={async () => {await supabase.auth.signOut(); setAuthOpen(false);}}>Cerrar sesión</button></> : <form onSubmit={handleAuth}><input type="email" required placeholder="Correo electrónico" value={email} onChange={e => setEmail(e.target.value)} /><input type="password" required minLength="6" placeholder="Contraseña (mínimo 6 caracteres)" value={password} onChange={e => setPassword(e.target.value)} /><button className="primary-btn" type="submit">{authMode === 'signup' ? 'Crear cuenta' : 'Entrar'}</button><button className="auth-switch" type="button" onClick={() => {setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setAuthMessage('');}}>{authMode === 'signup' ? 'Ya tengo cuenta: iniciar sesión' : 'Crear una cuenta nueva'}</button></form>}{authMessage && <p className="auth-message">{authMessage}</p>}</div></div>}
      <div className="content">
        <section className="welcome"><div><span className="eyebrow">TU MÚSICA, TU ESPACIO</span><h1>Que suene lo que<br/><em>te mueve.</em></h1><p>Tu música, tus favoritos y nuevos sonidos. El catálogo comercial se habilitará cuando tengamos un proveedor autorizado.</p><button className="primary-btn" onClick={()=>{if(allTracks.length) choose(allTracks[0]); else setPlaybackMessage('El catálogo de artistas conocidos aún no está conectado. Estamos preparando la integración con un proveedor autorizado.');}}><Play size={17} fill="currentColor"/> Explorar música</button></div><div className="hero-art"><div className="disc"><div className="disc-center"><Music2 size={34}/></div></div><span className="orbit orbit-one"/><span className="orbit orbit-two"/><span className="floating-note">♫</span></div></section>
        <section className="section"><div className="section-heading"><div><span className="eyebrow">SELECCIÓN MIUSI K</span><h2>{query ? 'Resultados' : tab==='Favoritos'?'Tus favoritos':'Para descubrir'}</h2></div><span className="muted">{filtered.length} canciones</span></div>
          <div className="genre-filters">{genres.map(g=><button key={g} className={genre===g?'genre-chip selected':'genre-chip'} onClick={()=>setGenre(g)}>{g}</button>)}<button className="genre-chip commons-search" onClick={discoverCommons} disabled={commonsLoading}>{commonsLoading ? 'Buscando…' : '♫ Música independiente'}</button></div><div className="track-list">{(tab==='Favoritos'?filtered.filter(t=>liked.includes(t.id)):filtered).map((t,i)=><div className={active.id===t.id?'track-row active-track':'track-row'} key={t.id}><button className={'cover '+t.color} onClick={()=>choose(t)}>{active.id===t.id&&playing?<Pause size={18}/>:<Play size={18}/>}</button><div className="track-info" onClick={()=>choose(t)}><b>{t.title}{t.preview?' · Vista previa':''}</b><span>{t.artist}</span>{t.license && <a className="track-source" href={t.sourceUrl} target="_blank" rel="noreferrer">Créditos · {t.license}</a>}</div><span className="album-name">{t.album}</span><button className={liked.includes(t.id)?'like liked':'like'} onClick={()=>toggleLike(t.id)} aria-label="Me gusta"><Heart size={17} fill={liked.includes(t.id)?'currentColor':'none'}/></button>{t.downloadAllowed && !t.preview && <button className="download-track" onClick={()=>downloadTrack(t)} aria-label={'Descargar '+t.title} title="Descargar para escuchar sin internet"><Download size={16}/></button>}<span className="duration">{t.duration}</span></div>)}
            {!filtered.length&&<div className="empty">{catalogLoading ? 'Cargando tu biblioteca…' : query ? 'No encontramos esa canción en tus archivos ni en el catálogo autorizado.' : 'Tu biblioteca está vacía. Explora música independiente o agrega archivos propios. El catálogo de artistas conocidos requiere un proveedor con licencia.'}</div>}
            
          </div>

        </section>
        <section className="section two-cards"><div className="info-card upload-card"><div className="card-icon"><Upload/></div><div><span className="eyebrow">TU COLECCIÓN</span><h3>Tu música también cuenta.</h3><p>Agrega archivos de audio de tu dispositivo y escúchalos aquí.</p><button className="outline-btn" onClick={()=>document.getElementById('audio-upload').click()}>Agregar música</button></div></div></section>
        {isAdmin && <section className="section admin-panel"><span className="eyebrow">ADMINISTRACIÓN</span><h2>Administración de MIUSI K</h2>
          <div className="admin-music"><h2>Catálogo musical</h2><p className="muted">Registra audio alojado en una fuente que permita expresamente reproducirlo en MIUSI K. La URL por sí sola no concede derechos.</p>
            <form className="music-admin-form" onSubmit={addMusicTrack}>
              <input required placeholder="Nombre de la canción" value={trackForm.title} onChange={e=>setTrackForm({...trackForm,title:e.target.value})}/>
              <input required placeholder="Artista" value={trackForm.artist} onChange={e=>setTrackForm({...trackForm,artist:e.target.value})}/>
              <input placeholder="Álbum (opcional)" value={trackForm.album} onChange={e=>setTrackForm({...trackForm,album:e.target.value})}/>
              <select value={trackForm.genre} onChange={e=>setTrackForm({...trackForm,genre:e.target.value})}>{genres.filter(g=>g!=='Todos').map(g=><option key={g}>{g}</option>)}</select>
              <input required type="url" placeholder="URL HTTPS directa del audio" value={trackForm.audio_url} onChange={e=>setTrackForm({...trackForm,audio_url:e.target.value})}/>
              <input type="url" placeholder="URL de portada (opcional)" value={trackForm.artwork_url} onChange={e=>setTrackForm({...trackForm,artwork_url:e.target.value})}/>
              <input required placeholder="Titular de los derechos" value={trackForm.rights_holder} onChange={e=>setTrackForm({...trackForm,rights_holder:e.target.value})}/>
              <input required placeholder="Licencia o permiso concedido" value={trackForm.license_type} onChange={e=>setTrackForm({...trackForm,license_type:e.target.value})}/>
              <input required placeholder="Referencia o enlace a la autorización" value={trackForm.permission_reference} onChange={e=>setTrackForm({...trackForm,permission_reference:e.target.value})}/>
              <label className="permission-check download-permission"><input type="checkbox" checked={!!trackForm.download_allowed} onChange={e=>setTrackForm({...trackForm,download_allowed:e.target.checked})}/> La autorización también permite descargar esta canción para escucharla sin internet.</label>
              <button className="outline-btn" type="submit">Registrar canción pendiente</button>
            </form>
            {trackMessage && <p className="auth-message">{trackMessage}</p>}
            <h3>Canciones registradas ({adminTracks.length})</h3>
            {adminTracks.map(track=><div className="admin-request" key={track.id}><div><b>{track.title} · {track.artist}</b><small>{track.genre} · {track.status} · Titular: {track.rights_holder}</small></div><div className="admin-actions">{track.status==='pending' && <><label className="permission-check"><input type="checkbox" checked={!!permissionReviewed[track.id]} onChange={e=>setPermissionReviewed(old=>({...old,[track.id]:e.target.checked}))}/> {track.download_allowed ? 'Un adulto responsable revisó la autorización escrita y confirmó que permite reproducción y descargas offline en MIUSI K.' : 'Un adulto responsable revisó la autorización escrita y confirmó que permite streaming en MIUSI K y uso autorizado.'}</label><button onClick={()=>reviewMusicTrack(track,true)}>Aprobar y publicar</button><button onClick={()=>reviewMusicTrack(track,false)}>Rechazar</button></>}</div></div>)}
          </div>
        </section>}
        <footer>© 2026 MIUSI K · Proyecto musical independiente</footer>
      </div>
    </main>
    <div className="player"><div className="now-playing"><div className={'mini-cover '+active.color}><Music2 size={20}/></div><div><b>{active.title}</b><small>{active.artist}</small></div>{active.downloadAllowed && !active.preview && <button className="like download-now" onClick={()=>downloadTrack(active)} aria-label="Descargar canción"><Download size={16}/></button>}<button className={liked.includes(active.id)?'like liked':'like'} onClick={()=>toggleLike(active.id)}><Heart size={16} fill={liked.includes(active.id)?'currentColor':'none'}/></button></div><div className="player-controls"><div className="control-buttons"><button onClick={()=>playNext(-1)}><SkipBack size={19} fill="currentColor"/></button><button className="play-button" onClick={toggle}>{playing?<Pause size={18} fill="currentColor"/>:<Play size={18} fill="currentColor"/>}</button><button onClick={()=>playNext(1)}><SkipForward size={19} fill="currentColor"/></button></div><div className="progress"><span>{formatTime(currentTime)}</span><input aria-label="Progreso de reproducción" type="range" min="0" max={duration || 0} step="0.1" value={Math.min(currentTime, duration || 0)} onChange={e=>seek(e.target.value)} disabled={!duration} /><span>{duration ? formatTime(duration) : '0:00'}</span></div></div><div className="volume"><Volume2 size={18}/><div className="volume-line"/></div></div>
    <input id="audio-upload" type="file" accept="audio/*" multiple hidden onChange={upload}/><audio ref={audioRef} onLoadedMetadata={e=>setDuration(e.currentTarget.duration || 0)} onTimeUpdate={e=>setCurrentTime(e.currentTarget.currentTime || 0)} onEnded={()=>playNext(1)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}/>{playbackMessage && <div className="playback-notice" role="status">{playbackMessage}</div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);