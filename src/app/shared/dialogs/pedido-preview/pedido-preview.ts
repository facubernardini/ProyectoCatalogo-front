import { Component, computed, inject, OnInit, OnDestroy, signal, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Icon } from "@shared/components/icon";
import { EstadoPedido, PedidoDTO } from 'src/app/core/models/pedido.model';
import { PedidoPreviewService } from '../../services/pedido-preview.service';
import { SwipeDownDirective } from 'src/app/core/directives/swipe-down.directive';
import { MEDIO_PAGO_ICONS, MedioPago } from '../../enums/medio-pago.enum';
import { METODO_ENTREGA_ICONS, MetodoEntrega } from '../../enums/metodo-entrega.enum';
import { CodigoProvincia, DeliveredType, ProductType } from '../../enums/correo-argentino.enum';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { trigger, transition, style, animate } from '@angular/animations';
import { ToastService } from 'src/app/core/services/toast.service';
import { ConfirmService } from 'src/app/core/services/confirm.service';
import { PedidosManagerService } from 'src/app/core/services/pedidos-manager.service';

interface ResultadoBusqueda {
  productoId: number;
  presentacionId: number;
  nombreProducto: string;
  unidadVenta: string;
  precioFinal: number;
  precioContado: number | null;
  imagen: string | null;
}

const NOMBRES_PROVINCIA: Record<CodigoProvincia, string> = {
  [CodigoProvincia.SALTA]: 'Salta',
  [CodigoProvincia.BUENOS_AIRES]: 'Buenos Aires',
  [CodigoProvincia.CABA]: 'CABA',
  [CodigoProvincia.SAN_LUIS]: 'San Luis',
  [CodigoProvincia.ENTRE_RIOS]: 'Entre Ríos',
  [CodigoProvincia.LA_RIOJA]: 'La Rioja',
  [CodigoProvincia.SANTIAGO_DEL_ESTERO]: 'Santiago del Estero',
  [CodigoProvincia.CHACO]: 'Chaco',
  [CodigoProvincia.SAN_JUAN]: 'San Juan',
  [CodigoProvincia.CATAMARCA]: 'Catamarca',
  [CodigoProvincia.LA_PAMPA]: 'La Pampa',
  [CodigoProvincia.MENDOZA]: 'Mendoza',
  [CodigoProvincia.MISIONES]: 'Misiones',
  [CodigoProvincia.FORMOSA]: 'Formosa',
  [CodigoProvincia.NEUQUEN]: 'Neuquén',
  [CodigoProvincia.RIO_NEGRO]: 'Río Negro',
  [CodigoProvincia.SANTA_FE]: 'Santa Fe',
  [CodigoProvincia.TUCUMAN]: 'Tucumán',
  [CodigoProvincia.CHUBUT]: 'Chubut',
  [CodigoProvincia.TIERRA_DEL_FUEGO]: 'Tierra del Fuego',
  [CodigoProvincia.CORRIENTES]: 'Corrientes',
  [CodigoProvincia.CORDOBA]: 'Córdoba',
  [CodigoProvincia.JUJUY]: 'Jujuy',
  [CodigoProvincia.SANTA_CRUZ]: 'Santa Cruz',
};

