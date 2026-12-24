export interface BackofficeHistoricoDTO {
    montoBrutoTotal: number;
    pedidosTotales: number;
    ticketPromedio: number;
    ingresosSuscripciones: number;
}

export interface EvolucionDiariaBackofficeDTO {
    name: string;
    value: number;
    extra: {
        montoBruto: number;
        cantidadPedidos: number;
    };
}

export interface BackofficeMensualDTO {
    mes: number;
    anio: number;
    montoBruto: number;
    pedidosTotales: number;
    ticketPromedio: number;
    evolucionDiaria: EvolucionDiariaBackofficeDTO[];
}