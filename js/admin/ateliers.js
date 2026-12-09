/** Gestión de ateliers dentro de Administración. */
(function (ns) {
  const {api,esc,hasPerm,renderErrorState}=ns.utils;
  ns.modules.ateliers=async function renderAteliers(viewport){
    viewport.innerHTML='<p role="status">Consultando ateliers…</p>';
    const loading=viewport.firstElementChild;
    let catalog;
    try{catalog=await api('/api/admin/ateliers');}
    catch(error){if(loading.isConnected)viewport.innerHTML=renderErrorState(error.message,'window.AuraAdmin.reload()');return;}
    if(!loading.isConnected)return;
    const {ateliers,provinces}=catalog;
    const canWrite=hasPerm('settings:write');
    const fields=[
      ['code','Código','text',true,30],['name','Nombre comercial','text',true,120],['label','Nombre corto','text',true,60],
      ['address','Dirección completa','text',true,500],['municipality','Municipio','text',false,100],['sector','Sector','text',false,100],
      ['phone','Teléfono','tel',true,30],['whatsapp','WhatsApp','tel',false,30],['email','Correo','email',true,120],['hours','Horario','text',true,180],
      ['latitude','Latitud','number'],['longitude','Longitud','number'],['placeId','Google Place ID','text',false,255],['photo','Ruta local de fotografía','text',false,255],
    ];
    viewport.innerHTML=`<section class="report-center" aria-labelledby="ateliers-admin-title">
      <header class="report-header"><div><h2 id="ateliers-admin-title">Ateliers</h2>
      <p class="report-note">Ubicación, horario y contacto publicados en el sitio.</p></div></header>
      <form class="report-form" id="admin-atelier-form">
        <div class="report-filters"><label>Atelier<select class="adm-select" id="admin-atelier-picker">
          ${ateliers.map(site=>`<option value="${esc(site.code)}">${esc(site.name)}</option>`).join('')}
          ${canWrite?'<option value="">Registrar atelier</option>':''}
        </select></label></div>
        <div class="report-filters" data-admin-atelier-fields></div>
        <details data-admin-atelier-map-panel>
          <summary>Mapa de ubicación</summary>
          <p class="report-note" data-admin-atelier-map-location></p>
          <div class="admin-atelier-map" role="region" aria-label="Mapa de ubicación del atelier" data-admin-atelier-map></div>
          <p class="report-note" data-admin-atelier-map-feedback role="status" hidden></p>
          ${canWrite?'<label><input type="checkbox" data-admin-map-pick> Seleccionar el punto en el mapa</label>':''}
        </details>
        <div class="report-actions" data-admin-atelier-preview></div>
        <p class="report-status" role="status"></p>
      </form>
    </section>`;
    const form=viewport.querySelector('#admin-atelier-form');
    const picker=form.querySelector('#admin-atelier-picker');
    const status=form.querySelector('.report-status');
    const panel=form.querySelector('[data-admin-atelier-map-panel]');
    const mapHost=form.querySelector('[data-admin-atelier-map]');
    const location=form.querySelector('[data-admin-atelier-map-location]');
    const feedback=form.querySelector('[data-admin-atelier-map-feedback]');
    const pick=form.querySelector('[data-admin-map-pick]');
    const maps=window.AuraAtelierMap;
    let map, marker;
    function putMarker(point) {
      if (marker) { marker.remove(); marker=null; }
      if (point) marker=window.L.marker(point,{title:'Punto del atelier',alt:'Punto del atelier'}).addTo(map);
    }
    function updateMap() {
      if (!panel.open) return;
      if (!map) {
        map=maps.create(mapHost,message=>{
          feedback.hidden=!message;
          feedback.textContent=message;
        },{trackResize:false});
        if (!map) return;
        map.on('click',event=>{
          if (!pick?.checked||picker.disabled) return;
          const point=maps.point(event.latlng.lat,event.latlng.lng);
          if (!point) return;
          form.elements.latitude.value=point[0].toFixed(6);
          form.elements.longitude.value=point[1].toFixed(6);
          putMarker(point);
          location.textContent='Punto seleccionado. Guarda el atelier para publicarlo.';
        });
      }
      map.invalidateSize({pan:false});
      const point=maps.point(form.elements.latitude.value,form.elements.longitude.value);
      putMarker(point);
      if (point) map.setView(point,16,{animate:false});
      else map.fitBounds(maps.zones.get(picker.value)?.bounds||maps.nationalBounds,{animate:false});
      location.textContent=point?'Vista previa de las coordenadas del formulario.':'Vista de referencia. Confirma el punto de entrada antes de guardarlo.';
    }
    function populate(){
      const site=ateliers.find(row=>row.code===picker.value);
      form.querySelector('[data-admin-atelier-fields]').innerHTML=fields.map(([key,title,type,required,max])=>`<label>${title}
        <input class="adm-input" name="${key}" type="${type}" value="${esc(site?.[key]??'')}" ${required?'required':''}
          ${max?'maxlength="'+max+'"':''} ${type==='number'?'step="0.000001"':''} ${!canWrite||key==='code'&&site?'readonly':''}></label>`).join('')+
        `<label>Provincia<select class="adm-select" name="provinceId" ${canWrite?'':'disabled'}>
          ${provinces.map(row=>`<option value="${row.id}" ${row.id===site?.provinceId?'selected':''}>${esc(row.name)}</option>`).join('')}
        </select></label>
        <label><input type="checkbox" name="active" ${site?.active??true?'checked':''} ${!canWrite||site?.principal?'disabled':''}> Visible para clientes</label>`;
      form.querySelector('[data-admin-atelier-preview]').innerHTML=
        (canWrite?'<button class="adm-btn adm-btn-primary" type="submit">Guardar atelier</button>':'')+
        (site?`<a class="adm-btn" href="${esc(site.mapUrl)}" target="_blank" rel="noopener noreferrer">Ver ubicación en Google Maps</a>
        ${site.active?`<a class="adm-btn" href="/pages/contacto.html?atelier=${encodeURIComponent(site.code)}#atelier-heading" target="_blank" rel="noopener">Ver en la página pública</a>`:''}`:'');
      status.textContent='';
      if(pick)pick.checked=false;
      updateMap();
    }
    picker.addEventListener('change',populate);
    panel.addEventListener('toggle',updateMap);
    form.addEventListener('change',event=>{
      if(['latitude','longitude'].includes(event.target.name))updateMap();
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const button=form.querySelector('button[type=submit]');
      if(!canWrite||!button||button.disabled)return;
      button.disabled=true;
      picker.disabled=true;
      status.textContent='Guardando atelier…';
      try {
        const data=Object.fromEntries(new FormData(form));
        data.active=form.elements.namedItem('active').checked;
        await api('/api/admin/ateliers'+(picker.value?'/'+encodeURIComponent(picker.value):''),{method:picker.value?'PUT':'POST',body:JSON.stringify(data)});
        const selected=data.code;
        const updated=await api('/api/admin/ateliers');
        ateliers.splice(0,ateliers.length,...updated.ateliers);
        picker.replaceChildren(...ateliers.map(site=>new Option(site.name,site.code)),new Option('Registrar atelier',''));
        picker.value=selected;
        populate();
        status.textContent='Atelier guardado.';
      }catch(error){status.textContent=error.message;}
      finally {picker.disabled=false;button.disabled=false;}
    });
    populate();
  };
})(window.AuraAdmin);
