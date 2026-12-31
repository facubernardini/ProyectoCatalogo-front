import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment.dev';
import { BackofficeHistoricoDTO, BackofficeMensualDTO } from '../models/backoffice/backoffice-estadisticas.model';

@Injectable({
  providedIn: 'root',
})
export class BackofficeEstadisticasServiceBackend {
    private http = inject(HttpClient);
    private baseUrl = `${environment.apiUrl}/admin/estadisticas`;

    obtenerHistorico(): Observable<BackofficeHistoricoDTO> {
        return this.http.get<BackofficeHistoricoDTO>(`${this.baseUrl}/historico`);
    }

    obtenerMensual(mes: number, anio: number): Observable<BackofficeMensualDTO> {
        const params = new HttpParams()
            .set('mes', mes.toString())
            .set('anio', anio.toString());

        return this.http.get<BackofficeMensualDTO>(`${this.baseUrl}/mensual`, { params });
    }
}