import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, effect, untracked, OnDestroy } from '@angular/core';
import { Icon } from "@shared/components/icon";
import { CartService } from '@shared/services/cart.service';
import { PedidoRealizadoService } from '@shared/services/pedido-realizado.service';
import { SwipeDownDirective } from 'src/app/core/directives/swipe-down.directive';
import { SafeHtmlPipe } from 'src/app/core/pipes/safe-html.pipe';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { trigger, transition, style, animate } from '@angular/animations';
import { PedidosServiceBackend } from 'src/app/core/services-backend/pedidos.ServiceBackend';
import { CrearPedidoRequest } from 'src/app/core/models/pedido.model';
import { TipoPlanEnum } from '../../enums/tipo-plan.enum';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { MetodoEntrega } from '../../enums/metodo-entrega.enum';
import { Router } from '@angular/router';
import { CorreoArgentinoService } from 'src/app/core/services/correo-argentino.service';
import { DeliveredType } from '../../enums/correo-argentino.enum';
import { ResponseAgencyDTO } from 'src/app/core/models/correo-argentino/agencies.model';
import { RateDTO } from 'src/app/core/models/correo-argentino/rates.model';
import { Subscription } from 'rxjs';
import { MedioPago } from '../../enums/medio-pago.enum';

@Component({
  selector: 'app-carrito',
  standalone: true,
  imports: [Icon, SwipeDownDirective, SafeHtmlPipe, CommonModule],
  templateUrl: './carrito.html',
  styleUrl: './carrito.css',
  animations: [
    trigger('popAnimation', [
      transition(':decrement', [
        style({ transform: 'translateY(10px)', opacity: 0 }),
        animate('200ms ease-out', style({ transform: 'translateY(0)', opacity: 1 }))
      ]),
      
      transition(':increment', [
        style({ transform: 'translateY(-10px)', opacity: 0 }),
        animate('200ms ease-out', style({ transform: 'translateY(0)', opacity: 1 }))
      ])
    ]),
    trigger('popAnimationSimple', [
      transition(':increment, :decrement', [
        style({ opacity: 0 }),
        animate('250ms ease-in-out', style({ opacity: 1 }))
      ])
    ])
  ]
})
export class Carrito implements OnDestroy {
  public adminStore = inject(AdminStoreService);
  public cartService = inject(CartService);
  public authService = inject(AuthService);
  public correoArgentinoService = inject(CorreoArgentinoService);
  private pedidoRealizadoService = inject(PedidoRealizadoService);
  private toastService = inject(ToastService);
  private pedidosServiceBackend = inject(PedidosServiceBackend);
  private router = inject(Router);

  public readonly DeliveredType = DeliveredType;
  public readonly MedioPago = MedioPago;

  catalogo = this.adminStore.catalogo;

  imagenesCargadas = signal<Record<number, boolean>>({});
  imagenesConError = signal<Record<number, boolean>>({});

  public metodoEntrega = MetodoEntrega;

  nombreCliente = signal<string>('');
  direccionEnvio = signal<string>('');
  telefonoCliente = signal<string>('');

  isSubmitting = signal<boolean>(false);

  itemParaEliminar = signal<number | null>(null);
  private timeoutEliminar: any;

  // Estado UI del cotizador en el carrito
  cpInput = signal<string>(this.correoArgentinoService.codigoPostal());
  editandoCP = signal<boolean>(false);
  cargandoTarifas = signal<boolean>(false);
  errorTarifas = signal<string | null>(null);

  private recotizarTimeout: ReturnType<typeof setTimeout> | null = null;
  private cotizacionSub?: Subscription;
  private firmaAnterior = '';

  sucursalesDisponibles = signal<ResponseAgencyDTO[]>([]);
  cargandoSucursales = signal<boolean>(false);
  errorSucursales = signal<string | null>(null);
  private provinciaConsultada = signal<string | null>(null);

  enviosDomicilio = computed(() =>
    this.cartService.correoTarifas().filter(r => r.deliveredType === DeliveredType.D)
  );

  retirosSucursal = computed(() =>
    this.cartService.correoTarifas().filter(r => r.deliveredType === DeliveredType.S)
  );

