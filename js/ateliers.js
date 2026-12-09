/** Directorio de ateliers y mapa público. */
(function () {
  const root = document.querySelector('[data-ateliers]');
  if (!root) return;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const maps = window.AuraAtelierMap;
  const choices = root.querySelector('[data-atelier-choices]');
  const details = root.querySelector('[data-atelier-detail]');
  const layout = root.querySelector('.atelier-layout');
  const mapHost = root.querySelector('[data-atelier-map]');
  const embed = root.querySelector('[data-atelier-embed]');
  const mapStatus = root.querySelector('[data-atelier-map-status]');
  const mapLink = root.querySelector('[data-atelier-map-link]');
  const resetView = root.querySelector('[data-atelier-map-reset]');
  const retry = root.querySelector('[data-atelier-map-retry]');
  const overview = root.querySelector('[data-atelier-map-overview]');
  const provider = root.querySelector('[data-atelier-map-provider]');
  const feedback = root.querySelector('[data-atelier-map-feedback]');
  const formSites = document.querySelector('[data-atelier-locations]');
  const status = root.querySelector('[data-atelier-status]');
  const params = new URLSearchParams(location.search);
  let active, sites = [], map, selected, useGoogle = true;
  const markers = new Map();

  function showFeedback(message, canRetry = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    retry.hidden = !message || !canRetry || mapHost.hidden;
  }

  function position(showAll = false) {
    const zone = maps.zones.get(selected.code);
    const point = maps.point(selected.latitude, selected.longitude);
    const exact = selected.latitude != null && selected.longitude != null || Boolean(selected.placeId);
    const google = Boolean(useGoogle && exact && selected.embedUrl && !showAll);
    const name = zone?.name || 'República Dominicana';
    const title = google || point ? 'Mapa de ' + selected.name : 'Mapa de referencia de ' + name;
    mapHost.hidden = google;
    embed.hidden = !google;
    provider.hidden = !exact || !selected.embedUrl;
    provider.textContent = google ? 'Usar mapa alternativo' : 'Usar Google Maps';
    mapStatus.textContent = showAll ? 'Ubicaciones registradas' : google || point ? 'Ubicación registrada' : 'Zona de referencia · ' + name;
    resetView.hidden = !google && !window.L;
    if (google) {
      showFeedback('');
      embed.title = title;
      embed.src = selected.embedUrl;
    } else {
      if (embed.hasAttribute('src')) embed.removeAttribute('src');
      mapHost.setAttribute('aria-label', showAll ? 'Mapa de los ateliers con ubicación registrada' : title);
      if (!map) {
        map = maps.create(mapHost, message => showFeedback(message, Boolean(window.L)));
        if (!map) return;
        for (const site of sites) {
          const coordinates = maps.point(site.latitude, site.longitude);
          if (!coordinates) continue;
          const marker = window.L.marker(coordinates, { title: site.name, alt: site.name }).addTo(map);
          marker.on('click', () => showAtelier(site));
          markers.set(site.code, marker);
        }
      }
      map.invalidateSize({ pan: false });
      for (const [code, marker] of markers) marker.setZIndexOffset(code === selected.code ? 1000 : 0);
      if (showAll) map.fitBounds([...markers.values()].map(marker => marker.getLatLng()), { padding: [25, 25], maxZoom: 16, animate: false });
      else if (point) map.setView(point, 16, { animate: false });
      else map.fitBounds(zone?.bounds || maps.nationalBounds, { animate: false });
    }
    overview.hidden = sites.filter(site => maps.point(site.latitude, site.longitude)).length < 2 || !window.L;
  }

  function showAtelier(site) {
    if (!site) return;
    if (selected?.code === site.code) { position(); return; }
    selected = site;
    const zone = maps.zones.get(site.code);
    const exact = site.latitude != null && site.longitude != null || Boolean(site.placeId);
    for (const button of choices.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === selected.code));
    }
    const radio = formSites?.querySelector('input[value="' + CSS.escape(site.code) + '"]');
    if (radio) radio.checked = true;
    const phone = site.phone.replace(/[^\d+]/g, '');
    const booking = '/mi-aura.html?' + new URLSearchParams({ tab: 'citas', atelier: site.code, intent: 'visita' });

    details.innerHTML = `
      <p class="atelier-region">${esc([site.sector || zone?.name || site.municipality || site.province,
        site.sector || zone ? site.municipality : null].filter(Boolean).join(' · '))}</p>
      <h3>${esc(site.name.split(' · ')[0])}</h3>
      <address>${esc(site.address)}</address>
      <dl>
        <div><dt>Horario</dt><dd>${esc(site.hours)}</dd></div>
        <div><dt>Teléfono</dt><dd><a href="tel:${esc(phone)}">${esc(site.phone)}</a></dd></div>
        <div><dt>Correo</dt><dd><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></dd></div>
      </dl>
      ${site.photo ? `<img class="atelier-photo" src="${esc(site.photo)}" alt="Instalaciones de ${esc(site.name)}" loading="lazy" width="640" height="360">` : ''}
      <div class="atelier-actions">
        <a class="btn-rosso" href="${esc(booking)}">Agendar visita</a>
        <a class="atelier-text-action" href="/pages/vehiculos.html?atelier=${encodeURIComponent(site.code)}">Ver vehículos disponibles <span aria-hidden="true">↗</span></a>
      </div>`;

    position();
    root.querySelector('[data-atelier-map-note]').textContent = exact
      ? 'Consulta las indicaciones para llegar al punto registrado.'
      : 'El mapa muestra el entorno. Confirma el punto de encuentro con el atelier antes de salir.';
    mapLink.href = exact ? site.directionsUrl : site.mapUrl;
    mapLink.textContent = exact ? 'Cómo llegar ↗' : 'Buscar dirección en Google Maps ↗';
    status.textContent = site.name + '. ' + mapStatus.textContent;
  }

  async function load() {
    const response = await fetch('/api/public/ateliers', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('No se pudieron consultar los ateliers.');
    ({ ateliers: sites } = await response.json());
    if (!sites.length) {
      status.textContent = 'No hay ateliers activos.';
      status.classList.remove('sr-only');
      return;
    }
    choices.innerHTML = sites.map(site => `<button type="button" class="atelier-choice" value="${esc(site.code)}" aria-pressed="false">${esc(site.label.replace(/^sede\s+/i, ''))}</button>`).join('');
    if (formSites) {
      formSites.innerHTML = sites.map(site => `<label class="atelier-radio"><input type="radio" required name="location" value="${esc(site.code)}">${esc(site.label)}</label>`).join('');
    }
    layout.hidden = false;
    showAtelier(sites.find(site => site.code === params.get('atelier')) ?? sites[0]);
    if (params.get('intent') === 'prueba' && params.has('atelier')) {
      const comments = document.querySelector('#contact-comments');
      if (comments && !comments.value) comments.value = 'Deseo coordinar una visita para conocer el atelier ' + selected.label + '.';
    }
    choices.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button) showAtelier(sites.find(site => site.code === button.value));
    });
    formSites?.addEventListener('change', event => {
      showAtelier(sites.find(site => site.code === event.target.value));
    });
    resetView.addEventListener('click', () => position());
    retry.addEventListener('click', () => map?.eachLayer(layer => {
      if (layer instanceof window.L.TileLayer) layer.redraw();
    }));
    overview.addEventListener('click', () => { useGoogle = false; position(true); });
    provider.addEventListener('click', () => { useGoogle = embed.hidden; position(); });
    embed.addEventListener('error', () => {
      if (embed.hidden) return;
      useGoogle = false;
      position();
      showFeedback('Google Maps no está disponible. Puedes usar el mapa alternativo o abrir las indicaciones.');
    });
  }

  load().catch(() => {
    status.textContent = 'No se pudieron cargar los ateliers. Recarga la página para reintentar.';
    status.classList.remove('sr-only');
  });
})();
