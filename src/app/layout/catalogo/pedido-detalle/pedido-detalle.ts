import { CommonModule } from '@angular/common';
import { Component, computed, DOCUMENT, effect, inject, OnDestroy, OnInit, Renderer2, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { EstadoPago, EstadoPedido, PedidoDetalleDTO } from 'src/app/core/models/pedido.model';
import { PedidosServiceBackend } from 'src/app/core/services-backend/pedidos.ServiceBackend';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { DeliveredType, PROVINCIAS_CORREO_ARG } from 'src/app/shared/enums/correo-argentino.enum';
import { MetodoEntrega } from 'src/app/shared/enums/metodo-entrega.enum';
import { getContrastColor } from 'src/app/shared/utils/obtener-color-contraste.util';
import { obtenerSlugDesdeSubdominio } from 'src/app/shared/utils/obtener-subdominio.util';
import { DetallePedidoSkeleton } from 'src/app/shared/components/detalle-pedido-skeleton/detalle-pedido-skeleton';
import { Toast } from 'src/app/shared/components/toast/toast';
import { Icon } from 'src/app/shared/components/icon';

@Component({
  selector: 'app-pedido-detalle',
  imports: [CommonModule, DetallePedidoSkeleton, Toast, Icon],
  templateUrl: './pedido-detalle.html',
  styleUrl: './pedido-detalle.css',
})
export class PedidoDetalle implements OnInit, OnDestroy {
  public adminStore = inject(AdminStoreService);
  private titleService = inject(Title);
  private document = inject(DOCUMENT);
  private renderer = inject(Renderer2);
  private route = inject(ActivatedRoute);
  private pedidosBackend = inject(PedidosServiceBackend);
  private toast = inject(ToastService);
  private router = inject(Router);

  readonly MetodoEntrega = MetodoEntrega;
  readonly DeliveredType = DeliveredType;
  readonly EstadoPedido = EstadoPedido;

  catalogo = this.adminStore.catalogo;

  pedido = signal<PedidoDetalleDTO | null>(null);
  cargando = signal(true);
  error = signal<string | null>(null);
  whatsappUrl = signal<string | null>(history.state?.whatsappUrl ?? null);

  esCorreoArg = computed(() => this.pedido()?.metodo_entrega === MetodoEntrega.ENVIO_CORREO_ARG);

  nombreProvincia = computed(() => {
    const codigo = this.pedido()?.detalle_envio?.provincia_codigo;
    if (!codigo) return '';
    return PROVINCIAS_CORREO_ARG.find(p => p.codigo === codigo)?.nombre ?? codigo;
  });

  estadoUnificadoPedido = computed(() => {
    const p = this.pedido();
    if (!p) return '';

    const fueImportado = !!p.detalle_envio?.importado_el;

    if (p.estado === EstadoPedido.CANCELADO) {
      return 'Cancelado';
    }

    if (p.estado_pago === EstadoPago.REEMBOLSADO) {
      return 'Reembolsado';
    }

    if (p.estado === EstadoPedido.ENTREGADO) {
      return 'Entregado';
    }

    if (p.estado === EstadoPedido.DESPACHADO || !!p.detalle_envio?.tracking_number) {
      return 'Despachado';
    }

    if (
      p.estado === EstadoPedido.EN_PREPARACION ||
      p.estado === EstadoPedido.LISTO_PARA_ENTREGAR ||
      fueImportado ||
      p.estado_pago === EstadoPago.PAGADO
    ) {
      return 'En preparación';
    }

    return 'Pago pendiente';
  });

  pagoConfirmado = computed(() => {
    const p = this.pedido();
    if (!p) return false;

    const fueImportado = !!p.detalle_envio?.importado_el;
    const tieneTracking = !!p.detalle_envio?.tracking_number;

    return (
      fueImportado ||
      tieneTracking ||
      p.estado_pago === EstadoPago.PAGADO ||
      p.estado === EstadoPedido.EN_PREPARACION ||
      p.estado === EstadoPedido.LISTO_PARA_ENTREGAR ||
      p.estado === EstadoPedido.DESPACHADO ||
      p.estado === EstadoPedido.ENTREGADO
    );
  });

  mostrarDatosTransferencia = computed(() => {
    const p = this.pedido();
    if (!p || !this.esCorreoArg()) return false;

    const estaCanceladoOReembolsado =
      p.estado === EstadoPedido.CANCELADO ||
      p.estado_pago === EstadoPago.REEMBOLSADO;

    return !estaCanceladoOReembolsado && !this.pagoConfirmado();
  });

  tituloPedido = computed(() => {
    const p = this.pedido();
    if (!p) return '';

    const estaPendiente =
      p.estado === EstadoPedido.PENDIENTE &&
      !this.pagoConfirmado() &&
      p.estado_pago !== EstadoPago.REEMBOLSADO;

    return estaPendiente
      ? `Pedido #${p.numero_pedido} registrado`
      : `Pedido #${p.numero_pedido}`;
  });

  constructor() {
    effect(() => {
      const faviconElement = this.document.getElementById('app-favicon') as HTMLLinkElement;
      const catalogo = this.adminStore.catalogo();
      const root = this.document.documentElement;

      if (catalogo) {
        if (catalogo.color_personalizado) {
          const hex = catalogo.color_personalizado;
          
          root.removeAttribute('data-theme');
          
          root.style.setProperty('--theme-accent', hex);
          
          root.style.setProperty('--theme-accent-contrast', getContrastColor(hex));

          root.style.setProperty('--theme-bg', `color-mix(in srgb, ${hex} 5%, #F8FAFC)`);

          root.style.setProperty('--theme-text', `color-mix(in srgb, ${hex} 20%, #0F172A)`);
          root.style.setProperty('--theme-text-sec', `color-mix(in srgb, ${hex} 15%, #475569)`);

        } else {
          const tema = catalogo.tema?.toLowerCase() ?? 'midnight';
          root.setAttribute('data-theme', tema);
          
          root.style.removeProperty('--theme-accent');
          root.style.removeProperty('--theme-accent-contrast');
          root.style.removeProperty('--theme-bg');
          root.style.removeProperty('--theme-text');
          root.style.removeProperty('--theme-text-sec');
        }

        // Título y favicon
        if (catalogo?.nombre_tienda) {
          this.titleService.setTitle(`${catalogo?.nombre_tienda} - Pedido #${this.pedido()?.numero_pedido}`);
        } else {
          this.titleService.setTitle(`Pedido #${this.pedido()?.numero_pedido}`);
        }

        if (catalogo?.logo_tienda && faviconElement) {
          faviconElement.href = catalogo.logo_tienda;
        }
      }
    });
  }

  ngOnInit() {
    const slug = obtenerSlugDesdeSubdominio();
    const id = this.route.snapshot.paramMap.get('id');

    if (!slug || !id) {
      this.error.set('Pedido inválido.');
      this.cargando.set(false);
      return;
    }

    if (!this.catalogo() || this.catalogo()?.slug !== slug) {
      this.adminStore.cargarSoloCatalogo(slug);
    }

    this.pedidosBackend.obtenerPedidoPublico(slug, id).subscribe({
      next: (data) => {
        this.pedido.set(data);
        this.cargando.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.error || 'No encontramos este pedido en esta tienda.');
        this.cargando.set(false);
      },
    });
  }

  ngOnDestroy() {
    this.renderer.removeClass(this.document.body, 'tema-catalogo');
  }

  abrirWhatsApp() {
    const cat = this.catalogo();
    const p = this.pedido();
    const wppLimpio = (cat?.wpp_numero || '').replace(/\D/g, '');
    if (!wppLimpio || !p) return;

    const nombreTienda = cat?.nombre_tienda?.trim() || 'la tienda';
    const totalFormateado = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Number(p.total_final));

    const mensaje = this.esCorreoArg()
      ? `¡Hola ${nombreTienda}! Te envío el comprobante de transferencia de mi pedido #${p.numero_pedido} por ${totalFormateado}.`
      : `¡Hola ${nombreTienda}! Te consulto por mi pedido #${p.numero_pedido}.`;

    const url = `https://wa.me/549${wppLimpio}?text=${encodeURIComponent(mensaje)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  copiarTexto(valor: string | null | undefined, etiqueta: string) {
    if (!valor) return;
    navigator.clipboard.writeText(valor);
    this.toast.show(`${etiqueta} copiado`);
  }

  volver() {
    this.router.navigate(['/']);
  }
}