import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const logo = fileURLToPath(new URL('../../../assets/icons/aura.png', import.meta.url));

const dateFormat=new Intl.DateTimeFormat('es-DO',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santo_Domingo'});
const currency=new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',minimumFractionDigits:2});
export const reportFieldNames={
  sede:'Atelier',empleado_id:'Empleado',cliente_id:'Cliente',marca_id:'Marca',modelo_id:'Modelo',
  condicion:'Condición',pago:'Forma de pago',banco:'Banco',estado:'Estado o categoría',record:'Registro',min:'Importe mínimo',max:'Importe máximo',
  tipo:'Tipo',modulo:'Entidad',situacion:'Situación',motivo:'Motivo de pérdida',seguimiento:'Seguimiento',
  oportunidad:'Oportunidad',compra:'Historial de compra',
};
const periodLabel=report=>report.period.from+' — '+report.period.to;
const textFilters=report=>Object.entries(report.filters).map(([key,value])=>reportFieldNames[key]+': '+value).join(' · ')||'Sin filtros adicionales';
const today=()=>dateFormat.format(new Date());
const display=(value,type)=>value==null?'—':type==='money'?currency.format(Number(value)):String(value).slice(0,type==='date'?10:undefined);
const groupAmounts=report=>report.report.columns.filter(column=>column.type==='money'&&report.groups.some(group=>Object.hasOwn(group,column.key)));

export function reportCsv(report){
  const cell=(value,type)=>{
    if(value==null)return '""';
    const raw=display(value,type==='money'?null:type);
    const safe=type==='money'||type==='number'?raw:raw.replace(/^[\s\uFEFF]*[=+\-@\t\r\n]/,"'$&");
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const {columns}=report.report;
  const rows=[columns.map(c=>cell(c.label)), ...report.rows.map(row=>columns.map(c=>cell(row[c.key],c.type)))];
  return '\uFEFF'+rows.map(row=>row.join(',')).join('\r\n');
}

export async function reportXlsx(report,responsible){
  const book=new ExcelJS.Workbook();
  book.creator='Aura Motors';
  const summary=book.addWorksheet('Resumen');
  const detail=book.addWorksheet('Resultados',{views:[{state:'frozen',ySplit:1}]});
  const {columns}=report.report;
  const codes={money:'"RD$" #,##0.00;[Red]("RD$" #,##0.00)',date:'yyyy-mm-dd'};
  const heading=row=>{row.font={bold:true,color:{argb:'FFFFFFFF'}};row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF18181B'}};row.height=23;};
  summary.columns=[{width:28},{width:82}];
  heading(summary.addRow(['AURA MOTORS',report.report.title]));
  summary.addRows([['Generado',today()],['Responsable',responsible],['Período',periodLabel(report)],['Filtros',textFilters(report)],['Registros',report.summary.registros]]);
  summary.getCell('B5').alignment={wrapText:true};
  for(const col of columns.filter(c=>Object.hasOwn(report.summary,c.key))){
    const row=summary.addRow([col.label,report.summary[col.key]==null?null:Number(report.summary[col.key])]);
    if(codes[col.type])row.getCell(2).numFmt=codes[col.type];
  }
  if(report.report.help){
    const row=summary.addRow(['Criterio',report.report.help]);
    row.height=34;
    row.getCell(2).alignment={wrapText:true};
  }
  detail.columns=columns.map(c=>({header:c.label,key:c.key,width:c.type?Math.max(c.label.length+4,17):30,style:codes[c.type]?{numFmt:codes[c.type]}:{}}));
  heading(detail.getRow(1));
  for(const data of report.rows)detail.addRow(columns.map(c=>{
    const value=data[c.key];
    if(value==null)return null;
    if(c.type==='money'||c.type==='number')return Number(value);
    if(c.type==='date')return new Date(String(value).slice(0,10)+'T00:00:00Z');
    return String(value);
  }));
  detail.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,detail.rowCount),column:columns.length}};
  if(report.groups.length){
    const groups=book.addWorksheet('Agrupación',{views:[{state:'frozen',ySplit:1}]});
    const amounts=groupAmounts(report);
    groups.columns=[{header:'Grupo',width:44},{header:'Registros',width:16},
      ...amounts.map(column=>({header:column.label,width:Math.max(column.label.length+4,22),style:{numFmt:codes.money}}))];
    heading(groups.getRow(1));
    for(const group of report.groups)groups.addRow([group.etiqueta,group.registros,...amounts.map(column=>group[column.key]==null?null:Number(group[column.key]))]);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function reportPdf(report,responsible){
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:'A4',layout:'landscape',margins:{top:36,right:36,bottom:65,left:36},
      bufferPages:true,info:{Title:report.report.title,Author:'Aura Motors'}});
    const chunks=[];
    doc.on('data',buffer=>chunks.push(buffer));
    doc.on('end',()=>resolve(Buffer.concat(chunks)));
    doc.on('error',reject);
    try {
      const {columns}=report.report;
      const {groups=[]}=report;
      const L=36, W=doc.page.width-2*L;
      const weights=columns.map(c=>c.key==='vehiculo'||c.key==='concepto'||c.key==='motivo'?1.65:c.key==='codigo'?1.25:c.type==='date'?0.85:1);
      const scale=W/weights.reduce((total,w)=>total+w,0);
      const widths=weights.map(w=>w*scale);
      const cell=(str,x,y,w,align)=>doc.text(str,x+5,y,{width:w-10,align,continued:false});
      function line(values,y,header=false){
        doc.font(header?'Helvetica-Bold':'Helvetica').fontSize(8);
        const height=Math.max(12,...values.map((value,i)=>!header&&columns[i].type==='money'?0:doc.heightOfString(value,{width:widths[i]-10})))+10;
        if(!header&&y+height>doc.page.height-65){
          doc.addPage(); y=section(false);
          doc.font('Helvetica').fontSize(8);
        }
        doc.rect(L,y,W,height).fill(header?'#18181B':'#F4F4F5');
        doc.fillColor(header?'#FFFFFF':'#18181B');
        let x=L;
        values.forEach((value,i)=>{
          if(!header&&columns[i].type==='money'){
            const width=widths[i]-10;
            const size=Math.min(8,8*width/Math.max(1,doc.widthOfString(value)));
            doc.fontSize(size);
            doc.text(value,x+widths[i]-5-doc.widthOfString(value),y+5,{lineBreak:false});
            doc.fontSize(8);
          }else cell(value,x,y+5,widths[i],columns[i].type==='money'?'right':'left');
          x+=widths[i];
        });
        return y+height+1;
      }
      function section(first){
        doc.image(logo,L,35,{fit:[24,24]});
        doc.fillColor('#18181B').font('Helvetica-Bold').fontSize(12).text('AURA MOTORS',L+33,41,{characterSpacing:1.4});
        doc.moveTo(L,67).lineTo(L+W,67).lineWidth(2).stroke('#DA291C');
        doc.fillColor('#18181B').fontSize(first?21:14).text(report.report.title,L,77,{width:W});
        doc.font('Helvetica').fontSize(9).fillColor('#36363D');
        doc.text('Período '+periodLabel(report)+' · Generado '+today()+' · Responsable '+responsible,L,first?104:97,{width:W});
        doc.text(textFilters(report),L,doc.y+5,{width:W});
        if(first){
          const totals=columns.filter(c=>Object.hasOwn(report.summary,c.key)).map(c=>c.label+' '+display(report.summary[c.key],c.type));
          doc.text(report.summary.registros+' registros'+(totals.length?' · '+totals.join(' · '):''),L,doc.y+8,{width:W});
          if(report.report.help)doc.text(report.report.help,L,doc.y+4,{width:W});
        }
        return line(columns.map(c=>c.label),doc.y+10,true);
      }
      let y=section(true);
      for(const row of report.rows)y=line(columns.map(c=>display(row[c.key],c.type)),y);
      if(!report.rows.length)doc.text('Sin resultados para los filtros seleccionados.',L,y+9,{width:W});
      if(groups.length>1){
        let top=y+18;
        if(top>doc.page.height-122){doc.addPage();top=36;}
        doc.font('Helvetica-Bold').fontSize(15).fillColor('#18181B').text('Subtotales por agrupación',L,top,{width:W});
        const amounts=groupAmounts(report);
        for(const group of groups){
          const values=[group.etiqueta,group.registros+' registros',...amounts.map(column=>column.label+' '+display(group[column.key],'money'))];
          doc.font('Helvetica').fontSize(9).text(values.join(' · '),{width:W,lineGap:3});
        }
      }
      const pages=doc.bufferedPageRange();
      for(let page=pages.start;page<pages.start+pages.count;page++){
        doc.switchToPage(page);
        doc.page.margins.bottom=36;
        doc.font('Helvetica').fontSize(8).fillColor('#52525B');
        doc.text(report.footer||'Aura Motors · Reporte interno',L,doc.page.height-48,{width:W, lineBreak:false});
        doc.text('Página '+(page+1)+' de '+pages.count,L,doc.page.height-48,{width:W,align:'right',lineBreak:false});
      }
      doc.end();
    }catch(error){doc.destroy();reject(error);}
  });
}