  sucursalesCercanas = computed(() => {
    const cp = this.cartService.correoCpCotizado().replace(/\D/g, '').slice(0, 4);
    if (cp.length < 4) return [];
    return this.sucursalesDisponibles().filter(s => s.postalCode.includes(cp));
  });

  puedeVerPrecioEfectivo = computed(() =>
    !this.esCorreoArgentino() && this.cartService.ofrecePagoEfectivo()
  );

  private itemsFirma = computed(() =>
    this.cartService.items()
      .map(i => `${i.presentacionId}:${i.cantidad}`)
      .join('|')
  );

  ngOnDestroy() {
    this.cancelarRecotizacionPendiente();
  }

  constructor() {
    effect(() => {
      const cat = this.catalogo();
      if (cat) {
        this.cartService.setCatalogConfig(
          Number(cat.costo_envio ?? 0),
          Number(cat.envio_gratis_desde ?? 0),
          Number(cat.descuento_en_efectivo),
          Boolean(cat.envio_a_coordinar),
          Boolean(cat.permite_precio_contado_individual)
        );

        if (!cat.ofrece_envio && !cat.ofrece_correo_arg) {
          this.cartService.setDeliveryMethod(MetodoEntrega.RETIRO);
        }
      }
    });

    effect(() => {
      const abierto = this.cartService.isOpen();
      const esCorreo = this.esCorreoArgentino();
      const cat = this.catalogo();
      const firma = this.itemsFirma();

      if (!abierto || !esCorreo || !cat?.ofrece_correo_arg || !firma) {
        this.cancelarRecotizacionPendiente();
        if (!firma) this.firmaAnterior = '';
        return;
      }

      untracked(() => {
        const cp = (this.correoArgentinoService.codigoPostal() || this.cpInput()).trim();
        if (cp) this.cpInput.set(cp);

        const cambioCantidad = this.firmaAnterior !== '' && this.firmaAnterior !== firma;
        this.firmaAnterior = firma;

        if (cp.length < 4 || this.editandoCP()) return;

        if (cambioCantidad) {
          // Espera 450ms por si el usuario toca "+" varias veces seguidas
          this.programarRecotizacion(cp, 450);
        } else if (
          this.cartService.correoTarifas().length === 0 &&
          !this.cargandoTarifas() &&
          !this.errorTarifas()
        ) {
          // Primera cotización automática al abrir o elegir Correo Argentino con CP guardado
          this.cotizarCorreo(cp);
        }
      });
    });
  }

  esCorreoArgentino = computed(() =>
    this.cartService.deliveryMethod() === MetodoEntrega.ENVIO_CORREO_ARG
  );

  esFlujoLocal = computed(() => {
    const metodo = this.cartService.deliveryMethod();
    return metodo === MetodoEntrega.RETIRO || metodo === MetodoEntrega.ENVIO_LOCAL;
  });

  montoFaltante = computed(() => {
    const minimo = Number(this.catalogo()?.minimo_compra ?? 0);
    const precioProductos = this.cartService.priceAfterAllDiscounts();
    return Math.max(0, minimo - precioProductos);
  });

