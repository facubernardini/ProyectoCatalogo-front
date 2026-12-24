import { Injectable, signal, computed, effect, inject, untracked } from '@angular/core';
import { CartItem } from 'src/app/core/models/cartItem.model';
import { MedioPago as MedioPagoModel } from 'src/app/core/models/catalogo.model';
import { CuponVerificado } from 'src/app/core/models/cupon.model';
import { Presentacion } from 'src/app/core/models/presentacion.model';
import { Producto } from 'src/app/core/models/producto.model';
import { CuponServiceBackend } from 'src/app/core/services-backend/cupones.ServiceBackend';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ConfirmService } from 'src/app/core/services/confirm.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { MetodoEntrega } from '../enums/metodo-entrega.enum';
import { MedioPago } from 'src/app/shared/enums/medio-pago.enum';
import { ResponseAgencyDTO } from 'src/app/core/models/correo-argentino/agencies.model';
import { RateDTO, DimensionsDTO } from 'src/app/core/models/correo-argentino/rates.model';
import { CodigoProvincia } from '../enums/correo-argentino.enum';

export interface CorreoEnvioState {
  cpCotizado: string;
  provinciaCodigo: CodigoProvincia | null;
  tarifas: RateDTO[];
  dimensiones: DimensionsDTO | null;
  tarifaSeleccionada: RateDTO | null;
  sucursalSeleccionada: ResponseAgencyDTO | null;
}

const EMPTY_CORREO_STATE: CorreoEnvioState = {
  cpCotizado: '',
  provinciaCodigo: null,
  tarifas: [],
  dimensiones: null,
  tarifaSeleccionada: null,
  sucursalSeleccionada: null,
};

