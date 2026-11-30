const stage=document.getElementById('photoStage'),counter=document.getElementById('slideCounter'),qr=document.getElementById('qrImage'),qrUrl=document.getElementById('uploadUrl'),qrError=document.getElementById('qrError'),clock=document.getElementById('clock');let photos=[],index=0,duration=9,timer=null;
function tickClock(){clock.textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});}tickClock();setInterval(tickClock,30000);
async function loadQr(){try{const data=await fetch('/api/qr').then(r=>r.json());qr.src=data.qr;qrUrl.textContent=data.url;}catch{qrError.hidden=false;}}
function render(){stage.innerHTML='';if(!photos.length){stage.innerHTML='<div class="tv-empty"><div class="empty-symbol">✦</div><h1>Waiting for the first photo</h1><p>Scan the QR code and share a moment with us.</p></div>';counter.textContent='WAITING FOR PHOTOS';return;}
photos.forEach((photo,i)=>{const img=document.createElement('img');img.className='slide-image'+(i===index?' active':'');img.src=photo.url;img.alt=`Photo shared by ${photo.visitor_name||'visitor'}`;stage.appendChild(img);});counter.textContent=`PHOTO ${String(index+1).padStart(2,'0')} / ${String(photos.length).padStart(2,'0')}`;}
function advance(){if(photos.length<2)return;index=(index+1)%photos.length;render();schedule();}
function schedule(){clearTimeout(timer);if(photos.length>1)timer=setTimeout(advance,duration*1000);}
async function refresh(){try{const d=await fetch('/api/photos/slideshow').then(r=>r.json());photos=d.photos||[];duration=d.duration||9;if(index>=photos.length)index=0;render();schedule();}catch{}}
const socket=io();socket.on('photo:added',p=>{if(!photos.some(x=>x.id===p.id)){photos.push(p);if(photos.length===1)index=0;render();schedule();}});socket.on('photo:hidden',refresh);socket.on('slideshow:refresh',refresh);socket.on('settings:changed',s=>{if(s.duration)duration=s.duration;schedule();});
loadQr();refresh();
