import { SONGS } from './songs.js';
import { STATION_ART } from './station-art.js';

/* ---------- one-time move of saved data from the copy inside the APK to the online copy ---------- */
// They count as different websites, so each has its own storage. The Android app asks the built-in copy
// (?export=1) for its data once, then hands it to the online copy, which takes it over here.
(() => {
  const B = window.DhamaalTV; if (!B) return;
  if (new URLSearchParams(location.search).has('export') && B.saveOldData) {
    const d = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); d[k] = localStorage.getItem(k); }
    B.saveOldData(JSON.stringify(d));
    throw new Error('data handed over'); // stop: this page only exports
  }
  const j = B.takeOldData ? B.takeOldData() : '';
  if (j) { try { const d = JSON.parse(j); for (const k in d) localStorage.setItem(k, d[k]); } catch (e) {} }
})();

/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const LS = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};
const fmt = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const DAY = 24 * 3600 * 1000;

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2200);
}

/* ---------- data ---------- */
const MIXES = [
  { id: 'baraat', name: 'Baraat & Sangeet', tag: 'Dhol on the road, sangeet stage thumkas', c1: '#ff8a00', c2: '#c2185b' },
  { id: 'club', name: 'Club Night', tag: 'Punjabi bass and big drops', c1: '#7b2ff7', c2: '#f107a3' },
  { id: 'edm', name: 'EDM & Bass', tag: 'Big drops, heavy bass, festival energy', c1: '#00e5ff', c2: '#6200ea' },
  { id: 'bbchill', name: 'Bollywood Bass & Chill', tag: 'Ritviz, Nucleya, Arijit, slow-burn bass', c1: '#26c6da', c2: '#ad1457' },
  { id: 'gym', name: 'Gym Mode', tag: 'Hard beats for heavy sets', c1: '#d50000', c2: '#311b92' },
  { id: 'daru', name: 'Yaaron Ki Mehfil', tag: 'Loud singalongs till 2 AM', c1: '#ff6f00', c2: '#4e342e' },
  { id: 'newrel', name: 'New Releases', tag: 'The latest Hindi, Punjabi and Marathi songs', c1: '#f3752b', c2: '#0e0e12' },
  { id: 'melody', name: 'Purane Geet', tag: 'Lata, Rafi, Mukesh, Kishore melodies', c1: '#a1887f', c2: '#3e2723' },
  { id: 'retro', name: 'Retro Disco', tag: 'R.D. Burman, Bappi da, Kishore', c1: '#00897b', c2: '#283593' },
  { id: '90s', name: '90s Cassette', tag: 'Govinda era thumkas', c1: '#f50057', c2: '#6a1b9a' },
  { id: 'trip', name: 'Road Trip', tag: 'Highway windows down', c1: '#0288d1', c2: '#1b5e20' },
  { id: 'night', name: '3 AM', tag: 'Indie and slow after midnight', c1: '#3949ab', c2: '#120a2a' },
  { id: 'bhim', name: 'Jai Bhim & Buddha Vandana', tag: 'Bhim geet, Buddham Saranam, Bhim Jayanti', c1: '#1565c0', c2: '#0d1b4a' },
  { id: 'bhakti', name: 'Bhakti & Aarti', tag: 'Ganpati, aarti, devotion', c1: '#ffa000', c2: '#bf360c' },
  { id: 'all', name: 'Sab Kuch', tag: 'Everything, shuffled', c1: '#546e7a', c2: '#1e1233' },
];
const LANGS = { hi: 'Hindi', pa: 'Punjabi', mr: 'Marathi', hr: 'Haryanvi', en: 'English' };
const IS_TV = new URLSearchParams(location.search).has('tv');
if (IS_TV) document.documentElement.classList.add('tv');

const state = {
  langs: LS.get('langs2', null) ?? [...new Set([...LS.get('langs', Object.keys(LANGS)), 'en'])],
  hooks: LS.get('hooks', {}),
  playlists: LS.get('playlists', {}),
  custom: LS.get('custom', []),
  played: LS.get('played', {}),
  noRepeat: LS.get('noRepeat', true),
  xfade: LS.get('xfade2', 8),
  loved: LS.get('loved', {}),
  hidden: LS.get('hidden', {}),   // songs you removed: never played again   // id -> { at, title, artist, mixes, lang }   // DJ-style 8 s crossfade by default (phone/PC)
  showVideo: LS.get('showVideo', false),
  station: LS.get('station', 'all'),
  seqMode: false, // set below for the TV: one YouTube player at a time
  blocked: new Set(),
  queue: [], idx: 0, title: '', fullSong: false, playing: false,
  transitioning: false, loadedAt: 0,
};

const catalogue = () => [...SONGS, ...state.custom];
const byId = (id) => catalogue().find((s) => s.id === id);
const hookOf = (s) => state.hooks[s.id] ? { ...state.hooks[s.id] } : { start: s.start, end: s.end };
const langOk = (s) => !s.lang || state.langs.includes(s.lang);
const recentlyPlayed = (s) => (Date.now() - (state.played[s.id] || 0)) < DAY;
const cur = () => state.queue[state.idx];

function songsForMix(mixId) {
  let list;
  if (mixId.startsWith('pl:')) list = (state.playlists[mixId.slice(3)] || []).map(byId).filter(Boolean);
  else if (mixId === 'all') list = catalogue().filter(langOk);
  else if (mixId.startsWith('melody:')) {   // a singer's band on the Purane Geet radio
    const who = mixId.slice(7);
    list = catalogue().filter((s) => s.mixes.includes('melody') && artistsOf(s).includes(who) && langOk(s));
  }
  else list = catalogue().filter((s) => s.mixes.includes(mixId) && langOk(s));
  return list.filter((s) => !state.blocked.has(s.id) && !state.hidden[s.id]);
}

/* ---------- taste: what you love shapes what plays ---------- */
const GENERIC_ARTISTS = ['bhim geet', 'dj mix', 'added by you', 'buddha vandana', 'traditional'];
const artistsOf = (s) => String(s.artist || '').toLowerCase().split(/,|&| and | ft\.? | feat\.? /)
  .map((a) => a.replace(/\(dj\)/, '').trim()).filter((a) => a && !GENERIC_ARTISTS.includes(a));
function tasteScore(s) {
  const loved = Object.values(state.loved);
  if (!loved.length) return 0;
  const mine = new Set(artistsOf(s));
  let score = 0;
  for (const l of loved) {
    if (l.id === s.id) score += 0.4;
    if (artistsOf(l).some((a) => mine.has(a))) score += 0.6;
    if ((l.mixes || []).some((m) => s.mixes.includes(m))) score += 0.1;
    if (l.lang && l.lang === s.lang) score += 0.05;
  }
  return Math.min(score, 1.5);
}
function buildQueue(list) {
  // weighted shuffle: random, nudged toward songs like the ones you love; recently played go last
  const scored = list.map((s) => ({ s, k: Math.random() + tasteScore(s) - (state.noRepeat && recentlyPlayed(s) ? 3 : 0) }));
  return scored.sort((a, b) => b.k - a.k).map((x) => x.s);
}

/* ---------- home rendering ---------- */
function renderLangs() {
  $('#langs').innerHTML = Object.entries(LANGS).map(([k, v]) =>
    `<button class="chip ${state.langs.includes(k) ? 'on' : ''}" data-lang="${k}">${v}</button>`).join('');
}

// Extra cards that only appear once they have songs
const EXTRA_CARDS = [
  { id: 'found', name: 'New for you', tag: 'Found from songs you ♥', c1: '#ff2d55', c2: '#5b1a8c' },
  { id: 'custom', name: 'My Tracks', tag: 'Songs you added from YouTube', c1: '#26a69a', c2: '#4a148c' },
];
function renderMixes() {
  const usedArt = new Set();
  const cards = [...MIXES];
  for (const c of EXTRA_CARDS) if (songsForMix(c.id).length) cards.splice(cards.length - 1, 0, c);
  $('#mixes').innerHTML = cards.map((m) => {
    const list = songsForMix(m.id), n = list.length;
    if (!n) return '';   // e.g. New Releases before its first refresh
    // stable pick per station, never the same artwork as a card before it
    const start = [...m.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    let cover = null;
    for (let k = 0; k < n && !cover; k++) { const c = list[(start + k) % n]; if (!usedArt.has(c.id)) cover = c; }
    cover ||= n ? list[start % n] : null;
    if (cover) usedArt.add(cover.id);
    const photo = STATION_ART[m.id]?.img;
    const art = photo ? `style="background-image:url('${photo}')"`
      : cover ? `style="background-image:url('https://i.ytimg.com/vi/${cover.id}/mqdefault.jpg')"` : '';
    return `<button class="mix sx-card" data-mix="${m.id}" ${n ? '' : 'disabled'}>
      <span class="sx-card-art" ${art}></span>
      <span class="sx-card-body">
        <span class="sx-card-title">${esc(m.name)}</span>
        <span class="sx-card-meta">${n} songs · ${fullFor(m.id) ? 'Full songs' : 'Hooks'}</span>
        <span class="sx-card-tag">${esc(m.tag)}</span>
      </span>
      <span class="sx-go sx-go-sm">${GO_ARROW}</span></button>`;
  }).join('');
  $('#songCount').textContent = `${catalogue().length} songs`;
}

function renderPlaylists() {
  const names = Object.keys(state.playlists);
  $('#playlists').innerHTML = names.length
    ? names.map((n) => `<div class="pl" data-pl="${esc(n)}" role="button" tabindex="0">
        <button class="del" data-del="${esc(n)}" aria-label="Delete playlist">&times;</button>
        <b>${esc(n)}</b><span class="muted small">${state.playlists[n].length} songs</span>
        <button class="pl-ytm" data-plytm="${esc(n)}">Open in YouTube Music</button></div>`).join('')
    : '<p class="empty">No playlists yet. Press the heart on a song, or "+ Playlist" in the player.</p>';
}

function songRow(s, opts = {}) {
  const h = hookOf(s);
  return `<li class="song ${opts.current ? 'current' : ''} ${opts.played ? 'played' : ''}" data-id="${s.id}" ${opts.qi != null ? `data-qi="${opts.qi}"` : ''}>
    <img src="${thumb(s.id)}" alt="" loading="lazy">
    <div class="meta" data-act="play" tabindex="0"><b>${esc(s.title)}</b><span>${esc(s.artist)} · hook ${fmt(h.start)}–${fmt(h.end)}</span></div>
    ${opts.add ? '<button data-act="add" aria-label="Add to playlist">+</button>' : ''}
    <button data-act="remove" class="rm" aria-label="Remove ${esc(s.title)}" title="Remove song">&times;</button>
  </li>`;
}

function renderSearch() {
  const q = $('#search').value.trim().toLowerCase();
  if (!q) { $('#results').innerHTML = ''; return; }
  const hits = catalogue().filter((s) => !state.hidden[s.id] && (s.title + ' ' + s.artist).toLowerCase().includes(q)).slice(0, 20);
  $('#results').innerHTML = hits.length ? hits.map((s) => songRow(s, { add: true })).join('')
    : '<li class="empty">Not found. Paste its YouTube link below to add it.</li>';
}

function renderYtm() {
  $('#ytmMixes').innerHTML = MIXES.map((m) => {
    const n = songsForMix(m.id).length;
    return n ? `<button class="chip" data-ytm="${m.id}">${esc(m.name)}</button>` : '';
  }).join('');
}

/* Hand a mix to YouTube / YouTube Music, where your Premium applies (full songs, no DJ effects).
   watch_videos turns up to 50 video IDs into a temporary playlist you can save to your library. */
function openInYouTubeMusic(mixId) {
  const ids = shuffle(songsForMix(mixId)).slice(0, 50).map((s) => s.id);
  if (!ids.length) return toast('No songs in this mix for the selected languages.');
  if (L()?.player && state.playing) togglePlay();
  const url = `https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`;
  if (window.DhamaalTV?.openYouTubeMusic) { window.DhamaalTV.openYouTubeMusic(ids.join(',')); return; }
  window.open(url, '_blank', 'noopener');
}

function renderCredits() {
  const el = $('#photoCredits'); if (!el || el.childElementCount) return;
  el.innerHTML = Object.entries(STATION_ART).map(([id, a]) => {
    const name = ([...MIXES, ...EXTRA_CARDS].find((m) => m.id === id) || {}).name || id;
    return `<li><b>${esc(name)}:</b> "${esc(a.title)}" by ${esc(a.by)}, ${esc(a.lic)}, Wikimedia Commons</li>`;
  }).join('');
}
function renderHome() {
  renderCredits();
  renderLiveQuick(); renderHero(); renderLangs(); renderMixes(); renderLiveBands(); renderPlaylists(); renderSearch(); renderYtm(); }

/* ---------- DJ engine: two YouTube decks + crossfader ---------- */
// Deck A and Deck B. The next song is preloaded (muted, paused at its hook) on the idle
// deck, then both play together while an equal-power crossfade swaps them.
const decks = [
  { name: 'A', el: null, player: null, ready: false, song: null, preloading: false, preloaded: false },
  { name: 'B', el: null, player: null, ready: false, song: null, preloading: false, preloaded: false },
];
let live = 0;          // index of the deck you hear
let xf = null;         // the crossfade in progress
let pending = null;    // play request made before the players were ready
const PRELOAD_LEAD = 8;   // seconds before the mix point to load the next song
const SKIP_FADE = 2.5;    // crossfade used when you press next/prev or tap a song

const L = () => decks[live];
const idle = () => decks[1 - live];
const ytReadyAll = () => decks.every((d) => d.ready);
const startOf = (s) => (state.fullSong ? 0 : hookOf(s).start);
const nextSong = () => state.queue.length > 1 ? state.queue[(state.idx + 1) % state.queue.length] : null;

function loadYT() {
  decks[0].el = $('#deckA'); decks[1].el = $('#deckB');
  window.onYouTubeIframeAPIReady = () => {
    decks.forEach((d, i) => {
      d.player = new YT.Player(i ? 'ytB' : 'ytA', {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: IS_TV ? 0 : 1, iv_load_policy: 3 },
        events: {
          onReady: () => { d.ready = true; d.player.getIframe().setAttribute('tabindex', '-1'); wrapVolume(d); if (ytReadyAll() && pending) { const p = pending; pending = null; p(); } },
          onStateChange: (e) => onDeckState(d, e),
          onError: (e) => onDeckError(d, e),
        },
      });
    });
    markLive(); renderFader();
  };
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => toast('Could not reach YouTube. Check your connection.');
  document.head.appendChild(s);
}

