export function dashboard(db, query) {
    const days = parseInt(query.days, 10) || 90;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const totalVehicles = db.vehicles.length;
    const availableVehicles = db.vehicles.filter((v) => v.status === 'Disponible').length;
    const reservedVehicles = db.vehicles.filter((v) => v.status === 'Reservado').length;
    const prepVehicles = db.vehicles.filter((v) => v.status === 'En Preparación').length;
    const soldVehicles = db.vehicles.filter((v) => v.status === 'Vendido').length;

    const periodSales = db.sales.filter((s) => new Date(s.soldAt) >= cutoff);
    const salesTotalRd = periodSales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const pendingInquiries = db.inquiries.filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento').length;
    const scheduledAppointments = db.appointments.filter((a) => a.status === 'Programada' || a.status === 'Confirmada').length;

    const inventoryValueRd = db.vehicles
      .filter((v) => v.status !== 'Vendido')
      .reduce((acc, v) => acc + (Number(v.priceNumeric) || 0), 0);

    // Status donut distribution
    const statusDistribution = [
      { label: 'Disponibles', count: availableVehicles, color: '#28CD41' },
      { label: 'Reservados', count: reservedVehicles, color: '#FFC000' },
      { label: 'Vendidos', count: soldVehicles, color: '#DA291C' },
      { label: 'En Preparación', count: prepVehicles, color: '#6E6E73' }
    ].filter((s) => s.count > 0);

    const conditionDistribution = [
      { label: 'Nuevos (0 KM)', count: db.vehicles.filter((v) => v.category === 'Nuevo').length, color: '#DA291C' },
      { label: 'Usados Certified', count: db.vehicles.filter((v) => v.category === 'Usado').length, color: '#FFC000' }
    ];

    // Monthly Time Series (last 6 months based on real DB records)
    const monthsMap = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
      const label = mDate.toLocaleDateString('es-DO', { month: 'short' }).replace('.', '').toUpperCase();
      monthsMap.set(key, { key, label, salesAmount: 0, salesCount: 0, inquiriesCount: 0 });
    }

    db.sales.forEach((s) => {
      const d = new Date(s.soldAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        const entry = monthsMap.get(key);
        entry.salesAmount += Number(s.salePrice) || 0;
        entry.salesCount += 1;
      }
    });

    db.inquiries.forEach((inq) => {
      const d = new Date(inq.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        monthsMap.get(key).inquiriesCount += 1;
      }
    });

    // Brand breakdown
    const brandMap = new Map();
    db.vehicles.forEach((v) => {
      const current = brandMap.get(v.brand) || { brand: v.brand, count: 0, views: 0, valueRd: 0 };
      current.count += 1;
      current.views += Number(v.views) || 0;
      if (v.status !== 'Vendido') current.valueRd += Number(v.priceNumeric) || 0;
      brandMap.set(v.brand, current);
    });
    const byBrand = Array.from(brandMap.values()).sort((a, b) => b.count - a.count || b.views - a.views);

    // Top viewed vehicles
    const topViewed = [...db.vehicles]
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 6)
      .map((v) => ({
        id: v.id,
        label: `${v.brand} ${v.model}`,
        views: v.views || 0,
        priceNumeric: v.priceNumeric
      }));

    // Real alerts
    const alerts = [];
    db.inquiries
      .filter((i) => i.status === 'Nueva')
      .forEach((i) => {
        alerts.push({
          level: 'warning',
          title: `Consulta nueva pendiente: ${i.code}`,
          detail: `${i.clientName} solicita atención sobre ${i.vehicleTitle}.`,
          module: 'consultas'
        });
      });

    db.reservations
      .filter((r) => r.status === 'Activa')
      .forEach((r) => {
        alerts.push({
          level: 'info',
          title: `Reserva activa: ${r.vehicleTitle}`,
          detail: `${r.clientName} · Depósito RD$ ${Number(r.depositAmount).toLocaleString('en-US')}.`,
          module: 'reservas'
        });
      });

    db.vehicles
      .filter((v) => !v.published && v.status !== 'Vendido')
      .forEach((v) => {
        alerts.push({
          level: 'neutral',
          title: `Unidad oculta del catálogo público`,
          detail: `${v.title} (${v.sku}) está marcado como oculto.`,
          module: 'vehiculos'
        });
      });

    return ({
      kpis: {
        totalVehicles,
        availableVehicles,
        reservedVehicles,
        soldVehicles,
        registeredClients: db.clients.length,
        pendingInquiries,
        scheduledAppointments,
        periodSalesCount: periodSales.length,
        periodSalesRd: salesTotalRd,
        inventoryValueRd
      },
      showcaseVehicles: db.vehicles.slice(0, 12),
      charts: {
        statusDistribution,
        conditionDistribution,
        timeline: Array.from(monthsMap.values()),
        byBrand,
        topViewed
      },
      feeds: {
        latestVehicles: [...db.vehicles].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5),
        upcomingAppointments: db.appointments
          .filter((a) => a.status === 'Programada' || a.status === 'Confirmada')
          .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
          .slice(0, 5),
        pendingInquiriesList: db.inquiries
          .filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento')
          .slice(0, 5),
        recentActivity: db.auditLogs.slice(0, 6),
        alerts: alerts.slice(0, 6)
      }
    });
}
export function reports(db, query) {
    const days = parseInt(query.days, 10) || 365;
    const brand = String(query.brand || 'all').toLowerCase();
    const cutoff = new Date(Date.now() - days * 86400000);

    const sales = db.sales.filter((s) => {
      const inTime = new Date(s.soldAt) >= cutoff;
      const inBrand = brand === 'all' || (s.vehicleBrand || '').toLowerCase() === brand;
      return inTime && inBrand;
    });

    const vehicles = db.vehicles.filter((v) => brand === 'all' || v.brand.toLowerCase() === brand);
    const totalSalesRd = sales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const totalStockValueRd = vehicles.filter((v) => v.status !== 'Vendido').reduce((acc, v) => acc + (Number(v.priceNumeric) || 0), 0);

    return ({
      summary: {
        salesCount: sales.length,
        totalSalesRd,
        avgTicketRd: sales.length ? Math.round(totalSalesRd / sales.length) : 0,
        activeInventoryCount: vehicles.filter((v) => v.status !== 'Vendido').length,
        totalStockValueRd,
        inquiriesCount: db.inquiries.length,
        conversionRatePct: db.inquiries.length ? Math.round((sales.length / Math.max(db.inquiries.length, 1)) * 100) : 0
      },
      sales,
      vehicles
    });
}