  puedeFinalizar = computed(() => {
    const tieneItems = this.cartService.totalItems() > 0;
    const cumpleMinimo = this.cartService.priceAfterAllDiscounts() >= (this.catalogo()?.minimo_compra ?? 0);
    const metodo = this.cartService.deliveryMethod();

    if (!tieneItems || !cumpleMinimo || !metodo) return false;

    if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      if (this.cargandoTarifas()) return false;
      const tarifa = this.cartService.correoTarifaSeleccionada();
      if (!tarifa) return false;
      if (tarifa.deliveredType === DeliveredType.S && !this.cartService.correoSucursalSeleccionada()) {
        return false;
      }
      return true;
    }

    const tienePago = this.cartService.selectedPaymentMethod() !== null;
    const nombreValido = this.nombreCliente().trim().length > 3;
    const telefonoValido = this.telefonoCliente().length === 10;
    const direccionValida = metodo === MetodoEntrega.ENVIO_LOCAL
      ? this.direccionEnvio().trim().length > 5
      : true;

    return tienePago && nombreValido && telefonoValido && direccionValida;
  });

  onImagenCargada(presentacionId: number) {
    this.imagenesCargadas.update(map => ({ ...map, [presentacionId]: true }));
  }

  onImagenError(presentacionId: number) {
    this.imagenesConError.update(map => ({ ...map, [presentacionId]: true }));
    this.imagenesCargadas.update(map => ({ ...map, [presentacionId]: true }));
  }

  manejarClickRestar(item: any) {
    if (item.cantidad > 1) {
      this.cartService.restarUno(item.presentacionId);
    } else {
      if (this.itemParaEliminar() === item.presentacionId) {
        this.cartService.restarUno(item.presentacionId);
        this.itemParaEliminar.set(null);
        clearTimeout(this.timeoutEliminar);
      } else {
        this.itemParaEliminar.set(item.presentacionId);
        
        clearTimeout(this.timeoutEliminar);
        this.timeoutEliminar = setTimeout(() => {
          this.itemParaEliminar.set(null);
        }, 3000);
      }
    }
  }

  manejarClickSumar(item: any) {
    if (!this.puedeIncrementar(item)) {
      this.toastService.show('Se alcanzó el límite de stock disponible', 'error');
      return;
    }

    if (this.itemParaEliminar() === item.presentacionId) {
      this.itemParaEliminar.set(null);
      clearTimeout(this.timeoutEliminar);
    }
    this.cartService.sumarUno(item.presentacionId);
  }

  puedeIncrementar(item: any): boolean {
    const permiteVentaSinStock = this.adminStore.catalogo()?.permitir_ventas_sin_stock ?? false;
    if (permiteVentaSinStock) return true;

    // Buscamos el producto y la presentación actual en el store
    const producto = this.adminStore.productos().find(p => p.id === item.productoId);
    const presentacion = producto?.presentaciones.find(p => p.id === item.presentacionId);

    // Si por alguna razón no lo encuentra o tiene stock infinito (null), lo dejamos pasar
    if (!presentacion || presentacion.stock === null) return true;

    return item.cantidad < presentacion.stock;
  }

  getPorcentaje(base: number, oferta: number): number {
    if (!base || base <= 0) return 0;
    return Math.round(((base - oferta) / base) * 100);
  }

  seleccionarMetodo(metodo: MetodoEntrega) {
    this.cancelarRecotizacionPendiente();
    this.editandoCP.set(false);
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.setDeliveryMethod(metodo);
  }

  seleccionarPago(mp: any, element: HTMLElement) {
    this.cartService.selectPaymentMethod(mp);
    setTimeout(() => {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  onTelefonoInput(event: Event) {
    const inputElement = event.target as HTMLInputElement;
    
    let valorLimpio = inputElement.value.replace(/[^0-9]/g, '');
    
    if (valorLimpio.length > 10) {
      valorLimpio = valorLimpio.substring(0, 10);
    }

    inputElement.value = valorLimpio;
    
    this.telefonoCliente.set(valorLimpio);
  }

  limpiarFormulario() {
    this.cartService.setDeliveryMethod(null as any);
    this.cartService.selectPaymentMethod(null as any);
    this.nombreCliente.set('');
    this.direccionEnvio.set('');
    this.telefonoCliente.set('');
    
    if (this.cartService.appliedCupon()) {
      this.cartService.removerCupon();
    }

    const cat = this.catalogo();
    if (cat && !cat.ofrece_envio && !cat.ofrece_correo_arg) {
      this.cartService.setDeliveryMethod(MetodoEntrega.RETIRO);
    }

    this.toastService.show('Se han limpiado tus datos', 'info');
  }

  finalizarPedido() {
    if (this.cartService.totalItems() === 0) {
      this.toastService.show('El carrito está vacío', 'error');
      return;
    }

    if (this.cartService.priceAfterAllDiscounts() < (this.catalogo()?.minimo_compra ?? 0)) {
      this.toastService.show('No superaste el mínimo de compra', 'error');
      return;
    }

    if (!this.cartService.deliveryMethod()) {
      this.toastService.show('Seleccioná un método de entrega', 'error');
      document.getElementById('seccion-entrega')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (this.esCorreoArgentino()) {
      const tarifa = this.cartService.correoTarifaSeleccionada();
      if (!tarifa) {
        this.toastService.show('Cotizá y elegí una opción de Correo Argentino', 'error');
        document.getElementById('seccion-correo')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (tarifa.deliveredType === DeliveredType.S && !this.cartService.correoSucursalSeleccionada()) {
        this.toastService.show('Seleccioná la sucursal de Correo Argentino', 'error');
        document.getElementById('seccion-correo')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      this.cartService.close();
      this.router.navigate(['/checkout']);
      return;
    }

    if (!this.cartService.selectedPaymentMethod()) {
      this.toastService.show('Seleccioná un método de pago', 'error');
      document.getElementById('seccion-pago')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (this.nombreCliente().trim().length <= 3) {
      this.toastService.show('Ingresá tu nombre y apellido', 'error');
      document.getElementById('seccion-datos')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (this.telefonoCliente().trim().length < 10) {
      this.toastService.show('Ingresá un número de teléfono válido', 'error');
      document.getElementById('seccion-datos')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (this.cartService.deliveryMethod() === MetodoEntrega.ENVIO_LOCAL && this.direccionEnvio().trim().length <= 5) {
      this.toastService.show('Ingresá la dirección de envío', 'error');
      document.getElementById('seccion-datos')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const items = this.cartService.items();
    const envio = this.cartService.deliveryMethod() === MetodoEntrega.ENVIO_LOCAL;
    const cupon = this.cartService.appliedCupon();
    const catalogoId = this.catalogo()?.id;
    const metodoPago = this.cartService.selectedPaymentMethod()?.nombre;
    const deliveryMethod = this.cartService.deliveryMethod() || this.metodoEntrega.RETIRO;

    if (!catalogoId) {
      this.toastService.show('Error al identificar el catálogo', 'error');
      return;
    }

    let costoEnvioFinal = 0;
    
    if (envio && this.catalogo()) {
      if (this.cartService.esEnvioGratis() || this.catalogo()?.envio_a_coordinar) {
        costoEnvioFinal = 0;
      } else {
        costoEnvioFinal = Number(this.catalogo()?.costo_envio) || 0;
      }
    }

    const esPlanBasico = this.catalogo()?.plan_vendedor === TipoPlanEnum.BASICO;

    this.isSubmitting.set(true);

    if (esPlanBasico){
      this.enviarWhatsappYLimpiarCarrito(null, items, envio, cupon);
      this.isSubmitting.set(false);
    }
    else{
      const quedoACoordinar = envio 
        ? (!!this.catalogo()?.envio_a_coordinar && !this.cartService.esEnvioGratis()) 
        : false;

      const payload: CrearPedidoRequest = {
        catalogo_id: Number(catalogoId),
        comprador_nombre: this.nombreCliente().trim(),
        comprador_direccion: envio ? this.direccionEnvio().trim() : null,
        comprador_telefono: this.telefonoCliente() ? this.telefonoCliente() : null,
        metodo_entrega: deliveryMethod,
        envio_a_coordinar: quedoACoordinar,
        costo_envio: costoEnvioFinal,
        metodo_pago: String(metodoPago),
        cupon_codigo: (cupon && this.cartService.discountAmount() > 0) ? cupon.codigo : null,
        productos: items.map(item => ({
          producto_id: item.productoId,
          presentacion_id: item.presentacionId,
          cantidad: item.cantidad
        }))
      };

      this.pedidosServiceBackend.registrarPedido(payload).subscribe({
        next: (response) => {
          const numeroPedidoFormateado = `#${response.numero_pedido}`;
          this.enviarWhatsappYLimpiarCarrito(numeroPedidoFormateado, items, envio, cupon);
          this.isSubmitting.set(false);
        },
        error: (err) => {
          console.error('Error al registrar pedido', err);
          this.toastService.show('Ups! Algo salió mal, vuelve a intentarlo', 'error');
          this.isSubmitting.set(false);
        }
      });
    }
  }

  private enviarWhatsappYLimpiarCarrito(numeroPedido: string | null, items: any[], envio: boolean, cupon: any) {
    let mensaje = '';
    
    if (numeroPedido) {
        mensaje = `🛎️ NUEVO PEDIDO ${numeroPedido} de *${this.nombreCliente().trim()}*\n\n`;
    } else {
        mensaje = `🛎️ NUEVO PEDIDO de *${this.nombreCliente().trim()}*\n\n`;
    }

    if (envio) {
      mensaje += `🛵 Envío a domicilio: *${this.direccionEnvio().trim()}*\n`;
    } else {
      mensaje += `🏪 Retiro en el local\n`;
    }

    mensaje += `💵 Medio de pago: *${this.cartService.selectedPaymentMethod()?.nombre}*\n\n`;

    // Productos
    mensaje += `🛒 *Detalle del pedido*\n`;
    mensaje += ` ────────────────\n`;
    items.forEach(item => {
      const subtotalItem = item.precio * item.cantidad;
      let lineaItem = `• ${item.cantidad} x ${item.nombre} (${item.unidad}): *$${subtotalItem.toLocaleString('es-AR')}*`;
      if (item.cantidad >= 2) {
        lineaItem += ` _($${item.precio.toLocaleString('es-AR')} c/u)_`; 
      }
      mensaje += lineaItem + `\n`;
    });
    mensaje += ` ────────────────\n\n`;

    // Resumen
    mensaje += `🧾 *Resumen de cuenta*\n`;
    mensaje += `🛍️ Productos: *$${this.cartService.subtotalPrice().toLocaleString('es-AR')}*\n`;

    if (cupon && this.cartService.discountAmount() > 0) {
      mensaje += `🎟️ Cupón (${cupon.codigo}): *-$${this.cartService.discountAmount().toLocaleString('es-AR')}*\n`;
    }

    const descuentoEfectivo = this.cartService.cashDiscountAmount();
    const desgloseEfectivo = this.cartService.desgloseEfectivo();
    if (descuentoEfectivo > 0) {
      const etiquetaPorcentaje =
        !desgloseEfectivo.tieneDescuentoIndividual && desgloseEfectivo.porcentajeGlobal > 0
          ? ` (${desgloseEfectivo.porcentajeGlobal}%)`
          : '';
      mensaje += `💸 Dto. pago en efectivo${etiquetaPorcentaje}: *-$${Math.round(descuentoEfectivo).toLocaleString('es-AR')}*\n`;
    }

    if (envio) {
      if (this.cartService.esEnvioGratis()) {
        mensaje += `🛵 Costo de envío: *Bonificado*\n`;
      } else if (this.catalogo()?.envio_a_coordinar) {
        mensaje += `🛵 Costo de envío: *A coordinar*\n`;
      } else {
        const costoEnvioSeguro = Number(this.catalogo()?.costo_envio || 0);
        mensaje += `🛵 Costo de envío: *$${costoEnvioSeguro.toLocaleString('es-AR')}*\n`;
      }
    }

    mensaje += `\n💰 *TOTAL:   $${this.cartService.totalFinal().toLocaleString('es-AR')}*`;

    // Ejecutamos las acciones finales
    const phone = this.catalogo()?.wpp_numero;

    const ua = navigator.userAgent || navigator.vendor || (window as any).opera;
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    
    const url = `https://api.whatsapp.com/send?phone=549${phone}&text=${encodeURIComponent(mensaje)}`;

    if (isIOS) {
      const urlIOS = `https://wa.me/549${phone}?text=${encodeURIComponent(mensaje)}`;
      window.location.href = urlIOS;
    } else {
      window.open(url, '_blank');
    }

    this.cartService.limpiarCarrito(true);
    this.nombreCliente.set('');
    this.direccionEnvio.set('');
    this.telefonoCliente.set('');

    setTimeout(() => {
      this.pedidoRealizadoService.open(url); 
    }, 2000);
  }

  // Correo
  onCPInput(event: Event) {
    const valor = (event.target as HTMLInputElement).value.replace(/[^0-9a-zA-Z]/g, '');
    this.cpInput.set(valor);
  }

  editarCP() {
    this.cancelarRecotizacionPendiente();
    this.editandoCP.set(true);
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.limpiarCotizacionCorreo();
  }

  cotizarCorreo(cpForzado?: string) {
    const cp = (cpForzado ?? this.cpInput()).trim();
    if (cp.length < 4) {
      this.errorTarifas.set('Ingresá un código postal válido.');
      this.cargandoTarifas.set(false);
      return;
    }

    const slug = this.catalogo()?.slug;
    if (!slug) return;

    if (this.recotizarTimeout) {
      clearTimeout(this.recotizarTimeout);
      this.recotizarTimeout = null;
    }
    this.cotizacionSub?.unsubscribe();

    this.editandoCP.set(false);
    this.cargandoTarifas.set(true);
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.limpiarCotizacionCorreo();

    const provinciaInferida = this.correoArgentinoService.inferirProvinciaPorCP(cp);

    this.cotizacionSub = this.correoArgentinoService
      .cotizarCarrito(slug, cp, this.cartService.items(), this.adminStore.productos())
      .subscribe({
        next: (res) => {
          this.cargandoTarifas.set(false);
          this.firmaAnterior = this.itemsFirma();

          if (res.rates.length > 0) {
            this.cartService.setCotizacionCorreo(cp, provinciaInferida, res.rates, res.dimensions);
          } else {
            this.errorTarifas.set('No hay opciones de envío disponibles para este código postal.');
          }
        },
        error: (err) => {
          this.cargandoTarifas.set(false);
          this.errorTarifas.set(
            err.error?.message || err.error?.error || err.message || 'Error al cotizar el envío.'
          );
        },
      });
  }

  seleccionarTarifaCorreo(tarifa: RateDTO) {
    this.cartService.selectTarifaCorreo(tarifa);
    this.errorSucursales.set(null);

    if (tarifa.deliveredType === DeliveredType.S) {
      const prov =
        this.cartService.correoProvincia() ??
        this.correoArgentinoService.inferirProvinciaPorCP(this.cartService.correoCpCotizado());

      if (prov) {
        this.cartService.setProvinciaCorreo(prov);
        this.cargarSucursales(prov);
      }
    }
  }

  cargarSucursales(codigoProvincia: string) {
    const slug = this.catalogo()?.slug;
    const prov = codigoProvincia.trim().toUpperCase();
    if (!slug || prov.length !== 1) return;

    if (this.provinciaConsultada() === prov && this.sucursalesDisponibles().length > 0) {
      const cercanas = this.sucursalesCercanas();
      if (cercanas.length === 1) {
        this.cartService.selectSucursalCorreo(cercanas[0]);
      }
      return;
    }

    this.cargandoSucursales.set(true);
    this.errorSucursales.set(null);
    this.sucursalesDisponibles.set([]);

    this.correoArgentinoService.obtenerSucursales(slug, prov).subscribe({
      next: (sucursales) => {
        this.cargandoSucursales.set(false);
        this.provinciaConsultada.set(prov);
        this.sucursalesDisponibles.set(sucursales);

        const cercanas = this.sucursalesCercanas();
        if (cercanas.length === 1) {
          this.cartService.selectSucursalCorreo(cercanas[0]);
        }
      },
      error: (err) => {
        this.cargandoSucursales.set(false);
        this.errorSucursales.set(err.error?.message || err.error?.error || 'Error al obtener las sucursales.');
      },
    });
  }

  onSucursalChange(event: Event) {
    const code = (event.target as HTMLSelectElement).value;
    const encontrada = this.sucursalesDisponibles().find(s => s.code === code) ?? null;
    this.cartService.selectSucursalCorreo(encontrada);
  }

  private cancelarRecotizacionPendiente() {
    if (this.recotizarTimeout) {
      clearTimeout(this.recotizarTimeout);
      this.recotizarTimeout = null;
    }
    this.cotizacionSub?.unsubscribe();
    this.cotizacionSub = undefined;
    this.cargandoTarifas.set(false);
  }

  private programarRecotizacion(cp: string, delayMs: number) {
    if (this.recotizarTimeout) {
      clearTimeout(this.recotizarTimeout);
    }
    this.cotizacionSub?.unsubscribe();
    this.cotizacionSub = undefined;

    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cargandoTarifas.set(true);

    this.recotizarTimeout = setTimeout(() => {
      this.recotizarTimeout = null;
      this.cotizarCorreo(cp);
    }, delayMs);
  }
}