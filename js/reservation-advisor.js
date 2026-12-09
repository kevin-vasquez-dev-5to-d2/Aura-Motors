(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const status = value => ({
    SOLICITADA:'Solicitada',CONFIRMADA:'Confirmada',COMPLETADA:'Completada',
    CANCELADA:'Cancelada',EXPIRADA:'Vencida',VENCIDA:'Vencida'
  })[value] || value;
  function render(record, {messageLink=true} = {}) {
    const advisor = record?.advisor;
    if (!advisor) return '<div class="rounded-xl border border-current/20 p-3 text-xs"><strong>Pendiente de asignación</strong><p>El equipo del atelier te asignará un asesor cuando esté disponible.</p></div>';
    const key = record.id_reserva || record.id;
    const photo = /^(?:\/uploads\/[A-Za-z0-9/_.-]+|https:\/\/[^\s]+)$/.test(advisor.photo || '') ? advisor.photo : '';
    const email = /^[^\s@<>]+@[^\s@<>]+$/.test(advisor.email || '') ? advisor.email : '';
    const phone = String(advisor.phone || '').replace(/[^\d+]/g,'');
    const href = '/mi-aura.html?tab=mensajes' + (key ? '&reserva=' + encodeURIComponent(key) : '');
    return '<div class="miaura-subcard rounded-xl border border-current/20 p-3 text-xs flex items-start gap-3" aria-label="Asesor de la reserva">'+
      (photo ? '<img class="w-10 h-10 rounded-full object-cover" width="40" height="40" src="'+escape(photo)+'" alt="" referrerpolicy="no-referrer">' : '')+
      '<div class="min-w-0 space-y-1"><strong class="block text-sm">'+escape(advisor.name)+'</strong><p>'+escape(advisor.title)+'</p>'+
      (email ? '<p><a class="underline break-all" href="mailto:'+escape(encodeURIComponent(email))+'">'+escape(email)+'</a>'+(advisor.emailIsAtelier?' · Correo del atelier':'')+'</p>' : '')+
      (phone ? '<p><a class="underline" href="tel:'+escape(phone)+'">'+escape(advisor.phone)+'</a>'+(advisor.phoneIsAtelier?' · Teléfono del atelier':'')+'</p>' : '')+
      (messageLink && record.canMessage ? '<a class="inline-block underline mt-1" href="'+href+'">Enviar mensaje al asesor</a>' : '')+'</div></div>';
  }
  window.AuraReservationAdvisor = { render, status };
})();
