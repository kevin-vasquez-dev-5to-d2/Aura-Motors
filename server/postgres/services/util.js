import crypto from 'node:crypto';
export const fail=(status,message)=>Object.assign(new Error(message),{status});
export const text=(v,max=2000)=>String(v??'').trim().slice(0,max);
export const email=v=>text(v,180).toLowerCase();
export const validEmail=v=>/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(v);
export const validPhone=phone=>/^[+\d][\d ().-]*$/.test(phone)&&phone.replace(/\D/g,'').length>=7&&phone.replace(/\D/g,'').length<=15;
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function id(v){if(!uuid(v))throw fail(400,'Identificador inválido');return v;}
export function password(v){if(typeof v!=='string'||Buffer.byteLength(v)>72||[...v].length<8)throw fail(400,'La contraseña debe tener entre 8 caracteres y 72 bytes');return v;}
export const code=prefix=>`${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
export const slug=v=>text(v,80).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function amount(value, min = 0) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(value.trim()))) throw fail(400, 'Monto inválido');
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < min || amount > 999999999999.99 || Number(amount.toFixed(2)) !== amount) throw fail(400, 'Monto inválido');
  return amount;
}
export function date(v){const d=new Date(v);if(!v||!Number.isFinite(d.getTime()))throw fail(400,'Fecha inválida');return d.toISOString();}
export const dealerDate=()=>new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date());
export const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
