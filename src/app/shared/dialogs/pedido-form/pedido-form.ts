import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { animate, style, transition, trigger } from '@angular/animations';
import { debounceTime, distinctUntilChanged, Subject, Subscription } from 'rxjs';
import { Icon } from '@shared/components/icon';
import { CrearPedidoRequest, EstadoPago, EstadoPedido, ProductoPedidoForm } from 'src/app/core/models/pedido.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { PedidosManagerService } from 'src/app/core/services/pedidos-manager.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { MedioPago } from '../../enums/medio-pago.enum';
import { MetodoEntrega } from '../../enums/metodo-entrega.enum';
import { PedidoFormService } from '../../services/pedido-form.service';

@Component({
  selector: 'app-pedido-form',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon],
  templateUrl: './pedido-form.html',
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
export class PedidoForm implements OnInit, OnDestroy {
  public pedidoFormService = inject(PedidoFormService);
  private pedidosManager = inject(PedidosManagerService);
  private adminStore = inject(AdminStoreService);
  private toastService = inject(ToastService);

  scrollBody = viewChild<ElementRef<HTMLDivElement>>('scrollBody');
  searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  listaMediosPago = Object.values(MedioPago);
  listaMetodosEntrega = Object.values(MetodoEntrega).filter(
    metodo => metodo !== MetodoEntrega.ENVIO_CORREO_ARG
  );
  listaEstadosPedido = [EstadoPedido.PENDIENTE, EstadoPedido.ENTREGADO];

  mediosPago = MedioPago;
  metodosEntrega = MetodoEntrega;

  isDropdownEntregaOpen = signal<boolean>(false);
  isDropdownPagoOpen = signal<boolean>(false);
  isDropdownEstadoOpen = signal<boolean>(false);

  // --- LÓGICA DE BÚSQUEDA DE PRODUCTOS ---
  searchQuery = signal<string>('');
  isSearchFocused = signal<boolean>(false);
  isSearchingActive = computed(() => this.searchQuery().trim().length > 0);
  modoBusqueda = computed(() => this.isSearchFocused() || this.isSearchingActive());
  isLoadingResults = signal<boolean>(false);

  resultadosBusquedaCompletos = signal<any[]>([]);
  resultadosVisibles = signal<any[]>([]);

  private itemsPorPagina = 15;
  private paginaActual = 1;

  private searchSubject = new Subject<string>();
  private searchSubscription!: Subscription;
  private blurTimer: ReturnType<typeof setTimeout> | null = null;

  resultadosBusqueda = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    if (!query) return [];

    const resultados: any[] = [];
    const productosStore = this.adminStore.productos();

    for (const prod of productosStore) {
      if (!prod.activo) continue;

      const matchNombreProducto = prod.nombre.toLowerCase().includes(query);

      for (const pres of (prod.presentaciones || [])) {
        if (!pres.activo) continue;

        if (matchNombreProducto || pres.unidad_venta.toLowerCase().includes(query)) {
          resultados.push({
            producto_id: prod.id,
            presentacionId: pres.id,
            nombreProducto: prod.nombre,
            unidadVenta: pres.unidad_venta,
            precioFinal: pres.precio_descuento || pres.precio,
            precioContado: pres.precio_contado != null ? Number(pres.precio_contado) : null,
            imagen: prod.imagen
          });
        }
      }
    }

    return resultados;
  });

  constructor() {
    effect(() => {
      const estaAbierto = this.pedidoFormService.isOpen();

      untracked(() => {
        if (!estaAbierto) {
          this.salirModoBusqueda();
          this.isDropdownEntregaOpen.set(false);
          this.isDropdownPagoOpen.set(false);
          this.isDropdownEstadoOpen.set(false);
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
    if (this.blurTimer) {
      clearTimeout(this.blurTimer);
    }
  }

  onSearchFocus() {
    if (this.blurTimer) {
      clearTimeout(this.blurTimer);
      this.blurTimer = null;
    }

    this.isDropdownEntregaOpen.set(false);
    this.isDropdownPagoOpen.set(false);
    this.isDropdownEstadoOpen.set(false);
    this.isSearchFocused.set(true);

    requestAnimationFrame(() => {
      this.scrollBody()?.nativeElement.scrollTo({ top: 0 });
    });
  }

  onSearchBlur() {
    if (this.blurTimer) {
      clearTimeout(this.blurTimer);
    }

    this.blurTimer = setTimeout(() => {
      this.isSearchFocused.set(false);
      this.blurTimer = null;
    }, 150);
  }

  cerrarTeclado(event: Event) {
    event.preventDefault();
    (event.target as HTMLInputElement)?.blur();
  }

  cerrarTecladoDesdeResultados() {
    if (this.isSearchFocused()) {
      this.searchInput()?.nativeElement.blur();
    }
  }

  salirModoBusqueda() {
    if (this.blurTimer) {
      clearTimeout(this.blurTimer);
      this.blurTimer = null;
    }

    this.searchInput()?.nativeElement.blur();
    this.limpiarBusqueda();
    this.isSearchFocused.set(false);
  }

  onSearchInput(valor: string) {
    this.searchQuery.set(valor);
    const queryTrim = valor.trim();

    if (queryTrim.length > 0) {
      this.isLoadingResults.set(true);
      this.searchSubject.next(queryTrim);
    } else {
      this.limpiarBusqueda();
    }
  }

  onMetodoEntregaChange(nuevoMetodo: string) {
    if (nuevoMetodo === 'Retiro') {
      this.pedidoFormService.formData.update(data => ({
        ...data,
        comprador_direccion: ''
      }));
    }
  }

  private ejecutarBusquedaEnMemoria(query: string) {
    const queryLower = query.toLowerCase();
    const productosStore = this.adminStore.productos();
    const resultados: any[] = [];

    for (const prod of productosStore) {
      if (!prod.activo) continue;

      const matchNombreProducto = prod.nombre.toLowerCase().includes(queryLower);

      for (const pres of (prod.presentaciones || [])) {
        if (!pres.activo) continue;

        if (matchNombreProducto || pres.unidad_venta.toLowerCase().includes(queryLower)) {
          resultados.push({
            producto_id: prod.id,
            presentacionId: pres.id,
            nombreProducto: prod.nombre,
            unidadVenta: pres.unidad_venta,
            precioFinal: pres.precio_descuento || pres.precio,
            precioContado: pres.precio_contado != null ? Number(pres.precio_contado) : null,
            imagen: prod.imagen
          });
        }
      }
    }

    this.resultadosBusquedaCompletos.set(resultados);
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

  onScrollResultados(event: Event) {
    const element = event.target as HTMLElement;
    if (element.scrollHeight - element.scrollTop <= element.clientHeight + 50) {
      this.cargarMasResultados(false);
    }
  }

  limpiarBusqueda() {
    this.searchQuery.set('');
    this.resultadosBusquedaCompletos.set([]);
    this.resultadosVisibles.set([]);
    this.isLoadingResults.set(false);
  }

  // --- LÓGICA DEL CARRITO (Agregar, Quitar, Eliminar) ---

  agregarProducto(item: any) {
    this.pedidoFormService.formData.update(data => {
      const productoExistente = data.productos.find(p => p.presentacion_id === item.presentacionId);

      if (productoExistente) {
        productoExistente.cantidad += 1;
      } else {
        const nuevoProducto: ProductoPedidoForm = {
          producto_id: item.producto_id,
          presentacion_id: item.presentacionId,
          producto_nombre: item.nombreProducto,
          presentacion_unidad: item.unidadVenta,
          precio_unitario: item.precioFinal,
          precio_contado: item.precioContado ?? null,
          cantidad: 1,
          imagen: item.imagen
        };
        data.productos.push(nuevoProducto);
      }
      return { ...data };
    });

    this.salirModoBusqueda();
  }

  sumarCantidad(index: number) {
    this.pedidoFormService.formData.update(data => {
      data.productos[index].cantidad += 1;
      return { ...data };
    });
  }

  restarCantidad(index: number) {
    this.pedidoFormService.formData.update(data => {
      if (data.productos[index].cantidad > 1) {
        data.productos[index].cantidad -= 1;
      }
      return { ...data };
    });
  }

  eliminarProducto(index: number) {
    this.pedidoFormService.formData.update(data => {
      data.productos.splice(index, 1);
      return { ...data };
    });
  }

  // --- LÓGICA FINANCIERA ---

  descuentoEfectivoCatalogo(): number {
    return this.adminStore.catalogo()?.descuento_en_efectivo || 0;
  }

  costoEnvioCatalogo(): number {
    return Number(this.adminStore.catalogo()?.costo_envio) || 0;
  }

  envioGratisDesdeCatalogo(): number {
    return Number(this.adminStore.catalogo()?.envio_gratis_desde) || 0;
  }

  calcularSubtotal(): number {
    const productos = this.pedidoFormService.formData().productos;
    if (!productos || productos.length === 0) return 0;

    return productos.reduce((total, prod) => total + (prod.precio_unitario * prod.cantidad), 0);
  }

  permitePrecioContadoIndividual(): boolean {
    return Boolean(this.adminStore.catalogo()?.permite_precio_contado_individual);
  }

  esPagoEfectivo(): boolean {
    return this.pedidoFormService.formData().metodo_pago === this.mediosPago.EFECTIVO;
  }

  getFactorEfectivoItem(precioVigente: number, precioContado?: number | null): number {
    if (precioVigente <= 0) return 0;

    if (
      this.permitePrecioContadoIndividual() &&
      precioContado != null &&
      Number(precioContado) > 0
    ) {
      const precioFijo = Number(precioContado);
      return precioFijo < precioVigente
        ? (precioVigente - precioFijo) / precioVigente
        : 0;
    }

    const porcentajeGlobal = this.descuentoEfectivoCatalogo();
    if (porcentajeGlobal > 0) {
      return porcentajeGlobal / 100;
    }

    return 0;
  }

  getPrecioEfectivoItem(prod: ProductoPedidoForm): number | null {
    const factor = this.getFactorEfectivoItem(prod.precio_unitario, prod.precio_contado);
    if (factor <= 0) return null;
    return Number((prod.precio_unitario * (1 - factor)).toFixed(2));
  }

  desgloseEfectivo(): {
    ahorroPotencial: number;
    tieneDescuentoIndividual: boolean;
    porcentajeGlobal: number;
  } {
    const productos = this.pedidoFormService.formData().productos;
    const porcentajeGlobal = this.descuentoEfectivoCatalogo();

    if (!productos || productos.length === 0) {
      return { ahorroPotencial: 0, tieneDescuentoIndividual: false, porcentajeGlobal };
    }

    let ahorroPotencial = 0;
    let tieneDescuentoIndividual = false;

    for (const prod of productos) {
      if (
        this.permitePrecioContadoIndividual() &&
        prod.precio_contado != null &&
        Number(prod.precio_contado) > 0
      ) {
        tieneDescuentoIndividual = true;
      }

      const factor = this.getFactorEfectivoItem(prod.precio_unitario, prod.precio_contado);
      ahorroPotencial += prod.precio_unitario * prod.cantidad * factor;
    }

    return {
      ahorroPotencial: Number(ahorroPotencial.toFixed(2)),
      tieneDescuentoIndividual,
      porcentajeGlobal
    };
  }

  calcularMontoDescuento(): number {
    if (!this.esPagoEfectivo()) return 0;
    return this.desgloseEfectivo().ahorroPotencial;
  }

  calcularSubtotalConDescuentos(): number {
    return Math.max(0, this.calcularSubtotal() - this.calcularMontoDescuento());
  }

  esEnvioGratis(): boolean {
    const formData = this.pedidoFormService.formData();
    if (formData.metodo_entrega !== this.metodosEntrega.ENVIO_LOCAL) return false;

    const threshold = this.envioGratisDesdeCatalogo();
    if (threshold <= 0) return false;

    return this.calcularSubtotalConDescuentos() >= threshold;
  }

  calcularCostoEnvioFinal(): number {
    const formData = this.pedidoFormService.formData();
    if (formData.metodo_entrega !== this.metodosEntrega.ENVIO_LOCAL) return 0;

    if (this.esEnvioGratis()) {
      return 0;
    }
    return this.costoEnvioCatalogo();
  }

  calcularTotalFinal(): number {
    return this.calcularSubtotalConDescuentos() + this.calcularCostoEnvioFinal();
  }

  // --- GUARDAR PEDIDO EN BACKEND ---

  guardarPedido() {
    const formData = this.pedidoFormService.formData();
    const catalogoId = this.adminStore.catalogo()?.id;

    if (!catalogoId || formData.productos.length === 0) {
      this.toastService.show('Faltan productos o catálogo', 'error');
      return;
    }

    if (
      formData.metodo_entrega === this.metodosEntrega.ENVIO_LOCAL &&
      (!formData.comprador_direccion || formData.comprador_direccion.trim() === '')
    ) {
      this.toastService.show('La dirección de envío es obligatoria', 'error');
      return;
    }

    const payload: CrearPedidoRequest = {
      catalogo_id: catalogoId,
      comprador_nombre: formData.comprador_nombre?.trim() || null,
      comprador_direccion: formData.metodo_entrega === this.metodosEntrega.ENVIO_LOCAL ? formData.comprador_direccion : null,
      comprador_telefono: null,
      metodo_entrega: formData.metodo_entrega,
      envio_a_coordinar: formData.envio_a_coordinar,
      costo_envio: this.calcularCostoEnvioFinal(),
      metodo_pago: formData.metodo_pago,
      estado: formData.estado,
      estado_pago: EstadoPago.PAGADO,
      productos: formData.productos.map(p => ({
        producto_id: p.producto_id,
        presentacion_id: p.presentacion_id,
        cantidad: p.cantidad
      }))
    };

    this.pedidosManager.crearPedidoManual(payload, () => {
      this.pedidoFormService.close();
    });
  }

  formatearEnum(texto: string): string {
    if (!texto) return '';
    const sinGuiones = texto.replace(/_/g, ' ').toLowerCase();
    return sinGuiones.charAt(0).toUpperCase() + sinGuiones.slice(1);
  }
}