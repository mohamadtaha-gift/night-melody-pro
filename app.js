(()=>{
'use strict';
const $=id=>document.getElementById(id), audio=$('audio');
// Uses the Android system document picker (Storage Access Framework) through the WebView file input. No Builder Pro API is required.
const coverSVG='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#75609b"/><stop offset="1" stop-color="#15131a"/></linearGradient></defs><rect width="200" height="200" rx="20" fill="url(#g)"/><circle cx="100" cy="100" r="65" fill="#17151d" stroke="#aaa" stroke-opacity=".4" stroke-width="3"/><circle cx="100" cy="100" r="27" fill="#89845a"/><text x="100" y="112" text-anchor="middle" font-size="35" font-family="Arial" fill="#28251d">NM</text></svg>');
let tracks=[], playlists=[], current=-1, view='all', tab='songs', shuffle=false, repeat=0, sortAsc=true, audioCtx=null, filters=[], bass=null, treble=null, pan=null, gain=null, timer=null;
const dbReq=indexedDB.open('NightMelodyDB',1);
let db=null;
dbReq.onupgradeneeded=()=>{const d=dbReq.result;if(!d.objectStoreNames.contains('files'))d.createObjectStore('files',{keyPath:'id'});if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta',{keyPath:'key'})};
dbReq.onsuccess=()=>{db=dbReq.result;loadSaved()};
function tx(store,mode='readonly'){return db.transaction(store,mode).objectStore(store)}
function persist(){if(!db)return;try{tx('meta','readwrite').put({key:'playlists',value:playlists});tx('meta','readwrite').put({key:'tracks',value:tracks.map(({url,file,...t})=>t)});}catch(e){}}
function loadSaved(){if(!db)return;let r=tx('meta').get('playlists');r.onsuccess=()=>{playlists=r.result?.value||[];renderPlaylists()};let q=tx('meta').get('tracks');q.onsuccess=()=>{const saved=q.result?.value||[];saved.forEach(t=>{const f=tx('files').get(t.id);f.onsuccess=()=>{if(f.result){t.file=f.result.blob;t.url=URL.createObjectURL(t.file);tracks.push(t);renderTracks()}}})}}
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(t._timer);t._timer=setTimeout(()=>t.classList.remove('show'),2300)}
function page(id){document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));$(id).classList.add('active');$('mini').style.display=id==='libraryPage'?'flex':'none'}
function showModal(html,cb){$('sheet').innerHTML=html;$('modal').classList.add('open');$('sheet').querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{$('modal').classList.remove('open');cb?.(b.dataset.act)})}
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').classList.remove('open')};
function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function openAudioPicker(){
 // Android WebView opens the system document picker. The user grants access only
 // to the files they select; no broad READ_MEDIA_AUDIO permission or Pro bridge.
 $('permissionGate').hidden=true;
 $('app').hidden=false;
 $('permissionGate').style.display='none';
 $('app').style.display='block';
 $('audioFiles').click();
}
function showLibrary(){
 $('permissionGate').hidden=true;
 $('permissionGate').style.display='none';
 $('app').hidden=false;
 $('app').style.display='block';
 renderTracks();
}
function scanMedia(){
 showLibrary();
 toast('برای افزودن موسیقی، فایل‌ها را از انتخابگر امن اندروید انتخاب کن.');
 $('audioFiles').click();
}
function playBlob(blob){audio.src=URL.createObjectURL(blob);audio.play().then(updatePlayer).catch(()=>toast('این کدک در WebView دستگاه قابل پخش نیست'))}
function importFiles(files){[...files].filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|aac|flac|wav|ogg|opus|mid|amr)$/i.test(f.name)).forEach(f=>{
 const id='file-'+Date.now()+'-'+Math.random().toString(36).slice(2);const t={id,name:f.name.replace(/\.[^.]+$/,''),artist:'هنرمند نامشخص',album:'فایل‌های محلی',file:f,url:URL.createObjectURL(f),cover:coverSVG,favorite:false,played:false};tracks.push(t);
 if(db){tx('files','readwrite').put({id,blob:f});} });renderTracks();persist();toast('فایل‌ها به کتابخانه اضافه شدند')}
