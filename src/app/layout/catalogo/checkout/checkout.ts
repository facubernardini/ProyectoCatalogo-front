import { CommonModule } from '@angular/common';
import { Component, inject, signal, OnInit, computed, viewChild, ElementRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RateDTO } from 'src/app/core/models/correo-argentino/rates.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { CorreoArgentinoService } from 'src/app/core/services/correo-argentino.service';
import { CodigoProvincia, DeliveredType, ProvinciaOption, PROVINCIAS_CORREO_ARG } from 'src/app/shared/enums/correo-argentino.enum';
import { MetodoEntrega } from 'src/app/shared/enums/metodo-entrega.enum';
import { CartService } from 'src/app/shared/services/cart.service';
import { Icon } from 'src/app/shared/components/icon';
import { PedidosServiceBackend } from 'src/app/core/services-backend/pedidos.ServiceBackend';
import { ToastService } from 'src/app/core/services/toast.service';
import { PedidoRealizadoService } from 'src/app/shared/services/pedido-realizado.service';
import { finalize } from 'rxjs';
import { CrearPedidoRequest, DetalleEnvioRequest } from 'src/app/core/models/pedido.model';
import { TipoPlanEnum } from 'src/app/shared/enums/tipo-plan.enum';
import { MedioPago } from 'src/app/shared/enums/medio-pago.enum';
import { ResponseAgencyDTO } from 'src/app/core/models/correo-argentino/agencies.model';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css',
})
export class Checkout implements OnInit {
  public cartService = inject(CartService);
  public adminStore = inject(AdminStoreService);
  private router = inject(Router);
  private cotizadorService = inject(CorreoArgentinoService);
  private pedidosServiceBackend = inject(PedidosServiceBackend);
  private toastService = inject(ToastService);
  private pedidoRealizadoService = inject(PedidoRealizadoService);

  catalogo = this.adminStore.catalogo;
  isSubmitting = signal(false);

  readonly provincias = PROVINCIAS_CORREO_ARG;

  public readonly MetodoEntrega = MetodoEntrega;
  public readonly DeliveredType = DeliveredType;

  tipoEntrega = this.cartService.deliveryMethod;

  datosComprador = {
    email: 'facubernardini@hotmail.com',
    nombre: 'Juan',
    apellido: 'Perez',
    telefono: '2923531536',
    direccion_local: '',
    calle: 'Chiclana',
    numero: '1387',
    piso: '',
    depto: '',
    ciudad: 'Bahía Blanca',
    provincia: 'B',
    codigo_postal: '8000'
  };

  codigoCuponInput = signal('');
  mostrarInputCupon = signal(false);

  // Estado compartido con CartService (sobrevive a la navegación desde el carrito)
  dimensionesCotizadas = this.cartService.correoDimensiones;
  tarifasCorreo = this.cartService.correoTarifas;
  tarifaSeleccionada = this.cartService.correoTarifaSeleccionada;
  cpCotizado = this.cartService.correoCpCotizado;
  sucursalSeleccionada = this.cartService.correoSucursalSeleccionada;
  sucursalSeleccionadaId = computed(() => this.sucursalSeleccionada()?.code ?? null);

  // Estado local de carga/error de red
  cargandoTarifas = signal(false);
  errorTarifas = signal<string | null>(null);

  sucursalesDisponibles = signal<ResponseAgencyDTO[]>([]);
  cargandoSucursales = signal(false);
  errorSucursales = signal<string | null>(null);
  provinciaConsultada = signal<string | null>(null);

  // Provincias
  provinciaInput = viewChild<ElementRef<HTMLInputElement>>('provinciaInput');
  provinciaSearch = signal('');
  dropdownProvinciaAbierto = signal(false);
  private filtrandoProvincia = signal(false);

  enviosDomicilio = computed(() =>
    this.tarifasCorreo().filter(rate => rate.deliveredType === DeliveredType.D)
  );

  retirosSucursal = computed(() =>
    this.tarifasCorreo().filter(rate => rate.deliveredType === DeliveredType.S)
  );

  sucursalesCercanas = computed(() => {
    const cp = this.cpCotizado().replace(/\D/g, '').slice(0, 4);
    if (cp.length < 4) return [];
    return this.sucursalesDisponibles().filter(s => s.postalCode.includes(cp));
  });

  provinciasFiltradas = computed(() => {
    if (!this.filtrandoProvincia()) {
      return this.provincias;
    }

    const query = this.normalizarTexto(this.provinciaSearch());
    if (!query) return this.provincias;

    return this.provincias.filter(p =>
      this.normalizarTexto(p.nombre).includes(query)
    );
  });