// The Sony TV's WebView breaks the playing stream when a second YouTube player loads (seen in logs:
// the live deck freezes in BUFFERING and never recovers), so on the TV songs change back-to-back.
if (IS_TV) state.seqMode = true;
setTimeout(() => dlog('UA', navigator.userAgent), 1000);

// Diagnostics: on the TV app, player events go to Android's log (adb logcat -s DhamaalDJ).
const dlog = (...a) => { const m = a.join(' '); if (window.DhamaalTV?.log) window.DhamaalTV.log(m); };
const dinfo = (d) => { try { const p = d.player; return `${d.name}[st=${p.getPlayerState()} vid=${p.getVideoData()?.video_id} t=${(p.getCurrentTime() || 0).toFixed(1)} dur=${(p.getDuration() || 0).toFixed(0)} vol=${p.getVolume()} muted=${p.isMuted()}]`; } catch { return d.name + '[?]'; } };
let lastBeat = 0, stallSince = 0;

function onDeckState(d, e) {
  if (state.armed && d === state.armed.deck && e.data === YT.PlayerState.PLAYING) cutToArmed();
  dlog('state', d.name, e.data, d === L() ? 'live' : 'idle', d.preloading ? 'preloading' : '', dinfo(d));
  // A preloading deck: once it starts buffering/playing, park it paused at the hook start.
  if (d.preloading && e.data === YT.PlayerState.PLAYING) {
    d.player.pauseVideo();
    const s = byId(d.song);
    if (s) d.player.seekTo(startOf(s), true);
    d.preloading = false; d.preloaded = true;
    setStatus(`Next cued on deck ${d.name}`);
    return;
  }
  if (d !== L()) return; // only the live deck drives the UI
  if (e.data === YT.PlayerState.PLAYING) { state.playing = true; keepAwake(); }
  else if (e.data === YT.PlayerState.PAUSED) state.playing = false;
  else if (e.data === YT.PlayerState.ENDED && !xf) { state.playing = false; next(); }
  renderPlayButtons();
}

function onDeckError(d, e) {
  dlog('ERROR', d.name, e.data, d.song);
  const s = byId(d.song);
  if (!s) return;
  state.blocked.add(s.id);
  toast(e.data === 101 || e.data === 150 ? `"${s.title}" can't be embedded. Skipping.` : `Couldn't play "${s.title}". Skipping.`);
  const qi = state.queue.indexOf(s);
  d.song = null; d.preloading = false; d.preloaded = false;
  if (d !== L()) {                      // failed while preloading: drop it, tick() will cue the next one
    if (qi > -1 && qi !== state.idx) { state.queue.splice(qi, 1); if (qi < state.idx) state.idx--; renderQueue(); }
    return;
  }
  if (xf) finishXfade();
  if (qi > -1) state.queue.splice(qi, 1);
  if (!state.queue.length) return;
  setTimeout(() => playIndex(qi > -1 ? qi : state.idx, 0.5), 400);
}

/* Album art over each deck: the song's thumbnail (HD if YouTube has it), crossfading with the deck. */
function setArt(d, s) {
  const img = d.el.querySelector('.art img');
  img.classList.remove('hq');
  const fallback = () => { img.onerror = img.onload = null; img.classList.add('hq'); img.src = `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`; };
  img.onerror = fallback;
  // no HD thumbnail: YouTube answers with a small grey placeholder image instead of an error
  img.onload = () => { if (img.naturalWidth <= 120) fallback(); else img.onload = null; };
  img.src = `https://i.ytimg.com/vi/${s.id}/maxresdefault.jpg`;
  d.el.querySelector('.art').style.setProperty('--art', `url("https://i.ytimg.com/vi/${s.id}/hqdefault.jpg")`);
}
function renderVideoMode() {
  $('.video').classList.toggle('show-video', state.showVideo);
  $('#videoToggle').textContent = `Video: ${state.showVideo ? 'on' : 'off'}`;
}

function preload(d, s) {
  dlog('preload', d.name, s.id, s.title, 'start', startOf(s));
  setArt(d, s);
  d.song = s.id; d.preloading = true; d.preloaded = false;
  d.player.mute();
  d.player.setVolume(0);
  d.player.loadVideoById({ videoId: s.id, startSeconds: startOf(s) });
}

function crossfadeTo(s, sec) {
  if (xf) finishXfade();
  const out = L(), inn = idle();
  setArt(inn, s);
  // back-to-back whenever the other player holds a song (playing, paused or frozen): never two at once
  if (state.seqMode && out.song) return backToBack(out, inn, s, out.player.getPlayerState?.() === YT.PlayerState.PLAYING ? sec : 0.3);
  if (inn.song === s.id && inn.preloaded) {
    inn.player.setVolume(0); inn.player.unMute(); inn.player.playVideo();
  } else {
    inn.song = s.id; inn.preloading = false; inn.preloaded = false;
    inn.player.setVolume(0); inn.player.unMute();
    inn.player.loadVideoById({ videoId: s.id, startSeconds: startOf(s) });
  }
  inn.preloaded = false;
  live = 1 - live; markLive();
  state.loadedAt = Date.now();
  state.transitioning = true;
  const outVol = out.player.getVolume?.() ?? 100;
  const outPlaying = out.player.getPlayerState?.() === YT.PlayerState.PLAYING;
  sec = outPlaying ? Math.max(0.15, sec) : 0.4; // nothing to mix out of: quick fade-in
  setStatus(outPlaying ? `Mixing ${out.name} → ${inn.name} (${sec}s)` : `Deck ${inn.name}`);

  dlog('xfade', out.name, '->', inn.name, s.title, 'sec', sec, 'preloadedHit', inn.song === s.id, dinfo(out), dinfo(inn));
  xf = { out, inn, wait: null, timer: null };
  const t0wait = performance.now();
  // Keep the outgoing song at full volume until the incoming one is actually playing: no gap.
  xf.wait = setInterval(() => {
    if (inn.player.getPlayerState() !== YT.PlayerState.PLAYING && performance.now() - t0wait < 5000) return;
    clearInterval(xf.wait); xf.wait = null;
    dlog('fade-begin after', Math.round(performance.now() - t0wait), 'ms', dinfo(inn));
    const t0 = performance.now();
    xf.timer = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / (sec * 1000));
      // equal-power curve keeps loudness steady through the blend
      inn.player.setVolume(Math.round(100 * Math.sin(p * Math.PI / 2)));
      out.player.setVolume(Math.round(outVol * Math.cos(p * Math.PI / 2)));
      inn.el.style.opacity = p; out.el.style.opacity = 1 - p;
      renderFader(p);
      if (p >= 1) finishXfade();
    }, 40);
  }, 40);
}

/* Back-to-back mode for devices that can't run two YouTube players at once:
   fade the current song out, release its player, then start the next one and fade it in. */
function backToBack(out, inn, s, sec) {
  const fadeOut = Math.min(1.8, Math.max(0.5, sec)) * 1000, outVol = out.player.getVolume?.() ?? 100;
  const tvFade = false; // TV-volume fades looked unprofessional (volume bar on screen): not used
  dlog('back-to-back', out.name, '->', inn.name, s.title, 'tvFade', tvFade);
  if (tvFade) window.DhamaalTV.fadeOut(Math.round(fadeOut));
  state.transitioning = true;
  xf = { out, inn, wait: null, timer: null, b2b: true };
  const t0 = performance.now();
  xf.timer = setInterval(() => {
    const p = Math.min(1, (performance.now() - t0) / fadeOut);
    if (!tvFade) out.player.setVolume(Math.round(outVol * (1 - p)));
    out.el.style.opacity = 1 - p * 0.6;
    if (p < 1) return;
    clearInterval(xf.timer);
    out.player.stopVideo(); out.song = null; out.preloaded = out.preloading = false;
    const wasCued = inn.cued && inn.song === s.id;
    inn.song = s.id; inn.preloading = inn.preloaded = inn.cued = false;
    inn.player.setVolume(tvFade ? 100 : 0); inn.player.unMute();
    if (wasCued) inn.player.playVideo();
    else inn.player.loadVideoById({ videoId: s.id, startSeconds: startOf(s) });
    dlog('b2b start', inn.name, wasCued ? 'from cue' : 'fresh load');
    live = 1 - live; markLive();
    state.loadedAt = Date.now();
    const t1 = performance.now();
    let tvFadeStarted = false;
    xf.timer = setInterval(() => {
      if (inn.player.getPlayerState() !== YT.PlayerState.PLAYING && performance.now() - t1 < 8000) { t1fix = performance.now(); return; }
      const q = Math.min(1, (performance.now() - t1fix) / 1500);
      if (tvFade) { if (!tvFadeStarted) { tvFadeStarted = true; dlog('b2b sound back after', Math.round(performance.now() - t1), 'ms'); window.DhamaalTV.fadeIn(1000); } }
      else inn.player.setVolume(Math.round(100 * q));
      inn.el.style.opacity = q; out.el.style.opacity = 1 - q;
      if (q >= 1) { clearInterval(xf.timer); inn.el.style.opacity = 1; out.el.style.opacity = 0; xf = null; state.transitioning = false; renderFader(); setStatus(`Deck ${inn.name} live`); }
    }, 40);
    let t1fix = performance.now();
  }, 40);
}

function finishXfade() {
  if (!xf) return;
  const { out, inn } = xf;
  if (xf.b2b) { // jump to the end of a back-to-back change
    clearInterval(xf.timer);
    window.DhamaalTV?.restoreVolume?.();
    if (L() === out) { out.player.stopVideo(); inn.song = cur()?.id; inn.player.unMute(); inn.player.loadVideoById({ videoId: cur().id, startSeconds: startOf(cur()) }); live = 1 - live; markLive(); }
    inn.player.setVolume(100); inn.el.style.opacity = 1; out.el.style.opacity = 0;
    xf = null; state.transitioning = false; renderFader(); return;
  }
  dlog('xfade-done', dinfo(inn));
  clearInterval(xf.wait); clearInterval(xf.timer);
  out.player.stopVideo(); out.song = null; out.preloaded = false; out.preloading = false;
  inn.player.setVolume(100); inn.player.unMute();
  inn.el.style.opacity = 1; out.el.style.opacity = 0;
  xf = null; state.transitioning = false;
  renderFader(); setStatus(`Deck ${inn.name} live`);
}


/* Gapless cut for the TV (one YouTube player at a time): start the next song muted while the current
   one keeps playing, and the instant it is really playing, cut over. No silence, no volume tricks. */
const ARM_LEAD = 3.8;   // seconds before the end to start loading the next song (it takes ~3.5s on the TV)
const TAIL_FADE = 5;    // DJ-style: the current song rides down over its last 5 seconds...
const MIX_FLOOR = 20;   // ...to this "mix level", where the next song takes over and rises
const RAMP_MS = 2000;   // the new song comes up to full over 2 seconds
let rampTimer = null;
function armNext(n) {
  if (state.armed) return;
  const o = idle();
  setArt(o, n);
  o.player.mute(); o.player.setVolume(100);
  if (o.cued && o.song === n.id) o.player.playVideo();
  else o.player.loadVideoById({ videoId: n.id, startSeconds: startOf(n) });
  o.song = n.id; o.cued = false; o.preloading = o.preloaded = false;
  state.armed = { deck: o, id: n.id, at: Date.now(), manual: false };
  dlog('armed', o.name, n.title);
}
function cutToArmed() {
  const a = state.armed; if (!a) return;
  state.armed = null;
  const out = L(), inn = a.deck;
  // hand over at the volume the old song had faded to, then bring the new one up: no dip, no jump
  const from = Math.max(0, Math.min(100, out.player.getVolume?.() ?? 100));
  inn.player.setVolume(from); inn.player.unMute();
  out.player.stopVideo(); out.song = null; out.cued = false;
  clearInterval(rampTimer);
  const r0 = performance.now(), rampMs = RAMP_MS;
  state.ramping = true;
  rampTimer = setInterval(() => {
    const q = Math.min(1, (performance.now() - r0) / rampMs);
    inn.player.setVolume(Math.round(from + (100 - from) * Math.sin(q * Math.PI / 2)));
    if (q >= 1) { clearInterval(rampTimer); state.ramping = false; }
  }, 50);
  live = 1 - live; markLive();
  inn.el.style.opacity = 1; out.el.style.opacity = 0;
  const qi = state.queue.findIndex((x) => x.id === a.id);
  state.idx = qi >= 0 ? qi : (state.idx + 1) % state.queue.length;
  state.loadedAt = Date.now();
  const s = cur();
  state.played[s.id] = Date.now(); LS.set('played', state.played);
  dlog('cut to', inn.name, s.title, 'after', Date.now() - a.at, 'ms, handover volume', from);
  renderNow(); renderQueue(); setMediaSession(s); renderFader(); setStatus(`Deck ${inn.name} live`);
}

