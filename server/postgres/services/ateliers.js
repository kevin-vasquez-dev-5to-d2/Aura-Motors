import { pool, one, tx } from '../db.js';
import { audit } from '../repositories/operations.js';
import { fail, validEmail } from './util.js';

const columns=`s.id_sede id,s.codigo_sede code,s.nombre_comercial name,s.etiqueta_ui label,s.direccion address,
  s.telefono phone,s.whatsapp_directo whatsapp,s.correo email,s.horario_atencion hours,
  s.provincia_id "provinceId",p.nombre province,s.activa active,s.es_sede_principal principal,
  s.municipio municipality,s.sector,s.latitud latitude,s.longitud longitude,s.google_place_id "placeId",s.foto_url photo`;
const source=`FROM sedes_ateliers s JOIN provincias p ON p.id_provincia=s.provincia_id`;

function links(atelier,embedKey){
  const address=[atelier.address,atelier.province,'República Dominicana'].filter(Boolean).join(', ');
  const coordinates=atelier.latitude!=null&&atelier.longitude!=null?atelier.latitude+','+atelier.longitude:null;
  const query=coordinates??address;
  const search=new URL('https://www.google.com/maps/search/');
  const directions=new URL('https://www.google.com/maps/dir/');
  search.searchParams.set('api','1');
  search.searchParams.set('query',query);
  directions.searchParams.set('api','1');
  directions.searchParams.set('destination',query);
  if(atelier.placeId){
    search.searchParams.set('query_place_id',atelier.placeId);
    directions.searchParams.set('destination_place_id',atelier.placeId);
  }
  let embed=null;
  if(embedKey&&(coordinates||atelier.placeId)){
    embed=new URL('https://www.google.com/maps/embed/v1/place');
    embed.searchParams.set('key',embedKey);
    embed.searchParams.set('q',atelier.placeId?'place_id:'+atelier.placeId:query);
    if(coordinates)embed.searchParams.set('center',coordinates);
  }
  return {...atelier,mapUrl:String(search),directionsUrl:String(directions),embedUrl:embed?String(embed):null};
}

export async function ateliers({all=false}={}){
  const {rows}=await pool.query(`SELECT ${columns} ${source} ${all?'':'WHERE s.activa'}
    ORDER BY s.es_sede_principal DESC,s.nombre_comercial`);
  return rows.map(item=>links(item,process.env.GOOGLE_MAPS_EMBED_KEY?.trim()));
}

function field(data,key,max,{required=false}={}){
  const input=data[key]??'';
  if(typeof input!=='string'||input.trim().length>max||(required&&!input.trim()))throw fail(400,'Revisa el campo '+key+'.');
  return input.trim()||null;
}

function coordinate(input,limit){
  if(input===undefined||input===null||input==='')return null;
  if((typeof input!=='string'&&typeof input!=='number')||!/^-?\d{1,3}(\.\d{1,6})?$/.test(String(input))||Math.abs(Number(input))>limit)
   throw fail(400,'Introduce coordenadas válidas con hasta seis decimales.');
  return Number(input);
}

export async function saveAtelier(actor,key,data){
  const geographic=[coordinate(data.latitude,90),coordinate(data.longitude,180)];
  if((geographic[0]===null)!==(geographic[1]===null))throw fail(400,'Completa ambas coordenadas o deja ambas vacías.');
  const code=field(data,'code',30,{required:true});
  const display=field(data,'name',120,{required:true});
  const mail=field(data,'email',120,{required:true});
  const place=field(data,'placeId',255);
  const photo=field(data,'photo',255);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)||!validEmail(mail)||(place&&!/^[a-zA-Z0-9_-]+$/.test(place))||
     (photo&&!/^\/(?:src\/assets\/images|assets\/images|uploads\/vehicles)\/[a-zA-Z0-9_.-]+\.(?:webp|jpg|jpeg|png)$/i.test(photo)))throw fail(400,'Revisa el código, correo, identificador de Google o ruta de foto.');
  const province=Number(data.provinceId);
  if(!Number.isInteger(province)||province<1||typeof data.active!=='boolean')throw fail(400,'Selecciona una provincia y un estado válidos.');
  const args=[code,display,field(data,'label',60,{required:true}),province,field(data,'address',500,{required:true}),
    field(data,'phone',30,{required:true}),field(data,'whatsapp',30),mail,field(data,'hours',180,{required:true}),data.active,
    field(data,'municipality',100),field(data,'sector',100),...geographic,place,photo];
  return tx(async db=>{
    if(!await one(db,'SELECT 1 FROM provincias WHERE id_provincia=$1',[province]))throw fail(400,'Provincia inválida.');
    let result;
    if(key!==null){
      const previous=await one(db,'SELECT * FROM sedes_ateliers WHERE codigo_sede=$1 FOR UPDATE',[key]);
      if(!previous)throw fail(404,'Atelier no encontrado.');
      if(key!==code)throw fail(400,'El código de un atelier existente permanece fijo.');
      if(previous.es_sede_principal&&!data.active)throw fail(409,'La sede principal debe permanecer activa.');
      result=await one(db,`UPDATE sedes_ateliers SET nombre_comercial=$2,etiqueta_ui=$3,provincia_id=$4,direccion=$5,
        telefono=$6,whatsapp_directo=$7,correo=$8,horario_atencion=$9,activa=$10,municipio=$11,sector=$12,latitud=$13,
        longitud=$14,google_place_id=$15,foto_url=$16 WHERE codigo_sede=$1 RETURNING id_sede`,args);
    } else {
      result=await one(db,`INSERT INTO sedes_ateliers(codigo_sede,nombre_comercial,etiqueta_ui,provincia_id,direccion,
        telefono,whatsapp_directo,correo,horario_atencion,activa,municipio,sector,latitud,longitud,google_place_id,foto_url)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT(codigo_sede) DO NOTHING RETURNING id_sede`,args);
      if(!result)throw fail(409,'Ese código de atelier ya existe.');
    }
    await audit(db,actor,'sedes_ateliers',String(result.id_sede),display,key===null?'INSERT':'UPDATE');
    return result.id_sede;
  });
}
