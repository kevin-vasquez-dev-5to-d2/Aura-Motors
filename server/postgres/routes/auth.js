import express from 'express';
import {pool,one,tx} from '../db.js';
import {userById,setCookie,clearCookie,authenticated} from '../middleware/auth.js';
import {asyncRoute as a,fail,email,validEmail,validPhone,password,text} from '../services/util.js';
import {mailReady,sendLink} from '../services/mail.js';
import {registerReferral} from '../services/rewards.js';
const attempts=new Map();
function limit(req,res,next){const key=req.path+':'+req.ip;const now=Date.now();let e=attempts.get(key);if(!e||e.end<now)e={n:0,end:now+600000};e.n++;attempts.set(key,e);if(attempts.size>5000)for(const [k,v] of attempts)if(v.end<now)attempts.delete(k);if(e.n>30)return next(fail(429,'Demasiadas solicitudes, intente más tarde'));next();}
const startSession = (db, req, address, password) => one(db,
  'CALL sp_iniciar_sesion($1::varchar,$2::text,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,$3::inet,$4::text)',
  [address, password, req.ip, text(req.get('user-agent'), 1000)]
);
export function authRoutes(){const r=express.Router();
r.get('/setup-status',a(async(req,res)=>res.json({needsInitialAdmin:false,postgresConfigured:true,bootstrapMethod:null})));
r.get('/reset-password/verify',limit,a(async(req,res)=>{const t=text(req.query.token,64);if(!/^[0-9a-f]{64}$/.test(t))throw fail(400,'Token inválido');const x=await one(pool,`SELECT u.correo_electronico AS email,r.nombre AS role FROM tokens_recuperacion_password t JOIN usuarios u ON u.id_usuario=t.usuario_id JOIN roles r ON r.id_rol=u.rol_id WHERE t.token_hash=encode(digest($1,'sha256'),'hex') AND t.usado_en IS NULL AND t.expira_en>now() AND u.activo`,[t]);if(!x)throw fail(400,'Token inválido o expirado');const [name,domain]=x.email.split('@');res.json({valid:true,maskedEmail:name.slice(0,2)+'***@'+domain,roleName:x.role});}));
r.post('/change-password',authenticated,limit,a(changePassword));
r.get('/me',(req,res)=>res.json({authenticated:!!req.user,user:req.user||null}));
r.post('/login',limit,a(async(req,res)=>{const e=email(req.body.email||req.body.identifier),p=req.body.password;if(!validEmail(e)||typeof p!=='string'||!p||Buffer.byteLength(p)>72)throw fail(401,'Credenciales inválidas');const x=await startSession(pool,req,e,p);if(!x?.p_exitoso)throw fail(401,'Credenciales inválidas');const u=await userById(pool,x.p_usuario_id);setCookie(res,x.p_access_token);res.json({authenticated:true,user:u,redirectTo:u.roleCode==='ASESOR_CONCIERGE'?'/empleado.html':u.roleCode==='CLIENTE_VIP'?null:'/admin.html'});}));
r.post('/register', limit, a(async (req, res) => {
  const address = email(req.body.email);
  const name = text(req.body.name, 150);
  const phone = text(req.body.phone, 40);
  const secret = password(req.body.password);
  if (name.length < 3 || !validEmail(address) || !validPhone(phone)) {
    throw fail(400, 'Nombre, correo y teléfono válidos son obligatorios');
  }

  const { session, user } = await tx(async db => {
    // The legacy procedure can claim an existing CRM contact. Immediate signup only creates new identities.
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    const existing = await one(db, 'SELECT 1 FROM usuarios WHERE lower(correo_electronico)=$1', [address]);
    if (existing) throw fail(409, 'Este correo ya está registrado. Inicie sesión o recupere su contraseña.');
    const account = await one(db,
      "CALL sp_registrar_usuario($1::varchar,$2::varchar,$3::varchar,$4::text,NULL,NULL,NULL,'dark'::enum_tema_visual)",
      [name, address, phone, secret]
    );
    await db.query(`WITH enabled AS (
        UPDATE usuarios SET correo_verificado=true WHERE id_usuario=$1 RETURNING id_usuario
      )
      UPDATE tokens_verificacion_correo SET usado_en=now()
      WHERE usuario_id IN (SELECT id_usuario FROM enabled) AND usado_en IS NULL`, [account.p_usuario_id]);
    await registerReferral(db, account.p_usuario_id, text(req.body.referral, 24));

    const session = await startSession(db, req, address, secret);
    if (!session?.p_exitoso) throw new Error('No se pudo abrir la sesión de la cuenta nueva.');
    return { session, user: await userById(db, account.p_usuario_id) };
  });

  setCookie(res, session.p_access_token);
  res.status(201).json({ authenticated: true, user });
}));
r.post('/resend',limit,a(async(req,res)=>{mailReady();const e=email(req.body.email);if(validEmail(e)){const tok=await tx(async db=>{const u=await one(db,'SELECT id_usuario FROM usuarios WHERE lower(correo_electronico)=$1 AND activo AND NOT correo_verificado AND NOT contacto_crm FOR UPDATE',[e]);if(!u)return null;await db.query('UPDATE tokens_verificacion_correo SET usado_en=now() WHERE usuario_id=$1 AND usado_en IS NULL',[u.id_usuario]);const x=await one(db,"SELECT encode(gen_random_bytes(32),'hex') AS token");await db.query("INSERT INTO tokens_verificacion_correo(usuario_id,token_hash,expira_en) VALUES($1,encode(digest($2,'sha256'),'hex'),now()+interval '24 hours')",[u.id_usuario,x.token]);return x.token;});if(tok)try{await sendLink(e,'verify',tok);}catch{console.error('No se pudo enviar correo de verificación');}}res.json({ok:true,message:'Si existe una cuenta pendiente, recibirás un enlace de verificación.'});}));
r.post('/verify',limit,a(async(req,res)=>{await pool.query('CALL sp_verificar_correo($1::text)',[text(req.body.token,64)]);res.json({ok:true});}));
r.post(['/recover','/forgot-password'],limit,a(async(req,res)=>{mailReady();const e=email(req.body.email);if(validEmail(e)){const x=await one(pool,'CALL sp_solicitar_recuperacion_password($1::varchar,NULL,$2::inet)',[e,req.ip]);if(x?.p_token_reset)try{await sendLink(e,'reset',x.p_token_reset);}catch{console.error('No se pudo enviar correo de recuperación');}}res.json({ok:true,smtpConfigured:true,message:'Si la cuenta existe, recibirás un enlace.'});}));
r.post(['/reset','/reset-password'],limit,a(async(req,res)=>{await pool.query('CALL sp_restablecer_password($1::text,$2::text)',[text(req.body.token,64),password(req.body.newPassword??req.body.password)]);res.json({ok:true,message:'Contraseña restablecida. Inicie sesión nuevamente.'});}));
r.post('/logout',a(async(req,res)=>{if(req.accessToken)await pool.query('CALL sp_cerrar_sesion($1::text)',[req.accessToken]);clearCookie(res);res.json({ok:true});}));
r.patch('/profile',authenticated,a(async(req,res)=>{
  if(req.user.roleCode!=='CLIENTE_VIP')throw fail(403,'Acceso reservado a clientes');
  const name=text(req.body.name,150),phone=text(req.body.phone,40);
  if(name.length<3||!validPhone(phone))throw fail(400,'Nombre y teléfono válidos son obligatorios');
  await pool.query('UPDATE usuarios SET nombre_completo=$2,telefono_whatsapp=$3 WHERE id_usuario=$1',[req.user.id,name,phone]);
  res.json({ok:true,user:await userById(pool,req.user.id)});
}));
r.patch('/preferences',authenticated,a(async(req,res)=>{if(!['light','dark'].includes(req.body.theme))throw fail(400,'Tema inválido');await pool.query('CALL sp_actualizar_preferencia_tema($1::uuid,$2::enum_tema_visual,NULL)',[req.user.id,req.body.theme]);res.json({ok:true});}));return r;}

export async function changePassword(req,res){const current=req.body.currentPassword,p=password(req.body.newPassword);if(typeof current!=='string'||!current||Buffer.byteLength(current)>72)throw fail(400,'Contraseña actual inválida');if(current===p)throw fail(400,'Elige una contraseña diferente');await tx(async db=>{const x=await one(db,"SELECT id_usuario FROM usuarios WHERE id_usuario=$1 AND password_hash=crypt($2,password_hash) FOR UPDATE",[req.user.id,current]);if(!x)throw fail(400,'Contraseña actual incorrecta');await db.query("UPDATE usuarios SET password_hash=crypt($2,gen_salt('bf',12)),intentos_fallidos=0,bloqueado_hasta=NULL WHERE id_usuario=$1",[req.user.id,p]);await db.query("UPDATE sesiones_usuario SET revocada=true,revocada_en=now() WHERE usuario_id=$1 AND NOT revocada AND access_token_hash<>encode(digest($2,'sha256'),'hex')",[req.user.id,req.accessToken]);});res.json({ok:true,message:'Contraseña actualizada correctamente.'});}