function playIndex(i, sec = SKIP_FADE) {
  if (!state.queue.length) return;
  for (let k = 0; k < state.queue.length; k++) {   // jump over songs you removed
    const s0 = state.queue[((i % state.queue.length) + state.queue.length) % state.queue.length];
    if (!s0 || !state.hidden[s0.id]) break;
    i++;
  }
  if (state.seqMode && L().song && state.playing && ytReadyAll()) {
    if (state.armed) { cutToArmed(); return; }           // pressed again: switch right now
    const n = state.queue[((i % state.queue.length) + state.queue.length) % state.queue.length];
    if (n && n.id !== L().song) { armNext(n); if (state.armed) state.armed.manual = true; return; }
  }
  state.idx = ((i % state.queue.length) + state.queue.length) % state.queue.length;
  const s = cur();
  const go = () => crossfadeTo(s, Math.min(sec, state.xfade || 0.15));
  ytReadyAll() ? go() : (pending = go);
  state.played[s.id] = Date.now();
  for (const k in state.played) if (Date.now() - state.played[k] > DAY) delete state.played[k];
  LS.set('played', state.played);
  renderNow(); renderQueue(); setMediaSession(s);
}

const next = () => playIndex(state.idx + 1);
const prev = () => playIndex(state.idx - 1);
function togglePlay() {
  if (state.live) {
    if (state.liveNative) { state.playing ? window.DhamaalTV.livePause() : window.DhamaalTV.liveResume(); return; }
    liveAudio.paused ? liveAudio.play().catch(() => {}) : liveAudio.pause(); return;
  }
  if (!ytReadyAll() || !cur()) return;
  if (xf) finishXfade();
  state.playing ? L().player.pauseVideo() : L().player.playVideo();
}

/* hook watcher: preloads the next song, then starts the crossfade at the mix point */
function tick() {
  if (state.live) return;
  const s = cur(), d0 = L();
  if (!ytReadyAll() || !s || !d0.player?.getVideoData) return;
  const p = d0.player, p0 = p;
  if (p.getVideoData()?.video_id !== s.id) {
    if (Date.now() - lastBeat > 5000) { lastBeat = Date.now(); dlog('beat-mismatch want', s.id, dinfo(d0)); }
    return;
  }
  const t = p.getCurrentTime() || 0;
  const d = p.getDuration() || 0;

  if (d && !s.dur) { s.dur = Math.round(d); if (state.custom.includes(s)) LS.set('custom', state.custom); syncRanges(); }
  if (state.custom.includes(s) && s.title === 'YouTube track') {
    const ytTitle = p.getVideoData()?.title;
    if (ytTitle) { s.title = ytTitle; LS.set('custom', state.custom); renderNow(); }
  }

  const end = state.fullSong ? Math.max(20, (d || s.dur) - 3) : hookOf(s).end;
  const total = d || s.dur || 1;
  const mixAt = end - (state.seqMode ? Math.min(1.8, state.xfade || 1.8) : xfadeLen());
  $('#playhead').style.left = `${(t / total) * 100}%`;
  $('#lblTime').textContent = `${fmt(t)} / ${fmt(total)}`;
  $('#countdown').textContent = fmt(Math.max(0, mixAt - t));
  const from = state.fullSong ? 0 : hookOf(s).start, len = Math.max(1, end - from);
  $('#amFill').style.width = `${Math.min(100, Math.max(0, ((t - from) / len) * 100))}%`;
  $('#amElapsed').textContent = fmt(t - from);
  $('#amRemain').textContent = `-${fmt(end - t)}`;

  // Watchdog: if the song you hear freezes while the other player is busy, the device can't run both.
  const live0 = d0.player.getPlayerState(), other = idle();
  if (live0 === YT.PlayerState.BUFFERING) { stallSince ||= Date.now(); } else stallSince = 0;
  if (stallSince && Date.now() - stallSince > 2000 && state.seqMode && other.cued && !state.noCue) {
    dlog('STALL while next song cued -> no more cueing');
    state.noCue = true; other.player.stopVideo(); other.song = null; other.cued = false;
    d0.player.seekTo(t, true); d0.player.playVideo();
  }
  if (stallSince && Date.now() - stallSince > 2500 && !state.seqMode && (other.song || xf)) {
    dlog('STALL: live deck buffering', Date.now() - stallSince, 'ms while', other.name, 'busy -> back-to-back mode');
    state.seqMode = true;
    if (xf && !xf.b2b) { finishXfade(); }                       // keep the new song, drop the old one
    else { other.player.stopVideo(); other.song = null; other.preloading = other.preloaded = false; }
    d0.player.seekTo(t, true); d0.player.playVideo();          // nudge the frozen stream
  }
  // Still frozen (any cause, e.g. a slow network): don't make people wait, go to the next song.
  if (stallSince && Date.now() - stallSince > 6500 && !xf && state.queue.length > 1) {
    dlog('STALL: still frozen after', Date.now() - stallSince, 'ms -> next song');
    stallSince = 0;
    if (state.armed) cutToArmed(); else playIndex(state.idx + 1, 0.5);
  }
  if (Date.now() - lastBeat > 5000) { lastBeat = Date.now(); dlog('beat', s.title, 't', t.toFixed(1), 'mixAt', mixAt, 'playing', state.playing, 'xf', !!xf, dinfo(d0), dinfo(idle())); }
  if (xf || !state.playing || Date.now() - state.loadedAt < 1500) return;
  const n = nextSong();
  if (n && !state.seqMode && t >= mixAt - PRELOAD_LEAD && idle().song !== n.id) preload(idle(), n);
  if (state.seqMode) {
    if (state.armed && Date.now() - state.armed.at > 9000) { dlog('armed too long -> cut anyway'); cutToArmed(); return; }
    // ride the current song down to the mix level: over its last seconds, or quickly after you pressed next
    const ride = (p) => p0.setVolume(Math.round(MIX_FLOOR + (100 - MIX_FLOOR) * Math.sin(p * Math.PI / 2)));
    if (state.armed?.manual) ride(Math.max(0, 1 - (Date.now() - state.armed.at) / 1500));
    else if (n && t >= end - tailFade()) ride(Math.max(0, Math.min(1, (end - t) / tailFade())));
    else if (!state.armed && !state.ramping && p0.getVolume() < 99) p0.setVolume(100);
    // load the next song so it is ready right when the ride-down reaches the mix level
    if (n && !state.armed && t >= end - ARM_LEAD) { armNext(n); return; }
  }
  // cue (not play) the next song early so arming it is quicker
  if (n && state.seqMode && !state.armed && !state.noCue && t >= end - ARM_LEAD - 8 && idle().song !== n.id) {
    const o = idle(); setArt(o, n);
    o.song = n.id; o.cued = true; o.preloading = o.preloaded = false;
    o.player.cueVideoById({ videoId: n.id, startSeconds: startOf(n) });
    dlog('cue', o.name, n.title);
  }
  if (n && !state.seqMode && t >= mixAt) playIndex(state.idx + 1, xfadeLen());
}

/* ---------- mixer UI ---------- */
function markLive() {
  decks.forEach((d, i) => { d.el?.classList.toggle('live', i === live); if (!xf && d.el) d.el.style.opacity = i === live ? 1 : 0; });
  $('#lblA').classList.toggle('on', live === 0);
  $('#lblB').classList.toggle('on', live === 1);
}
function renderFader(p = 1) {
  // knob sits at A (0%) or B (100%) and slides across during a mix
  const pos = live === 1 ? p : 1 - p;
  $('#faderKnob').style.left = `${pos * 100}%`;
}
function setStatus(msg) { $('#mixStatus').textContent = msg; }
function renderXfade() { $('#xfade').value = state.xfade; $('#xfadeLbl').textContent = state.xfade ? `${state.xfade}s` : 'Off'; }


const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.2v15.6c0 .8.9 1.3 1.6.9l12.2-7.8a1 1 0 0 0 0-1.8L8.6 3.3C7.9 2.9 7 3.4 7 4.2z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3.5" width="5" height="17" rx="1.3" fill="currentColor"/><rect x="14" y="3.5" width="5" height="17" rx="1.3" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M2 5.2v13.6c0 .8.9 1.3 1.5.8L14 12.8a1 1 0 0 0 0-1.6L3.5 4.4C2.9 3.9 2 4.4 2 5.2zM16 5.2v13.6c0 .8.9 1.3 1.5.8L28 12.8a1 1 0 0 0 0-1.6L17.5 4.4c-.6-.5-1.5 0-1.5.8z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 32 24" aria-hidden="true" style="transform:scaleX(-1)"><path d="M2 5.2v13.6c0 .8.9 1.3 1.5.8L14 12.8a1 1 0 0 0 0-1.6L3.5 4.4C2.9 3.9 2 4.4 2 5.2zM16 5.2v13.6c0 .8.9 1.3 1.5.8L28 12.8a1 1 0 0 0 0-1.6L17.5 4.4c-.6-.5-1.5 0-1.5.8z" fill="currentColor"/></svg>',
};
// Purane Geet plays as a vintage radio; every other station uses the Apple Music-style player.
const RADIO_STATIONS = new Set(['melody', 'live']);
// Stations that play whole songs with longer DJ-style transitions instead of hooks.
// Hooks only on the party stations; everything else plays whole songs. Each station can be switched
// with the "Hooks / Full songs" button, and the choice is remembered.
const HOOK_STATIONS = new Set(['baraat', 'club', 'edm', 'bbchill']);
const songModes = LS.get('songMode', {});
const baseId = (id) => String(id || '').split(':')[0];   // 'melody:mohammed rafi' -> 'melody'
const fullFor = (id) => { const b = baseId(id); return songModes[b] ? songModes[b] === 'full' : !HOOK_STATIONS.has(b); };
const tailFade = () => (state.fullSong ? 7 : TAIL_FADE);           // DJ ride-down: longer for full songs
const xfadeLen = () => (state.fullSong ? Math.max(state.xfade, 10) : state.xfade);
function toggleSongMode() {
  if (state.live) return;
  state.fullSong = !state.fullSong;
  songModes[baseId(state.mixId)] = state.fullSong ? 'full' : 'hook';
  LS.set('songMode', songModes);
  if (state.armed && !state.armed.manual) cancelArm();
  renderNow();
  toast(state.fullSong ? 'Full songs on this station' : 'Only the hooks on this station');
}
const isRadio = () => RADIO_STATIONS.has(baseId(state.mixId));
// A warm greeting for the radio, by time of day (Hindi first, for the family)
function renderGreeting() {
  const h = new Date().getHours();
  const g = h < 12 ? ['सुप्रभात', 'Good morning'] : h < 17 ? ['नमस्ते', 'Good afternoon'] : h < 21 ? ['शुभ संध्या', 'Good evening'] : ['शुभ रात्रि', 'Good night'];
  $('#radioGreet').textContent = `${g[0]} · ${g[1]}`;
}
function applyMode() {
  renderGreeting();
  const radio = isRadio();
  // the radio (Purane Geet, Live radio) uses the "Halo" look; everything else the Apple-style player
  // the radio (Purane Geet, Live radio) uses the original wooden-radio look everywhere (the user's choice)
  const halo = false;
  $('#player').classList.toggle('mode-halo', halo);
  $('#player').classList.toggle('mode-radio', radio);
  $('#player').classList.toggle('mode-am', !radio);
  document.body.classList.toggle('halo-mode', halo && !$('#player').hidden);
}

/* ---------- player rendering ---------- */
function renderPlayButtons() {
  const icon = state.playing ? ICON.pause : ICON.play;
  $('.radio').classList.toggle('playing', state.playing);
  $('#player').classList.toggle('paused', !state.playing);
  $('#play').innerHTML = icon; $('#miniPlay').innerHTML = icon;
}

function renderNow() {
  const s = cur(); if (!s) return;
  $('#mixName').textContent = state.title;
  $('#amStation').textContent = state.title;
  renderLove();
  $('#ambient').style.backgroundImage = `url("https://i.ytimg.com/vi/${s.id}/hqdefault.jpg")`;
  applyMode();
  const n = nextSong();
  $('#nextUp').textContent = n ? `${n.title} · ${n.artist}` : '—';
  $('#nowTitle').textContent = s.title;
  $('#nowArtist').textContent = s.artist;
  $('#miniTitle').textContent = s.title;
  $('#miniArtist').textContent = s.artist;
  $('#miniArt').src = thumb(s.id);
  $('#fullSong').textContent = `Full song: ${state.fullSong ? 'on' : 'off'}`;
  $('#modeBtn').textContent = state.fullSong ? 'Full songs' : 'Hooks';
  $('#fullSong').classList.toggle('on', state.fullSong);
  syncRanges();
  renderPlayButtons();
}

function syncRanges() {
  const s = cur(); if (!s) return;
  const h = hookOf(s), dur = s.dur || Math.max(h.end + 30, 240);
  for (const r of [$('#rStart'), $('#rEnd')]) r.max = dur;
  $('#rStart').value = h.start; $('#rEnd').value = h.end;
  drawHook(h, dur);
}

function drawHook(h, dur) {
  $('#hookBar').style.left = `${(h.start / dur) * 100}%`;
  $('#hookBar').style.width = `${((h.end - h.start) / dur) * 100}%`;
  $('#lblStart').textContent = fmt(h.start);
  $('#lblEnd').textContent = fmt(h.end);
}

