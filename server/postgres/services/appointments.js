import {fail} from './util.js';

export function appointmentType(value) {
    const types = {
        'Prueba de Manejo': 'TEST_DRIVE_PRIVADO',
        'Visita Privada': 'VISITA_PRIVADA',
        'Entrega de Vehículo': 'ENTREGA_LLAVES',
        'Entrega de Llaves': 'ENTREGA_LLAVES',
        'Entrega de Unidad': 'ENTREGA_LLAVES',
        'Seguimiento': 'SEGUIMIENTO',
        'Inspección Técnica Atelier': 'INSPECCION_TECNICA'
    };

    if (!Object.hasOwn(types, value)) {
        throw fail(400, 'Tipo de encuentro inválido');
    }

    return types[value];
}



const appointmentStatuses={'Programada':'SOLICITADA','Confirmada':'CONFIRMADA','Reprogramada':'SOLICITADA','Completada':'COMPLETADA','Cancelada':'CANCELADA'};
export function appointmentStatus(value) {
    if (!Object.hasOwn(appointmentStatuses, value)) throw fail(400, 'Estado inválido');
    return appointmentStatuses[value];
}