function renderTracks(){
 const host=$('trackList');host.innerHTML='';let list=tracks.map((t,i)=>({...t,_i:i}));
 if(view==='favorites')list=list.filter(t=>t.favorite);if(view==='recent')list=list.filter(t=>t.played);
 const q=$('search').value.toLowerCase().trim();if(q)list=list.filter(t=>(t.name+' '+t.artist+' '+t.album).toLowerCase().includes(q));
 if(tab==='artists'){const s=new Set();list=list.filter(t=>s.has(t.artist)?false:(s.add(t.artist),true))}
 if(tab==='albums'){const s=new Set();list=list.filter(t=>s.has(t.album)?false:(s.add(t.album),true))}
 if(sortAsc)list.sort((a,b)=>a.name.localeCompare(b.name));else list.sort((a,b)=>b.name.localeCompare(a.name));
 $('listTitle').textContent=view==='favorites'?'پسندیده‌ها':view==='recent'?'اخیراً پخش‌شده':tab==='artists'?'هنرمندان':tab==='albums'?'آلبوم‌ها':tab==='folders'?'پوشه‌ها':'همه آهنگ‌ها';
 if(!list.length){host.innerHTML='<div class="empty">موردی برای نمایش وجود ندارد.<br>از انتخابگر اندروید فایل صوتی اضافه کن.</div>';return}
 list.forEach(t=>{const row=document.createElement('div');row.className='track';row.innerHTML=`<img class="cover" src="${t.cover||coverSVG}"><div class="tracktext"><b>${esc(t.name)}</b><small>${esc(t.artist)}　|　${esc(t.album)}</small></div><button aria-label="گزینه‌ها">⋮</button>`;
 row.querySelector('img').onerror=e=>e.target.src=coverSVG;row.querySelector('.tracktext').onclick=()=>playTrack(t._i);row.querySelector('img').onclick=()=>playTrack(t._i);row.querySelector('button').onclick=()=>trackMenu(t._i);host.append(row)});
}
function ensureAudioGraph(){if(audioCtx)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;try{audioCtx=new AC();const src=audioCtx.createMediaElementSource(audio);bass=audioCtx.createBiquadFilter();bass.type='lowshelf';bass.frequency.value=100;filters=[31,62,125,250,500,1000,2000,4000,8000,16000].map(f=>{let n=audioCtx.createBiquadFilter();n.type='peaking';n.frequency.value=f;n.Q.value=1;return n});treble=audioCtx.createBiquadFilter();treble.type='highshelf';treble.frequency.value=8000;pan=audioCtx.createStereoPanner();gain=audioCtx.createGain();[src,bass,...filters,treble,pan,gain,audioCtx.destination].reduce((a,b)=>{a.connect(b);return b});}catch(e){console.warn(e)}}
async function playTrack(i){const t=tracks[i];if(!t)return;current=i;
 if(t.url){audio.src=t.url;await audio.play().catch(()=>toast('فرمت فایل توسط WebView پشتیبانی نمی‌شود'));t.played=true;renderTracks();updatePlayer();page('playerPage')}}
