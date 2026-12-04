import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from 'src/environments/environment.dev';
import { Observable } from 'rxjs';
import { CrearPedidoRequest, PedidoResponse, EstadoPago, EstadoPedido, PaginatedResponse, PedidoDTO, PedidoDetalleDTO } from '../models/pedido.model';

@Injectable({
    providedIn: 'root'
})
export class PedidosServiceBackend {
    private http = inject(HttpClient);
    private API_URL = environment.apiUrl;

    registrarPedido(pedidoData: CrearPedidoRequest): Observable<PedidoResponse> {
        return this.http.post<PedidoResponse>(`${this.API_URL}/public/pedidos/registrar-pedido`, pedidoData);
    }

    registrarPedidoManual(pedidoData: CrearPedidoRequest): Observable<PedidoDTO> {
        return this.http.post<PedidoDTO>(`${this.API_URL}/seller/pedidos/registrar-pedido-manual`, pedidoData);
    }

    obtenerPedidoPublico(slug: string, id: string): Observable<PedidoDetalleDTO> {
        return this.http.get<PedidoDetalleDTO>(`${this.API_URL}/public/pedidos/${id}`, {
            params: { slug }
        });
    }

    obtenerPedidosActivos(): Observable<PedidoDTO[]> {
        return this.http.get<PedidoDTO[]>(`${this.API_URL}/seller/pedidos/pedidos-activos`);
    }

    getHistorialPedidos(
        catalogoId: number, 
        page: number = 1, 
        limit: number = 15, 
        search: string = ''
    ): Observable<PaginatedResponse<PedidoDTO>> {
        
        let params = new HttpParams()
            .set('catalogo_id', catalogoId)
            .set('page', page)
            .set('limit', limit);

        if (search) {
            params = params.set('search', search);
        }

        return this.http.get<PaginatedResponse<PedidoDTO>>(`${this.API_URL}/seller/pedidos/historial`, { params });
    }

    editarPedido(id: string, datos: Partial<PedidoDTO>) {
        return this.http.put<PedidoDTO>(`${this.API_URL}/seller/pedidos/${id}`, datos);
    }

    cambiarEstadoPedido(id: string, nuevoEstado: EstadoPedido, trackingNumber?: string) {
        return this.http.patch<PedidoDTO>(`${this.API_URL}/seller/pedidos/${id}/estado`, {
            estado: nuevoEstado,
            ...(trackingNumber ? { tracking_number: trackingNumber } : {})
        });
    }

    cambiarEstadoPago(id: string, nuevoEstadoPago: EstadoPago): Observable<any> {
        return this.http.patch(`${this.API_URL}/seller/pedidos/${id}/estado-pago`, { estado_pago: nuevoEstadoPago });
    }

    importarEnvioCorreoArg(id: string): Observable<PedidoDTO> {
        return this.http.post<PedidoDTO>(`${this.API_URL}/seller/pedidos/${id}/importar-correo`, {});
    }

}