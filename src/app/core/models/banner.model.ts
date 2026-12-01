// ==========================================
//  ENTRADA (Request Contracts)
// ==========================================

export interface CrearBannerRequest {
  titulo?: string | null;
  imagen_desktop?: string | null;
  imagen_mobile?: string | null;
  categoria_id?: number | null;
  activo?: boolean;
}

export interface ActualizarBannerRequest {
  titulo?: string | null;
  imagen_desktop?: string | null;
  imagen_mobile?: string | null;
  categoria_id?: number | null;
  activo?: boolean;
}

export interface ReordenarBannersRequest {
  bannerIds: number[];
}

// ==========================================
//  SALIDA (Response DTOs)
// ==========================================

export interface BannerAdminDTO {
  id: number;
  titulo: string | null;
  imagen_desktop: string | null;
  imagen_mobile: string | null;
  categoria_id: number | null;
  categoria_nombre: string | null;
  orden: number;
  activo: boolean;
  createdAt: string;
}

export interface BannerPublicoDTO {
  id: number;
  titulo: string | null;
  imagen_desktop: string | null;
  imagen_mobile: string | null;
  categoria_id: number | null;
  orden: number;
}

// ==========================================
//  UI / FORMULARIO (FormData)
// ==========================================

export interface BannerFormData {
  id?: number;
  titulo: string;
  imagen_desktop: string | null;
  imagen_mobile: string | null;
  categoria_id: number | null;
  activo: boolean;
  /** Archivos locales seleccionados antes de subir a R2 */
  archivo_desktop?: File | null;
  archivo_mobile?: File | null;
}