  ngOnInit() {
    const cat = this.catalogo();
    if (cat) {
      this.cartService.setCatalogConfig(
        cat.costo_envio ?? 0,
        cat.envio_gratis_desde ?? 0,
        cat.descuento_en_efectivo ?? 0,
        cat.envio_a_coordinar ?? false
      );
    }

    // Caso 1: Ya viene cotizado (y posiblemente con tarifa/sucursal elegida) desde el carrito
    const cpYaCotizado = this.cpCotizado();
    if (this.tipoEntrega() === MetodoEntrega.ENVIO_CORREO_ARG && cpYaCotizado && this.tarifasCorreo().length > 0) {
      this.datosComprador.codigo_postal = cpYaCotizado;

      const prov =
        this.cartService.correoProvincia() ??
        this.cotizadorService.inferirProvinciaPorCP(cpYaCotizado);

      if (prov) {
        this.establecerProvinciaPorCodigo(prov, false, true);

        if (this.tarifaSeleccionada()?.deliveredType === DeliveredType.S) {
          this.cargarSucursales(prov, true);
        }
      } else {
        this.sincronizarTextoProvincia();
      }
      return;
    }

    this.sincronizarTextoProvincia();

    // Caso 2: Llegó directo a /checkout sin cotizar previamente en el carrito
    const savedCP = this.cotizadorService.codigoPostal().trim();
    if (savedCP.length >= 4) {
      this.datosComprador.codigo_postal = savedCP;

      if (cat?.ofrece_correo_arg) {
        this.cotizarCorreoArgentino();
      }
    }
  }

  volver() {
    this.router.navigate(['/']);
  }

  seleccionarEntrega(tipo: MetodoEntrega | null) {
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.setDeliveryMethod(tipo);
  }

  editarCodigoPostal() {
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.limpiarCotizacionCorreo();
  }

  seleccionarTarifaCorreo(tarifa: RateDTO) {
    this.cartService.selectTarifaCorreo(tarifa);
    this.errorSucursales.set(null);

    if (tarifa.deliveredType === DeliveredType.S) {
      if (!this.datosComprador.provincia) {
        const provinciaInferida = this.cotizadorService.inferirProvinciaPorCP(
          this.cpCotizado() || this.datosComprador.codigo_postal
        );
        if (provinciaInferida) {
          this.establecerProvinciaPorCodigo(provinciaInferida, false);
        }
      }

      if (this.datosComprador.provincia) {
        this.cargarSucursales(this.datosComprador.provincia);
      }
    }
  }

  limpiarTarifaSeleccionada() {
    this.errorSucursales.set(null);
    this.cartService.selectTarifaCorreo(null);
  }

  cargarSucursales(codigoProvincia: string, preservarSeleccion = false) {
    const slug = this.catalogo()?.slug;
    const prov = codigoProvincia.trim().toUpperCase();
    if (!slug || prov.length !== 1) return;

    const sucursalPrevia = preservarSeleccion ? this.sucursalSeleccionada() : null;

    if (this.provinciaConsultada() === prov && this.sucursalesDisponibles().length > 0) {
      const cercanas = this.sucursalesCercanas();
      if (sucursalPrevia && cercanas.some(s => s.code === sucursalPrevia.code)) {
        return;
      }
      this.cartService.selectSucursalCorreo(cercanas.length === 1 ? cercanas[0] : null);
      return;
    }

    this.cargandoSucursales.set(true);
    this.errorSucursales.set(null);
    this.sucursalesDisponibles.set([]);

    if (!preservarSeleccion) {
      this.cartService.selectSucursalCorreo(null);
    }

    this.cotizadorService.obtenerSucursales(slug, prov).subscribe({
      next: (sucursales) => {
        this.cargandoSucursales.set(false);
        this.provinciaConsultada.set(prov);
        this.sucursalesDisponibles.set(sucursales);

        const cercanas = this.sucursalesCercanas();

        // Mantiene la sucursal elegida en el carrito si sigue siendo válida para el CP actual
        if (sucursalPrevia) {
          const coincidencia = cercanas.find(s => s.code === sucursalPrevia.code);
          if (coincidencia) {
            this.cartService.selectSucursalCorreo(coincidencia);
            return;
          }
        }

        // Si hay una sola sucursal exacta para su CP, la preselecciona automáticamente
        this.cartService.selectSucursalCorreo(cercanas.length === 1 ? cercanas[0] : null);
      },
      error: (err) => {
        this.cargandoSucursales.set(false);
        const mensajeBackend = err.error?.message || err.error?.error;
        this.errorSucursales.set(mensajeBackend || 'Error al obtener las sucursales.');
      }
    });
  }