function saveHook(h) {
  const s = cur(); if (!s) return;
  h.start = Math.max(0, Math.round(h.start));
  h.end = Math.max(h.start + 5, Math.round(h.end));
  state.hooks[s.id] = h; LS.set('hooks', state.hooks);
  syncRanges(); renderQueue();
}

function renderQueue() {
  const upcoming = [];
  for (let k = 1; k <= Math.min(30, state.queue.length - 1); k++) {
    const qi = (state.idx + k) % state.queue.length;
    if (state.hidden[state.queue[qi].id]) continue;
    upcoming.push(songRow(state.queue[qi], { qi }));
  }
  $('#queue').innerHTML = upcoming.join('') || '<li class="empty">Nothing else queued.</li>';
  $('#queueCount').textContent = `· ${state.queue.length} songs`;
}

function setMediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title, artist: s.artist, album: `Spyro Music · ${state.title}`,
    artwork: [{ src: `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }],
  });
  navigator.mediaSession.setActionHandler('nexttrack', next);
  navigator.mediaSession.setActionHandler('previoustrack', prev);
  navigator.mediaSession.setActionHandler('play', () => { if (!state.playing) togglePlay(); });
  navigator.mediaSession.setActionHandler('pause', () => { if (state.playing) togglePlay(); });
}

let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); } } catch { /* not allowed */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.playing) keepAwake(); });

/* ---------- sleep timer: fades the music out slowly, then stops ---------- */
// Every volume the DJ logic sets is multiplied by sleepGain, so the fade works through song changes too.
let sleepGain = 1, sleepEnd = 0, sleepTimer = null;
const SLEEP_STEPS = [0, 15, 30, 60, 90];          // minutes; 0 = off
const SLEEP_FADE = 60;                            // seconds of fade before it stops
function wrapVolume(d) {
  const raw = d.player.setVolume.bind(d.player);
  d.vol = 100;
  d.player.setVolume = (v) => { d.vol = v; raw(Math.round(v * sleepGain)); };
  d.player.getVolume = () => d.vol;
}
function applySleepGain() {
  for (const d of decks) if (d.ready) d.player.setVolume(d.vol ?? 100);
  liveAudio.volume = Math.max(0, Math.min(1, sleepGain));
}
function setSleep(min) {
  clearInterval(sleepTimer); sleepTimer = null;
  sleepGain = 1; applySleepGain();
  sleepEnd = min ? Date.now() + min * 60000 : 0;
  if (min) sleepTimer = setInterval(sleepTick, 1000);
  renderSleep();
}
function sleepTick() {
  const left = (sleepEnd - Date.now()) / 1000;
  if (left <= 0) {
    if (state.playing) togglePlay();
    setSleep(0);
    toast('Good night · music stopped');
    return;
  }
  const g = left < SLEEP_FADE ? left / SLEEP_FADE : 1;
  if (g !== sleepGain) { sleepGain = g; applySleepGain(); }
  if (Math.round(left) % 30 === 0) renderSleep();
}
function cycleSleep() {
  const curMin = sleepEnd ? Math.ceil((sleepEnd - Date.now()) / 60000) : 0;
  const next = SLEEP_STEPS.find((m) => m > curMin + 1) ?? 0;   // next longer step, then off
  setSleep(next);
  toast(next ? `Sleep timer: music stops in ${next} min` : 'Sleep timer off');
}
function renderSleep() {
  const b = $('#sleepBtn'); if (!b) return;
  const left = sleepEnd ? Math.max(1, Math.ceil((sleepEnd - Date.now()) / 60000)) : 0;
  b.textContent = left ? `☾ ${left}m` : '☾ Sleep';
  b.classList.toggle('on', !!left);
}

/* ---------- music by time of day ---------- */
// When nothing is playing, the start button (and the TV when it switches on) picks music for the hour.
function todPick() {
  if (!LS.get('todMode', true)) return null;
  const h = new Date().getHours();
  let id = null, why = '';
  if (h >= 5 && h < 10) { id = new Date().getDate() % 2 ? 'bhakti' : 'bhim'; why = 'Morning'; }
  else if (h >= 17 && h < 22) { id = 'melody'; why = 'Evening'; }
  const st = id && stations().find((m) => m.id === id);
  return st ? { id: st.id, name: st.name, why } : null;
}

/* ---------- navigation ---------- */
// Back returns to the exact place on the home screen you left from (the row and the card you opened).
let homeSpot = null;
function spotKey(el) {
  if (!el || !el.closest || !el.closest('#home')) return null;
  for (const a of ['data-mix', 'data-live', 'data-liveband', 'data-pl', 'data-ytm', 'data-lang']) {
    const host = el.closest(`[${a}]`); if (host) return `[${a}="${CSS.escape(host.getAttribute(a))}"]`;
  }
  return el.id ? '#' + el.id : null;
}
function showPlayer(push = true) {
  if (!$('#home').hidden) homeSpot = { y: window.scrollY, key: spotKey(lastHomeClick || document.activeElement) };
  $('#home').hidden = true; $('#mini').hidden = true; $('#player').hidden = false;
  window.scrollTo(0, 0);
  if (IS_TV) setTimeout(() => { window.scrollTo(0, 0); if (document.activeElement?.closest('#player') == null) navFocus($('#play')); }, 50);
  if (push) history.pushState({ player: 1 }, '', '#play');
}
let lastHomeClick = null;
document.addEventListener('click', (e) => { if (e.target.closest?.('#home')) lastHomeClick = e.target; }, true);
function restoreHomeSpot() {
  const spot = homeSpot; if (!spot) return false;
  window.scrollTo(0, spot.y);
  const el = spot.key && $('#home ' + spot.key);
  if (el && IS_TV) {
    navFocus(el);
    el.scrollIntoView({ block: 'center', inline: 'center' }); // TV rows slide sideways: bring the card back into view
  } else if (el) {
    const row = el.parentElement; // phone rows (live tiles) slide sideways inside themselves only
    if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
    window.scrollTo(0, spot.y);
  }
  return true;
}
function goBack() { history.back(); return true; }

function showHome() {
  document.body.classList.remove('halo-mode');
  $('#player').hidden = true; $('#home').hidden = false;
  $('#mini').hidden = !state.queue.length;
  renderHome();
  requestAnimationFrame(() => { if (!restoreHomeSpot() && IS_TV) focusDefault(); });
}
window.addEventListener('popstate', () => { if ($('#player').hidden) return; showHome(); });

function startMix(mixId, title, firstSong) {
  if (state.live) stopLive();
  let list = songsForMix(mixId);
  if (!list.length && !firstSong) { toast('No songs here for the selected languages.'); return; }
  let q = buildQueue(list);
  if (firstSong) q = [firstSong, ...q.filter((s) => s.id !== firstSong.id)];
  state.queue = q; state.title = title; state.mixId = mixId;
  state.fullSong = fullFor(mixId);
  if (!mixId.startsWith('pl:')) { state.station = mixId; LS.set('station', mixId); }
  renderDial();
  showPlayer(!!$('#player').hidden);
  playIndex(0);
}



/* ---------- Live radio: stations from the open Radio Browser directory (radio-browser.info) ---------- */
const LIVE = [
  { id: 'hindigold', group: 'Hindi', name: 'Hindi Gold Radio', uuid: '7dd71b85-139b-4362-81b1-4206133a517c', url: 'https://azuracast.vibesounds.in:8010/radio.mp3', logo: 'https://onlineradiohub.com/wp-content/uploads/2023/07/hindi-gold-radio.jpg' },
  { id: 'big927', group: 'Hindi', name: 'BIG 92.7 FM', fm: '92.7', uuid: '3bf95cf7-69fd-4ae6-b30a-d833ab3ae77c', url: 'https://stream.zeno.fm/dbstwo3dvhhtv', logo: 'https://bigfmindia.com/wp-content/themes/big-fm/assets/images/favicon.png' },
  { id: 'vividh', group: 'Hindi', name: 'Vividh Bharati', uuid: '229ec077-34c5-4b12-8213-a08eb66b0828', url: 'https://air.pc.cdn.bitgravity.com/air/live/pbaudio001/playlist.m3u8' },
  { id: 'vbmumbai', group: 'Hindi', name: 'Vividh Bharati Mumbai', uuid: '4c9b5f1c-8d3b-4855-9ac0-eb9cf56a2566', url: 'https://airhlspush.pc.cdn.bitgravity.com/httppush/hlspbaudio011/hlspbaudio011_Auto.m3u8', logo: 'https://onlineradiohub.com/wp-content/uploads/2023/07/vividh-bharathi-mumbai.jpg' },
  { id: 'kishore', group: 'Hindi', name: 'Kishore Kumar Radio', uuid: 'c6a3534f-d974-4990-a53b-609614066163', url: 'https://stream.zeno.fm/0ghtfp8ztm0uv', logo: 'https://radiosindia.com/images/kishorekumarradio.jpg' },
  { id: 'lata', group: 'Hindi', name: 'Hits of Lata Mangeshkar', uuid: '6124c9b3-024c-4650-9c68-a5de9a7d89eb', url: 'https://stream.zeno.fm/g95zm67prfhvv' },
  { id: 'bolly90s', group: 'Hindi', name: 'Nostalgic Bollywood 90s', uuid: '8d500dcb-6352-4009-aae2-5a095021ff2a', url: 'https://www.desizoneradio.com/relay3' },
  { id: 'dilse', group: 'Hindi', name: 'Bollywood Dil Se', uuid: 'b17fe09a-96b0-46ef-9e2e-5c56faa9d0aa', url: 'https://stream.zeno.fm/143d7gty24zuv', logo: 'https://onlineradiohub.com/wp-content/uploads/2023/02/bollywood-dilse.jpg' },
  { id: 'retro90s', group: 'Hindi', name: 'Retro Bollywood 90s', uuid: '6560f39b-7a31-4f77-abf1-8cb9528c51c0', url: 'https://stream-143.zeno.fm/fdgs82xkzhhvv' },
  { id: 'mirchimasti', group: 'Mirchi', name: 'Radio Mirchi Masti', uuid: 'e1ac38bc-0fde-441d-b39e-b874019e4a69', url: 'http://162.244.80.118:9460/stream.mp3' },
  { id: 'filmymirchi', group: 'Mirchi', name: 'Filmy Mirchi', uuid: 'cf14e191-7c3d-42c6-bad4-96f87cc10d4f', url: 'https://stream.zeno.fm/6n6ewddtad0uv', logo: 'https://onlineradiohub.com/wp-content/uploads/2023/05/filmy-mirchi-hindi.jpg' },
  { id: 'mirchilucknow', group: 'Mirchi', name: 'Radio Mirchi Lucknow', uuid: '6dea9436-96bd-480a-adf6-ec44038f7235', url: 'https://stream.zeno.fm/wgaznsmt92quv' },
  { id: 'mirchibayarea', group: 'Mirchi', name: 'Radio Mirchi Bay Area', uuid: '79e04d78-8c37-4083-9c70-caa009f84217', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/SFO_HIN_PSTAAC.aac', logo: 'https://static-media.streema.com/media/cache/6c/23/6c23aa893f7a781a098f50d1a56a39a4.png' },
  { id: 'clubremix', group: 'Bollywood', name: 'My Club Remix (Bollywood DJ)', uuid: '8a76a0d5-8d10-400a-b6eb-a7725646d314', url: 'https://stream.zeno.fm/u7eee0hyzp8uv' },
  { id: 'bollydance', group: 'Bollywood', name: 'Bollywood Dance', uuid: 'a2002b37-4ebf-4a60-96d0-ce03d7e45a83', url: 'http://drive.uber.radio/uber/bollywooddance/icecast.audio' },
  { id: 'hitsbolly', group: 'Bollywood', name: 'Hits of Bollywood', uuid: '6de7e6da-5c4f-4264-ab2d-bbc731219f7d', url: 'https://stream.zeno.fm/8ty8szwpwfeuv' },
  { id: 'newhitsbolly', group: 'Bollywood', name: 'New Hits of Bollywood', uuid: '1bbb4664-d187-49f1-b328-b2f3888fef36', url: 'https://stream.zeno.fm/rqqps6cbe3quv' },
  { id: 'desihits2000s', group: 'Bollywood', name: 'Desi Hits 2000s', uuid: 'eed87399-8146-43bc-94f0-525c9b0d8e6a', url: 'https://www.desizoneradio.com/relay2' },
  { id: 'radioudaan', group: 'Bollywood', name: 'Radio Udaan', uuid: 'de7b0868-91ab-4b25-a8dc-9d5f82314212', url: 'https://stream.radioudaan.com/listen/radio_udaan/radio.mp3', logo: 'https://radioudaan.com/sites/default/files/Radioudaan%20small%202_0.png' },
  { id: 'pewhitsdesi', group: 'Bollywood', name: 'Pew Hits Desi', uuid: '8e30841f-01e0-4e5a-90a7-fd629f26beb5', url: 'https://pewhits.duckdns.org/stream/pewhitsdesi' },
  { id: 'maayboli', group: 'Marathi', name: 'Maayboli Marathi', uuid: '535f45c2-5d4b-4bac-aaff-88e85bd445a8', url: 'https://stream.zeno.fm/48kybvzrwfeuv' },
  { id: 'kolhapur', group: 'Marathi', name: 'AIR Kolhapur', uuid: '1b118e06-bec2-404e-88e7-a5927cb6a4fc', url: 'https://air.pc.cdn.bitgravity.com/air/live/pbaudio063/playlist.m3u8' },
  { id: 'vbpune', group: 'Marathi', name: 'Vividh Bharati Pune', uuid: '5dea3ae4-ba33-442e-9c50-ea893e21807a', url: 'https://d1tmej9eu7kw5c.cloudfront.net/7b3a089ab67dcf3c/7b3a089ab67dcf3c.m3u8' },
  { id: 'lordbuddha', group: 'Buddha', name: 'Lord Buddha Radio', uuid: 'befb2b09-e96b-4b6b-9ed0-d4056a6525eb', url: 'https://stream.zeno.fm/zfuilo1cevduv', logo: 'https://tuneradio.in/assets/images/LordBuddhaRadio.jpg' },
  { id: 'mahakatha', group: 'Buddha', name: 'Mahakatha Radio', uuid: '75ac78d4-67f0-40a7-87a7-14a217d6764c', url: 'https://mahakatharadio.com/api/station/live.mp3', logo: 'https://mahakatharadio.com/logo/station-300.png' },
  { id: 'buddhafm', group: 'Buddha', name: 'Buddha FM', uuid: '7db3f4bb-4bf7-4d40-b453-ed1c27c985c9', url: 'http://libretime.buddhafm.hu:4000/buddhafm', logo: 'https://www.buddhafm.hu/wp-content/uploads/2021/07/cropped-android-chrome-512x512-1-180x180.png' },
  { id: 'dancewave', group: 'EDM', name: 'Dance Wave', uuid: '962cc6df-0601-11e8-ae97-52543be04c81', url: 'https://dancewave.online/dance.mp3', logo: 'https://dancewave.online/dw_logo.png' },
  { id: 'ukbass', group: 'EDM', name: 'UK Bass Radio', uuid: '29dc48c6-adf5-49bf-a9d7-dfde3e9cfc6d', url: 'https://www.ukbassradio.com/stream', logo: 'https://www.ukbassradio.com/wp-content/uploads/2021/03/cropped-thumbnail_ukbass-radio5.png' },
  { id: 'intense', group: 'EDM', name: 'Intense Radio (Dance)', uuid: 'af6f51b1-0ca9-11ea-a87e-52543be04c81', url: 'https://secure.live-streams.nl/main', logo: 'https://www.intenseradio.net/wp-content/uploads/2023/09/intense-radio-vierkant-4d-2026.jpg' },
  { id: 'ibizaglobal', group: 'EDM', name: 'Ibiza Global Radio', uuid: '960e4940-0601-11e8-ae97-52543be04c81', url: 'http://ibizaglobalradio.streaming-pro.com:8024/' },
  { id: 'los40dance', group: 'EDM', name: 'Los 40 Dance', uuid: '777d14b2-f344-11e9-a96c-52543be04c81', url: 'http://playerservices.streamtheworld.com/api/livestream-redirect/LOS40_DANCE_SC', logo: 'https://recursosweb.prisaradio.com/fotos/original/010002753887.png' },
];
const LIVE_BANDS = [...new Set(LIVE.map((s) => s.group))];
const liveAudio = new Audio();
liveAudio.preload = 'none';
let liveFails = 0;

// Ask the directory for the station's current address (and count the listen, as it asks apps to do).
async function liveUrl(st) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch(`https://de1.api.radio-browser.info/json/url/${st.uuid}`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (j && j.ok !== false && j.url) return j.url.replace(/^http:\/\/stream\.zeno\.fm/, 'https://stream.zeno.fm');
  } catch { /* use the saved address */ }
  return st.url;
}