@Injectable({ providedIn: 'root' })
export class CartService {
  public adminStore = inject(AdminStoreService);
  private cartItems = signal<CartItem[]>(this.loadFromStorage());
  private cuponServiceBackend = inject(CuponServiceBackend);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmService);

  private readonly CORREO_STORAGE_KEY = 'cart_correo_envio';
  correoEnvio = signal<CorreoEnvioState>(this.loadCorreoFromStorage());

  public loadingCupon = signal<boolean>(false);

  appliedCupon = signal<CuponVerificado | null>(null);
  selectedPaymentMethod = signal<MedioPagoModel | null>(null);
  deliveryMethod = signal<MetodoEntrega | null>(this.loadDeliveryMethodFromStorage());
  isOpen = signal(false);
  umbralMontoFaltanteEnvioGratis = 80;

  catalogConfig = signal<{ 
    costoEnvio: number;
    envioGratisDesde: number;
    descuentoEfectivo: number;
    envioACoordinar: boolean;
    permitePrecioContadoIndividual: boolean;
  } | null>(null);

  // Correo
  correoTarifas = computed(() => this.correoEnvio().tarifas);
  correoTarifaSeleccionada = computed(() => this.correoEnvio().tarifaSeleccionada);
  correoDimensiones = computed(() => this.correoEnvio().dimensiones);
  correoSucursalSeleccionada = computed(() => this.correoEnvio().sucursalSeleccionada);
  correoCpCotizado = computed(() => this.correoEnvio().cpCotizado);
  correoProvincia = computed(() => this.correoEnvio().provinciaCodigo);

  items = computed(() => this.cartItems());

  totalItems = computed(() =>
    this.cartItems().reduce((acc, item) => acc + item.cantidad, 0)
  );

  subtotalPrice = computed(() =>
    this.cartItems().reduce((acc, item) => acc + (item.precio * item.cantidad), 0)
  );

  subtotalElegibleCupon = computed(() => {
    const cupon = this.appliedCupon();
    if (!cupon || cupon.aplica_en_ofertas) {
      return this.subtotalPrice();
    }

    return this.cartItems()
      .filter((item) => item.precio >= item.precio_base)
      .reduce((acc, item) => acc + item.precio * item.cantidad, 0);
  });

  discountAmount = computed(() => {
    const cupon = this.appliedCupon();
    if (!cupon) return 0;

    return this.calcularDescuentoSobreMonto(cupon, this.subtotalElegibleCupon());
  });

  isDiscountCapped = computed(() => {
    const cupon = this.appliedCupon();
    const baseElegible = this.subtotalElegibleCupon();
    if (!cupon || !cupon.es_porcentaje || !cupon.tope_descuento || baseElegible === 0) return false;

    const theoreticalDiscount = baseElegible * (Number(cupon.descuento) / 100);
    return theoreticalDiscount >= Number(cupon.tope_descuento);
  });

  mensajeProductosExcluidosCupon = computed<string | null>(() => {
    const cupon = this.appliedCupon();
    if (!cupon || cupon.aplica_en_ofertas) return null;

    const itemsEnOferta = this.cartItems().filter((item) => item.precio < item.precio_base);
    if (itemsEnOferta.length === 0) return null;

    const descuentoReal = this.discountAmount();
    const descuentoPotencial = this.calcularDescuentoSobreMonto(cupon, this.subtotalPrice());

    if (descuentoReal >= descuentoPotencial) return null;

    const etiquetasUnicas = [
      ...new Set(
        itemsEnOferta.map((i) => (i.unidad ? `${i.nombre} (${i.unidad})` : i.nombre))
      ),
    ];

    if (etiquetasUnicas.length === 1) {
      return `El cupón no aplica al producto "${etiquetasUnicas[0]}" porque ya tiene un descuento asociado.`;
    }
    return `El cupón no aplica a los productos ${etiquetasUnicas.map((n) => `"${n}"`).join(', ')} porque ya tienen un descuento asociado.`;
  });

  priceAfterCoupon = computed(() => {
    const final = this.subtotalPrice() - this.discountAmount();
    return final > 0 ? final : 0;
  });

  ofrecePagoEfectivo = computed(() => {
    const medios = this.adminStore.catalogo()?.medios_pago ?? [];
    return medios.some(mp => mp.nombre.toLowerCase().includes(MedioPago.EFECTIVO.toLowerCase()));
  });

  isCashPayment = computed(() => {
    if (this.deliveryMethod() === MetodoEntrega.ENVIO_CORREO_ARG) return false;
    const method = this.selectedPaymentMethod();
    if (!method) return false;

    return method.nombre.toLowerCase().includes(MedioPago.EFECTIVO.toLowerCase());
  });

  getFactorEfectivoItem(item: CartItem): number {
    const config = this.catalogConfig();
    if (!config) return 0;

    const precioVigente = Number(item.precio);
    if (precioVigente <= 0) return 0;

    // 1. Prioridad: precio_contado individual (si está activo en el catálogo)
    if (
      config.permitePrecioContadoIndividual &&
      item.precio_contado != null &&
      Number(item.precio_contado) > 0
    ) {
      const precioFijo = Number(item.precio_contado);
      return precioFijo < precioVigente
        ? (precioVigente - precioFijo) / precioVigente
        : 0;
    }

    // 2. Fallback: porcentaje general de la tienda
    if (config.descuentoEfectivo > 0) {
      return config.descuentoEfectivo / 100;
    }

    return 0;
  }

  getPrecioEfectivoUnitario(item: CartItem): number | null {
    const factor = this.getFactorEfectivoItem(item);
    if (factor <= 0) return null;
    return Number((item.precio * (1 - factor)).toFixed(2));
  }

  desgloseEfectivo = computed(() => {
    const config = this.catalogConfig();
    const items = this.cartItems();

    if (!config || items.length === 0) {
      return {
        ahorroPotencial: 0,
        tieneDescuentoIndividual: false,
        porcentajeGlobal: 0,
      };
    }

    const cupon = this.appliedCupon();
    const baseElegibleCupon = this.subtotalElegibleCupon();
    const descuentoCupon = this.discountAmount();
    const factorCupon = baseElegibleCupon > 0 ? descuentoCupon / baseElegibleCupon : 0;

    let ahorroPotencial = 0;
    let tieneDescuentoIndividual = false;

    for (const item of items) {
      const subtotalBrutoItem = item.precio * item.cantidad;
      const itemElegibleCupon = !cupon || cupon.aplica_en_ofertas || item.precio >= item.precio_base;
      const descuentoCuponItem = itemElegibleCupon ? subtotalBrutoItem * factorCupon : 0;
      const subtotalPostCupon = subtotalBrutoItem - descuentoCuponItem;

      if (
        config.permitePrecioContadoIndividual &&
        item.precio_contado != null &&
        Number(item.precio_contado) > 0
      ) {
        tieneDescuentoIndividual = true;
      }

      const factorEfectivo = this.getFactorEfectivoItem(item);
      ahorroPotencial += subtotalPostCupon * factorEfectivo;
    }

    return {
      ahorroPotencial: Number(ahorroPotencial.toFixed(2)),
      tieneDescuentoIndividual,
      porcentajeGlobal: Number(config.descuentoEfectivo || 0),
    };
  });

  cashDiscountAmount = computed(() => {
    if (!this.isCashPayment()) return 0;
    return this.desgloseEfectivo().ahorroPotencial;
  });

  priceAfterAllDiscounts = computed(() => {
    const final = this.priceAfterCoupon() - this.cashDiscountAmount();
    return final > 0 ? final : 0;
  });

  hasExtraCharges = computed(() =>
    this.deliveryMethod() === MetodoEntrega.ENVIO_LOCAL ||
    (this.deliveryMethod() === MetodoEntrega.ENVIO_CORREO_ARG && !!this.correoTarifaSeleccionada()) ||
    !!this.appliedCupon() ||
    this.cashDiscountAmount() > 0 ||
    this.discountAmount() > 0
  );

  // --- Lógica de Envío Gratis ---
  esEnvioGratis = computed(() => {
    const threshold = this.catalogConfig()?.envioGratisDesde;
    if (!threshold || threshold <= 0) return false;
    return this.priceAfterAllDiscounts() >= threshold;
  });

  faltanteEnvioGratis = computed(() => {
    const threshold = this.catalogConfig()?.envioGratisDesde ?? 0;
    return Math.max(0, threshold - this.priceAfterAllDiscounts());
  });

  porcentajeEnvioGratis = computed(() => {
    const threshold = this.catalogConfig()?.envioGratisDesde ?? 0;
    if (threshold <= 0) return 0;
    return Math.min(100, (this.priceAfterAllDiscounts() / threshold) * 100);
  });

  // --- TOTAL FINAL ---
  totalFinal = computed(() => {
    const base = this.priceAfterAllDiscounts();
    const config = this.catalogConfig();

    if (this.deliveryMethod() === MetodoEntrega.ENVIO_LOCAL && !this.esEnvioGratis() && config && !config.envioACoordinar) {
      return base + config.costoEnvio;
    }

    if (this.deliveryMethod() === MetodoEntrega.ENVIO_CORREO_ARG) {
      return base + (this.correoTarifaSeleccionada()?.price ?? 0);
    }

    return base;
  });

  constructor() {
    effect(() => {
      localStorage.setItem('cart_storage', JSON.stringify(this.cartItems()));
    });

    effect(() => {
      const productos = this.adminStore.productos();
      const catalogo = this.adminStore.catalogo();
      
      if (productos.length > 0 && catalogo && this.cartItems().length > 0) {
        this.sincronizarCarrito(productos, catalogo);
      }
    });

    effect(() => {
      const method = this.deliveryMethod();
      if (method) {
        sessionStorage.setItem('cart_delivery_method', method);
      } else {
        sessionStorage.removeItem('cart_delivery_method');
      }
    });

    effect(() => {
      const metodo = this.deliveryMethod();
      const mediosPago = this.adminStore.catalogo()?.medios_pago ?? [];

      if (metodo === MetodoEntrega.ENVIO_CORREO_ARG && mediosPago.length > 0) {
        const transferencia = mediosPago.find(
          mp => mp.nombre.toLowerCase() === MedioPago.TRANSFERENCIA.toLowerCase()
        );
        const actual = untracked(() => this.selectedPaymentMethod());

        if (transferencia && actual?.id !== transferencia.id) {
          this.selectPaymentMethod(transferencia);
        }
      }
    });

    effect(() => {
      const state = this.correoEnvio();
      if (state.tarifas.length > 0 || state.cpCotizado) {
        sessionStorage.setItem(this.CORREO_STORAGE_KEY, JSON.stringify(state));
      } else {
        sessionStorage.removeItem(this.CORREO_STORAGE_KEY);
      }
    });
  }

  private sincronizarCarrito(productos: Producto[], catalogo: any) {
    const permiteSinStock = catalogo.permitir_ventas_sin_stock;
    let huboCambiosPrecio = false;
    let huboCambiosStock = false;
    let huboEliminados = false;

    this.cartItems.update(itemsActuales => {
      const itemsValidados = itemsActuales.map(item => {
        // 1. Buscamos la info REAL y ACTUALIZADA del backend
        const prodDb = productos.find(p => p.id === item.productoId);
        if (!prodDb) return null; // Si borraste el producto del sistema, lo sacamos del carrito

        const presDb = prodDb.presentaciones.find(p => p.id === item.presentacionId);
        if (!presDb) return null; // Si borraste esta presentación, la sacamos

        // 2. Sincronizamos PRECIOS (si la oferta se venció o el precio subió)
        const precioReal = presDb.precio_descuento ?? presDb.precio;
        const precioContadoReal = presDb.precio_contado != null ? Number(presDb.precio_contado) : null;

        if (
          item.precio !== precioReal ||
          item.precio_base !== Number(presDb.precio) ||
          (item.precio_contado ?? null) !== precioContadoReal
        ) {
          item = {
            ...item,
            precio: precioReal,
            precio_base: Number(presDb.precio),
            precio_contado: precioContadoReal,
          };
          huboCambiosPrecio = true;
        }

        // 3. Sincronizamos STOCK
        if (!permiteSinStock && presDb.stock !== null) {
          if (presDb.stock === 0) {
            return null; 
          }
          if (item.cantidad > presDb.stock) {
            item.cantidad = presDb.stock; 
            huboCambiosStock = true;
          }
        }

        return item;
      }).filter(item => item !== null) as CartItem[];

      if (itemsValidados.length < itemsActuales.length) {
        huboEliminados = true;
      }

      return (huboCambiosPrecio || huboCambiosStock || huboEliminados) ? itemsValidados : itemsActuales;
    });

  }

  setCatalogConfig(
    costoEnvio: number,
    envioGratisDesde: number,
    descuentoEfectivo: number = 0,
    envioACoordinar: boolean = false,
    permitePrecioContadoIndividual: boolean = false
  ) {
    this.catalogConfig.set({
      costoEnvio,
      envioGratisDesde,
      descuentoEfectivo,
      envioACoordinar,
      permitePrecioContadoIndividual,
    });
  }

  private loadDeliveryMethodFromStorage(): MetodoEntrega | null {
    const saved = sessionStorage.getItem('cart_delivery_method') as MetodoEntrega | null;
    return saved && Object.values(MetodoEntrega).includes(saved) ? saved : null;
  }

  getCantidadEnCarrito(presentacionId: number): number {
    const item = this.cartItems().find((i) => i.presentacionId === presentacionId);
    return item ? item.cantidad : 0;
  }

  private calcularDescuentoSobreMonto(cupon: CuponVerificado, monto: number): number {
    if (monto <= 0) return 0;

    if (cupon.es_porcentaje) {
      const baseDiscount = monto * (Number(cupon.descuento) / 100);
      return cupon.tope_descuento
        ? Math.min(baseDiscount, Number(cupon.tope_descuento))
        : baseDiscount;
    }

    return Math.min(Number(cupon.descuento), monto);
  }

  agregarProducto(producto: Producto, pres: Presentacion, cantidadAgregada: number = 1) {
    const precioEfectivo = pres.precio_descuento ?? pres.precio;

    this.cartItems.update((prev) => {
      const existe = prev.find((i) => i.presentacionId === pres.id);
      
      if (existe) {
        return prev.map((i) =>
          i.presentacionId === pres.id ? { ...i, cantidad: i.cantidad + cantidadAgregada } : i
        );
      }
      
      return [
        ...prev,
        {
          productoId: producto.id,
          presentacionId: pres.id,
          nombre: producto.nombre,
          unidad: pres.unidad_venta,
          precio: precioEfectivo,
          precio_base: Number(pres.precio),
          precio_contado: pres.precio_contado != null ? Number(pres.precio_contado) : null,
          imagen: producto.imagen,
          cantidad: cantidadAgregada,
        },
      ];
    });

    this.limpiarCotizacionCorreo();
  }

  sumarUno(presentacionId: number) {
    this.cartItems.update((prev) =>
      prev.map((i) =>
        i.presentacionId === presentacionId ? { ...i, cantidad: i.cantidad + 1 } : i
      )
    );
    this.limpiarCotizacionCorreo();
  }

  restarUno(presentacionId: number) {
    this.cartItems.update((prev) =>
      prev
        .map((i) =>
          i.presentacionId === presentacionId ? { ...i, cantidad: i.cantidad - 1 } : i
        )
        .filter((i) => i.cantidad > 0)
    );
    this.limpiarCotizacionCorreo();
  }

  eliminarItem(presentacionId: number) {
    this.cartItems.update((prev) =>
      prev.filter((i) => i.presentacionId !== presentacionId)
    );
    this.limpiarCotizacionCorreo();
  }

  async limpiarCarrito(silent: boolean = false) {

    if (silent){
      if (this.cartItems().length > 0) {
        this.cartItems.set([]);
        this.selectedPaymentMethod.set(null);
        this.appliedCupon.set(null);
        this.deliveryMethod.set(null);

        this.close();
      }
    }
    else{
      const confirmacion = await this.confirmService.ask({
        title: '¿Está seguro?',
        message: '',
        confirmText: 'Sí, vaciar',
        cancelText: 'Cancelar',
        icon: 'trash',
        type: 'danger'
      });
  
      if (confirmacion) {
        if (this.cartItems().length > 0) {
          this.cartItems.set([]);
          this.selectedPaymentMethod.set(null);
          this.appliedCupon.set(null);
          this.deliveryMethod.set(null);
              
          this.toastService.show('Carrito vaciado con éxito 🗑️', 'success');
          
          this.close();
        }
      }
    }
  }

  aplicarCupon(codigo: string, catalogoId: number) {
    if (!codigo.trim()) return;
    
    this.loadingCupon.set(true);

    this.cuponServiceBackend.verificarCupon(codigo, catalogoId).subscribe({
      next: (res) => {
        this.appliedCupon.set(res);
        if (this.discountAmount() === 0 && !res.aplica_en_ofertas) {
          this.toastService.show('Este cupón no aplica a productos en oferta', 'info');
        } else {
          this.toastService.show(res.mensaje, 'success');
        }
        this.loadingCupon.set(false);
      },
      error: (err) => {
        this.appliedCupon.set(null);
        this.toastService.show(err.error?.error || 'Cupón no válido', 'error');
        this.loadingCupon.set(false);
      },
    });
  }

  removerCupon() {
    this.appliedCupon.set(null);
  }

  private loadFromStorage(): CartItem[] {
    const data = localStorage.getItem('cart_storage');
    return data ? JSON.parse(data) : [];
  }

  selectPaymentMethod(method: MedioPagoModel | null) {
    this.selectedPaymentMethod.set(method);
  }

  setDeliveryMethod(metodo: MetodoEntrega | null) {
    this.deliveryMethod.set(metodo);

    if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      const mediosPago = this.adminStore.catalogo()?.medios_pago ?? [];
      const transferencia = mediosPago.find(
        mp => mp.nombre.toLowerCase() === MedioPago.TRANSFERENCIA.toLowerCase()
      );
      if (transferencia) {
        this.selectPaymentMethod(transferencia);
      }
    } else {
      this.limpiarCotizacionCorreo();
    }
  }

  open() {
    if (this.isOpen()) return;

    this.isOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  close() {
    if (!this.isOpen()) return;
    
    this.isOpen.set(false);
    document.body.style.overflow = 'auto';
  }

  // Correo
  private loadCorreoFromStorage(): CorreoEnvioState {
    try {
      const raw = sessionStorage.getItem(this.CORREO_STORAGE_KEY);
      return raw ? { ...EMPTY_CORREO_STATE, ...JSON.parse(raw) } : EMPTY_CORREO_STATE;
    } catch {
      return EMPTY_CORREO_STATE;
    }
  }

  setCotizacionCorreo(
    cpCotizado: string,
    provinciaCodigo: CodigoProvincia | null,
    tarifas: RateDTO[],
    dimensiones: DimensionsDTO | null
  ) {
    this.correoEnvio.set({
      cpCotizado,
      provinciaCodigo,
      tarifas,
      dimensiones,
      tarifaSeleccionada: null,
      sucursalSeleccionada: null,
    });
  }

  selectTarifaCorreo(tarifa: RateDTO | null) {
    this.correoEnvio.update(prev => ({
      ...prev,
      tarifaSeleccionada: tarifa,
      sucursalSeleccionada: null,
    }));
  }

  selectSucursalCorreo(sucursal: ResponseAgencyDTO | null) {
    this.correoEnvio.update(prev => ({
      ...prev,
      sucursalSeleccionada: sucursal,
    }));
  }

  setProvinciaCorreo(provinciaCodigo: CodigoProvincia | null) {
    this.correoEnvio.update(prev => ({
      ...prev,
      provinciaCodigo,
      sucursalSeleccionada: null,
    }));
  }

  limpiarCotizacionCorreo() {
    this.correoEnvio.set(EMPTY_CORREO_STATE);
  }

}