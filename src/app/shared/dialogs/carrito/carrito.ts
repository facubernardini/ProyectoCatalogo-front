import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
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
export class Carrito {
  public adminStore = inject(AdminStoreService);
  public cartService = inject(CartService);
  public authService = inject(AuthService);
  private pedidoRealizadoService = inject(PedidoRealizadoService);
  private toastService = inject(ToastService);
  private pedidosServiceBackend = inject(PedidosServiceBackend);
  private router = inject(Router);

  catalogo = this.adminStore.catalogo;

  public metodoEntrega = MetodoEntrega;

  nombreCliente = signal<string>('');
  direccionEnvio = signal<string>('');
  telefonoCliente = signal<string>('');

  isSubmitting = signal<boolean>(false);

  itemParaEliminar = signal<number | null>(null);
  private timeoutEliminar: any;

  constructor() {
    effect(() => {
      const cat = this.catalogo();
      if (cat) {
        this.cartService.setCatalogConfig(
          Number(cat.costo_envio ?? 0),
          Number(cat.envio_gratis_desde ?? 0),
          Number(cat.descuento_en_efectivo),
          Boolean(cat.envio_a_coordinar)
        );

        if (!cat.ofrece_envio && !cat.ofrece_correo_arg) {
          this.cartService.setDeliveryMethod(MetodoEntrega.RETIRO);
        }
      }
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
    this.cartService.setDeliveryMethod(metodo);

    if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      this.cartService.selectPaymentMethod(null);
    }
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
    const porcentajeEfectivo = this.cartService.catalogConfig()?.descuentoEfectivo;
    if (descuentoEfectivo > 0 && porcentajeEfectivo) {
      mensaje += `💸 Dto. pago en efectivo (${porcentajeEfectivo}%): *-$${descuentoEfectivo.toLocaleString('es-AR')}*\n`;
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
}