function stopSongs() {
  if (xf) { clearInterval(xf.wait); clearInterval(xf.timer); xf = null; }
  clearInterval(rampTimer); state.ramping = false; state.armed = null; state.transitioning = false;
  if (ytReadyAll()) for (const d of decks) { d.player.stopVideo(); d.song = null; d.cued = false; d.preloading = d.preloaded = false; }
  state.playing = false;
}
function stopLiveSound() {
  liveAudio.pause(); liveAudio.removeAttribute('src'); liveAudio.load();
  window.DhamaalTV?.liveStop?.();
  state.liveNative = false;
}
function stopLive() {
  stopLiveSound();
  state.live = null;
  $('#player').classList.remove('live');
}

async function startLive(st) {
  if (!st) return;
  stopSongs();
  state.live = st; state.mixId = 'live'; state.title = 'Live Radio'; state.queue = []; state.idx = 0;
  state.station = 'live:' + st.id; LS.set('station', state.station);
  $('#player').classList.add('live');
  renderLive(); renderDial();
  showPlayer(!!$('#player').hidden);
  setStatus('Tuning…');
  let url = await liveUrl(st);
  if (state.live !== st) return;           // tuned away meanwhile
  url = url.replace(/^http:\/\/air\.pc\.cdn\.bitgravity\.com/, 'https://air.pc.cdn.bitgravity.com');
  stopLiveSound();
  // HLS (All India Radio) isn't supported by the TV's browser engine: Android's own player takes it
  if (/\.m3u8(\?|$)/i.test(url) && window.DhamaalTV?.livePlay) {
    state.liveNative = true;
    window.DhamaalTV.livePlay(url);
    return;
  }
  liveAudio.src = url;
  liveAudio.play().catch(() => toast('Press play to start the station'));
}

function renderLive() {
  const st = state.live; if (!st) return;
  $('#mixName').textContent = `Live · ${st.group}`;
  $('#amStation').textContent = 'Live Radio';
  $('#nowTitle').textContent = st.name;
  $('#nowArtist').textContent = `${st.group} · live`;
  $('#nextUp').textContent = '';
  $('#miniTitle').textContent = st.name; $('#miniArtist').textContent = 'Live radio';
  $('#miniArt').src = st.logo || 'icons/icon.svg';
  const d = L(), img = d.el.querySelector('.art img');
  img.onload = null; img.classList.remove('hq');
  img.onerror = () => { img.onerror = null; img.src = 'icons/icon.svg'; };
  img.src = st.logo || 'icons/icon.svg';
  d.el.querySelector('.art').style.setProperty('--art', `url("${st.logo || 'icons/icon.svg'}")`);
  d.el.style.opacity = 1; idle().el.style.opacity = 0;
  $('#ambient').style.backgroundImage = `url("${st.logo || 'icons/icon.svg'}")`;
  applyMode(); renderPlayButtons();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: st.name, artist: `Live radio · ${st.group}`, album: 'Spyro Music' });
}

// events from Android's player (HLS stations on the TV)
window.onLiveNative = (ev) => {
  if (!state.live || !state.liveNative) return;
  if (ev === 'playing') { liveFails = 0; state.playing = true; setStatus('On air'); renderPlayButtons(); keepAwake(); dlog('live playing (android player)', state.live.name); }
  else if (ev === 'pause') { state.playing = false; renderPlayButtons(); }
  else if (ev === 'waiting') setStatus('Buffering…');
  else if (ev === 'error') {
    dlog('live error (android player)', state.live.name);
    if (++liveFails >= LIVE.length) { toast('No station is reachable right now'); return; }
    toast(`${state.live.name} is off air. Tuning on…`); tune(1);
  }
};
liveAudio.addEventListener('playing', () => { if (!state.live) return; liveFails = 0; state.playing = true; setStatus('On air'); renderPlayButtons(); keepAwake(); dlog('live playing', state.live.name); });
liveAudio.addEventListener('pause', () => { if (!state.live) return; state.playing = false; renderPlayButtons(); });
liveAudio.addEventListener('waiting', () => { if (state.live) setStatus('Buffering…'); });
liveAudio.addEventListener('error', () => {
  if (!state.live || !liveAudio.getAttribute('src')) return;
  dlog('live error', state.live.name, liveAudio.error?.code);
  if (++liveFails >= LIVE.length) { toast('No station is reachable right now'); return; }
  toast(`${state.live.name} is off air. Tuning on…`);
  tune(1);
});

/* ---------- radio: stations, dial, tuning ---------- */
// Every mix is a station with its own FM frequency. Left/right on the dial (or channel up/down
// on the remote) tunes to the next station, with a burst of static like a real radio.
const stations = () => MIXES.filter((m) => songsForMix(m.id).length);
const freqOf = (id) => (88.1 + Math.max(0, MIXES.findIndex((m) => m.id === id)) * 1.5).toFixed(1);

// The Purane Geet radio never leaves Purane Geet: its dial tunes singer bands (Back goes elsewhere).
const titleCase = (a) => a.replace(/(^|\s|\.)\S/g, (c) => c.toUpperCase());
function radioBands() {
  const count = {};
  for (const s of songsForMix('melody')) for (const a of artistsOf(s)) count[a] = (count[a] || 0) + 1;
  const top = Object.entries(count).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a]) => a);
  return [{ id: 'melody', name: 'Purane Geet', label: 'Sab' }, ...top.map((a) => ({ id: 'melody:' + a, name: `Purane Geet · ${titleCase(a)}`, label: titleCase(a) }))];
}
const liveItems = () => LIVE.map((st) => ({ id: 'live:' + st.id, name: st.name, label: st.name, st }));
const liveBandOf = () => (LIVE.find((s) => 'live:' + s.id === (dialPos ?? state.station)) || state.live || LIVE[0]).group;
// the dial shows one band at a time (like AM/FM/SW on an old set); channel up/down runs through all
const dialItems = () => (state.live ? liveItems().filter((m) => m.st.group === liveBandOf()) : isRadio() ? radioBands() : stations());
const tuneItems = () => (state.live ? liveItems() : dialItems());
const dialFreq = (items, id) => {
  const i = Math.max(0, items.findIndex((m) => m.id === id));
  if (state.live) { const g = Math.max(0, LIVE.findIndex((s) => 'live:' + s.id === id)); return (88.1 + g * (19.8 / (LIVE.length - 1))).toFixed(1); }
  return isRadio() ? (91.1 + i * 2.4).toFixed(1) : freqOf(id);
};
let tuneTimer = null, dialPos = null, actx = null;

function renderBands() {
  const el = $('#bands'); if (!el) return;
  if (!state.live) { el.innerHTML = ''; return; }
  const cur = liveBandOf();
  el.innerHTML = LIVE_BANDS.map((b) => `<button class="band ${b === cur ? 'on' : ''}" data-band="${b}">${b}</button>`).join('');
}
// Halo: one row of chips (singers on Purane Geet, the current band's stations on Live radio)
function renderHaloChips() {
  const el = $('#haloChips'); if (!el) return;
  if (!isRadio()) { el.innerHTML = ''; return; }
  const cur = dialPos ?? state.station;
  el.innerHTML = dialItems().map((m) =>
    `<button class="halo-chip ${m.id === cur ? 'on' : ''}" data-tune="${esc(m.id)}">${esc(m.label || m.name)}</button>`).join('');
}
function renderDial() {
  renderBands();
  renderHaloChips();
  const st = dialItems(), n = st.length;
  const curId = dialPos ?? state.station;
  $('#dialScale').innerHTML = st.map((m, i) =>
    `<span class="dial-mark ${m.id === curId ? 'on' : ''}" data-station="${esc(m.id)}" style="left:${((i + 0.5) / n) * 100}%">
       <b>${dialFreq(st, m.id)}</b><small>${esc(m.label || m.name)}</small></span>`).join('');
  const i = Math.max(0, st.findIndex((m) => m.id === curId));
  $('#needle').style.left = `${((i + 0.5) / n) * 100}%`;
  const m = st.find((x) => x.id === curId);
  $('#freq').textContent = `${dialFreq(st, curId)} FM`;
  if (dialPos) $('#mixName').textContent = m ? m.name : '';
}

function tuningStatic(ms = 700) {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    actx.resume?.();
    const len = Math.floor(actx.sampleRate * ms / 1000);
    const buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.55 + 0.45 * Math.sin(i / 700));
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.6;
    const g = actx.createGain(), t = actx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.04); g.gain.linearRampToValueAtTime(0, t + ms / 1000);
    src.connect(bp).connect(g).connect(actx.destination); src.start();
  } catch { /* no Web Audio: tune silently */ }
}

function tune(delta) {
  const st = tuneItems(); if (!st.length) return;
  const from = dialPos ?? state.station;
  let i = st.findIndex((m) => m.id === from); if (i < 0) i = 0;
  const m = st[(i + delta + st.length) % st.length];
  dialPos = m.id;
  renderDial(); tuningStatic();
  clearTimeout(tuneTimer);
  // wait until you stop turning the dial, then switch station
  tuneTimer = setTimeout(() => { dialPos = null; m.st ? startLive(m.st) : startMix(m.id, m.name); }, 650);
}
function tuneTo(id) {
  const st = tuneItems(), i = st.findIndex((m) => m.id === id), j = st.findIndex((m) => m.id === (dialPos ?? state.station));
  if (i >= 0 && i !== j) tune(i - Math.max(0, j));
}


/* ---------- ♥ love, similar songs, discovery ---------- */
const HEART = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3s-7.6-4.7-9.7-9.3C.8 7.6 2.9 4.2 6.4 4.2c2.2 0 3.7 1.3 4.6 2.7.9-1.4 2.4-2.7 4.6-2.7 3.5 0 5.6 3.4 4.1 6.8-2.1 4.6-9.7 9.3-9.7 9.3z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
const SEEK = (fwd) => `<svg viewBox="0 0 24 24" aria-hidden="true"><g ${fwd ? 'transform="translate(24 0) scale(-1 1)"' : ''}><path d="M12 4.5V1.8L7.2 5.6 12 9.4V6.6a6.4 6.4 0 1 1-6.4 6.4H3.5A8.5 8.5 0 1 0 12 4.5z" fill="currentColor"/></g><text x="12" y="16.3" font-size="7.2" font-weight="800" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif">15</text></svg>`;

