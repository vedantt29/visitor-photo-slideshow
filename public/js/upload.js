const form=document.getElementById('uploadForm');
const fileInput=document.getElementById('photoFiles');
const dropzone=document.getElementById('dropzone');
const previewGrid=document.getElementById('previewGrid');
const statusEl=document.getElementById('uploadStatus');
const MAX_SIZE=5*1024*1024, MAX_FILES=8;
let visitorId=localStorage.getItem('momentsVisitorId');
function showStatus(text,type=''){statusEl.textContent=text;statusEl.className='status '+type;}
dropzone.addEventListener('click',()=>fileInput.click());
fileInput.addEventListener('change',()=>renderPreviews(fileInput.files));
function renderPreviews(files){previewGrid.innerHTML='';const list=Array.from(files||[]);if(list.length>MAX_FILES){showStatus(`Please choose up to ${MAX_FILES} photos.`, 'error');fileInput.value='';return;}
for(const f of list){if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>MAX_SIZE){showStatus(`${f.name}: unsupported type or over 5 MB.`, 'error');continue;}const img=document.createElement('img');img.alt='Selected photo preview';img.src=URL.createObjectURL(f);previewGrid.appendChild(img);}}
form.addEventListener('submit',async e=>{e.preventDefault();const files=Array.from(fileInput.files);if(!files.length){showStatus('Select at least one photo to upload.','error');return;}if(!document.getElementById('consent').checked){showStatus('Please confirm public display consent.','error');return;}const btn=form.querySelector('button');btn.disabled=true;btn.querySelector('span').textContent='…';showStatus('Uploading your photos…');const data=new FormData();data.append('name',document.getElementById('visitorName').value);data.append('consent','true');files.forEach(f=>data.append('photos',f));try{const r=await fetch('/api/photos/upload',{method:'POST',headers:visitorId?{'x-visitor-id':visitorId}:{},body:data});const result=await r.json();if(!r.ok)throw new Error(result.error||'Upload failed');visitorId=result.visitorId;localStorage.setItem('momentsVisitorId',visitorId);showStatus(result.message+' Thanks for sharing!','success');fileInput.value='';previewGrid.innerHTML='';form.reset();}catch(err){showStatus(err.message,'error');}finally{btn.disabled=false;btn.querySelector('span').textContent='↗';}});
