import {one,pool} from '../db.js';
import {asyncRoute,fail} from '../services/util.js';
export const COOKIE='aura_sid';
const options={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'||process.env.AURA_TUNNEL==='true'||process.env.AURA_WORKER_ORIGIN==='true',path:'/'};
export const setCookie=(res,token)=>res.cookie(COOKIE,token,{...options,maxAge:7*86400000});
export const clearCookie=res=>res.clearCookie(COOKIE,options);
export function token(req){const auth=req.headers.authorization;const raw=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||(auth?.startsWith('Bearer ')?auth.slice(7):null);return /^[0-9a-f]{64}$/.test(raw||'')?raw:null;}
export const userSQL=`SELECT u.id_usuario AS id,u.nombre_completo AS name,u.correo_electronico AS email,u.telefono_whatsapp AS phone,u.activo AS active,u.correo_verificado AS "emailVerified",u.sede_asignada_id AS "branchId",(SELECT codigo_sede FROM sedes_ateliers WHERE id_sede=u.sede_asignada_id) AS "sedeId",(SELECT tema_visual FROM preferencias_usuario WHERE usuario_id=u.id_usuario) AS "themePreference",(SELECT tema_visual FROM preferencias_usuario WHERE usuario_id=u.id_usuario) AS theme,coalesce(nullif(u.titulo_cargo,''),r.nombre) AS title,u.ultimo_acceso_en AS "lastLoginAt",u.created_at AS "createdAt",r.codigo AS "roleCode",r.nombre AS "roleName",r.nivel_privilegio AS "privilegeLevel",(r.codigo <> 'CLIENTE_VIP') AS "isStaff",CASE r.codigo WHEN 'ADMIN' THEN 'admin' WHEN 'CLIENTE_VIP' THEN 'cliente' ELSE 'empleado' END AS role,ARRAY(SELECT p.clave FROM rol_permisos rp JOIN permisos p ON p.id_permiso=rp.permiso_id WHERE rp.rol_id=r.id_rol) AS permissions FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id`;
export const userById=(db,id)=>one(db,userSQL+' WHERE u.id_usuario=$1',[id]);
export const attach=asyncRoute(async(req,res,next)=>{req.accessToken=token(req);if(req.accessToken)req.user=await one(pool,userSQL+` JOIN sesiones_usuario se ON se.usuario_id=u.id_usuario WHERE se.access_token_hash=encode(digest($1,'sha256'),'hex') AND NOT se.revocada AND se.expira_en>now() AND u.activo AND u.correo_verificado`,[req.accessToken]);next();});
export const authenticated=(req,res,next)=>req.user?next():next(fail(401,'Inicie sesión nuevamente.'));
export const staff=(req,res,next)=>!req.user?next(fail(401,'Autenticación requerida')):req.user.role==='cliente'?next(fail(403,'Acceso denegado')):next();
export const perm=p=>(req,res,next)=>req.user?.permissions?.includes(p)?next():next(fail(req.user?403:401,'Permiso insuficiente'));
export const csrf=(req,res,next)=>{if(['GET','HEAD','OPTIONS'].includes(req.method))return next();const origin=req.get('origin');const configured = new URL(process.env.APP_URL || 'http://localhost:3000');
if (origin && origin !== configured.origin) {
  const loopback = ['localhost', '127.0.0.1'];
  const localAlias = process.env.NODE_ENV !== 'production' && loopback.includes(configured.hostname)
    && loopback.some(host => origin === configured.protocol + '//' + host + (configured.port ? ':' + configured.port : ''));
  if (!localAlias) return next(fail(403, 'Origen no autorizado'));
}if(req.get('sec-fetch-site')==='cross-site')return next(fail(403,'Origen no autorizado'));next();};
