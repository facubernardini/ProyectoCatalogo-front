import { Injectable, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { Observable, throwError, map } from 'rxjs';
import { CorreoArgentinoServiceBackend } from '../services-backend/correo-argentino.ServiceBackend';
import { PublicShippingRequestDTO, RateDTO, ResponseRatesDTO } from '../models/correo-argentino/rates.model';
import { Producto } from '../models/producto.model';
import { CartItem } from '../models/cartItem.model';
import { ResponseAgencyDTO, PublicAgenciesRequestDTO } from '../models/correo-argentino/agencies.model';
import { AgencyServiceType, CodigoProvincia } from 'src/app/shared/enums/correo-argentino.enum';
import { APP_CONFIG } from 'src/app/shared/constants/app.constants';
import { isPlatformBrowser } from '@angular/common';
import { PlantillaDimensionDTO } from '../models/plantilla-dimension.model';

@Injectable({
  providedIn: 'root'
})
export class CorreoArgentinoService {
  private correoArgentinoServiceBackend = inject(CorreoArgentinoServiceBackend);

  private platformId = inject(PLATFORM_ID);
  private readonly CP_STORAGE_KEY = APP_CONFIG.CP_STORAGE_KEY;

  codigoPostal = signal<string>(this.leerCPInicial());

  constructor() {
    effect(() => {
      const cp = this.codigoPostal().trim();
      if (!isPlatformBrowser(this.platformId)) return;

      if (cp) {
        localStorage.setItem(this.CP_STORAGE_KEY, cp);
      } else {
        localStorage.removeItem(this.CP_STORAGE_KEY);
      }
    });
  }

  private leerCPInicial(): string {
    if (isPlatformBrowser(this.platformId)) {
      return localStorage.getItem(this.CP_STORAGE_KEY) || '';
    }
    return '';
  }

  actualizarCodigoPostal(cp: string): void {
    this.codigoPostal.set(String(cp ?? '').trim());
  }

  limpiarCodigoPostal(): void {
    this.codigoPostal.set('');
  }

  private obtenerProductosSinCorreo(
    itemsCarrito: CartItem[],
    productosTotales: Producto[]
  ): Producto[] {
    const noPermitidos: Producto[] = [];
    const agregados = new Set<number>();

    for (const item of itemsCarrito) {
      const producto = productosTotales.find(p => p.id === item.productoId);
      if (producto && producto.permite_envio_correo === false && !agregados.has(producto.id)) {
        agregados.add(producto.id);
        noPermitidos.push(producto);
      }
    }

    return noPermitidos;
  }

  cotizarEnvio(
    slugTienda: string,
    cpDestino: string,
    cantidad: number,
    producto: Producto,
    presentacionActiva?: any
  ): Observable<RateDTO[]> {
    if (producto.permite_envio_correo === false) {
      return throwError(() => new Error(`"${producto.nombre}" no está disponible para envío por Correo Argentino.`));
    }

    const cpLimpio = String(cpDestino ?? '').trim();
    if (cpLimpio.length < 4) {
      return throwError(() => new Error('Ingresá un código postal válido.'));
    }

    const dimensiones = presentacionActiva?.plantilla || producto.plantilla;
    if (!dimensiones) {
      return throwError(() => new Error('Este producto no tiene dimensiones configuradas.'));
    }

    this.actualizarCodigoPostal(cpLimpio);

    const payload: PublicShippingRequestDTO = {
      postalCodeDestination: cpLimpio,
      dimensions: [
        {
          weight: Number(dimensiones.peso_gr),
          height: Number(dimensiones.alto_cm),
          width: Number(dimensiones.ancho_cm),
          length: Number(dimensiones.largo_cm),
          quantity: Number(cantidad)
        }
      ]
    };

    return this.correoArgentinoServiceBackend.cotizarEnvio(slugTienda, payload).pipe(
      map((res: ResponseRatesDTO) => this.mapearOpciones(res.rates || []))
    );
  }

  cotizarCarrito(
    slugTienda: string,
    cpDestino: string,
    itemsCarrito: CartItem[],
    productosTotales: Producto[],
    plantillaDefaultCatalogo?: PlantillaDimensionDTO | null
  ): Observable<ResponseRatesDTO> {
    const sinCorreo = this.obtenerProductosSinCorreo(itemsCarrito, productosTotales);
    
    if (sinCorreo.length > 0) {
      const nombres = sinCorreo.map(p => p.nombre).join(', ');
      return throwError(() => new Error(`Los siguientes productos no se pueden enviar por Correo Argentino: ${nombres}.`));
    }

    const cpLimpio = String(cpDestino ?? '').trim();
    if (cpLimpio.length < 4) {
      return throwError(() => new Error('Ingresá un código postal válido.'));
    }

    if (!itemsCarrito || itemsCarrito.length === 0) {
      return throwError(() => new Error('No hay productos en el carrito para cotizar.'));
    }

    const dimensionesArray = itemsCarrito.map(item => {
      const producto = productosTotales.find(p => p.id === item.productoId);
      const presentacion = producto?.presentaciones?.find((p: any) => p.id === item.presentacionId);
      const dimensiones = presentacion?.plantilla || producto?.plantilla || plantillaDefaultCatalogo;

      return {
        weight: Number(dimensiones?.peso_gr ?? 0),
        height: Number(dimensiones?.alto_cm ?? 0),
        width: Number(dimensiones?.ancho_cm ?? 0),
        length: Number(dimensiones?.largo_cm ?? 0),
        quantity: Number(item.cantidad),
      };
    });

    this.actualizarCodigoPostal(cpLimpio);

    const payload: PublicShippingRequestDTO = {
      postalCodeDestination: cpLimpio,
      dimensions: dimensionesArray,
    };

    return this.correoArgentinoServiceBackend.cotizarEnvio(slugTienda, payload).pipe(
      map((res: ResponseRatesDTO) => ({
        ...res,
        rates: this.mapearOpciones(res.rates || []),
      }))
    );
  }

  private mapearOpciones(rates: any[]): RateDTO[] {
    return rates
      .map(rate => ({
        deliveredType: rate.deliveredType,
        productType: rate.productType,
        productName: rate.productName || '',
        price: Number(rate.price ?? 0),
        deliveryTimeMin: String(rate.deliveryTimeMin ?? ''),
        deliveryTimeMax: String(rate.deliveryTimeMax ?? '')
      }))
      .sort((a, b) => a.price - b.price);
  }

  obtenerSucursales(
    slugTienda: string,
    provinceCode: string,
    services: AgencyServiceType = AgencyServiceType.PICKUP_AVAILABILITY
  ): Observable<ResponseAgencyDTO[]> {
    const codigoProvincia = String(provinceCode).trim().toUpperCase();

    if (!codigoProvincia || codigoProvincia.length !== 1) {
      return throwError(() => new Error('Seleccioná una provincia válida.'));
    }

    const payload: PublicAgenciesRequestDTO = {
      provinceCode: codigoProvincia,
      services
    };

    return this.correoArgentinoServiceBackend.obtenerSucursales(slugTienda, payload);
  }

  inferirProvinciaPorCP(cpRaw: string): CodigoProvincia | null {
    const cp = Number(String(cpRaw ?? '').replace(/\D/g, '').slice(0, 4));
    if (!cp || isNaN(cp)) return null;

    if (cp >= 1000 && cp <= 1499) return CodigoProvincia.CABA;
    if (cp >= 6300 && cp <= 6399) return CodigoProvincia.LA_PAMPA;
    if ((cp >= 1600 && cp <= 1999) || (cp >= 2700 && cp <= 2999) || (cp >= 6000 && cp <= 8199)) return CodigoProvincia.BUENOS_AIRES;
    if ((cp >= 2000 && cp <= 2699) || (cp >= 3000 && cp <= 3099)) return CodigoProvincia.SANTA_FE;
    if (cp >= 3100 && cp <= 3299) return CodigoProvincia.ENTRE_RIOS;
    if (cp >= 3300 && cp <= 3399) return CodigoProvincia.MISIONES;
    if (cp >= 3400 && cp <= 3499) return CodigoProvincia.CORRIENTES;
    if ((cp >= 3500 && cp <= 3599) || (cp >= 3700 && cp <= 3799)) return CodigoProvincia.CHACO;
    if (cp >= 3600 && cp <= 3699) return CodigoProvincia.FORMOSA;
    if (cp >= 4000 && cp <= 4199) return CodigoProvincia.TUCUMAN;
    if (cp >= 4200 && cp <= 4399) return CodigoProvincia.SANTIAGO_DEL_ESTERO;
    if (cp >= 4400 && cp <= 4599) return CodigoProvincia.SALTA;
    if (cp >= 4600 && cp <= 4699) return CodigoProvincia.JUJUY;
    if (cp >= 4700 && cp <= 4799) return CodigoProvincia.CATAMARCA;
    if (cp >= 5000 && cp <= 5299) return CodigoProvincia.CORDOBA;
    if (cp >= 5300 && cp <= 5399) return CodigoProvincia.LA_RIOJA;
    if (cp >= 5400 && cp <= 5499) return CodigoProvincia.SAN_JUAN;
    if (cp >= 5500 && cp <= 5699) return CodigoProvincia.MENDOZA;
    if (cp >= 5700 && cp <= 5899) return CodigoProvincia.SAN_LUIS;
    if (cp >= 8300 && cp <= 8399) return CodigoProvincia.NEUQUEN;
    if (cp >= 8400 && cp <= 8599) return CodigoProvincia.RIO_NEGRO;
    if (cp >= 9000 && cp <= 9299) return CodigoProvincia.CHUBUT;
    if (cp >= 9300 && cp <= 9409) return CodigoProvincia.SANTA_CRUZ;
    if (cp >= 9410 && cp <= 9429) return CodigoProvincia.TIERRA_DEL_FUEGO;

    return null;
  }
}