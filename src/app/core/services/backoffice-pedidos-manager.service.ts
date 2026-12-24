import { inject, Injectable, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { ToastService } from 'src/app/core/services/toast.service';
import { BackofficePedidosServiceBackend } from 'src/app/core/services-backend/backoffice-pedidos.ServiceBackend';
import { EstadoPedido } from 'src/app/core/models/pedido.model';
import { PedidoBoDTO } from '../models/backoffice/backoffice-pedidos.model';

@Injectable({
  providedIn: 'root',
})
export class BackofficePedidosManagerService {
  private api = inject(BackofficePedidosServiceBackend);
  private toastService = inject(ToastService);

  private readonly LIMIT = 20;

  public pedidos = signal<PedidoBoDTO[]>([]);
  public page = signal<number>(1);
  public total = signal<number>(0);
  public hasMore = signal<boolean>(true);
  public isLoading = signal<boolean>(false);
  public isInitialized = signal<boolean>(false);

  // Filtros activos
  public estadoFiltro = signal<EstadoPedido | null>(null);
  public catalogoIdFiltro = signal<number | null>(null);

  cargarPedidos(reset: boolean = false) {
    if (this.isLoading()) return;

    if (reset) {
      this.page.set(1);
      this.hasMore.set(true);
      this.pedidos.set([]);
    }

    if (!this.hasMore()) return;

    const paginaActual = this.page();
    this.isLoading.set(true);

    this.api
      .obtenerPedidos({
        page: paginaActual,
        limit: this.LIMIT,
        estado: this.estadoFiltro(),
        catalogoId: this.catalogoIdFiltro(),
      })
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.isInitialized.set(true);
          this.total.set(res.pagination.total);
          this.hasMore.set(res.pagination.hasMore);

          if (reset) {
            this.pedidos.set(res.data);
          } else {
            this.pedidos.update((prev) => [...prev, ...res.data]);
          }

          if (res.pagination.hasMore) {
            this.page.update((p) => p + 1);
          }
        },
        error: () => {
          this.isInitialized.set(true);
          this.toastService.show('Error al cargar el historial de pedidos', 'error');
        },
      });
  }

  aplicarFiltroEstado(estado: EstadoPedido | null) {
    if (this.estadoFiltro() === estado) return;
    this.estadoFiltro.set(estado);
    this.cargarPedidos(true);
  }

  aplicarFiltroCatalogo(catalogoId: number | null) {
    if (this.catalogoIdFiltro() === catalogoId) return;
    this.catalogoIdFiltro.set(catalogoId);
    this.cargarPedidos(true);
  }

  limpiarFiltros() {
    this.estadoFiltro.set(null);
    this.catalogoIdFiltro.set(null);
    this.cargarPedidos(true);
  }
}