@Component({
  selector: 'app-pedido-preview',
  standalone: true,
  imports: [CommonModule, Icon, FormsModule, SwipeDownDirective],
  templateUrl: './pedido-preview.html',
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
export class PedidoPreview implements OnInit, OnDestroy {
  public adminStore = inject(AdminStoreService);
  public pedidoPreviewService = inject(PedidoPreviewService);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmService);
  private pedidosManager = inject(PedidosManagerService);

  searchQuery = '';
  isSearchingActive = signal<boolean>(false);
  isLoadingResults = signal<boolean>(false);
  mostrandoDetalleEnvio = signal<boolean>(false);

  isDropdownEntregaOpen = signal<boolean>(false);
  isDropdownPagoOpen = signal<boolean>(false);

  resultadosBusquedaCompletos = signal<ResultadoBusqueda[]>([]);
  resultadosVisibles = signal<ResultadoBusqueda[]>([]);
  private itemsPorPagina = 15;
  private paginaActual = 1;
  
  private searchSubject = new Subject<string>();
  private searchSubscription!: Subscription;
  
  pedidoEditable = signal<PedidoDTO | null>(null);
  
  isEditing = this.pedidoPreviewService.isEditing;

  listaMediosPago = Object.values(MedioPago);
  medioPagoIcons = MEDIO_PAGO_ICONS;
  listaMetodosEntrega = Object.values(MetodoEntrega).filter(
    metodo => metodo !== MetodoEntrega.ENVIO_CORREO_ARG
  );
  metodoEntregaIcons = METODO_ENTREGA_ICONS;

  estadoPedido = EstadoPedido;
  mediosPago = MedioPago;
  metodosEntrega = MetodoEntrega;
  deliveredType = DeliveredType;

  cantidadArticulos = computed(() => {
    const p = this.pedidoEditable();
    if (!p?.productos) return 0;
    return p.productos.reduce((total, item) => total + item.cantidad, 0);
  });

  tieneDetalleCorreoArg = computed(() => {
    const p = this.pedidoEditable();
    return p?.metodo_entrega === MetodoEntrega.ENVIO_CORREO_ARG && !!p.detalle_envio;
  });

  desgloseEfectivoPedido = computed(() => {
    const p = this.pedidoEditable();
    const porcentajeGlobal = this.descuentoEfectivoCatalogo();

    if (!p?.productos || p.productos.length === 0) {
      return { tieneDescuentoIndividual: false, porcentajeGlobal };
    }

    const tieneDescuentoIndividual = p.productos.some(
      item => this.obtenerPrecioContadoDeStore(item.presentacion_id) !== null
    );

    return { tieneDescuentoIndividual, porcentajeGlobal };
  });

  constructor() {
    effect(() => {
      const pedidoDelServicio = this.pedidoPreviewService.pedidoSeleccionado();
      const estaAbierto = this.pedidoPreviewService.isOpen();

      untracked(() => {
        if (pedidoDelServicio) {
          this.pedidoEditable.set(JSON.parse(JSON.stringify(pedidoDelServicio)));
        } else {
          this.pedidoEditable.set(null);
        }

        this.mostrandoDetalleEnvio.set(false);

        if (!estaAbierto) {
          this.cancelarBusqueda();
        }
      });
    });
  }

  ngOnInit() {    
    this.searchSubscription = this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(query => {
      this.ejecutarBusquedaEnMemoria(query);
    });
  }

  ngOnDestroy() {
    if (this.searchSubscription) {
      this.searchSubscription.unsubscribe();
    }
  }

  cerrar() {
    this.mostrandoDetalleEnvio.set(false);
    this.pedidoPreviewService.close();
  }

  abrirDetalleEnvio() {
    if (!this.tieneDetalleCorreoArg()) return;
    this.isDropdownEntregaOpen.set(false);
    this.isDropdownPagoOpen.set(false);
    this.mostrandoDetalleEnvio.set(true);
  }

  volverAlPedido() {
    this.mostrandoDetalleEnvio.set(false);
  }

  obtenerNombreModalidad(tipo: DeliveredType): string {
    return tipo === DeliveredType.D ? 'A domicilio' : 'Retiro en sucursal';
  }

  obtenerNombreTipoEnvio(tipo: ProductType): string {
    return tipo === ProductType.EP ? 'Expreso' : 'Clásico';
  }

  obtenerNombreProvincia(codigo: CodigoProvincia): string {
    return NOMBRES_PROVINCIA[codigo] || codigo || '—';
  }

  formatearPeso(pesoGr: number | null): string {
    if (pesoGr === null || pesoGr === undefined) return '—';
    if (pesoGr >= 1000) {
      const kg = (pesoGr / 1000).toLocaleString('es-AR', { maximumFractionDigits: 2 });
      return `${pesoGr.toLocaleString('es-AR')} g (${kg} kg)`;
    }
    return `${pesoGr.toLocaleString('es-AR')} g`;
  }

  toggleEdit() {
    const p = this.pedidoEditable();
    if (p?.estado === EstadoPedido.LISTO_PARA_ENTREGAR) {
      this.toastService.show('Los pedidos listos para entregar no se pueden editar', 'info');
      return;
    }

    this.isEditing.update(v => !v);
    if (!this.isEditing()) {
      this.cancelarBusqueda();
    }
  }

  generarTextoTicket(): string {
    const p = this.pedidoEditable();
    if (!p) return '';

    let mensaje = `🛎️ Resumen de tu pedido #${p.numero_pedido}\n\n`;

    if (p.metodo_entrega === this.metodosEntrega.ENVIO_LOCAL) {
      if (p.comprador_direccion) {
        mensaje += `🛵 Envío a domicilio: *${p.comprador_direccion.trim()}*\n`;
      } else {
        mensaje += `🛵 Envío a domicilio\n`;
      }
    } else if (p.metodo_entrega === this.metodosEntrega.ENVIO_CORREO_ARG) {
      mensaje += `📦 Envío por Correo Argentino\n`;
    } else {
      mensaje += `🏪 Retiro en el local\n`;
    }

    mensaje += `💵 Medio de pago: *${p.metodo_pago || 'A convenir'}*\n\n`;

    mensaje += `🛒 *Detalle del pedido*\n`;
    mensaje += ` ────────────────\n`;
    p.productos.forEach(item => {
      const subtotalItem = Number(item.precio_unitario) * item.cantidad;
      let lineaItem = `• ${item.cantidad} x ${item.producto_nombre} (${item.presentacion_unidad}): *$${subtotalItem.toLocaleString('es-AR')}*`;
      
      if (item.cantidad >= 2) {
        lineaItem += ` _($${Number(item.precio_unitario).toLocaleString('es-AR')} c/u)_`; 
      }
      mensaje += lineaItem + `\n`;
    });
    mensaje += ` ────────────────\n\n`;

    mensaje += `🧾 *Resumen de cuenta*\n`;
    mensaje += `🛍️ Productos: *$${Number(p.subtotal).toLocaleString('es-AR')}*\n`;

    if (Number(p.descuento_cupon) > 0) {
      const codigoStr = p.cupon_codigo ? ` (${p.cupon_codigo})` : '';
      mensaje += `🎟️ Cupón${codigoStr}: *-$${Number(p.descuento_cupon).toLocaleString('es-AR')}*\n`;
    }

    if (Number(p.descuento_pago_efectivo) > 0) {
      const desglose = this.desgloseEfectivoPedido();
      const pctStr =
        !desglose.tieneDescuentoIndividual && desglose.porcentajeGlobal > 0
          ? ` (${desglose.porcentajeGlobal}%)`
          : '';
      mensaje += `💸 Dto. pago en efectivo${pctStr}: *-$${Number(p.descuento_pago_efectivo).toLocaleString('es-AR')}*\n`;
    }

    if (p.metodo_entrega === this.metodosEntrega.ENVIO_LOCAL) {
      if (p.envio_a_coordinar) {
        mensaje += `🛵 Costo de envío: *A coordinar*\n`;
      } else if (Number(p.costo_envio) === 0) {
        mensaje += `🛵 Costo de envío: *Bonificado*\n`;
      } else {
        mensaje += `🛵 Costo de envío: *$${Number(p.costo_envio).toLocaleString('es-AR')}*\n`;
      }
    } else if (p.metodo_entrega === this.metodosEntrega.ENVIO_CORREO_ARG && Number(p.costo_envio) > 0) {
      mensaje += `📦 Costo de envío (Correo Arg.): *$${Number(p.costo_envio).toLocaleString('es-AR')}*\n`;
    }

    mensaje += `\n💰 *TOTAL:   $${Number(p.total_final).toLocaleString('es-AR')}*`;

    return mensaje;
  }

  async copiarTicket() {
    const texto = this.generarTextoTicket();
    
    try {
      await navigator.clipboard.writeText(texto);
      this.toastService.show('Detalle del pedido copiado al portapapeles', 'success');
    } catch (err) {
      console.error('Error al copiar: ', err);
      this.toastService.show('No se pudo copiar', 'error');
    }
  }

  onSearchInput() {
    const query = this.searchQuery.trim();
    
    if (query.length > 0) {
      this.isSearchingActive.set(true);
      this.isLoadingResults.set(true);
      this.searchSubject.next(query);
    } else {
      this.cancelarBusqueda();
    }
  }

  private ejecutarBusquedaEnMemoria(query: string) {
    const queryLower = query.toLowerCase();
    const productosMemoria = this.adminStore.productos();
    const resultadosPlanos: ResultadoBusqueda[] = [];

    for (const prod of productosMemoria) {
      if (prod.nombre.toLowerCase().includes(queryLower)) {
        for (const pres of prod.presentaciones) {
          if (pres.activo) {
            resultadosPlanos.push({
              productoId: prod.id,
              presentacionId: pres.id,
              nombreProducto: prod.nombre,
              unidadVenta: pres.unidad_venta,
              precioFinal: pres.precio_descuento ? pres.precio_descuento : pres.precio,
              precioContado: pres.precio_contado != null ? Number(pres.precio_contado) : null,
              imagen: prod.imagen
            });
          }
        }
      }
    }

    this.resultadosBusquedaCompletos.set(resultadosPlanos);
    this.paginaActual = 1;
    this.cargarMasResultados(true);
    
    this.isLoadingResults.set(false);
  }

  cargarMasResultados(reset: boolean = false) {
    if (reset) {
      this.resultadosVisibles.set(this.resultadosBusquedaCompletos().slice(0, this.itemsPorPagina));
    } else {
      const start = this.paginaActual * this.itemsPorPagina;
      const end = start + this.itemsPorPagina;
      const nuevosItems = this.resultadosBusquedaCompletos().slice(start, end);
      
      if (nuevosItems.length > 0) {
        this.resultadosVisibles.update(actuales => [...actuales, ...nuevosItems]);
        this.paginaActual++;
      }
    }
  }

  onScrollResultados(event: any) {
    const element = event.target;
    if (element.scrollHeight - element.scrollTop <= element.clientHeight + 50) {
      this.cargarMasResultados(false);
    }
  }

  cancelarBusqueda() {
    this.searchQuery = '';
    this.isSearchingActive.set(false);
    this.isLoadingResults.set(false);
    this.resultadosBusquedaCompletos.set([]);
    this.resultadosVisibles.set([]);
  }

  agregarProducto(resultado: ResultadoBusqueda) {
    this.pedidoEditable.update(p => {
      if (!p) return p;
      if (!p.productos) p.productos = [];

      const itemExistente = p.productos.find(item => item.presentacion_id === resultado.presentacionId);

      if (itemExistente) {
        itemExistente.cantidad += 1;
      } else {
        p.productos.push({
          producto_id: resultado.productoId,
          presentacion_id: resultado.presentacionId,
          producto_nombre: resultado.nombreProducto,
          presentacion_unidad: resultado.unidadVenta, 
          precio_unitario: resultado.precioFinal, 
          cantidad: 1,
          imagen: resultado.imagen
        } as any); 
      }
      return { ...p };
    });

    this.recalcularTotalesDinamicos();
    this.cancelarBusqueda();
  }

  async eliminarProducto(index: number) {
    const confirmacion = await this.confirmService.ask({
      title: '¿Quitar producto del pedido?',
      message: `Se descontará del total.`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      icon: 'trash',
      type: 'danger'
    });

    if (confirmacion) {
      if (!this.isEditing() || !this.pedidoEditable()?.productos) return;
      
      this.pedidoEditable.update(p => {
        if (!p) return p;
        p.productos.splice(index, 1);
        return { ...p };
      });
      
      this.recalcularTotalesDinamicos();
    }
  }

  sumarCantidad(index: number) {
    if (!this.isEditing() || !this.pedidoEditable()?.productos) return;
    
    this.pedidoEditable.update(p => {
      if (!p) return p;
      p.productos[index].cantidad += 1;
      return { ...p };
    });
    
    this.recalcularTotalesDinamicos();
  }

  restarCantidad(index: number) {
    if (!this.isEditing() || !this.pedidoEditable()?.productos) return;
    
    this.pedidoEditable.update(p => {
      if (!p) return p;
      if (p.productos[index].cantidad > 1) {
        p.productos[index].cantidad -= 1;
      }
      return { ...p };
    });
    
    this.recalcularTotalesDinamicos();
  }

  descuentoEfectivoCatalogo(): number {
    return Number(this.adminStore.catalogo()?.descuento_en_efectivo) || 0;
  }

  permitePrecioContadoIndividual(): boolean {
    return Boolean(this.adminStore.catalogo()?.permite_precio_contado_individual);
  }

  costoEnvioCatalogo(): number {
    return Number(this.adminStore.catalogo()?.costo_envio) || 0;
  }

  envioGratisDesdeCatalogo(): number {
    return Number(this.adminStore.catalogo()?.envio_gratis_desde) || 0;
  }

  envioACoordinarCatalogo(): boolean {
    return !!this.adminStore.catalogo()?.envio_a_coordinar;
  }

  private obtenerPrecioContadoDeStore(presentacionId: number): number | null {
    if (!this.permitePrecioContadoIndividual()) return null;

    for (const prod of this.adminStore.productos()) {
      const pres = prod.presentaciones?.find(pr => pr.id === presentacionId);
      if (pres) {
        return pres.precio_contado != null && Number(pres.precio_contado) > 0
          ? Number(pres.precio_contado)
          : null;
      }
    }
    return null;
  }

  private getFactorEfectivoItem(precioUnitario: number, presentacionId: number): number {
    if (precioUnitario <= 0) return 0;

    const precioContadoFijo = this.obtenerPrecioContadoDeStore(presentacionId);
    if (precioContadoFijo !== null) {
      return precioContadoFijo < precioUnitario
        ? (precioUnitario - precioContadoFijo) / precioUnitario
        : 0;
    }

    const porcGlobal = this.descuentoEfectivoCatalogo();
    return porcGlobal > 0 ? porcGlobal / 100 : 0;
  }

  esPagoEfectivoPedido(): boolean {
    const p = this.pedidoEditable();
    if (!p || p.metodo_entrega === this.metodosEntrega.ENVIO_CORREO_ARG) return false;
    return Boolean(p.metodo_pago?.toLowerCase().includes(this.mediosPago.EFECTIVO.toLowerCase()));
  }

  getPrecioEfectivoItem(item: { precio_unitario: number; presentacion_id: number }): number | null {
    const precioUnitario = Number(item.precio_unitario);
    const factor = this.getFactorEfectivoItem(precioUnitario, item.presentacion_id);
    if (factor <= 0) return null;
    return Number((precioUnitario * (1 - factor)).toFixed(2));
  }

  onMetodoCambio() {
    this.recalcularTotalesDinamicos();
  }

  recalcularTotalesDinamicos() {
    this.pedidoEditable.update(p => {
      if (!p) return p;

      if (!p.productos || p.productos.length === 0) {
        p.subtotal = 0;
        p.descuento_cupon = 0;
        p.descuento_pago_efectivo = 0;
        p.costo_envio = 0;
        p.envio_a_coordinar = false;
        p.total_final = 0;
        return { ...p };
      }

      p.subtotal = p.productos.reduce(
        (acc, item) => acc + (item.cantidad * Number(item.precio_unitario)),
        0
      );

      if (p.cupon_codigo) {
        if (p.cupon_es_porcentaje) {
          p.descuento_cupon = p.subtotal * (Number(p.cupon_descuento) / 100);
        } else {
          p.descuento_cupon = Number(p.cupon_descuento);
        }
        if (p.descuento_cupon > p.subtotal) p.descuento_cupon = p.subtotal;
      } else {
        p.descuento_cupon = 0;
      }

      const pagoEfectivo =
        p.metodo_entrega !== this.metodosEntrega.ENVIO_CORREO_ARG &&
        Boolean(p.metodo_pago?.toLowerCase().includes(this.mediosPago.EFECTIVO.toLowerCase()));

      const factorCupon = p.subtotal > 0 ? p.descuento_cupon / p.subtotal : 0;

      if (pagoEfectivo) {
        let descuentoEfectivoAcumulado = 0;
        for (const item of p.productos) {
          const precioUnitario = Number(item.precio_unitario);
          const subtotalBrutoItem = precioUnitario * item.cantidad;
          const subtotalPostCupon = subtotalBrutoItem * (1 - factorCupon);
          const factorEfectivo = this.getFactorEfectivoItem(precioUnitario, item.presentacion_id);

          descuentoEfectivoAcumulado += subtotalPostCupon * factorEfectivo;
        }
        p.descuento_pago_efectivo = descuentoEfectivoAcumulado;
      } else {
        p.descuento_pago_efectivo = 0;
      }

      if (p.metodo_entrega === this.metodosEntrega.ENVIO_LOCAL) {
        const subtotalConDescuentos = p.subtotal - p.descuento_cupon - p.descuento_pago_efectivo;
        const minimoEnvioGratis = this.envioGratisDesdeCatalogo();

        if (minimoEnvioGratis > 0 && subtotalConDescuentos >= minimoEnvioGratis) {
          p.costo_envio = 0;
          p.envio_a_coordinar = false;
        } else {
          p.envio_a_coordinar = this.envioACoordinarCatalogo();
          p.costo_envio = p.envio_a_coordinar ? 0 : this.costoEnvioCatalogo();
        }
      } else if (p.metodo_entrega === this.metodosEntrega.ENVIO_CORREO_ARG) {
        p.envio_a_coordinar = false;
      } else {
        p.costo_envio = 0;
        p.envio_a_coordinar = false;
      }

      p.total_final =
        (p.subtotal - p.descuento_cupon - p.descuento_pago_efectivo) +
        Number(p.costo_envio || 0);

      return { ...p };
    });
  }

  datosInvalidos(): boolean {
    const p = this.pedidoEditable();
    if (!p) return true;
    return p.productos?.length === 0;
  }

  guardar() {
    if (this.datosInvalidos()) return;
    
    const p = this.pedidoEditable();
    if (!p) return;

    p.comprador_nombre = p.comprador_nombre?.trim() || null;
    p.comprador_direccion = p.comprador_direccion?.trim() || null;
    p.comprador_telefono = p.comprador_telefono?.trim() || null;

    this.pedidosManager.editarPedido(p.id, p, () => {
      this.pedidoPreviewService.pedidoSeleccionado.set(JSON.parse(JSON.stringify(p)));
      
      this.isEditing.set(false);
      this.cancelarBusqueda();
    });
  }
}