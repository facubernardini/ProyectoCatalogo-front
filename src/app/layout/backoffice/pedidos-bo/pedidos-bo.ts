import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { EstadoPedido } from 'src/app/core/models/pedido.model';
import { BackofficePedidosManagerService } from 'src/app/core/services/backoffice-pedidos-manager.service';
import { Icon } from 'src/app/shared/components/icon';
import { PedidoBoCard } from './pedido-bo-card/pedido-bo-card';
import { PedidoBoDTO } from 'src/app/core/models/backoffice/backoffice-pedidos.model';

@Component({
  selector: 'app-pedidos-bo',
  standalone: true,
  imports: [CommonModule, Icon, PedidoBoCard],
  templateUrl: './pedidos-bo.html',
})
export class PedidosBo implements OnInit {
  public pedidosManager = inject(BackofficePedidosManagerService);
  private platformId = inject(PLATFORM_ID);

  public isDropdownEstadoOpen = signal(false);
  scrollSentinel = viewChild<ElementRef<HTMLElement>>('scrollSentinel');

  public opcionesEstado: { valor: EstadoPedido | null; label: string }[] = [
    { valor: null, label: 'Todos los estados' },
    { valor: EstadoPedido.PENDIENTE, label: 'Pendiente' },
    { valor: EstadoPedido.EN_PREPARACION, label: 'En preparación' },
    { valor: EstadoPedido.LISTO_PARA_ENTREGAR, label: 'Listo' },
    { valor: EstadoPedido.DESPACHADO, label: 'Despachado' },
    { valor: EstadoPedido.ENTREGADO, label: 'Entregado' },
    { valor: EstadoPedido.CANCELADO, label: 'Cancelado' },
  ];

  public pedidosAgrupados = computed(() => {
    const pedidos = this.pedidosManager.pedidos();

    const grupos: { etiqueta: string; pedidos: PedidoBoDTO[] }[] = [
      { etiqueta: 'Hoy', pedidos: [] },
      { etiqueta: 'Última semana', pedidos: [] },
      { etiqueta: 'Último mes', pedidos: [] },
      { etiqueta: 'Más antiguos', pedidos: [] },
    ];

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    for (const pedido of pedidos) {
      const fechaPedido = new Date(pedido.creado_el);
      fechaPedido.setHours(0, 0, 0, 0);

      const diasDiferencia = Math.floor(
        (hoy.getTime() - fechaPedido.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (diasDiferencia === 0) {
        grupos[0].pedidos.push(pedido);
      } else if (diasDiferencia > 0 && diasDiferencia <= 7) {
        grupos[1].pedidos.push(pedido);
      } else if (diasDiferencia > 7 && diasDiferencia <= 30) {
        grupos[2].pedidos.push(pedido);
      } else {
        grupos[3].pedidos.push(pedido);
      }
    }

    return grupos.filter((g) => g.pedidos.length > 0);
  });

  constructor() {
    effect((onCleanup) => {
      const sentinelEl = this.scrollSentinel()?.nativeElement;
      if (!sentinelEl || !isPlatformBrowser(this.platformId)) return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (
            entries[0]?.isIntersecting &&
            this.pedidosManager.isInitialized() &&
            this.pedidosManager.hasMore() &&
            !this.pedidosManager.isLoading()
          ) {
            this.pedidosManager.cargarPedidos();
          }
        },
        {
          root: null,
          rootMargin: '200px 0px',
          threshold: 0,
        }
      );

      observer.observe(sentinelEl);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnInit() {
    this.pedidosManager.cargarPedidos(true);
  }

  seleccionarEstado(estado: EstadoPedido | null) {
    this.pedidosManager.aplicarFiltroEstado(estado);
    this.isDropdownEstadoOpen.set(false);
  }

  obtenerEstadoLabel(): string {
    const activo = this.pedidosManager.estadoFiltro();
    return this.opcionesEstado.find((o) => o.valor === activo)?.label ?? 'Todos los estados';
  }
}