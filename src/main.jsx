import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { createRoot } from 'react-dom/client';
import { Search, Home, Library, Heart, Play, Pause, SkipBack, SkipForward, Volume2, Plus, Crown, Music2, Upload, Menu, X, Download } from 'lucide-react';
import './style.css';
const supabase = createClient('https://kablwbdscgrlcqmbtxfh.supabase.co', 'sb_publishable_qxkN07FR4vnmppgsXMdapw_aUMH5Kf4');

// El catálogo comienza vacío: solo se publicarán pistas con autorización y una URL de audio válida.
const tracks = [];
const genres = ['Todos','Popular','Vallenato','Salsa','Merengue','Reguetón','Urbano','Cumbia','Llanera','Carranga','Champeta','Internacional'];
const emptyTrack = { id: 'miusi-empty', title: 'MIUSI K', artist: 'Selecciona una canción', album: 'Tu espacio musical', color: 'green', duration: '—', genre: 'Todos' };

function App() {
  const [active, setActive] = useState(emptyTrack);
  const [playing, setPlaying] = useState(false);
  const [tab, setTab] = useState('Inicio');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('Todos');
  const [playbackMessage, setPlaybackMessage] = useState('El catálogo en línea se habilitará con canciones autorizadas.');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [liked, setLiked] = useState(() => { try { return JSON.parse(localStorage.getItem('miusi_k_favorites') || '[]'); } catch { return []; } });
  const [localTracks, setLocalTracks] = useState([]);
  const [onlineTracks, setOnlineTracks] = useState([]);
  const [searchTracks, setSearchTracks] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [adminRequests, setAdminRequests] = useState([]);
  const [adminTracks, setAdminTracks] = useState([]);
  const [trackForm, setTrackForm] = useState({title:'',artist:'',album:'',genre:'Internacional',audio_url:'',artwork_url:'',rights_holder:'',license_type:'',permission_reference:'',download_allowed:false});
  const [trackMessage, setTrackMessage] = useState('');
  const [permissionReviewed, setPermissionReviewed] = useState({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [premiumStatus, setPremiumStatus] = useState('');
  const audioRef = useRef(null);
  useEffect(() => { supabase.auth.getSession().then(({data}) => setSession(data.session)); const {data: listener} = supabase.auth.onAuthStateChange((_event, current) => setSession(current)); return () => listener.subscription.unsubscribe(); }, []);
  useEffect(() => { let alive = true; async function loadAccount() { if (!session) { setIsAdmin(false); setAdminRequests([]); setPremiumStatus(''); return; } const {data: requests, error} = await supabase.rpc('miusi_k_admin_list_requests'); if (!alive) return; if (!error) { setIsAdmin(true); setAdminRequests(requests || []); const {data: musicRows} = await supabase.from('music_tracks').select('*').order('created_at',{ascending:false}); if (alive) setAdminTracks(musicRows || []); } else setIsAdmin(false); const {data: subs} = await supabase.from('premium_subscriptions').select('status, expires_at').eq('user_id', session.user.id).order('expires_at', {ascending:false}).limit(1); if (!alive) return; if (subs && subs.length && subs[0].status === 'active' && new Date(subs[0].expires_at) > new Date()) setPremiumStatus('Premium activo hasta ' + new Date(subs[0].expires_at).toLocaleDateString('es-CO')); else setPremiumStatus('Sin Premium activo'); } loadAccount(); return () => {alive = false;}; }, [session]);
  const handleAuth = async (event) => { event.preventDefault(); setAuthMessage('Procesando...'); if (authMode === 'signup') { const {error} = await supabase.auth.signUp({email:email.trim(), password}); setAuthMessage(error ? error.message : 'Cuenta creada. Revisa tu correo para confirmar el registro.'); } else { const {error} = await supabase.auth.signInWithPassword({email:email.trim(), password}); setAuthMessage(error ? error.message : 'Sesión iniciada correctamente.'); if (!error) setAuthOpen(false); } };
  const requestPremium = async () => { if (!onlineTracks.length) { setAuthMessage('Premium todavía no está disponible: primero debemos publicar un catálogo con canciones autorizadas.'); return; } if (!session) {setAuthOpen(true); setAuthMessage('Inicia sesión para solicitar Premium.'); return;} const {error} = await supabase.rpc('miusi_k_request_premium'); setAuthMessage(error ? error.message : 'Solicitud enviada. El administrador revisará tu solicitud.'); };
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
    if (approve && !permissionReviewed[track.id]) { setTrackMessage(track.download_allowed ? 'Antes de publicar, un adulto responsable debe confirmar por escrito que la autorización cubre streaming, uso comercial/Premium y descarga offline en MIUSI K.' : 'Antes de publicar, un adulto responsable debe revisar la autorización escrita y confirmar que cubre streaming en MIUSI K y el uso comercial/Premium.'); return; }
    const {error} = await supabase.from('music_tracks').update({status:approve?'approved':'rejected',permission_confirmed:approve,updated_at:new Date().toISOString()}).eq('id',track.id);
    if (error) { setTrackMessage('No se pudo actualizar: '+error.message); return; }
    const {data} = await supabase.from('music_tracks').select('*').order('created_at',{ascending:false});
    setAdminTracks(data || []);
    setTrackMessage(approve?'Canción publicada en el catálogo.':'Canción rechazada.');
    const {data: publicRows} = await supabase.from('music_tracks').select('id,title,artist,album,genre,duration_seconds,audio_url,artwork_url,download_allowed').eq('status','approved').eq('permission_confirmed',true).order('created_at',{ascending:false});
    if (publicRows) setOnlineTracks(publicRows.map(row=>({id:row.id,title:row.title,artist:row.artist,album:row.album||'Sencillo',genre:row.genre||'Internacional',duration:row.duration_seconds?formatTime(row.duration_seconds):'—',url:row.audio_url,color:'ocean',artwork:row.artwork_url,downloadAllowed:!!row.download_allowed})));
  };
  const reviewPremium = async (requestId, approve) => { const {error} = await supabase.rpc('miusi_k_admin_review_request', {p_request_id:requestId, p_approve:approve, p_days:30}); if (error) {setAuthMessage(error.message); return;} const {data} = await supabase.rpc('miusi_k_admin_list_requests'); setAdminRequests(data || []); setAuthMessage(approve ? 'Premium activado por 30 días.' : 'Solicitud rechazada.'); };
  useEffect(() => { let alive = true; async function loadMusicCatalog() { setCatalogLoading(true); const {data, error} = await supabase.from('music_tracks').select('id,title,artist,album,genre,duration_seconds,audio_url,artwork_url,download_allowed').eq('status','approved').eq('permission_confirmed',true).order('created_at',{ascending:false}); if (!alive) return; if (!error && data) setOnlineTracks(data.map(row => ({id:row.id,title:row.title,artist:row.artist,album:row.album || 'Sencillo',genre:row.genre || 'Internacional',duration:row.duration_seconds ? formatTime(row.duration_seconds) : '—',url:row.audio_url,color:'ocean',artwork:row.artwork_url,downloadAllowed:!!row.download_allowed}))); setCatalogLoading(false); } loadMusicCatalog(); return () => {alive=false;}; }, []);
  useEffect(() => { try { localStorage.setItem('miusi_k_favorites', JSON.stringify(liked)); } catch {} }, [liked]);
  useEffect(() => {
    let alive = true;
    const term = query.trim();
    if (term.length < 2) { setSearchTracks([]); setSearchError(''); setSearchLoading(false); return () => { alive = false; }; }
    setSearchLoading(true); setSearchError('');
    const controller = new AbortController();
    const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) + '&country=CO&media=music&entity=song&limit=30';
    fetch(url, {signal: controller.signal}).then(response => { if (!response.ok) throw new Error('No fue posible consultar el catálogo externo.'); return response.json(); }).then(data => {
      if (!alive) return;
      const rows = (data.results || []).filter(row => row.previewUrl).map(row => ({id:'apple-'+row.trackId,title:row.trackName,artist:row.artistName,album:row.collectionName || 'Sencillo',genre:row.primaryGenreName || 'Internacional',duration:row.trackTimeMillis ? formatTime(row.trackTimeMillis/1000) : '0:30',url:row.previewUrl,color:'ocean',artwork:row.artworkUrl100,preview:true,storeUrl:row.trackViewUrl}));
      setSearchTracks(rows);
      if (!rows.length) setSearchError('No encontramos resultados con vista previa disponible.');
    }).catch(error => { if (alive && error.name !== 'AbortError') { setSearchTracks([]); setSearchError('No se pudo consultar el buscador externo en este momento.'); } }).finally(() => { if (alive) setSearchLoading(false); });
    return () => { alive = false; controller.abort(); };
  }, [query]);
  const allTracks = [...onlineTracks, ...tracks, ...localTracks, ...searchTracks];
  const filtered = useMemo(() => allTracks.filter(t => (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().includes(query.toLowerCase()) && (genre === 'Todos' || t.genre === genre)), [query, localTracks, onlineTracks, searchTracks, genre]);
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
  const downloadTrack = async (track) => { if (!track || !track.downloadAllowed || track.preview || !track.url) { setPlaybackMessage('Esta canción no tiene permiso de descarga offline.'); return; } try { setPlaybackMessage('Preparando descarga…'); const response = await fetch(track.url); if (!response.ok) throw new Error('No fue posible obtener el archivo.'); const blob = await response.blob(); if (!blob.type.startsWith('audio/')) throw new Error('El enlace no entregó un archivo de audio descargable.'); const objectUrl = URL.createObjectURL(blob); const anchor = document.createElement('a'); const safeName = (track.title + ' - ' + track.artist).replace(/[\\/:*?\"<>|]+/g,'_').slice(0,120); anchor.href = objectUrl; anchor.download = safeName + (blob.type.includes('mpeg') ? '.mp3' : blob.type.includes('ogg') ? '.ogg' : blob.type.includes('wav') ? '.wav' : '.audio'); document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 30000); setPlaybackMessage('Descarga iniciada.'); } catch (error) { setPlaybackMessage('No se pudo descargar. El servidor puede bloquear descargas directas o el enlace no ser un archivo de audio compatible.'); } };\n  const upload = (e) => { const files = Array.from(e.target.files || []).filter(f => f.type.startsWith('audio/')); const added = files.map((f,i) => ({ id: Date.now()+i, title: f.name.replace(/\.[^.]+$/, ''), artist: 'Tu dispositivo', album: 'Archivos locales', color: ['ocean','violet','green'][i%3], duration: '—', url: URL.createObjectURL(f) })); setLocalTracks(old => [...old,...added]); if (added[0]) choose(added[0]); e.target.value=''; };
  const toggleLike = (id) => setLiked(old => old.includes(id) ? old.filter(x=>x!==id) : [...old,id]);
  const playNext = (direction) => { if (!allTracks.length) { setPlaying(false); return; } const i = allTracks.findIndex(t=>t.id===active.id); choose(allTracks[(i+direction+allTracks.length)%allTracks.length]); };
  return <div className="app-shell">
    <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><span className="brand-mark"><Music2 size={22}/></span><span>MIUSI <b>K</b></span><button className="mobile-close" onClick={()=>setMenuOpen(false)}><X/></button></div>
      <nav><button className={tab==='Inicio'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Inicio');setMenuOpen(false)}}><Home/>Inicio</button><button className={tab==='Buscar'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Buscar');setMenuOpen(false)}}><Search/>Buscar</button><button className={tab==='Tu biblioteca'?'nav-item selected':'nav-item'} onClick={()=>{setTab('Tu biblioteca');setMenuOpen(false)}}><Library/>Tu biblioteca</button></nav>
      <div className="side-divider"/><div className="library-head"><span>TU COLECCIÓN</span><button title="Agregar archivos" onClick={()=>document.getElementById('audio-upload').click()}><Plus size={19}/></button></div>
      <button className="playlist-link" onClick={()=>setTab('Favoritos')}><span className="liked-icon"><Heart size={17} fill="currentColor"/></span><span><b>Tus favoritos</b><small>{liked.length} canciones</small></span></button>
      <button className="playlist-link" onClick={()=>setTab('Tu biblioteca')}><span className="playlist-icon"><Music2 size={17}/></span><span><b>Archivos locales</b><small>{localTracks.length} canciones</small></span></button>
      <div className="side-bottom"><div className="premium-mini"><Crown size={20}/><b>MIUSI K Premium</b><p>Escucha sin límites y apoya el proyecto.</p><button onClick={()=>document.getElementById('premium').scrollIntoView({behavior:'smooth'})}>Conocer Premium</button></div><small className="legal-note">Catálogo en línea autorizado y archivos propios.</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMenuOpen(true)}><Menu/></button><div className="history"><button aria-label="Atrás">‹</button><button aria-label="Adelante">›</button></div><label className="searchbox"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setTab('Buscar')}} placeholder="¿Qué quieres escuchar?"/></label><button className="premium-top" onClick={()=>document.getElementById('premium').scrollIntoView({behavior:'smooth'})}><Crown size={16}/> Premium</button><button className="avatar" onClick={() => {setAuthOpen(true); setAuthMessage("");}}>{session ? "✓" : "K"}</button></header>
      {authOpen && <div className="auth-overlay"><div className="auth-panel"><button className="auth-close" onClick={() => setAuthOpen(false)}>×</button><span className="eyebrow">CUENTA MIUSI K</span><h2>{session ? 'Tu cuenta' : authMode === 'signup' ? 'Crear cuenta' : 'Iniciar sesión'}</h2>{session ? <><p>Sesión iniciada como <b>{session.user.email}</b></p><button className="primary-btn" onClick={async () => {await supabase.auth.signOut(); setAuthOpen(false);}}>Cerrar sesión</button></> : <form onSubmit={handleAuth}><input type="email" required placeholder="Correo electrónico" value={email} onChange={e => setEmail(e.target.value)} /><input type="password" required minLength="6" placeholder="Contraseña (mínimo 6 caracteres)" value={password} onChange={e => setPassword(e.target.value)} /><button className="primary-btn" type="submit">{authMode === 'signup' ? 'Crear cuenta' : 'Entrar'}</button><button className="auth-switch" type="button" onClick={() => {setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setAuthMessage('');}}>{authMode === 'signup' ? 'Ya tengo cuenta: iniciar sesión' : 'Crear una cuenta nueva'}</button></form>}{authMessage && <p className="auth-message">{authMessage}</p>}</div></div>}
      <div className="content">
        <section className="welcome"><div><span className="eyebrow">TU MÚSICA, TU ESPACIO</span><h1>Que suene lo que<br/><em>te mueve.</em></h1><p>Descubre nuevos sonidos y disfruta tu música a tu manera.</p><button className="primary-btn" onClick={()=>{if(allTracks.length) choose(allTracks[0]); else setPlaybackMessage('El catálogo en línea está conectado; cuando haya canciones autorizadas aparecerán aquí.');}}><Play size={17} fill="currentColor"/> Explorar música</button></div><div className="hero-art"><div className="disc"><div className="disc-center"><Music2 size={34}/></div></div><span className="orbit orbit-one"/><span className="orbit orbit-two"/><span className="floating-note">♫</span></div></section>
        <section className="section"><div className="section-heading"><div><span className="eyebrow">SELECCIÓN MIUSI K</span><h2>{query ? 'Resultados' : tab==='Favoritos'?'Tus favoritos':'Para descubrir'}</h2></div><span className="muted">{filtered.length} canciones</span></div>
          <div className="genre-filters">{genres.map(g=><button key={g} className={genre===g?'genre-chip selected':'genre-chip'} onClick={()=>setGenre(g)}>{g}</button>)}</div><div className="track-list">{(tab==='Favoritos'?filtered.filter(t=>liked.includes(t.id)):filtered).map((t,i)=><div className={active.id===t.id?'track-row active-track':'track-row'} key={t.id}><button className={'cover '+t.color} onClick={()=>choose(t)}>{active.id===t.id&&playing?<Pause size={18}/>:<Play size={18}/>}</button><div className="track-info" onClick={()=>choose(t)}><b>{t.title}{t.preview?' · Vista previa':''}</b><span>{t.artist}</span></div><span className="album-name">{t.album}</span><button className={liked.includes(t.id)?'like liked':'like'} onClick={()=>toggleLike(t.id)} aria-label="Me gusta"><Heart size={17} fill={liked.includes(t.id)?'currentColor':'none'}/></button>{t.downloadAllowed && !t.preview && <button className="download-track" onClick={()=>downloadTrack(t)} aria-label={'Descargar '+t.title} title="Descargar para escuchar sin internet"><Download size={16}/></button>}<span className="duration">{t.duration}</span></div>)}
            {!filtered.length&&<div className="empty">{query ? (searchLoading ? 'Buscando canciones…' : searchError || 'No encontramos canciones con ese nombre.') : (catalogLoading ? 'Cargando catálogo musical…' : 'Todavía no hay canciones autorizadas en línea. Puedes agregar archivos de audio propios mientras tanto.')}</div>}
            {query.trim().length >= 2 && searchTracks.length > 0 && <p className="muted" style={{padding:'10px 4px'}}>Resultados de iTunes. El botón ▶ reproduce una vista previa de aproximadamente 30 segundos, no la canción completa.</p>}
          </div>

        </section>
        <section className="section two-cards"><div className="info-card upload-card"><div className="card-icon"><Upload/></div><div><span className="eyebrow">TU COLECCIÓN</span><h3>Tu música también cuenta.</h3><p>Agrega archivos de audio de tu dispositivo y escúchalos aquí.</p><button className="outline-btn" onClick={()=>document.getElementById('audio-upload').click()}>Agregar música</button></div></div><div className="info-card premium-card" id="premium"><div className="card-icon"><Crown/></div><div><span className="eyebrow">MIUSI K PREMIUM</span><h3>Más música. Más libertad.</h3><p>Acceso Premium por 30 días, sujeto a aprobación manual y a que exista un catálogo con permisos válidos.</p><strong>$10.000 <small>COP / 30 días</small></strong><button className="outline-btn light" disabled={!onlineTracks.length} onClick={requestPremium}>{onlineTracks.length ? 'Solicitar Premium' : 'Premium próximamente'}</button>{premiumStatus && <p className="premium-status">{premiumStatus}</p>}{authMessage && <p className="premium-status">{authMessage}</p>}</div></div></section>
        {isAdmin && <section className="section admin-panel"><span className="eyebrow">ADMINISTRACIÓN</span><h2>Solicitudes Premium</h2>{adminRequests.length ? adminRequests.map(req => <div className="admin-request" key={req.request_id}><div><b>{req.email}</b><small>{new Date(req.requested_at).toLocaleString('es-CO')} · {req.status}</small></div>{req.status === 'pending' && <div className="admin-actions"><button onClick={() => reviewPremium(req.request_id, true)}>Aprobar 30 días</button><button onClick={() => reviewPremium(req.request_id, false)}>Rechazar</button></div>}</div>) : <p className="muted">No hay solicitudes todavía.</p>}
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
              <label className="permission-check download-permission"><input type="checkbox" checked={!!trackForm.download_allowed} onChange={e=>setTrackForm({...trackForm,download_allowed:e.target.checked})}/> La autorización también permite que los usuarios descarguen y conserven esta canción para escucharla sin internet.</label>
              <button className="outline-btn" type="submit">Registrar canción pendiente</button>
            </form>
            {trackMessage && <p className="auth-message">{trackMessage}</p>}
            <h3>Canciones registradas ({adminTracks.length})</h3>
            {adminTracks.map(track=><div className="admin-request" key={track.id}><div><b>{track.title} · {track.artist}</b><small>{track.genre} · {track.status} · Titular: {track.rights_holder}</small></div><div className="admin-actions">{track.status==='pending' && <><label className="permission-check"><input type="checkbox" checked={!!permissionReviewed[track.id]} onChange={e=>setPermissionReviewed(old=>({...old,[track.id]:e.target.checked}))}/> {track.download_allowed ? 'Un adulto responsable revisó la autorización escrita y confirmó que permite streaming, uso comercial/Premium y descargas offline en MIUSI K.' : 'Un adulto responsable revisó la autorización escrita y confirmó que permite streaming en MIUSI K y uso comercial/Premium.'}</label><button onClick={()=>reviewMusicTrack(track,true)}>Aprobar y publicar</button><button onClick={()=>reviewMusicTrack(track,false)}>Rechazar</button></>}</div></div>)}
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