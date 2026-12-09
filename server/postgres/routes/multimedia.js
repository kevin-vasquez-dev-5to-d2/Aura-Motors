import express from 'express';
import {spawn} from 'node:child_process';
import {pool,one} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as route,fail,id} from '../services/util.js';

const types=['Encendido','Ralentí','Aceleración','Escape','Audio descriptivo','Presentación audiovisual','Video relacionado'];
const videoTypes=types.slice(-2);
const published="v.publicado AND v.estado_inventario IN ('DISPONIBLE','RESERVADO')";
const columns='r.id,r.titulo,r.tipo,r.procedencia,r.ilustrativo,r.mime,r.activo,r.vehiculo_id,r.modelo_id';
function label(value,max){
  if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw fail(400,'Complete título y procedencia dentro del límite indicado');
  return value.trim();
}
function metadata(body) {
  if(!types.includes(body.tipo)||typeof body.ilustrativo!=='boolean') throw fail(400,'Tipo de recurso o clasificación inválidos');
  return [label(body.titulo,120),body.tipo,label(body.procedencia,250),body.ilustrativo];
}

function transcode(raw,video) {
  if(typeof raw!=='string'||raw.length>8000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw fail(400,'Archivo inválido o superior a 6 MB');
  const input=Buffer.from(raw,'base64');
  let format;
  if(input.toString('ascii',0,4)==='RIFF'&&input.toString('ascii',8,12)==='WAVE')format='wav';
  if(input.toString('ascii',0,3)==='ID3'||(input[0]===255&&(input[1]&224)===224))format='mp3';
  if(input.toString('ascii',4,8)==='ftyp')format='mov';
  if(input.subarray(0,4).toString('hex')==='1a45dfa3')format='matroska';
  if(!format || (video && !['mov','matroska'].includes(format)))throw fail(400,'Utilice WAV, MP3, MP4 o WebM según el tipo de recurso');
  const codecs=video?['-map','0:v:0','-map','0:a:0?','-vf','scale=w=min(960\\,iw):h=-2','-c:v','libx264','-threads','1','-preset','veryfast','-crf','27','-c:a','aac','-b:a','96k','-movflags','frag_keyframe+empty_moov','-f','mp4']:['-map','0:a:0','-vn','-c:a','libmp3lame','-b:a','96k','-ar','44100','-ac','2','-f','mp3'];
  return new Promise((resolve,reject)=>{
    const child=spawn('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','pipe','-f',format,'-i','pipe:0','-map_metadata','-1',...codecs,'pipe:1'],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    const output=[];let bytes=0;
    const timer=setTimeout(()=>child.kill(),45000);
    child.on('error',()=>{clearTimeout(timer);reject(fail(503,'FFmpeg no está disponible para validar el archivo'));});
    child.stdin.on('error',()=>{});
    child.stdout.on('data',chunk=>{bytes+=chunk.length;if(bytes>6000000){child.kill();return;}output.push(chunk);});
    child.on('close',code=>{
      clearTimeout(timer);
      if(code!==0||bytes<12||bytes>6000000)reject(fail(400,'El archivo no pudo procesarse. Verifique el formato, duración y tamaño.'));
      else resolve(Buffer.concat(output));
    });
    child.stdin.end(input);
  });
}

export function multimediaRoutes(){
  const r=express.Router();
  r.get('/unidad/:id',route(async(req,res)=>{
    const rows=await pool.query(`SELECT ${columns} FROM recursos_vehiculo r JOIN vehiculos v ON v.id_vehiculo=$1 WHERE ${published} AND r.activo AND (r.vehiculo_id=v.id_vehiculo OR r.modelo_id=v.modelo_id) ORDER BY r.tipo,r.titulo`,[id(req.params.id)]);
    res.json(rows.rows);
  }));
  r.get('/archivo/:id',route(async(req,res)=>{
    const admin=req.user?.permissions.includes('multimedia:gestionar')||false;
    const file=await one(pool,`SELECT r.mime,r.contenido FROM recursos_vehiculo r WHERE r.id=$1 AND ($2 OR (r.activo AND EXISTS (SELECT 1 FROM vehiculos v WHERE ${published} AND (v.id_vehiculo=r.vehiculo_id OR v.modelo_id=r.modelo_id))))`,[id(req.params.id),admin]);
    if(!file)throw fail(404,'Recurso no disponible');
    const bytes=file.contenido,length=bytes.length;
    res.type(file.mime).set('Accept-Ranges','bytes');
    if(!req.headers.range) return res.send(bytes);
    const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const start=match && (match[1]? Number(match[1]):Math.max(0,length-Number(match[2])));
    const end=match && match[1] && match[2] ? Math.min(length-1,Number(match[2])) : length-1;
    if(!match || (!match[1]&&!match[2]) || start>=length || end<start)return res.status(416).set('Content-Range','bytes */'+length).end();
    res.status(206).set('Content-Range',`bytes ${start}-${end}/${length}`).send(bytes.subarray(start,end+1));
  }));
  r.use(authenticated,perm('multimedia:gestionar'));
  r.get('/opciones',route(async(req,res)=>{
    const vehicles=await pool.query('SELECT id_vehiculo id,titulo nombre FROM vehiculos ORDER BY titulo');
    const models=await pool.query("SELECT m.id_modelo id,b.nombre||' '||m.nombre nombre FROM modelos m JOIN marcas b ON b.id_marca=m.marca_id ORDER BY 2");
    res.json({vehicles:vehicles.rows,models:models.rows,types});
  }));
  r.get('/',route(async(req,res)=>{
    const page=Number(req.query.page||1);if(!Number.isInteger(page)||page<1||page>100000)throw fail(400,'Página inválida');
    const rows=await pool.query(`SELECT ${columns},coalesce(v.titulo,b.nombre||' '||m.nombre) AS asignado FROM recursos_vehiculo r LEFT JOIN vehiculos v ON v.id_vehiculo=r.vehiculo_id LEFT JOIN modelos m ON m.id_modelo=r.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id WHERE r.titulo ILIKE '%'||$1||'%' ORDER BY r.titulo,r.id LIMIT 26 OFFSET $2`,[String(req.query.q||'').slice(0,100),(page-1)*25]);
    res.json({items:rows.rows.slice(0,25),next:rows.rows.length>25});
  }));
  r.post('/',route(async(req,res)=>{
    const b=req.body, values=metadata(b);
    if(Boolean(b.vehiculo_id)===Boolean(b.modelo_id) || b.modelo_id && (!Number.isSafeInteger(b.modelo_id)||b.modelo_id<1))throw fail(400,'Seleccione una unidad o modelo');
    const video=videoTypes.includes(b.tipo);
    const data=await transcode(b.archivo,video);
    const row=await one(pool,`INSERT INTO recursos_vehiculo(titulo,tipo,procedencia,ilustrativo,vehiculo_id,modelo_id,mime,contenido,autor) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,[...values,b.vehiculo_id?id(b.vehiculo_id):null,b.modelo_id||null,video?'video/mp4':'audio/mpeg',data,req.user.id]);
    res.status(201).json(row);
  }));
  r.patch('/:id',route(async(req,res)=>{
    const values=metadata(req.body);
    if(typeof req.body.activo!=='boolean')throw fail(400,'Estado de publicación inválido');
    const row=await one(pool,`UPDATE recursos_vehiculo SET titulo=$2,tipo=$3,procedencia=$4,ilustrativo=$5,activo=$6 WHERE id=$1 AND mime=$7 RETURNING id`,[id(req.params.id),...values,req.body.activo,videoTypes.includes(req.body.tipo)?'video/mp4':'audio/mpeg']);
    if(!row)throw fail(400,'Recurso no encontrado o tipo incompatible con el archivo');
    res.json(row);
  }));
  return r;
}