function renderLove() {
  const s = cur(), on = !!(s && state.loved[s.id]);
  $('#love').innerHTML = HEART(on);
  $('#love').classList.toggle('on', on);
  $('#love').setAttribute('aria-pressed', on);
}

function toggleLove() {
  const s = cur(); if (!s) return;
  const pl = state.playlists['Loved songs'] ||= [];
  if (state.loved[s.id]) {
    delete state.loved[s.id];
    state.playlists['Loved songs'] = pl.filter((id) => id !== s.id);
    toast('Removed from Loved songs');
  } else {
    state.loved[s.id] = { id: s.id, at: Date.now(), title: s.title, artist: s.artist, mixes: s.mixes, lang: s.lang };
    if (!pl.includes(s.id)) pl.push(s.id);
    const n = queueSimilar(s);
    toast(n ? `♥ Loved. ${n} similar song${n > 1 ? 's' : ''} coming up` : '♥ Loved');
    discoverSimilar(s);
  }
  LS.set('loved', state.loved); LS.set('playlists', state.playlists);
  renderLove(); renderQueue();
}

// where new songs can go in the queue: after the current one (and after one already loading)
const insertAt = () => state.idx + 1 + (state.armed ? 1 : 0);

function queueSimilar(s, max = 2) {
  const soon = new Set(state.queue.slice(state.idx, state.idx + 4).map((x) => x.id));
  const mine = new Set(artistsOf(s));
  const cands = catalogue()
    .filter((x) => x.id !== s.id && !soon.has(x.id) && langOk(x) && !state.blocked.has(x.id))
    .map((x) => ({ x, k: (artistsOf(x).some((a) => mine.has(a)) ? 3 : 0) + (x.mixes.some((m) => s.mixes.includes(m)) ? 1 : 0)
      + (x.lang && x.lang === s.lang ? 0.5 : 0) - (recentlyPlayed(x) ? 2 : 0) + Math.random() * 0.3 }))
    .filter((c) => c.k >= 1.3).sort((a, b) => b.k - a.k).slice(0, max).map((c) => c.x);
  let at = insertAt();
  for (const x of cands) {
    const i = state.queue.indexOf(x);
    if (i > -1) { state.queue.splice(i, 1); if (i < at) at--; }
    state.queue.splice(at++, 0, x);
  }
  return cands.length;
}

