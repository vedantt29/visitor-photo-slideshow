require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const multer = require('multer');
const QRCode = require('qrcode');
const Database = require('better-sqlite3');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT || 3000);
const MAX_SIZE = Number(process.env.MAX_FILE_SIZE_MB || 5) * 1024 * 1024;
const MAX_FILES = Number(process.env.MAX_FILES_PER_UPLOAD || 8);
const EXPIRY_DAYS = Number(process.env.PHOTO_EXPIRY_DAYS || 30);
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './storage/uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(path.resolve('./database'), { recursive: true });

const db = new Database(path.resolve('./database/slideshow.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(path.resolve('./database/schema.sql'), 'utf8'));
const initialDuration = String(Math.max(3, Number(process.env.SLIDE_DURATION_SECONDS || 9)));
db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)').run('slideDuration', initialDuration);

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.json());
app.use(express.static(path.resolve('./public')));

const storage = multer.memoryStorage();
const upload = multer({ storage, limits: { fileSize: MAX_SIZE, files: MAX_FILES, fields: 4 } });
const imageKinds = {
  'image/jpeg': { ext: '.jpg', check: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: '.png', check: b => b.length > 8 && b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) },
  'image/webp': { ext: '.webp', check: b => b.length > 12 && b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP' }
};
function normalizeName(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase(); }
function visitorId(req) { return req.headers['x-visitor-id'] || null; }
function slideshowPhotos() {
  return db.prepare(`SELECT p.id,p.filename,p.original_name,p.uploaded_at,v.name AS visitor_name
    FROM photos p JOIN visitors v ON v.id=p.visitor_id
    WHERE p.status='approved' AND p.consent_public=1 AND (p.expires_at IS NULL OR p.expires_at > datetime('now'))
    ORDER BY p.uploaded_at ASC`).all().map(p => ({ ...p, url: `/media/${p.filename}` }));
}
function getDuration() { return Number(db.prepare('SELECT value FROM settings WHERE key=?').get('slideDuration')?.value || 9); }
function getLanAddresses() {
  const list=[];
  for (const vals of Object.values(os.networkInterfaces())) for (const info of vals || []) if (info.family === 'IPv4' && !info.internal) list.push(info.address);
  return list;
}
function uploadPageUrl() { const ips=getLanAddresses(); return `http://${ips[0] || 'localhost'}:${PORT}/`; }