  onSucursalChange(code: string) {
    const encontrada = this.sucursalesDisponibles().find(s => s.code === code) ?? null;
    this.cartService.selectSucursalCorreo(encontrada);
  }

  private normalizarTexto(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private sincronizarTextoProvincia() {
    const encontrada = this.provincias.find(p => p.codigo === this.datosComprador.provincia);
    this.provinciaSearch.set(encontrada ? encontrada.nombre : '');
  }

  establecerProvinciaPorCodigo(
    codigo: CodigoProvincia | string | null,
    cargarSucursalesSiAplica = true,
    preservarSucursal = false
  ) {
    const encontrada = this.provincias.find(p => p.codigo === codigo);

    this.datosComprador.provincia = encontrada ? encontrada.codigo : '';
    this.provinciaSearch.set(encontrada ? encontrada.nombre : '');
    this.filtrandoProvincia.set(false);

    if (!preservarSucursal) {
      this.cartService.setProvinciaCorreo(encontrada ? encontrada.codigo : null);
    }

    if (cargarSucursalesSiAplica && this.tarifaSeleccionada()?.deliveredType === DeliveredType.S && encontrada) {
      this.cargarSucursales(encontrada.codigo);
    }
  }

  onProvinciaFocus() {
    this.filtrandoProvincia.set(false);
    this.dropdownProvinciaAbierto.set(true);
  }

  onProvinciaInput(valor: string) {
    this.provinciaSearch.set(valor);
    this.filtrandoProvincia.set(true);
    this.dropdownProvinciaAbierto.set(true);

    if (!valor.trim()) {
      this.datosComprador.provincia = '';
      this.cartService.setProvinciaCorreo(null);
    }
  }

  seleccionarProvincia(provincia: ProvinciaOption) {
    this.dropdownProvinciaAbierto.set(false);
    this.establecerProvinciaPorCodigo(provincia.codigo, true);
    this.provinciaInput()?.nativeElement.blur();
  }

  onProvinciaBlur() {
    this.dropdownProvinciaAbierto.set(false);

    if (this.filtrandoProvincia()) {
      const query = this.normalizarTexto(this.provinciaSearch());
      const coincidenciaExacta = this.provincias.find(p => this.normalizarTexto(p.nombre) === query);

      if (coincidenciaExacta) {
        this.establecerProvinciaPorCodigo(coincidenciaExacta.codigo, true);
        return;
      }
    }

    // Si escribió texto libre sin elegir una opción válida, restaura la última provincia seleccionada
    this.filtrandoProvincia.set(false);
    this.sincronizarTextoProvincia();
  }

  onProvinciaKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.dropdownProvinciaAbierto.set(false);
      this.filtrandoProvincia.set(false);
      this.sincronizarTextoProvincia();
      this.provinciaInput()?.nativeElement.blur();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const opciones = this.provinciasFiltradas();
      if (opciones.length > 0) {
        this.seleccionarProvincia(opciones[0]);
      }
    }
  }

  cotizarCorreoArgentino() {
    const cp = String(this.datosComprador.codigo_postal).trim();
    if (!cp || cp.length < 4) {
      this.errorTarifas.set('Ingresá un código postal válido.');
      return;
    }

    this.cotizadorService.actualizarCodigoPostal(cp);

    // Preselecciona automáticamente la provincia inferida del CP cotizado
    const provinciaInferida = this.cotizadorService.inferirProvinciaPorCP(cp);
    if (provinciaInferida) {
      this.establecerProvinciaPorCodigo(provinciaInferida, false);
    }

    const slug = this.catalogo()?.slug || '';
    const items = this.cartService.items();
    const productos = this.adminStore.productos();

    this.cargandoTarifas.set(true);
    this.errorTarifas.set(null);
    this.errorSucursales.set(null);
    this.cartService.limpiarCotizacionCorreo();

    this.cotizadorService.cotizarCarrito(slug, cp, items, productos).subscribe({
      next: (res) => {
        this.cargandoTarifas.set(false);
        if (res.rates.length > 0) {
          const provinciaFinal = (this.datosComprador.provincia as CodigoProvincia) || provinciaInferida;
          this.cartService.setCotizacionCorreo(cp, provinciaFinal, res.rates, res.dimensions);
        } else {
          this.errorTarifas.set('No hay envíos disponibles para este destino.');
        }
      },
      error: (err) => {
        this.cargandoTarifas.set(false);
        const mensajeBackend = err.error?.message || err.error?.error;
        this.errorTarifas.set(mensajeBackend || 'Error al cotizar el envío.');
      }
    });
  }

  aplicarCupon() {
    const codigo = this.codigoCuponInput().trim();
    const catalogoId = this.catalogo()?.id;
    if (codigo && catalogoId) {
      this.cartService.aplicarCupon(codigo, catalogoId);
    }
  }

  removerCupon() {
    this.cartService.removerCupon();
    this.codigoCuponInput.set('');
    this.mostrarInputCupon.set(true);
  }

  obtenerCostoEnvio(): number {
    const metodo = this.cartService.deliveryMethod();
    if (metodo === MetodoEntrega.ENVIO_LOCAL) {
      const config = this.cartService.catalogConfig();
      if (!config || config.envioACoordinar || this.cartService.esEnvioGratis()) {
        return 0;
      }
      return config.costoEnvio || 0;
    }
    if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      const tarifa = this.tarifaSeleccionada();
      return tarifa ? tarifa.price : 0;
    }
    return 0;
  }

  obtenerTotalFinal(): number {
    const totalBase = this.cartService.priceAfterAllDiscounts();
    return totalBase + this.obtenerCostoEnvio();
  }

  finalizarCompra() {
    if (this.isSubmitting()) return;
    if (!this.validarFormulario()) return;

    const catalogo = this.catalogo();
    const metodo = this.tipoEntrega();
    if (!catalogo?.id || !metodo) return;

    const esPlanBasico = catalogo.plan_vendedor === TipoPlanEnum.BASICO;

    this.isSubmitting.set(true);

    if (esPlanBasico) {
      this.enviarWhatsappYLimpiar(null, metodo);
      this.isSubmitting.set(false);
      return;
    }

    const payload = this.construirPayloadPedido(catalogo.id, metodo);

    this.pedidosServiceBackend.registrarPedido(payload)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (response) => {
          this.cartService.limpiarCarrito(true);
          this.router.navigate(['/compras', response.id]);
        },
        error: (err) => {
          console.error('Error al registrar pedido desde checkout:', err);
          this.toastService.show(
            err.error?.message || err.error?.error || 'Ups! Algo salió mal, volvé a intentarlo',
            'error'
          );
        }
      });
  }

  private validarFormulario(): boolean {
    if (this.cartService.totalItems() === 0) {
      this.toastService.show('El carrito está vacío', 'error');
      return false;
    }

    if (this.cartService.priceAfterAllDiscounts() < (this.catalogo()?.minimo_compra ?? 0)) {
      this.toastService.show('No superaste el mínimo de compra', 'error');
      return false;
    }

    const metodo = this.tipoEntrega();
    if (!metodo) {
      this.toastService.show('Seleccioná un método de entrega', 'error');
      return false;
    }

    const { nombre, apellido, telefono, email, direccion_local, calle, numero, ciudad, provincia, codigo_postal } = this.datosComprador;

    if (nombre.trim().length < 2 || apellido.trim().length < 2) {
      this.toastService.show('Ingresá tu nombre y apellido', 'error');
      return false;
    }

    const telLimpio = telefono.replace(/[^0-9]/g, '');
    if (telLimpio.length < 10) {
      this.toastService.show('Ingresá un teléfono válido (10 dígitos, sin 0 ni 15)', 'error');
      return false;
    }

    // Validación condicional: Envío Local
    if (metodo === MetodoEntrega.ENVIO_LOCAL && direccion_local.trim().length <= 5) {
      this.toastService.show('Ingresá la dirección para el envío local', 'error');
      return false;
    }

    // Validación condicional: Correo Argentino
    if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      const tarifa = this.tarifaSeleccionada();
      if (!tarifa || !this.dimensionesCotizadas()) {
        this.toastService.show('Cotizá y elegí una opción de Correo Argentino', 'error');
        return false;
      }

      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        this.toastService.show('Ingresá un email válido para el seguimiento del envío', 'error');
        return false;
      }

      if (tarifa.deliveredType === DeliveredType.D) {
        if (!calle.trim() || !numero.trim()) {
          this.toastService.show('Ingresá calle y altura para la entrega a domicilio', 'error');
          return false;
        }
        if (ciudad.trim().length < 2) {
          this.toastService.show('Ingresá tu localidad o ciudad', 'error');
          return false;
        }
      }

      if (!codigo_postal.trim() || codigo_postal.trim().length < 4) {
        this.toastService.show('Ingresá un código postal válido', 'error');
        return false;
      }

      if (!provincia) {
        this.toastService.show('Seleccioná tu provincia', 'error');
        return false;
      }

      if (tarifa.deliveredType === DeliveredType.S && !this.sucursalSeleccionadaId()) {
        this.toastService.show('Seleccioná la sucursal de Correo Argentino', 'error');
        return false;
      }
    }

    return true;
  }

  private construirPayloadPedido(catalogoId: number, metodo: MetodoEntrega): CrearPedidoRequest {
    const { nombre, apellido, telefono, direccion_local } = this.datosComprador;
    const cupon = this.cartService.appliedCupon();

    const esEnvioLocal = metodo === MetodoEntrega.ENVIO_LOCAL;
    const esCorreoArg = metodo === MetodoEntrega.ENVIO_CORREO_ARG;

    const metodoPago = esCorreoArg
      ? (this.cartService.selectedPaymentMethod()?.nombre ?? MedioPago.TRANSFERENCIA)
      : (this.cartService.selectedPaymentMethod()?.nombre ?? 'A coordinar');

    const quedoACoordinar = esEnvioLocal
      ? (!!this.catalogo()?.envio_a_coordinar && !this.cartService.esEnvioGratis())
      : false;

    const nombreCompleto = `${nombre.trim()} ${apellido.trim()}`;
    const telefonoLimpio = telefono.replace(/[^0-9]/g, '') || null;

    return {
      catalogo_id: Number(catalogoId),
      comprador_nombre: nombreCompleto,
      comprador_direccion: esEnvioLocal ? direccion_local.trim() : null,
      comprador_telefono: telefonoLimpio,
      metodo_entrega: metodo,
      envio_a_coordinar: quedoACoordinar,
      costo_envio: this.obtenerCostoEnvio(),
      metodo_pago: metodoPago,
      cupon_codigo: cupon ? cupon.codigo : null,
      productos: this.cartService.items().map(item => ({
        producto_id: item.productoId,
        presentacion_id: item.presentacionId,
        cantidad: item.cantidad
      })),
      detalle_envio: esCorreoArg ? this.construirDetalleEnvio() : null
    };
  }

  private construirDetalleEnvio(): DetalleEnvioRequest {
    const tarifa = this.tarifaSeleccionada()!;
    const dimensiones = this.dimensionesCotizadas()!;
    const esDomicilio = tarifa.deliveredType === DeliveredType.D;
    const { email, calle, numero, piso, depto, ciudad, provincia, codigo_postal } = this.datosComprador;
    const sucursal = this.sucursalSeleccionada();

    return {
      destinatario_email: email.trim(),
      calle: esDomicilio ? calle.trim() : (sucursal?.streetName?.trim() || null),
      numero: esDomicilio ? numero.trim() : (sucursal?.streetNumber?.trim() || null),
      piso: esDomicilio ? (piso.trim().slice(0, 3) || null) : null,
      depto: esDomicilio ? (depto.trim().slice(0, 3) || null) : null,
      ciudad: esDomicilio
        ? ciudad.trim()
        : (sucursal?.locality || sucursal?.city || ciudad.trim() || null),
      provincia_codigo: provincia as CodigoProvincia,
      codigo_postal: codigo_postal.trim(),
      tipo_envio: tarifa.productType,
      envio_a: tarifa.deliveredType,
      sucursal_id: !esDomicilio ? this.sucursalSeleccionadaId() : null,
      sucursal_nombre: !esDomicilio ? (sucursal?.name ?? null) : null,
      peso_total_gr: Math.ceil(dimensiones.weight),
      alto_total_cm: Math.ceil(dimensiones.height),
      ancho_total_cm: Math.ceil(dimensiones.width),
      largo_total_cm: Math.ceil(dimensiones.length),
    };
  }

  private enviarWhatsappYLimpiar(numeroPedido: string | null, metodo: MetodoEntrega) {
    const nombreCompleto = `${this.datosComprador.nombre.trim()} ${this.datosComprador.apellido.trim()}`;
    const items = this.cartService.items();
    const cupon = this.cartService.appliedCupon();
    const tarifa = this.tarifaSeleccionada();
    const costoEnvio = this.obtenerCostoEnvio();

    let mensaje = numeroPedido
      ? `🛎️ NUEVO PEDIDO ${numeroPedido} de *${nombreCompleto}*\n\n`
      : `🛎️ NUEVO PEDIDO de *${nombreCompleto}*\n\n`;

    if (metodo === MetodoEntrega.ENVIO_LOCAL) {
      mensaje += `🛵 Envío a domicilio: *${this.datosComprador.direccion_local.trim()}*\n`;
    } else if (metodo === MetodoEntrega.ENVIO_CORREO_ARG && tarifa) {
      const servicio = tarifa.productType === 'CP' ? 'Clásico' : 'Expreso';
      const sucursalNombre = this.sucursalSeleccionada()?.name;
      const destino = tarifa.deliveredType === DeliveredType.D
        ? `a domicilio (${this.datosComprador.calle.trim()} ${this.datosComprador.numero.trim()}, ${this.datosComprador.ciudad.trim()}, CP ${this.datosComprador.codigo_postal.trim()})`
        : `a sucursal${sucursalNombre ? ` ${sucursalNombre}` : ''} (CP ${this.datosComprador.codigo_postal.trim()})`;
      mensaje += `📦 Correo Argentino ${servicio} ${destino}\n`;
    } else {
      mensaje += `🏪 Retiro en el local\n`;
    }

    const metodoPagoTexto = metodo === MetodoEntrega.ENVIO_CORREO_ARG
      ? (this.cartService.selectedPaymentMethod()?.nombre ?? MedioPago.TRANSFERENCIA)
      : (this.cartService.selectedPaymentMethod()?.nombre ?? 'A coordinar');

    mensaje += `💵 Medio de pago: *${metodoPagoTexto}*\n\n`;

    mensaje += `🛒 *Detalle del pedido*\n ────────────────\n`;
    items.forEach(item => {
      const subtotalItem = item.precio * item.cantidad;
      let linea = `• ${item.cantidad} x ${item.nombre} (${item.unidad}): *$${subtotalItem.toLocaleString('es-AR')}*`;
      if (item.cantidad >= 2) {
        linea += ` _($${item.precio.toLocaleString('es-AR')} c/u)_`;
      }
      mensaje += linea + `\n`;
    });
    mensaje += ` ────────────────\n\n`;

    mensaje += `🧾 *Resumen de cuenta*\n`;
    mensaje += `🛍️ Productos: *$${this.cartService.subtotalPrice().toLocaleString('es-AR')}*\n`;

    if (cupon) {
      mensaje += `🎟️ Cupón (${cupon.codigo}): *-$${this.cartService.discountAmount().toLocaleString('es-AR')}*\n`;
    }

    const descuentoEfectivo = this.cartService.cashDiscountAmount();
    const porcentajeEfectivo = this.cartService.catalogConfig()?.descuentoEfectivo;
    if (descuentoEfectivo > 0 && porcentajeEfectivo) {
      mensaje += `💸 Dto. pago en efectivo (${porcentajeEfectivo}%): *-$${descuentoEfectivo.toLocaleString('es-AR')}*\n`;
    }

    if (metodo === MetodoEntrega.ENVIO_LOCAL) {
      if (this.cartService.esEnvioGratis()) {
        mensaje += `🛵 Costo de envío: *Bonificado*\n`;
      } else if (this.catalogo()?.envio_a_coordinar) {
        mensaje += `🛵 Costo de envío: *A coordinar*\n`;
      } else {
        mensaje += `🛵 Costo de envío: *$${costoEnvio.toLocaleString('es-AR')}*\n`;
      }
    } else if (metodo === MetodoEntrega.ENVIO_CORREO_ARG) {
      mensaje += `📦 Costo de envío (Correo Arg.): *$${costoEnvio.toLocaleString('es-AR')}*\n`;
    }

    mensaje += `\n💰 *TOTAL:   $${this.obtenerTotalFinal().toLocaleString('es-AR')}*`;

    const phone = this.catalogo()?.wpp_numero;
    const ua = navigator.userAgent || navigator.vendor || (window as any).opera;
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const url = `https://api.whatsapp.com/send?phone=549${phone}&text=${encodeURIComponent(mensaje)}`;

    if (isIOS) {
      window.location.href = `https://wa.me/549${phone}?text=${encodeURIComponent(mensaje)}`;
    } else {
      window.open(url, '_blank');
    }

    this.cartService.limpiarCarrito(true);
    this.router.navigate(['/']);

    setTimeout(() => {
      this.pedidoRealizadoService.open(url);
    }, 1500);
  }
}