// TV app: search YouTube for more songs like this one and add the playable ones to your library
const discoverJobs = {};
// "आने से उसके आए बहार- जीने की राह- …" -> "आने से उसके आए बहार"; "Song (Official Video) | Label" -> "Song"
const cleanTitle = (t) => {
  const s = String(t).replace(/^\s*(full\s+(video|song|audio)|official\s+(video|audio)|lyrical(\s+video)?|video\s+song)\s*[:\-–]\s*/i, '');
  return (s.split(/\s*[|(\[]|\s[-–]\s|[-–]\s/)[0] || s).replace(/\s+(full\s+(video|song)|official\s+(video|audio)|lyrical(\s+video)?|video\s+song)\s*$/i, '')
    .replace(/["“”]/g, '').trim() || String(t);
};
// compare by consonants per word, so Hinglish spellings match: "Baharo Phool Barsaa" = "Baharon Phool Barsao"
const GENERIC_TITLE = /^(new|latest|top|hit|best)?\s*(hindi|punjabi|marathi|bollywood|haryanvi|bhojpuri)?\s*(new\s*)?(songs?|video|gaane?)\b/i;
const normTitle = (t) => String(t).toLowerCase().replace(/v/g, 'w').replace(/[^a-z\u0900-\u097f]+/g, ' ').trim().split(/\s+/)
  .map((w) => w.replace(/(.)\1+/g, '$1').replace(/n$/, '').replace(/(?!^)[aeiouy]/g, '').replace(/^[aeiouy]/, 'a'))
  .join('').slice(0, 12);
// tidy songs found by earlier versions
for (const x of state.custom) if (x.found) { x.title = cleanTitle(x.title); if (!x.mixes.includes('found') && !x.mixes.includes('newrel')) x.mixes.push('found'); }
{ // drop generic-titled finds and same-song duplicates kept by earlier versions
  const seen = new Set(SONGS.map((s) => normTitle(s.title)));
  state.custom = state.custom.filter((x) => {
    if (!x.found) return true;
    const n = normTitle(x.title);
    if (GENERIC_TITLE.test(x.title) || seen.has(n)) return false;
    seen.add(n); return true;
  });
}
LS.set('custom', state.custom);
function discoverSimilar(s) {
  if (!window.DhamaalTV?.discover) return;
  const who = artistsOf(s)[0];
  const lang = { hi: 'hindi', pa: 'punjabi', mr: 'marathi', hr: 'haryanvi', en: '' }[s.lang] || '';
  const q = who ? `${who} ${lang} songs` : `${s.title} ${lang} similar songs`;
  const mixes = [...new Set([...(state.mixId && !state.mixId.startsWith('pl:') && state.mixId !== 'all' ? [state.mixId] : []), ...s.mixes])];
  discoverJobs[q] = { from: s, mixes };
  dlog('discover', q);
  window.DhamaalTV.discover(q);
}
window.onDiscover = (q, json) => {
  const job = discoverJobs[q]; delete discoverJobs[q];
  if (!job) return;
  let found = [];
  try { found = JSON.parse(json); } catch { /* ignore */ }
  const have = new Set(catalogue().map((x) => x.id));
  const names = new Set(catalogue().map((x) => normTitle(x.title)));
  const added = [];
  for (const r of found) {
    if (added.length >= (job.max || 3) || have.has(r.id) || r.dur < 100 || r.dur > 600) continue;
    const title = cleanTitle(r.title);
    if (GENERIC_TITLE.test(title) || title.length < 2) continue;   // "New Song 2026" and the like
    if (names.has(normTitle(title))) continue;   // same song you already have, another upload
    names.add(normTitle(title));
    const artist = String(r.channel || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() || job.from.artist;
    const start = Math.round(Math.min(50, Math.max(8, r.dur * 0.15)));
    const song = { id: r.id, title, artist, lang: job.from.lang ?? null, mixes: job.tagFound === false ? [...job.mixes] : [...job.mixes, 'found'], dur: r.dur, start, end: Math.min(r.dur - 3, start + 55), found: true, addedAt: Date.now() };
    state.custom.push(song); added.push(song);
  }
  dlog('discovered', added.length, added.map((x) => x.title).join(' | '));
  if (!added.length) return;
  if (job.background) {
    pruneNewReleases(); LS.set('custom', state.custom);
    dlog('new releases added', added.length);
    if (!$('#home').hidden) renderHome();
    return;
  }
  LS.set('custom', state.custom);
  let at = insertAt() + 2;
  for (const x of added.slice(0, 2)) state.queue.splice(Math.min(at++, state.queue.length), 0, x);
  for (const x of added.slice(2)) state.queue.push(x);
  toast(`Found ${added.length} new song${added.length > 1 ? 's' : ''} like "${job.from.title}"`);
  renderQueue(); renderMixes();
};

/* ---------- 15-second seek ---------- */
function cancelArm() {
  const a = state.armed; if (!a) return;
  state.armed = null;
  a.deck.player.stopVideo(); a.deck.song = null;
  dlog('arm cancelled');
}
function seekBy(sec) {
  const p = L()?.player; if (!p?.getCurrentTime || !cur()) return;
  if (state.armed && !state.armed.manual) cancelArm();   // replaying: don't cut away
  if (xf && !xf.b2b) finishXfade();
  const t = Math.max(0, p.getCurrentTime() + sec);
  p.seekTo(t, true);
  if (!state.ramping) p.setVolume(100);
  state.loadedAt = Date.now();
  toast(sec > 0 ? '+15 s' : '−15 s');
}


/* ---------- home dashboard (Spyronix design system) ---------- */
const GO_ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const RADIO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 8l9-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="15.5" cy="14" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 12.5h3M7 15.5h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const BAND_NOTE = { Hindi: 'Vividh Bharati, Bollywood gold', Mirchi: 'Radio Mirchi stations', Bollywood: 'Hits, remixes and dance', Marathi: 'Marathi and AIR Kolhapur', Buddha: 'Buddha Vandana, chanting', EDM: 'Dance, house and bass' };

function stationName(id) {
  if (!id) return '';
  if (id.startsWith('live:')) return (LIVE.find((x) => 'live:' + x.id === id) || {}).name || 'Live radio';
  if (id.startsWith('melody:')) return (radioBands().find((b) => b.id === id) || {}).name || 'Purane Geet';
  return ([...MIXES, ...EXTRA_CARDS].find((m) => m.id === id) || {}).name || '';
}
function renderHero() {
  $('#statSongs').textContent = catalogue().length;
  $('#statLive').textContent = LIVE.length;
  $('#statLoved').textContent = Object.keys(state.loved).length;
  const busy = state.live || state.queue.length;
  const name = busy ? (state.live ? state.live.name : state.title) : stationName(state.station);
  const tod = !busy && todPick();
  $('#heroPlayLabel').textContent = busy ? `Back to ${name}` : tod ? `${tod.why} · ${tod.name}` : name ? `Resume ${name}` : 'Play Sab Kuch';
}
function startLast() {
  if (state.live || state.queue.length) { showPlayer(); return; }
  const tod = todPick(); if (tod) { startMix(tod.id, tod.name); return; }
  if (state.station.startsWith('live:')) { startLive(LIVE.find((x) => 'live:' + x.id === state.station) || LIVE[0]); return; }
  const st = state.station.startsWith('melody:')
    ? (radioBands().find((b) => b.id === state.station) || radioBands()[0])
    : (stations().find((m) => m.id === state.station) || stations().find((m) => m.id === 'all'));
  if (st) startMix(st.id, st.name);
}

// one-tap tiles for popular live stations
const LIVE_QUICK = ['big927', 'filmymirchi', 'vividh', 'clubremix', 'mirchimasti', 'hindigold', 'kishore', 'maayboli', 'lordbuddha', 'dancewave'];
function renderLiveQuick() {
  const playing = state.live?.id;
  $('#liveQuick').innerHTML = LIVE_QUICK.map((id) => LIVE.find((s) => s.id === id)).filter(Boolean).map((s) => `
    <button class="sx-live-tile ${s.id === playing ? 'on' : ''}" data-live="${s.id}" aria-label="Play ${esc(s.name)} live">
      <span class="sx-live-logo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${RADIO_ICON}</span>
      <b>${esc(s.name)}</b><span>${s.id === playing ? 'Playing now' : esc(s.group)}</span>
    </button>`).join('');
}

function renderLiveBands() {
  $('#liveBands').innerHTML = LIVE_BANDS.map((b) => {
    const n = LIVE.filter((s) => s.group === b).length;
    return `<button class="sx-band" data-liveband="${esc(b)}">
      <span class="sx-icon">${RADIO_ICON}</span>
      <span class="sx-band-text"><b>${esc(b)}</b><span>${n} stations · ${esc(BAND_NOTE[b] || 'Live')}</span></span></button>`;
  }).join('');
}


/* ---------- remove unwanted songs (with undo), restore ---------- */
function toastUndo(msg, label, fn) {
  const t = $('#toast');
  t.innerHTML = `${esc(msg)} <button class="toast-btn">${esc(label)}</button>`;
  t.hidden = false;
  t.querySelector('button').onclick = () => { fn(); t.hidden = true; };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 5000);
}
function hideSong(s) {
  if (!s) return;
  state.hidden[s.id] = { title: s.title, artist: s.artist, at: Date.now() };
  LS.set('hidden', state.hidden);
  const playingIt = cur() === s && !state.live;
  const i = state.queue.indexOf(s);
  if (i > -1 && !playingIt) { state.queue.splice(i, 1); if (i < state.idx) state.idx--; }
  if (playingIt) next();
  dlog('removed', s.title);
  renderQueue(); renderNow(); renderRemoved();
  if (!$('#home').hidden) renderHome();
  toastUndo(`Removed "${s.title}"`, 'Undo', () => {
    delete state.hidden[s.id]; LS.set('hidden', state.hidden);
    if (!state.queue.includes(s)) state.queue.splice(Math.min(state.idx + 1, state.queue.length), 0, s);
    renderQueue(); renderRemoved(); toast('Song is back');
  });
}
function renderRemoved() {
  const n = Object.keys(state.hidden).length;
  $('#restoreRemoved').hidden = !n;
  $('#restoreRemoved').textContent = `Restore removed songs (${n})`;
}

/* ---------- New releases: latest songs from YouTube, refreshed every 12 hours (app only) ---------- */
const NEW_QUERIES = [
  { q: 'new hindi song official video', lang: 'hi' },
  { q: 'new punjabi song official video', lang: 'pa' },
  { q: 'new marathi song official video', lang: 'mr' },
  { q: 'latest bollywood song official', lang: 'hi' },
];
function refreshNewReleases(force) {
  if (!window.DhamaalTV?.discoverNew) return;
  if (!force && Date.now() - LS.get('newrelAt', 0) < 12 * 3600 * 1000) return;
  LS.set('newrelAt', Date.now());
  for (const { q, lang } of NEW_QUERIES) {
    if (!state.langs.includes(lang)) continue;
    discoverJobs[q] = { from: { title: 'New releases', artist: '', lang, mixes: ['newrel'] }, mixes: ['newrel'], background: true, max: 4, tagFound: false };
    window.DhamaalTV.discoverNew(q);
  }
}
function pruneNewReleases() {
  const nr = state.custom.filter((x) => x.mixes.includes('newrel') && !state.loved[x.id]);
  if (nr.length <= 40) return;
  const drop = new Set(nr.slice(0, nr.length - 40).map((x) => x.id));   // oldest first
  state.custom = state.custom.filter((x) => !drop.has(x.id));
}

/* ---------- bottom tab bar ---------- */
function initTabbar() {
  if (IS_TV) return;
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    if (b.dataset.tab === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
    else {
      const el = $('#' + b.dataset.tab);
      const y = el.getBoundingClientRect().top + window.scrollY - ($('.top').offsetHeight + 8);
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  });
  const mark = () => {
    let cur = 'top';
    for (const id of ['secLive', 'secStations', 'secLibrary']) {
      if ($('#' + id).getBoundingClientRect().top < innerHeight * 0.45) cur = id;
    }
    document.querySelectorAll('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === cur));
  };
  window.addEventListener('scroll', mark, { passive: true });
}


/* ---------- import a playlist from Spotify, Apple Music, YouTube or a list of names ---------- */
// The app reads the playlist page and searches YouTube for each song (through the Android app: browsers block both).
let jobSeq = 0;
const fetchJobs = {}, matchJobs = {};
function bridgeFetch(url) {
  return new Promise((res) => {
    const id = 'f' + (++jobSeq); fetchJobs[id] = res;
    window.DhamaalTV.fetchPage(id, url);
    setTimeout(() => { if (fetchJobs[id]) { delete fetchJobs[id]; res(''); } }, 25000);
  });
}
window.onFetched = (id, html) => { const r = fetchJobs[id]; delete fetchJobs[id]; r?.(html || ''); };
function bridgeMatch(q) {
  return new Promise((res) => {
    const id = 'm' + (++jobSeq); matchJobs[id] = res;
    window.DhamaalTV.matchSong(id, q);
    setTimeout(() => { if (matchJobs[id]) { delete matchJobs[id]; res(null); } }, 30000);
  });
}
window.onMatched = (id, json) => {
  const r = matchJobs[id]; delete matchJobs[id];
  let list = []; try { list = JSON.parse(json); } catch { /* none */ }
  r?.(list[0] || null);
};
const decodeHtml = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };

async function readPlaylist(input) {
  const text = input.trim();
  if (!/^https?:\/\//i.test(text)) {
    const lines = text.split(/\n+/).map((l) => l.replace(/^\s*\d+[.)\-]?\s+/, '').trim()).filter((l) => l.length > 1);
    return { name: '', tracks: lines.map((q) => ({ q })) };
  }
  const u = new URL(text);
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (/youtube\.com$|youtu\.be$/.test(host)) {
    const list = u.searchParams.get('list');
    if (!list) throw new Error('That YouTube link has no playlist in it. Open the playlist and share its link.');
    const html = await bridgeFetch('https://www.youtube.com/playlist?list=' + encodeURIComponent(list));
    const name = decodeHtml(((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/\s*-\s*YouTube\s*$/, ''));
    const items = [], seen = new Set();
    // each video in the list is a "lockupViewModel" holding its id and title
    for (const part of html.split('"lockupViewModel":').slice(1)) {
      const chunk = part.slice(0, 30000);
      const id = (chunk.match(/"contentId":"([\w-]{11})"/) || [])[1];
      if (!id || seen.has(id)) continue;
      const tm = chunk.match(/"lockupMetadataViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"/);
      let t = ''; try { t = tm ? JSON.parse('"' + tm[1] + '"') : ''; } catch { /* keep empty */ }
      seen.add(id);
      items.push({ direct: { id, title: t, channel: '', dur: 0 } });
      if (items.length >= 100) break;
    }
    if (!items.length) {   // older page layout
      for (const m of html.matchAll(/"playlistVideoRenderer":\{"videoId":"([\w-]{11})"/g)) {
        if (!seen.has(m[1])) { seen.add(m[1]); items.push({ direct: { id: m[1], title: '', channel: '', dur: 0 } }); }
      }
    }
    return { name, tracks: items };
  }
  if (/spotify\.com$/.test(host)) {
    const m = u.pathname.match(/(playlist|album)\/([A-Za-z0-9]+)/);
    if (!m) throw new Error('Paste the link of a Spotify playlist or album.');
    const html = await bridgeFetch(`https://open.spotify.com/embed/${m[1]}/${m[2]}`);
    const nd = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!nd) throw new Error("Couldn't open that Spotify playlist. Check that it's public.");
    const ent = JSON.parse(nd[1])?.props?.pageProps?.state?.data?.entity || {};
    return {
      name: ent.name || ent.title || '',
      tracks: (ent.trackList || []).map((x) => {
        const artist = String(x.subtitle || '').replace(/\u00a0/g, ' ');
        return { q: `${x.title} ${artist}`, title: x.title, artist };
      }),
    };
  }
  if (/music\.apple\.com$/.test(host)) {
    const html = await bridgeFetch(u.href);
    const tracks = []; let name = '';
    for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      let d; try { d = JSON.parse(m[1]); } catch { continue; }
      const list = d.track || d.tracks || (d['@type'] === 'MusicPlaylist' ? d.track : null);
      if (Array.isArray(list)) {
        name ||= d.name || '';
        for (const t of list) {
          const by = [].concat(t.byArtist || []).map((a) => a.name).filter(Boolean).join(', ');
          tracks.push({ q: `${t.name} ${by}`, title: t.name, artist: by });
        }
      }
    }
    if (!tracks.length) throw new Error("Couldn't read songs from that Apple Music link. Paste the song names instead.");
    return { name, tracks };
  }
  // anything else (JioSaavn, Gaana, Wynk...): try title/artist pairs in the page
  const html = await bridgeFetch(u.href);
  const tracks = [];
  for (const m of html.matchAll(/"title"\s*:\s*"([^"]{2,80})"[^{}]{0,300}?"(?:subtitle|primary_artists|singers|artist)"\s*:\s*"([^"]{2,80})"/g)) {
    tracks.push({ q: `${decodeHtml(m[1])} ${decodeHtml(m[2])}`, title: decodeHtml(m[1]), artist: decodeHtml(m[2]) });
    if (tracks.length >= 100) break;
  }
  if (!tracks.length) throw new Error("Couldn't read songs from that link. Copy the song names and paste them here, one per line.");
  return { name: decodeHtml(((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').split(/[|\-–]/)[0].trim()), tracks };
}

let lastImported = '';
function importStatus(msg) { $('#importStatus').textContent = msg; }
async function runImport() {
  const text = $('#importText').value;
  if (!text.trim()) return importStatus('Paste a playlist link or some song names first.');
  if (!window.DhamaalTV?.fetchPage) return importStatus('Importing works in the Spyro Music app on your phone or TV.');
  $('#importGo').disabled = true;
  try {
    importStatus('Reading the playlist...');
    const pl = await readPlaylist(text);
    const work = pl.tracks.slice(0, 100);
    if (!work.length) throw new Error('No songs found there.');
    const found = new Array(work.length).fill(null);
    let done = 0;
    const one = async (t, i) => {
      found[i] = t.direct ? t.direct : await bridgeMatch(t.q);
      done++; importStatus(`Finding the songs on YouTube: ${done} of ${work.length}`);
    };
    for (let i = 0; i < work.length; i += 4) await Promise.all(work.slice(i, i + 4).map((t, k) => one(t, i + k)));
    const ids = [];
    found.forEach((r, i) => {
      if (!r || ids.includes(r.id)) return;
      if (!byId(r.id)) {
        const t = work[i];
        const title = t.title || cleanTitle(r.title || '') || 'YouTube track';
        const artist = t.artist || String(r.channel || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() || 'YouTube';
        state.custom.push({ id: r.id, title, artist, lang: null, mixes: ['imported'], dur: r.dur || 0, start: 30, end: 85, imported: true });
      }
      ids.push(r.id);
    });
    if (!ids.length) throw new Error("Couldn't find those songs on YouTube.");
    let name = ($('#importName').value.trim() || pl.name || 'Imported playlist').slice(0, 60);
    for (let n = 2; state.playlists[name]; n++) name = `${name.replace(/ \(\d+\)$/, '')} (${n})`;
    state.playlists[name] = ids;
    LS.set('custom', state.custom); LS.set('playlists', state.playlists);
    lastImported = name;
    renderPlaylists(); renderHero();
    importStatus(`Imported ${ids.length} of ${work.length} songs into "${name}".`);
    $('#importStart').hidden = true; $('#importDone').hidden = false;
  } catch (e) {
    importStatus(e.message || 'Import failed. Check the link and try again.');
  } finally {
    $('#importGo').disabled = false;
  }
}
function openImport() {
  $('#importText').value = ''; $('#importName').value = ''; importStatus('');
  $('#importStart').hidden = false; $('#importDone').hidden = true;
  $('#importDialog').showModal();
}

/* ---------- playlists ---------- */
let plTarget = null;
function openPlaylistDialog(song) {
  plTarget = song;
  const names = Object.keys(state.playlists);
  $('#plChoices').innerHTML = names.map((n) => `<button value="pick" data-name="${esc(n)}">${esc(n)} <span class="muted small">(${state.playlists[n].length})</span></button>`).join('')
    || '<p class="empty">No playlists yet. Create one below.</p>';
  $('#plNewName').value = '';
  $('#plDialog').showModal();
}
function addToPlaylist(name, song) {
  name = name.trim(); if (!name || !song) return;
  const list = state.playlists[name] || (state.playlists[name] = []);
  if (!list.includes(song.id)) list.push(song.id);
  LS.set('playlists', state.playlists);
  toast(`Added to "${name}"`);
  renderPlaylists();
}

/* ---------- add from YouTube link ---------- */
function parseYouTubeId(url) {
  url = url.trim();
  if (/^[\w-]{11}$/.test(url)) return url;
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1, 12);
    if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
    const m = u.pathname.match(/\/(embed|shorts|live)\/([\w-]{11})/);
    if (m) return m[2];
  } catch { /* not a URL */ }
  return null;
}

/* ---------- events ---------- */
function bind() {
  $('#langs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]'); if (!b) return;
    const k = b.dataset.lang;
    if (state.langs.includes(k)) { if (state.langs.length === 1) return toast('Keep at least one language.'); state.langs = state.langs.filter((x) => x !== k); }
    else state.langs.push(k);
    LS.set('langs2', state.langs); renderLangs(); renderMixes();
  });

  $('#mixes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mix]'); if (!b || b.disabled) return;
    if (b.dataset.mix === 'live') { const last = LIVE.find((x) => 'live:' + x.id === state.station); startLive(last || LIVE[0]); return; }
    const m = [...MIXES, ...EXTRA_CARDS].find((x) => x.id === b.dataset.mix);
    startMix(b.dataset.mix, m ? m.name : 'My Tracks');
  });

  $('#playlists').addEventListener('click', (e) => {
    const yt = e.target.closest('[data-plytm]');
    if (yt) { e.stopPropagation(); openInYouTubeMusic('pl:' + yt.dataset.plytm); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (confirm(`Delete playlist "${del.dataset.del}"?`)) { delete state.playlists[del.dataset.del]; LS.set('playlists', state.playlists); renderPlaylists(); }
      return;
    }
    const p = e.target.closest('[data-pl]'); if (!p) return;
    if (!state.playlists[p.dataset.pl].length) return toast('This playlist is empty.');
    startMix('pl:' + p.dataset.pl, p.dataset.pl);
  });
  $('#newPl').addEventListener('click', () => {
    const n = prompt('Playlist name'); if (!n?.trim()) return;
    state.playlists[n.trim()] ||= []; LS.set('playlists', state.playlists); renderPlaylists();
  });

  $('#heroPlay').addEventListener('click', startLast);
  $('#importBtn').addEventListener('click', openImport);
  $('#importGo').addEventListener('click', (e) => { e.preventDefault(); runImport(); });
  $('#importPlay').addEventListener('click', (e) => { e.preventDefault(); $('#importDialog').close(); if (lastImported) startMix('pl:' + lastImported, lastImported); });
  $('#importYtm').addEventListener('click', (e) => { e.preventDefault(); if (lastImported) openInYouTubeMusic('pl:' + lastImported); });
  $('#heroLive').addEventListener('click', () => { const last = LIVE.find((x) => 'live:' + x.id === state.station); startLive(last || LIVE[0]); });
  $('#liveQuick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-live]'); if (!b) return;
    startLive(LIVE.find((s) => s.id === b.dataset.live));
  });
  $('#liveAll').addEventListener('click', () => { const last = LIVE.find((x) => 'live:' + x.id === state.station); startLive(last || LIVE[0]); });
  $('#liveBands').addEventListener('click', (e) => {
    const b = e.target.closest('[data-liveband]'); if (!b) return;
    startLive(LIVE.find((s) => s.group === b.dataset.liveband));
  });
  $('#ytmMixes').addEventListener('click', (e) => { const b = e.target.closest('[data-ytm]'); if (b) openInYouTubeMusic(b.dataset.ytm); });

  $('#search').addEventListener('input', renderSearch);
  $('#results').addEventListener('click', (e) => {
    const row = e.target.closest('[data-id]'); if (!row) return;
    const s = byId(row.dataset.id);
    if (e.target.closest('[data-act="add"]')) return openPlaylistDialog(s);
    if (e.target.closest('[data-act="remove"]')) { hideSong(s); renderSearch(); return; }
    startMix('all', 'Sab Kuch', s);
  });

  $('#addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = parseYouTubeId($('#addUrl').value);
    if (!id) return toast("That doesn't look like a YouTube link.");
    if (byId(id)) return toast('Already in the catalogue.');
    const title = $('#addTitle').value.trim() || 'YouTube track';
    state.custom.push({ id, title, artist: 'Added by you', lang: null, mixes: ['custom'], dur: 0, start: 30, end: 85 });
    LS.set('custom', state.custom);
    $('#addUrl').value = ''; $('#addTitle').value = '';
    toast('Added. Find it in "My Tracks".'); renderMixes();
  });

  $('#todMode').checked = LS.get('todMode', true);
  $('#todMode').addEventListener('change', (e) => { LS.set('todMode', e.target.checked); renderHero(); });
  $('#sleepBtn').addEventListener('click', cycleSleep);
  $('#noRepeat').checked = state.noRepeat;
  $('#noRepeat').addEventListener('change', (e) => { state.noRepeat = e.target.checked; LS.set('noRepeat', state.noRepeat); });
  $('#resetHistory').addEventListener('click', () => { state.played = {}; LS.set('played', {}); toast('Play history cleared.'); });

  // player
  $('#back').addEventListener('click', () => goBack());
  $('#play').addEventListener('click', togglePlay);
  $('#miniPlay').addEventListener('click', togglePlay);
  $('#miniOpen').addEventListener('click', () => showPlayer());
  $('#next').addEventListener('click', next);
  $('#prev').addEventListener('click', prev);
  $('#shuffle').addEventListener('click', () => {
    const s = cur(); state.queue = [s, ...shuffle(state.queue.filter((x) => x !== s))]; state.idx = 0;
    renderQueue(); toast('Queue shuffled');
  });
  $('#fullSong').addEventListener('click', toggleSongMode);
  $('#modeBtn').addEventListener('click', toggleSongMode);
  $('#addToPl').addEventListener('click', () => openPlaylistDialog(cur()));
  $('#queue').addEventListener('click', (e) => {
    const row = e.target.closest('[data-qi]'); if (!row) return;
    if (e.target.closest('[data-act="remove"]')) { hideSong(state.queue[+row.dataset.qi]); return; }
    playIndex(+row.dataset.qi);
  });
  $('#removeSong').addEventListener('click', () => hideSong(cur()));
  $('#restoreRemoved').addEventListener('click', () => {
    const n = Object.keys(state.hidden).length;
    state.hidden = {}; LS.set('hidden', {}); renderRemoved(); renderHome(); toast(`${n} songs restored`);
  });

  // radio controls
  $('#stPrev').addEventListener('click', () => tune(-1));
  $('#stNext').addEventListener('click', () => tune(1));
  $('#dial').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); tune(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); tune(1); }
    else if (e.key === 'Enter') { e.preventDefault(); togglePlay(); } // Space is handled globally
  });
  $('#dial').addEventListener('click', (e) => {
    const r = $('#dial').getBoundingClientRect(), st = dialItems();
    const i = Math.min(st.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * st.length)));
    tuneTo(st[i].id);
  });
  $('#amPrev').innerHTML = ICON.prev; $('#next').innerHTML = ICON.next;
  $('#back15').innerHTML = SEEK(false); $('#fwd15').innerHTML = SEEK(true); renderLove();
  $('#back15').addEventListener('click', () => seekBy(-15));
  $('#fwd15').addEventListener('click', () => seekBy(15));
  $('#love').addEventListener('click', toggleLove);
  $('#amPrev').addEventListener('click', prev);
  $('#addToPl2').addEventListener('click', () => openPlaylistDialog(cur()));
  $('#queueToggle').addEventListener('click', () => {
    const open = $('#queueCol').hidden;
    $('#queueCol').hidden = !open;
    document.body.classList.toggle('queue-open', open);
    $('#queueToggle').classList.toggle('on', open);
  });
  $('#djToggle').addEventListener('click', () => {
    const open = $('#djTools').hidden;
    $('#djTools').hidden = !open; $('#queueCol').hidden = !open;
    document.body.classList.toggle('dj-open', open);
    $('#djToggle').classList.toggle('on', open);
  });

  $('#haloChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tune]'); if (b) tuneTo(b.dataset.tune);
  });
  $('#bands').addEventListener('click', (e) => {
    const b = e.target.closest('[data-band]'); if (!b) return;
    const first = LIVE.find((s) => s.group === b.dataset.band);
    if (first && first !== state.live) tuneTo('live:' + first.id);
  });

  // album art vs video
  renderVideoMode();
  $('#videoToggle').addEventListener('click', () => { state.showVideo = !state.showVideo; LS.set('showVideo', state.showVideo); renderVideoMode(); });

  // crossfade length
  renderXfade();
  $('#xfade').addEventListener('input', (e) => { state.xfade = +e.target.value; LS.set('xfade2', state.xfade); renderXfade(); });

  // hook editor
  const live = () => {
    const s = cur(); if (!s) return;
    let a = +$('#rStart').value, b = +$('#rEnd').value;
    if (a > b - 5) { if (document.activeElement === $('#rStart')) a = b - 5; else b = a + 5; }
    $('#rStart').value = a; $('#rEnd').value = b;
    drawHook({ start: a, end: b }, +$('#rEnd').max);
  };
  for (const r of [$('#rStart'), $('#rEnd')]) {
    r.addEventListener('input', live);
    r.addEventListener('change', () => {
      saveHook({ start: +$('#rStart').value, end: +$('#rEnd').value });
      if (r === $('#rStart') && ytReadyAll()) { if (xf) finishXfade(); state.loadedAt = Date.now(); L().player.seekTo(+r.value, true); }
      toast('Hook saved');
    });
  }
  $('#setStart').addEventListener('click', () => { if (!ytReadyAll()) return; const h = hookOf(cur()); h.start = L().player.getCurrentTime(); if (h.end < h.start + 5) h.end = h.start + 45; saveHook(h); toast('Hook start set'); });
  $('#setEnd').addEventListener('click', () => { if (!ytReadyAll()) return; const h = hookOf(cur()); h.end = L().player.getCurrentTime(); if (h.end < h.start + 5) return toast('End must be after start'); saveHook(h); toast('Hook end set'); });
  $('#resetHook').addEventListener('click', () => { delete state.hooks[cur().id]; LS.set('hooks', state.hooks); syncRanges(); renderQueue(); toast('Hook reset'); });

  // playlist dialog
  $('#plChoices').addEventListener('click', (e) => { const b = e.target.closest('[data-name]'); if (b) addToPlaylist(b.dataset.name, plTarget); });
  $('#plCreate').addEventListener('click', (e) => {
    const n = $('#plNewName').value.trim();
    if (!n) { e.preventDefault(); return toast('Type a playlist name'); }
    addToPlaylist(n, plTarget);
  });

  // keyboard
  document.addEventListener('keydown', (e) => {
    if ($('#player').hidden || e.target.matches('input, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.key === 'j' || e.key === 'J') seekBy(-15);
    if (e.key === 'l' || e.key === 'L') seekBy(15);
    if (e.key === 'ArrowRight' && e.shiftKey) next();
    if (e.key === 'ArrowLeft' && e.shiftKey) prev();
  });

  // install prompt
  let deferred;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; });
}