function updatePlayer(){const t=tracks[current];if(!t)return;const playing=!audio.paused;$('currentTitle').textContent=t.name;$('currentArtist').textContent=t.artist;$('currentAlbum').textContent=t.album;$('recordArt').src=t.cover||coverSVG;$('miniArt').src=t.cover||coverSVG;$('miniTitle').textContent=t.name;$('miniArtist').textContent=t.artist;$('favoriteBtn').textContent=t.favorite?'★':'☆';$('playBtn').textContent=playing?'Ⅱ':'▶';$('miniPlay').textContent=playing?'Ⅱ':'▶';$('vinyl').classList.toggle('playing',playing);$('tonearm').classList.toggle('down',playing);page('playerPage')}
function toggle(){if(current<0){toast('ابتدا یک آهنگ انتخاب کن');return}if(audio.paused)audio.play().then(updatePlayer).catch(()=>{});else audio.pause();updatePlayer()}
function next(){if(!tracks.length)return;let i=shuffle?Math.floor(Math.random()*tracks.length):(current+1)%tracks.length;playTrack(i)}
function prev(){if(audio.currentTime>3){audio.currentTime=0;return}if(tracks.length)playTrack((current-1+tracks.length)%tracks.length)}
function fmt(n){n=Math.floor(n||0);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
audio.addEventListener('timeupdate',()=>{let p=audio.duration?audio.currentTime/audio.duration:0;$('seek').value=p*1000;$('elapsed').textContent=fmt(audio.currentTime);$('duration').textContent=fmt(audio.duration);$('miniBar').style.width=(p*100)+'%'});
$('seek').oninput=()=>{if(audio.duration)audio.currentTime=audio.duration*(+$('seek').value/1000)};
audio.onplay=updatePlayer;audio.onpause=updatePlayer;audio.onended=()=>{if(repeat===1){audio.currentTime=0;audio.play()}else if(repeat===2||current<tracks.length-1)next();else updatePlayer()};
function trackMenu(i){showModal(`<h3>${esc(tracks[i].name)}</h3><button data-act="play">▶ پخش آهنگ</button><button data-act="fav">♥ افزودن/حذف پسندیده</button><button data-act="add">＋ افزودن به پلی‌لیست</button>`,a=>{if(a==='play')playTrack(i);if(a==='fav'){tracks[i].favorite=!tracks[i].favorite;renderTracks();persist()}if(a==='add')addToPlaylist(i)})}
function renderPlaylists(){const host=$('playlistList');if(!host)return;host.innerHTML='';if(!playlists.length){host.innerHTML='<div class="empty">هنوز پلی‌لیستی نساخته‌ای.</div>';return}playlists.forEach((p,i)=>{const b=document.createElement('button');b.className='outline full';b.textContent='♫ '+p.name+'  ·  '+p.ids.length+' آهنگ';b.onclick=()=>openPlaylist(i);host.append(b)})}
function createPlaylist(){showModal('<h3>ساخت پلی‌لیست جدید</h3><input id="playlistName" maxlength="40" placeholder="مثلاً مداحی محرم، موسیقی بی‌کلام..."><button data-act="create">ساخت فهرست پخش</button>',a=>{if(a!=='create')return;const name=$('playlistName')?.value?.trim();if(!name)return;playlists.push({id:'pl-'+Date.now(),name,ids:[]});persist();renderPlaylists();toast('پلی‌لیست ساخته شد')})}
function openPlaylist(i){const p=playlists[i];showModal(`<h3>${esc(p.name)}</h3><p class="muted">${p.ids.length} آهنگ</p><button data-act="play">▶ پخش پلی‌لیست</button><button data-act="add">＋ افزودن آهنگ</button><button data-act="rename">تغییر نام</button><button data-act="delete">حذف پلی‌لیست</button>`,a=>{if(a==='play'){const idx=tracks.findIndex(t=>p.ids.includes(t.id));if(idx>=0)playTrack(idx);else toast('این پلی‌لیست هنوز آهنگ ندارد')}if(a==='add')showTrackPicker(i);if(a==='rename')renamePlaylist(i);if(a==='delete'){playlists.splice(i,1);persist();renderPlaylists()}})}
function showTrackPicker(pi){const p=playlists[pi];showModal('<h3>انتخاب آهنگ برای پلی‌لیست</h3>'+tracks.map((t,i)=>`<button data-track="${i}">＋ ${esc(t.name)}</button>`).join('')+'<button data-act="close">پایان</button>',()=>{});$('sheet').querySelectorAll('[data-track]').forEach(b=>b.onclick=()=>{let t=tracks[+b.dataset.track];if(!p.ids.includes(t.id))p.ids.push(t.id);persist();b.textContent='✓ '+t.name})}
function addToPlaylist(i){if(!playlists.length){toast('ابتدا یک پلی‌لیست بساز');return}showModal('<h3>افزودن به کدام پلی‌لیست؟</h3>'+playlists.map((p,n)=>`<button data-pl="${n}">${esc(p.name)}</button>`).join(''),()=>{});$('sheet').querySelectorAll('[data-pl]').forEach(b=>b.onclick=()=>{let p=playlists[+b.dataset.pl];if(!p.ids.includes(tracks[i].id))p.ids.push(tracks[i].id);persist();$('modal').classList.remove('open');toast('به پلی‌لیست اضافه شد')})}
function renamePlaylist(i){showModal('<h3>نام جدید</h3><input id="newName" value="'+esc(playlists[i].name)+'"><button data-act="save">ذخیره</button>',a=>{if(a==='save'){playlists[i].name=$('newName').value.trim()||playlists[i].name;persist();renderPlaylists()}})}
function buildBands(){const labels=['31','62','125','250','500','1K','2K','4K','8K','16K'];$('bands').innerHTML=labels.map((v,i)=>`<div class="band"><b id="bandVal${i}">0</b><input type="range" min="-12" max="12" value="0" data-band="${i}"><small>${v}</small></div>`).join('');$('bands').querySelectorAll('input').forEach(el=>el.oninput=()=>{ensureAudioGraph();if(filters[+el.dataset.band])filters[+el.dataset.band].gain.value=+el.value;$('bandVal'+el.dataset.band).textContent=el.value})}
const presets={Flat:[0,0,0,0,0,0,0,0,0,0],Bass:[8,7,5,3,1,0,0,0,0,0],Rock:[5,4,2,-1,-2,2,4,5,5,4],Pop:[2,3,4,2,-1,-1,2,3,3,2],Jazz:[4,3,2,1,-1,-1,2,3,4,3],Classical:[4,3,2,1,-1,-1,1,3,4,5],Vocal:[-3,-2,0,3,5,5,4,2,0,-1],Maddahi:[0,1,2,3,4,4,3,2,1,0],Quran:[0,1,2,3,4,4,3,2,1,0],Nasheed:[1,1,2,2,3,3,2,2,1,0]};
function setPreset(name){ensureAudioGraph();(presets[name]||presets.Flat).forEach((v,i)=>{const el=$('bands').querySelector(`[data-band="${i}"]`);el.value=v;$('bandVal'+i).textContent=v;if(filters[i])filters[i].gain.value=v})}
$('grantAccess').onclick=openAudioPicker;$('chooseFilesFirst').onclick=showLibrary;
$('addAudio').onclick=()=>$('audioFiles').click();$('topAdd').onclick=()=>$('audioFiles').click();$('audioFiles').onchange=e=>{importFiles(e.target.files);e.target.value=''};
if($('folderAudio')){$('folderAudio').onclick=()=>$('folderFiles').click();$('folderFiles').onchange=e=>{importFiles(e.target.files);e.target.value=''}}
$('scanBtn').onclick=()=>scanMedia();$('search').oninput=renderTracks;
$('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#tabs button').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');tab=b.dataset.tab;view='all';renderTracks()});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;if(view==='playlists'){page('playlistsPage');renderPlaylists()}else renderTracks()});
$('playAll').onclick=()=>tracks.length?playTrack(0):toast('کتابخانه خالی است');$('sortBtn').onclick=()=>{sortAsc=!sortAsc;renderTracks()};
$('filterBtn').onclick=()=>showModal('<h3>فیلتر کتابخانه</h3><button data-act="all">همه آهنگ‌ها</button><button data-act="favorites">پسندیده‌ها</button><button data-act="recent">اخیراً پخش‌شده</button>',a=>{view=a;renderTracks()});
$('newPlaylist').onclick=createPlaylist;$('playlistCreate').onclick=createPlaylist;$('playlistBack').onclick=()=>page('libraryPage');
$('playerBack').onclick=()=>page('libraryPage');$('miniOpen').onclick=()=>page('playerPage');$('miniPlay').onclick=toggle;$('miniNext').onclick=next;
$('playBtn').onclick=toggle;$('prevBtn').onclick=prev;$('nextBtn').onclick=next;$('shuffleBtn').onclick=()=>{shuffle=!shuffle;$('shuffleBtn').classList.toggle('on',shuffle);toast(shuffle?'تصادفی روشن':'تصادفی خاموش')};
$('repeatBtn').onclick=()=>{repeat=(repeat+1)%3;$('repeatBtn').classList.toggle('on',repeat>0);toast(['تکرار خاموش','تکرار آهنگ','تکرار صف'][repeat])};
$('favoriteBtn').onclick=()=>{if(current<0)return;tracks[current].favorite=!tracks[current].favorite;$('favoriteBtn').textContent=tracks[current].favorite?'★':'☆';persist();renderTracks()};
$('eqOpen').onclick=()=>page('eqPage');$('eqBack').onclick=()=>page('playerPage');$('preset').onchange=e=>setPreset(e.target.value);$('saveEq').onclick=()=>{localStorage.setItem('nm-eq',JSON.stringify([...$('bands').querySelectorAll('input')].map(x=>+x.value)));toast('تنظیمات ذخیره شد')};
$('bass').oninput=e=>{ensureAudioGraph();if(bass)bass.gain.value=+e.target.value};$('treble').oninput=e=>{ensureAudioGraph();if(treble)treble.gain.value=+e.target.value};$('balance').oninput=e=>{ensureAudioGraph();if(pan)pan.pan.value=+e.target.value};$('volume').oninput=e=>audio.volume=+e.target.value/100;audio.volume=.85;
$('lyricsOpen').onclick=()=>toast('برای متن همگام، باید فایل LRC یا متن وارد شود');
$('sleepOpen').onclick=()=>showModal('<h3>تایمر خواب</h3><button data-act="15">۱۵ دقیقه</button><button data-act="30">۳۰ دقیقه</button><button data-act="45">۴۵ دقیقه</button><button data-act="60">۶۰ دقیقه</button><button data-act="off">لغو</button>',a=>{clearTimeout(timer);if(a==='off')return toast('تایمر لغو شد');timer=setTimeout(()=>audio.pause(),+a*60000);toast('تایمر فعال شد')});
$('playerMore').onclick=()=>showModal('<h3>گزینه‌های پخش</h3><button data-act="fav">علاقه‌مندی</button><button data-act="queue">صف پخش ('+tracks.length+')</button>',a=>{if(a==='fav')$('favoriteBtn').click();if(a==='queue')toast('صف پخش از کتابخانه فعلی تشکیل می‌شود')});
$('settingsBtn').onclick=()=>showModal('<h3>تنظیمات Night Melody</h3><button data-act="scan">افزودن آهنگ از دستگاه</button><button data-act="eq">اکولایزر</button><button data-act="permission">درباره دسترسی فایل‌ها</button>',a=>{if(a==='scan')scanMedia();if(a==='eq')page('eqPage');if(a==='permission')toast('فقط فایل‌هایی که در انتخابگر اندروید برمی‌گزینی در دسترس برنامه قرار می‌گیرند.')});
buildBands();try{const vals=JSON.parse(localStorage.getItem('nm-eq')||'null');if(vals)vals.forEach((v,i)=>{const el=$('bands').querySelector(`[data-band="${i}"]`);el.value=v;$('bandVal'+i).textContent=v})}catch(e){}
$('permissionHint').textContent='با انتخاب فایل‌ها از پنجره امن اندروید، فقط همان فایل‌ها به کتابخانه اضافه می‌شوند؛ نیازی به مجوز گسترده یا نسخه Pro نیست.';
})();