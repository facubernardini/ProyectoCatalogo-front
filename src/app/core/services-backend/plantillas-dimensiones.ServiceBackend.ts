import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from 'src/environments/environment.dev';
import { AsignarPlantillaCategoriaRequest, AsignarPlantillaCategoriaResponse, PlantillaDimensionDTO } from '../models/plantilla-dimension.model';

@Injectable({
  providedIn: 'root'
})
export class PlantillasDimensionesServiceBackend {
    private http = inject(HttpClient);
    private API_URL = environment.apiUrl;

    getPlantillasByCatalogo(catalogo_id: number) {
        return this.http.get<PlantillaDimensionDTO[]>(`${this.API_URL}/seller/plantillas-dimensiones/${catalogo_id}`);
    }

    asignarACategoria(plantillaId: number, payload: AsignarPlantillaCategoriaRequest) {
        return this.http.post<AsignarPlantillaCategoriaResponse>(
            `${this.API_URL}/seller/plantillas-dimensiones/${plantillaId}/asignar-categoria`,
            payload
        );
    }

    marcarComoDefault(plantillaId: number) {
        return this.http.patch<{ plantilla_dimension_default_id: number }>(
            `${this.API_URL}/seller/plantillas-dimensiones/${plantillaId}/default`,
            {}
        );
    }

    createPlantilla(payload: Partial<PlantillaDimensionDTO>) {
        return this.http.post<PlantillaDimensionDTO>(`${this.API_URL}/seller/plantillas-dimensiones`, payload);
    }

    updatePlantilla(id: number, payload: Partial<PlantillaDimensionDTO>) {
        return this.http.put<PlantillaDimensionDTO>(`${this.API_URL}/seller/plantillas-dimensiones/${id}`, payload);
    }

    deletePlantilla(id: number) {
        return this.http.delete<void>(`${this.API_URL}/seller/plantillas-dimensiones/${id}`);
    }
}