/* ---------- TV remote (D-pad) ---------- */
// Arrow keys move focus to the nearest control in that direction; OK/Enter clicks it.
// The Android TV app forwards Back and the remote's media keys to window.tvKey().
const FOCUSABLE = 'button:not([disabled]), input:not([type=hidden]), .song .meta, [data-pl], label';
let lastFocus = null;
let navigating = false;
// Focus changes made by our own D-pad code. Anything else (the WebView moving focus by itself) is undone.
function navFocus(el) {
  if (!el) return el;
  navigating = true; el.focus({ preventScroll: true }); navigating = false;
  lastFocus = el;
  return el;
}

function focusDefault() {
  const el = !$('#player').hidden ? $('#play')
    : $('dialog[open]') ? $('dialog[open] button')
    : $('#heroPlay');
  return navFocus(el);
}

function moveFocus(dir) {
  const cur = document.activeElement;
  if (!cur || cur === document.body || !cur.isConnected) { focusDefault(); return; }
  const scope = $('dialog[open]') || document;
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of scope.querySelectorAll(FOCUSABLE)) {
    if (el === cur || el.closest('[hidden]')) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    let main, cross;
    if (dir === 'right') { if (b.left < a.right - 4) continue; main = b.left - a.right; cross = Math.abs(by - ay); }
    else if (dir === 'left') { if (b.right > a.left + 4) continue; main = a.left - b.right; cross = Math.abs(by - ay); }
    else if (dir === 'down') { if (b.top < a.bottom - 4) continue; main = b.top - a.bottom; cross = Math.abs(bx - ax); }
    else { if (b.bottom > a.top + 4) continue; main = a.top - b.bottom; cross = Math.abs(bx - ax); }
    const score = Math.max(0, main) + cross * 2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) {
    navFocus(best);
    if ($('#player').hidden) best.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    else best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); // player fits the screen; only the queue scrolls
  }
}

function initTvRemote() {
  document.addEventListener('keydown', (e) => {
    const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    const ae = document.activeElement;
    const horiz = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    if (dirs[e.key]) {
      if (ae?.type === 'range' && horiz) return;                                        // slider adjusts
      if (ae?.id === 'dial' && horiz) return;                                           // dial tunes
      if (ae?.tagName === 'INPUT' && !['range', 'checkbox'].includes(ae.type) && horiz) return; // text cursor
      e.preventDefault(); e.stopPropagation(); moveFocus(dirs[e.key]); return;
    }
    if (e.key === 'Enter' && ae && ae.matches('.song .meta, [data-pl], label')) { e.preventDefault(); ae.click(); }
  }, true);

  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t.tagName === 'IFRAME' || navigating) return;
    const lastUsable = lastFocus?.isConnected && !lastFocus.closest('[hidden]');
    if (t.closest('dialog') || !lastUsable) { lastFocus = t; return; }
    if (t !== lastFocus) setTimeout(() => navFocus(lastFocus), 0); // unexpected jump: put focus back
  });
  // Never let focus get stuck inside a YouTube iframe (the remote would stop working).
  window.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement?.tagName === 'IFRAME') { if (lastFocus?.isConnected) navFocus(lastFocus); else focusDefault(); }
  }, 0));

  window.tvKey = (k) => {
    if (k === 'playpause') togglePlay();
    else if (k === 'pause') { if (state.playing) togglePlay(); }
    else if (k === 'autostart') autostartRadio();
    else if (k === 'fwd15') seekBy(15);
    else if (k === 'back15') seekBy(-15);
    else if (k === 'voltest') { // diagnostic: does the TV honour the player's volume and mute?
      const p = L().player; dlog('voltest: volume 10');
      p.setVolume(10);
      setTimeout(() => { p.setVolume(100); dlog('voltest: mute'); p.mute(); setTimeout(() => { p.unMute(); dlog('voltest: done'); }, 3000); }, 4000);
    }
    else if (k === 'sleeptest') setSleep(0.1);          // diagnostic: 6-second sleep timer
    else if (k === 'sleepgain') return sleepGain;
    else if (k === 'chup') tune(1);
    else if (k === 'chdown') tune(-1);
    else if (k === 'next') state.live ? tune(1) : next();
    else if (k === 'prev') state.live ? tune(-1) : prev();
    else if (k === 'back') {
      if ($('dialog[open]')) { $('dialog[open]').close(); return true; }
      if (!$('#player').hidden) return goBack();
      return false; // let the app close
    }
    return true;
  };

  new MutationObserver(() => { if (document.activeElement === document.body) focusDefault(); })
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  setTimeout(focusDefault, 300);
}

/* ---------- boot ---------- */
bind();
renderHome();
loadYT();
setInterval(tick, 250);
if (location.hash === '#play') history.replaceState(null, '', location.pathname);
// A radio plays as soon as you switch it on: resume the last station.
// The TV app calls this once it has given the page a user gesture (needed for sound).
let autostarted = false;
function autostartRadio() {
  if (autostarted) return; autostarted = true;
  const tod = todPick(); if (tod) { startMix(tod.id, tod.name); toast(`${tod.why} music · ${tod.name}`); return; }
  if (state.station.startsWith('live:')) { startLive(LIVE.find((x) => 'live:' + x.id === state.station) || LIVE[0]); return; }
  const st = state.station.startsWith('melody:')
    ? (radioBands().find((b) => b.id === state.station) || radioBands()[0])
    : (stations().find((m) => m.id === state.station) || stations().find((m) => m.id === 'all'));
  if (st) startMix(st.id, st.name);
}
initTabbar();
renderRemoved();
setTimeout(() => refreshNewReleases(false), 4000);
if (IS_TV) initTvRemote();
else {
  // phone app (and headset buttons): Back returns from the player, media keys control playback
  window.tvKey = (k) => {
    if (k === 'back') {
      if ($('dialog[open]')) { $('dialog[open]').close(); return true; }
      if (!$('#player').hidden) return goBack();
      return false;
    }
    if (k === 'playpause') togglePlay();
    else if (k === 'pause') { if (state.playing) togglePlay(); }
    else if (k === 'next') state.live ? tune(1) : next();
    else if (k === 'prev') state.live ? tune(-1) : prev();
    else if (k === 'fwd15') seekBy(15);
    else if (k === 'back15') seekBy(-15);
    else if (k === 'sleeptest') setSleep(0.1);          // diagnostic: 6-second sleep timer
    else if (k === 'sleepgain') return sleepGain;
    else if (k === 'chup') tune(1);
    else if (k === 'chdown') tune(-1);
    return true;
  };
}
if (!IS_TV && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
