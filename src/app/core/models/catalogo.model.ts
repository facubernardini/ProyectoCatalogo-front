import { TipoPlanEnum } from "src/app/shared/enums/tipo-plan.enum";
import { BannerPublicoDTO } from "./banner.model";

export enum TemaCatalogo {
  MIDNIGHT = 'MIDNIGHT',
  SUNSET = 'SUNSET',
  ZAFIRO = 'ZAFIRO',
  FOREST = 'FOREST',
  SAKURA = 'SAKURA',
  MATCHA = 'MATCHA',
  LAVANDA = 'LAVANDA',
  MINIMAL = 'MINIMAL',
  TERRACOTA = 'TERRACOTA',
  AQUA = 'AQUA'
}

export interface MedioPago {
  id: number;
  nombre: string;
  icono: string | null;
}

export type DiaSemana = 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes' | 'Sábado' | 'Domingo';

export interface HorarioDia {
  dia: DiaSemana;
  abierto: boolean;
  corrido: boolean;
  apertura: string;
  cierre: string;
  apertura2: string | null;
  cierre2: string | null;
}

export interface Rubro {
  id: number;
  nombre: string;
}

export interface RespuestaSlug {
  disponible: boolean;
  slugVerificado: string;
}

export interface Catalogo {
  id: number;
  nombre_tienda: string;
  frase_eslogan: string | null;
  slug: string;
  rubro_id: number;
  logo_tienda: string;
  tema: TemaCatalogo;
  color_personalizado: string | null;
  wpp_numero: string | null;
  instagram_usuario: string | null;

  datos_transferencia: DatosTransferencia | null;
  
  direccion: string | null;
  ciudad: string | null;

  minimo_compra: number;

  ofrece_envio: boolean;
  envio_a_coordinar: boolean;
  costo_envio: number | null;
  envio_gratis_desde: number | null;

  ofrece_correo_arg: boolean;
  cp_origen: string | null;
  ca_customer_id: string | null;
  plantilla_dimension_default_id: number | null;
  
  descuento_en_efectivo: number;
  permite_precio_contado_individual: boolean;

  horarios: HorarioDia[];

  permitir_ventas_sin_stock: boolean;
  
  medios_pago: MedioPago[];
  banners: BannerPublicoDTO[];

  plan_vendedor: TipoPlanEnum | null;
}

export interface DatosTransferencia {
  alias: string | null;
  cbu: string | null;
  titular: string | null;
  banco: string | null;
}