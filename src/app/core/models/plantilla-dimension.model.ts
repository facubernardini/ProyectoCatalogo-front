import { Producto } from "./producto.model";

export interface PlantillaDimensionDTO {
    id: number;
    catalogo_id: number;
    
    nombre: string;
    peso_gr: number;
    alto_cm: number;
    ancho_cm: number;
    largo_cm: number;
}

export interface PlantillaDimensionSoftDTO {
    peso_gr: number;
    alto_cm: number;
    ancho_cm: number;
    largo_cm: number;
}

export interface AsignarPlantillaCategoriaRequest {
    categoria_id: number;
    producto_ids: number[];
}

export interface AsignarPlantillaCategoriaResponse {
    actualizados: number;
    presentaciones_limpiadas: number;
}

export interface ConflictoPlantillaProducto {
    producto: Producto;
    plantillaActualNombre: string | null;
    mismaPlantilla: boolean;
    cantPresentacionesConPlantilla: number;
}