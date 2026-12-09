/** Cartografía de respaldo y coordenadas de los ateliers. */
(function () {
  const nationalBounds = [[17.45, -72.05], [20.1, -68.25]];
  const zones = new Map([
    ['santo-domingo', { name: 'Piantini', bounds: [[18.458, -69.954], [18.481, -69.926]] }],
    ['santiago', { name: 'Villa Olga', bounds: [[19.443, -70.690], [19.466, -70.661]] }]
  ]);
  function point(latitude, longitude) {
    if (latitude == null || longitude == null || latitude === '' || longitude === '') return null;
    const lat = Number(latitude);
    const lng = Number(longitude);
    return Number.isFinite(lat) && Math.abs(lat) <= 85 && Number.isFinite(lng) && Math.abs(lng) <= 180
      ? [lat, lng] : null;
  }
  function create(host, feedback, options = {}) {
    const L = window.L;
    if (!L) {
      feedback('El mapa integrado no está disponible. Puedes abrir Google Maps.');
      return null;
    }
    const map = L.map(host, { scrollWheelZoom: false, zoomControl: false, attributionControl: false, ...options });
    let painted=false, failed=false;
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar mapa', zoomOutTitle: 'Alejar mapa' }).addTo(map);
    L.control.attribution({ prefix: false }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">Colaboradores de OpenStreetMap</a>',
      referrerPolicy: 'strict-origin-when-cross-origin'
    }).on('loading', () => {
      painted=false;
      failed=false;
      host.setAttribute('aria-busy','true');
      feedback('');
    })
      .on('tileload', () => { painted=true; feedback(''); })
      .on('tileerror', () => { failed=true; })
      .on('load', () => {
        host.setAttribute('aria-busy','false');
        if (!painted) {
          feedback('La cartografía no está disponible. Puedes abrir Google Maps.');
        } else if (failed) {
          feedback('Parte de la cartografía no cargó. Puedes reintentar o abrir Google Maps.');
        }
      }).addTo(map);
    return map;
  }
  window.AuraAtelierMap = { create, point, nationalBounds, zones };
})();
