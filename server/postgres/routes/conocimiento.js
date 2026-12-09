import express from 'express';
import {pool,one,tx} from '../db.js';
import {perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text} from '../services/util.js';
import {audit} from '../repositories/operations.js';

const r=express.Router(),admin=req=>req.user.permissions.includes('conocimiento:publicar');
const latest=`JOIN LATERAL (SELECT v.version,v.cuerpo,v.etiquetas,v.fuente,v.documento_nombre FROM versiones_conocimiento v
 WHERE v.articulo_id=k.id ORDER BY v.version DESC LIMIT 1) v ON true`;
r.use(perm('conocimiento:leer'));
r.get('/',a(async(req,res)=>{
 const category=req.query.categoria?Number(req.query.categoria):null;
 if(category!==null&&(!Number.isInteger(category)||category<1||category>32767))throw fail(400,'Categoría inválida.');
 const offset=Math.max(0,Math.min(100000,parseInt(req.query.offset)||0));
 const filters=[admin(req),req.user.id,text(req.query.q,100),category,req.query.favoritos==='true',offset];
 const [articles,categories]=await Promise.all([
  pool.query(`SELECT k.*,c.nombre categoria,v.version,v.etiquetas,f.articulo_id IS NOT NULL favorito
   FROM articulos_conocimiento k JOIN categorias_conocimiento c ON c.id=k.categoria_id ${latest}
   LEFT JOIN favoritos_conocimiento f ON f.articulo_id=k.id AND f.usuario_id=$2
   WHERE ($1 OR k.estado='Publicado') AND ($4::smallint IS NULL OR k.categoria_id=$4)
   AND (NOT $5 OR f.articulo_id IS NOT NULL)
   AND concat_ws(' ',k.titulo,array_to_string(v.etiquetas,' '),v.cuerpo) ILIKE '%'||$3||'%'
   ORDER BY k.actualizada_en DESC,k.id LIMIT 51 OFFSET $6`,filters),
  pool.query('SELECT id,nombre FROM categorias_conocimiento ORDER BY nombre')
 ]);
 res.json({items:articles.rows.slice(0,50),next:articles.rows.length>50,categorias:categories.rows});
}));
r.get('/:id',a(async(req,res)=>{
 const key=id(req.params.id);
 const article=await one(pool,`SELECT k.*,v.*,f.articulo_id IS NOT NULL favorito FROM articulos_conocimiento k ${latest}
 LEFT JOIN favoritos_conocimiento f ON f.articulo_id=k.id AND f.usuario_id=$3 WHERE k.id=$1 AND ($2 OR k.estado='Publicado')`,[key,admin(req),req.user.id]);
 if(!article)throw fail(404,'Artículo no disponible.');
 const versions=admin(req)?(await pool.query(`SELECT v.version,v.titulo,v.fecha,u.nombre_completo autor,v.documento_nombre
 FROM versiones_conocimiento v JOIN usuarios u ON u.id_usuario=v.autor_id WHERE v.articulo_id=$1 ORDER BY v.version DESC`,[key])).rows:[];
 res.json({...article,versiones:versions});
}));
r.get('/:id/version/:version',perm('conocimiento:publicar'),a(async(req,res)=>{
 const row=await one(pool,'SELECT version,categoria_id,titulo,cuerpo,etiquetas,fuente,documento_nombre FROM versiones_conocimiento WHERE articulo_id=$1 AND version=$2',
  [id(req.params.id),versionNumber(req.params.version)]);
 if(!row)throw fail(404,'Versión no disponible.');
 res.json(row);
}));
function versionNumber(value){
 const n=Number(value);if(!Number.isInteger(n)||n<1||n>2147483647)throw fail(400,'Versión inválida.');return n;
}
r.get('/:id/documento/:version',a(async(req,res)=>{
 const key=id(req.params.id),version=versionNumber(req.params.version);
 const file=await one(pool,`SELECT d.documento,d.documento_nombre FROM versiones_conocimiento d JOIN articulos_conocimiento k ON k.id=d.articulo_id ${latest}
 WHERE k.id=$1 AND d.version=$2 AND ($3 OR (k.estado='Publicado' AND v.version=d.version))`,[key,version,admin(req)]);
 if(!file?.documento)throw fail(404,'Documento no disponible.');
 res.attachment(file.documento_nombre||'documento.pdf').type('pdf').send(file.documento);
}));
r.put('/:id/favorito',a(async(req,res)=>{
 const key=id(req.params.id);
 if(typeof req.body.favorito!=='boolean')throw fail(400,'Favorito inválido.');
 if(!await one(pool,"SELECT 1 FROM articulos_conocimiento WHERE id=$1 AND ($2 OR estado='Publicado')",[key,admin(req)]))throw fail(404,'Artículo no disponible.');
 await pool.query(req.body.favorito?'INSERT INTO favoritos_conocimiento VALUES($1,$2) ON CONFLICT DO NOTHING':
  'DELETE FROM favoritos_conocimiento WHERE articulo_id=$1 AND usuario_id=$2',[key,req.user.id]);
 res.sendStatus(204);
}));
async function save(req,res){
 const b=req.body,title=text(b.titulo,150),body=text(b.cuerpo,20000),category=Number(b.categoria_id),source=text(b.fuente,500)||null;
 const tags=Array.isArray(b.etiquetas)?b.etiquetas:[];
 if(!title||!body||!Number.isInteger(category)||category<1||category>32767||tags.length>12||tags.some(tag=>typeof tag!=='string'||!tag.trim()||tag.trim().length>35))
  throw fail(400,'Completa título, categoría y contenido. Usa hasta 12 etiquetas de 35 caracteres.');
 if(b.documento&&b.quitar_documento)throw fail(400,'Selecciona un solo cambio de documento.');
 let document=null,name=null;
 if(b.documento){
  if(typeof b.documento!=='string'||b.documento.length>5333336||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.documento))throw fail(400,'Adjunta un PDF de hasta 4 MB.');
  document=Buffer.from(b.documento,'base64');
  if(document.length>4000000||document.toString('ascii',0,5)!=='%PDF-')throw fail(400,'Adjunta un PDF válido.');
  name=(text(b.documento_nombre,110).replace(/[\\/\x00-\x1f]/g,'').replace(/\.pdf$/i,'')||'documento')+'.pdf';
 }
 const key=await tx(async db=>{
  if(!await one(db,'SELECT 1 FROM categorias_conocimiento WHERE id=$1',[category]))throw fail(400,'Categoría inválida.');
  let entry,version=1;
  if(req.params.id){
   entry=await one(db,'SELECT id,estado FROM articulos_conocimiento WHERE id=$1 FOR UPDATE',[id(req.params.id)]);
   if(!entry)throw fail(404,'Artículo no disponible.');
   const current=await one(db,'SELECT version,documento,documento_nombre FROM versiones_conocimiento WHERE articulo_id=$1 ORDER BY version DESC LIMIT 1',[entry.id]);
   if(versionNumber(b.version)!==current.version)throw fail(409,'El artículo cambió. Abre la última versión.');
   version=current.version+1;
   if(!document&&!b.quitar_documento){document=current.documento;name=current.documento_nombre;}
   await db.query("UPDATE articulos_conocimiento SET titulo=$2,categoria_id=$3,estado='Borrador',actualizada_en=now() WHERE id=$1",[entry.id,title,category]);
  }else entry=await one(db,'INSERT INTO articulos_conocimiento(titulo,categoria_id) VALUES($1,$2) RETURNING id',[title,category]);
  await db.query(`INSERT INTO versiones_conocimiento(articulo_id,version,titulo,categoria_id,cuerpo,etiquetas,fuente,documento,documento_nombre,autor_id)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[entry.id,version,title,category,body,[...new Set(tags.map(tag=>tag.trim()))],source,document,name,req.user.id]);
  await audit(db,req.user.id,'articulos_conocimiento',entry.id,'Versión '+version,version===1?'INSERT':'UPDATE');
  return entry.id;
 });
 res.status(req.params.id?200:201).json({id:key});
}
r.post('/',perm('conocimiento:publicar'),a(save));
r.put('/:id',perm('conocimiento:publicar'),a(save));
r.patch('/:id',perm('conocimiento:publicar'),a(async(req,res)=>{
 const state=req.body.estado;
 if(!['Publicado','Desactivado'].includes(state))throw fail(400,'Estado inválido.');
 await tx(async db=>{
  const key=id(req.params.id);
  const row=await one(db,'UPDATE articulos_conocimiento SET estado=$2,actualizada_en=now() WHERE id=$1 RETURNING id',[key,state]);
  if(!row)throw fail(404,'Artículo no disponible.');
  await audit(db,req.user.id,'articulos_conocimiento',key,state,'UPDATE');
 });
 res.sendStatus(204);
}));
export default r;
