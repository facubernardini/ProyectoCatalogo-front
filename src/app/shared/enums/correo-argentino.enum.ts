export enum DeliveredType {
  D = 'D',
  S = 'S',
}

export enum ProductType {
  CP = 'CP', // Paq.ar Clásico
  EP = 'EP', // Paq.ar Expreso
}

export enum AgencyServiceType {
  PACKAGE_RECEPTION = 'package_reception',
  PICKUP_AVAILABILITY = 'pickup_availability',
}

export enum CodigoProvincia {
  SALTA = 'A',
  BUENOS_AIRES = 'B',
  CABA = 'C',
  SAN_LUIS = 'D',
  ENTRE_RIOS = 'E',
  LA_RIOJA = 'F',
  SANTIAGO_DEL_ESTERO = 'G',
  CHACO = 'H',
  SAN_JUAN = 'J',
  CATAMARCA = 'K',
  LA_PAMPA = 'L',
  MENDOZA = 'M',
  MISIONES = 'N',
  FORMOSA = 'P',
  NEUQUEN = 'Q',
  RIO_NEGRO = 'R',
  SANTA_FE = 'S',
  TUCUMAN = 'T',
  CHUBUT = 'U',
  TIERRA_DEL_FUEGO = 'V',
  CORRIENTES = 'W',
  CORDOBA = 'X',
  JUJUY = 'Y',
  SANTA_CRUZ = 'Z'
}

// PARA MOSTRAR EN EL FORMULARIO
export interface ProvinciaOption {
  codigo: CodigoProvincia;
  nombre: string;
}

export const PROVINCIAS_CORREO_ARG: readonly ProvinciaOption[] = [
  { codigo: CodigoProvincia.BUENOS_AIRES, nombre: 'Buenos Aires' },
  { codigo: CodigoProvincia.CATAMARCA, nombre: 'Catamarca' },
  { codigo: CodigoProvincia.CHACO, nombre: 'Chaco' },
  { codigo: CodigoProvincia.CHUBUT, nombre: 'Chubut' },
  { codigo: CodigoProvincia.CABA, nombre: 'Ciudad Autónoma de Buenos Aires' },
  { codigo: CodigoProvincia.CORDOBA, nombre: 'Córdoba' },
  { codigo: CodigoProvincia.CORRIENTES, nombre: 'Corrientes' },
  { codigo: CodigoProvincia.ENTRE_RIOS, nombre: 'Entre Ríos' },
  { codigo: CodigoProvincia.FORMOSA, nombre: 'Formosa' },
  { codigo: CodigoProvincia.JUJUY, nombre: 'Jujuy' },
  { codigo: CodigoProvincia.LA_PAMPA, nombre: 'La Pampa' },
  { codigo: CodigoProvincia.LA_RIOJA, nombre: 'La Rioja' },
  { codigo: CodigoProvincia.MENDOZA, nombre: 'Mendoza' },
  { codigo: CodigoProvincia.MISIONES, nombre: 'Misiones' },
  { codigo: CodigoProvincia.NEUQUEN, nombre: 'Neuquén' },
  { codigo: CodigoProvincia.RIO_NEGRO, nombre: 'Río Negro' },
  { codigo: CodigoProvincia.SALTA, nombre: 'Salta' },
  { codigo: CodigoProvincia.SAN_JUAN, nombre: 'San Juan' },
  { codigo: CodigoProvincia.SAN_LUIS, nombre: 'San Luis' },
  { codigo: CodigoProvincia.SANTA_CRUZ, nombre: 'Santa Cruz' },
  { codigo: CodigoProvincia.SANTA_FE, nombre: 'Santa Fe' },
  { codigo: CodigoProvincia.SANTIAGO_DEL_ESTERO, nombre: 'Santiago del Estero' },
  { codigo: CodigoProvincia.TIERRA_DEL_FUEGO, nombre: 'Tierra del Fuego' },
  { codigo: CodigoProvincia.TUCUMAN, nombre: 'Tucumán' },
];