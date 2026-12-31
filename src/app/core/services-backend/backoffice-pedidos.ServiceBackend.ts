import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment.dev';
import { BackofficePedidosFiltros, BackofficePedidosResponseDTO } from '../models/backoffice/backoffice-pedidos.model';

@Injectable({
  providedIn: 'root',
})
export class BackofficePedidosServiceBackend {
    private http = inject(HttpClient);
    private baseUrl = `${environment.apiUrl}/admin/pedidos`;

    obtenerPedidos(filtros: BackofficePedidosFiltros = {}): Observable<BackofficePedidosResponseDTO> {
            let params = new HttpParams()
                .set('page', (filtros.page ?? 1).toString())
                .set('limit', (filtros.limit ?? 20).toString());

            if (filtros.catalogoId) {
                params = params.set('catalogoId', filtros.catalogoId.toString());
            }

            if (filtros.estado) {
                params = params.set('estado', filtros.estado);
            }

        return this.http.get<BackofficePedidosResponseDTO>(this.baseUrl, { params });
    }
}