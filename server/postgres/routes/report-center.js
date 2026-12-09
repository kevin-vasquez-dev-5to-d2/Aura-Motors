import express from 'express';
import { authenticated, perm } from '../middleware/auth.js';
import { reportCatalog, reportFormats, reportOptions, reportRoleAllowed, runReport } from '../services/report-center.js';
import { reportCsv, reportPdf, reportXlsx } from '../services/report-files.js';
import { asyncRoute, fail } from '../services/util.js';

export function requireReportRole(personal) {
  return (req,res,next) => {
    return reportRoleAllowed(req.user.roleCode,personal)?next():next(fail(403,'Acceso denegado a este centro de reportes.'));
  };
}

const downloads = {
  csv: { generate:reportCsv, type:'text/csv; charset=utf-8' },
  xlsx: { generate:reportXlsx, type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  pdf: { generate:reportPdf, type:'application/pdf' },
};

export function reportCenterRoutes({ personal }) {
  const router=express.Router();
  const access=req=>({personal,user:req.user});
  const read=personal?'employee:reports:self':'reports:read';
  const exportPermission=personal?read:'reports:export';
  router.use(authenticated,requireReportRole(personal),perm(read),(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    next();
  });
  router.get('/catalog',(req,res)=>res.json({reports:reportCatalog(access(req))}));
  router.get('/options',asyncRoute(async(req,res)=>res.json(await reportOptions(req.query,access(req)))));
  router.get('/',asyncRoute(async(req,res)=>res.json(await runReport(req.query,access(req)))));
  router.get('/print',perm(exportPermission),asyncRoute(async(req,res)=>{
    const report=await runReport(req.query,access(req),{exporting:true});
    res.json({...report,generatedBy:req.user.name,generatedAt:new Date().toISOString()});
  }));
  router.get('/export/:format',perm(exportPermission),asyncRoute(async(req,res)=>{
    const {format}=req.params;
    if(!Object.hasOwn(downloads,format)||!reportFormats.includes(format))throw fail(404,'Formato no disponible.');
    const {print,...query}=req.query;
    if(print!==undefined&&(personal||format!=='pdf'||print!=='1'))throw fail(personal?403:400,'Formato de impresión inválido.');
    const report=await runReport(query,access(req),{exporting:true});
    const {generate,type}=downloads[format];
    const payload=await generate(report,req.user.name);
    const file='aura-'+report.report.key+'-'+report.period.to+'.'+format;
    if(print==='1')res.set('Content-Disposition','inline; filename='+file);
    else res.attachment(file);
    res.type(type).send(payload);
  }));
  return router;
}