app.get('/api/health', (req,res) => res.json({ ok:true, app:'Visitor Photo Slideshow V2' }));
app.get('/api/config', (req,res) => res.json({ duration:getDuration(), maxSizeMB:Number(process.env.MAX_FILE_SIZE_MB || 5), maxFiles:MAX_FILES, uploadUrl:uploadPageUrl() }));
app.get('/api/qr', async (req,res) => { try { const url=uploadPageUrl(); res.json({url, qr:await QRCode.toDataURL(url, { margin:1, width:420, color:{dark:'#111827', light:'#FFFFFF'} }) }); } catch(e) { res.status(500).json({error:'QR could not be generated'}); } });
app.get('/api/photos/slideshow', (req,res) => res.json({ photos:slideshowPhotos(), duration:getDuration() }));
app.get('/media/:filename', (req,res) => {
  const filename=path.basename(req.params.filename);
  const row=db.prepare('SELECT status,consent_public,expires_at FROM photos WHERE filename=?').get(filename);
  if (!row || row.status !== 'approved' || !row.consent_public || (row.expires_at && row.expires_at < new Date().toISOString().slice(0,19).replace('T',' '))) return res.sendStatus(404);
  res.sendFile(path.join(UPLOAD_DIR,filename));
});
app.post('/api/photos/upload', upload.array('photos', MAX_FILES), (req,res) => {
  const files=req.files || [];
  const name=String(req.body.name || '').trim().replace(/\s+/g,' ');
  const consent=req.body.consent === 'true' || req.body.consent === 'on';
  if (!name || name.length > 80) return res.status(400).json({error:'Please enter a name (maximum 80 characters).'});
  if (!consent) return res.status(400).json({error:'Please confirm public slideshow consent before uploading.'});
  if (!files.length) return res.status(400).json({error:'Select at least one photo.'});
  const accepted=[];
  for (const file of files) {
    const kind=imageKinds[file.mimetype];
    const ext=path.extname(file.originalname).toLowerCase();
    if (!kind || !kind.check(file.buffer) || ![kind.ext,'.jpeg'].includes(ext)) return res.status(400).json({error:`${file.originalname}: only verified JPG, PNG, or WEBP photos are accepted.`});
    accepted.push({file,kind});
  }
  const existingId=visitorId(req);
  let visitor=db.prepare('SELECT id,name FROM visitors WHERE id=?').get(existingId);
  if (!visitor) {
    const id=crypto.randomUUID();
    db.prepare('INSERT INTO visitors(id,name,normalized_name) VALUES(?,?,?)').run(id,name,normalizeName(name));
    visitor={id,name};
  }
  const saved=[];
  const inserted=[];
  try {
    const tx=db.transaction(() => {
      for (const item of accepted) {
        const filename=`${crypto.randomUUID()}${item.kind.ext}`;
        const full=path.join(UPLOAD_DIR,filename);
        fs.writeFileSync(full,item.file.buffer,{flag:'wx'});
        saved.push(full);
        const photoId=crypto.randomUUID();
        const expiresAt=EXPIRY_DAYS > 0 ? new Date(Date.now()+EXPIRY_DAYS*86400000).toISOString().slice(0,19).replace('T',' ') : null;
        db.prepare(`INSERT INTO photos(id,visitor_id,filename,original_name,mime_type,size_bytes,consent_public,status,expires_at)
          VALUES(?,?,?,?,?,?,1,'approved',?)`).run(photoId,visitor.id,filename,item.file.originalname,item.file.mimetype,item.file.size,expiresAt);
        inserted.push({id:photoId,filename,original_name:item.file.originalname,visitor_name:visitor.name,url:`/media/${filename}`});
      }
    });
    tx();
  } catch (err) {
    for (const f of saved) try { fs.unlinkSync(f); } catch {}
    return res.status(500).json({error:'Upload could not be saved. Please try again.'});
  }
  inserted.forEach(photo => io.emit('photo:added',photo));
  res.json({ok:true,visitorId:visitor.id,count:inserted.length,message:`${inserted.length} photo${inserted.length===1?'':'s'} uploaded successfully!`});
});
app.get('/api/admin/photos', (req,res) => res.json(db.prepare(`SELECT p.id,p.filename,p.original_name,p.status,p.uploaded_at,v.name AS visitor_name
  FROM photos p JOIN visitors v ON v.id=p.visitor_id ORDER BY p.uploaded_at DESC`).all().map(p=>({...p,url:`/media/${p.filename}`}))));
app.patch('/api/admin/photos/:id', (req,res) => {
  const status=req.body.status;
  if (!['approved','hidden','deleted'].includes(status)) return res.status(400).json({error:'Invalid status'});
  const photo=db.prepare('SELECT id,filename FROM photos WHERE id=?').get(req.params.id);
  if (!photo) return res.sendStatus(404);
  db.prepare('UPDATE photos SET status=? WHERE id=?').run(status,photo.id);
  if (status==='deleted') { try { fs.unlinkSync(path.join(UPLOAD_DIR,photo.filename)); } catch {} }
  io.emit(status==='approved' ? 'slideshow:refresh' : 'photo:hidden',{id:photo.id});
  res.json({ok:true});
});
app.put('/api/admin/settings', (req,res) => {
  const duration=Math.min(30,Math.max(3,Number(req.body.duration || 9)));
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('slideDuration',String(duration));
  io.emit('settings:changed',{duration}); res.json({ok:true,duration});
});
app.get('/api/admin/settings', (req,res) => res.json({duration:getDuration()}));

io.on('connection', socket => socket.emit('settings:changed',{duration:getDuration()}));
server.listen(PORT,'0.0.0.0',() => {
  const ips=getLanAddresses();
  console.log(`Visitor Photo Slideshow V2 running at http://localhost:${PORT}`);
  if (ips.length) console.log(`Phone upload (same Wi-Fi): ${uploadPageUrl()}`);
  console.log(`TV slideshow: http://localhost:${PORT}/tv.html`);
});
