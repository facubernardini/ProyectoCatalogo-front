import { inject, Injectable, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { AdminStoreService } from './admin-store.service';
import { ToastService } from './toast.service';
import { ConfirmService } from './confirm.service';
import { PedidosServiceBackend } from '../services-backend/pedidos.ServiceBackend';
import { CrearPedidoRequest, EstadoPedido, PedidoDTO } from '../models/pedido.model';

@Injectable({ providedIn: 'root' })
export class PedidosManagerService {
  private pedidosBackend = inject(PedidosServiceBackend);
  private adminStore = inject(AdminStoreService);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmService);

  public isLoading = signal(false);

	// --- CREAR PEDIDO MANUAL ---
	crearPedidoManual(payload: CrearPedidoRequest, onSuccess?: () => void) {
    const proceso = this.toastService.loading('Creando pedido...');
    this.isLoading.set(true);

    this.pedidosBackend.registrarPedidoManual(payload).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (nuevoPedido: PedidoDTO) => {
        this.adminStore.agregarNuevoPedidoALista(nuevoPedido);
        this.adminStore.refrescarProductos();

        proceso.success(`Pedido #${nuevoPedido.numero_pedido} creado correctamente`);
        
        if (onSuccess) {
          onSuccess();
        }
      },
      error: (err) => {
        console.error('Error creando pedido manual:', err);
        proceso.error(err.error.message);
      }
    });
  }

	// --- EDITAR PEDIDO ---
  editarPedido(pedidoId: string, payload: any, onSuccess?: () => void) {
    const proceso = this.toastService.loading('Guardando cambios...');
    this.isLoading.set(true);

    this.pedidosBackend.editarPedido(pedidoId, payload).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (pedidoActualizadoDesdeBackend) => {
        this.adminStore.actualizarUnPedidoEnLista(pedidoActualizadoDesdeBackend);
        
        this.adminStore.refrescarProductos();
        
        proceso.success('Pedido actualizado correctamente');
        
        if (onSuccess) {
          onSuccess();
        }
      },
      error: (err) => {
        console.error('Error al guardar el pedido:', err);
        proceso.error(err.error.message);
      }
    });
  }

  // --- CANCELAR PEDIDO ---
  async cancelarPedido(pedido: PedidoDTO, customAction?: (updateStore: () => void) => void) {
    const yaImportadoCA = !!pedido.detalle_envio?.importado_el;

    const mensaje = yaImportadoCA
      ? `El pedido #${pedido.numero_pedido} será cancelado y el stock regresará a tu inventario. Recordá eliminar también la orden manualmente desde la web de MiCorreo.`
      : `El pedido #${pedido.numero_pedido} será cancelado y el stock regresará a tu inventario.`;

    const confirmacion = await this.confirmService.ask({
      title: '¿Cancelar Pedido?',
      message: mensaje,
      confirmText: 'Cancelar Pedido',
      cancelText: 'Volver',
      icon: 'close',
      type: 'danger'
    });

    if (!confirmacion) return;

    const proceso = this.toastService.loading('Cancelando pedido...');
    this.isLoading.set(true);

    this.pedidosBackend.cambiarEstadoPedido(pedido.id, EstadoPedido.CANCELADO).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (pedidoActualizado) => {
        const updateStore = () => {
          this.adminStore.actualizarUnPedidoEnLista(pedidoActualizado);
          this.adminStore.refrescarProductos(); 
        };

        if (customAction) customAction(updateStore);
        else updateStore();
        
        proceso.success('Pedido cancelado');
      },
      error: (err) => {
        console.error('Error al cancelar:', err);
        proceso.error(err.error?.error || 'Error al intentar cancelar el pedido');
      }
    });
  }

  // --- MARCAR COMO ENTREGADO / FINALIZADO ---
  async finalizarPedido(pedido: PedidoDTO, customAction?: (updateStore: () => void) => void) {
    const confirmacion = await this.confirmService.ask({
      title: '¿Marcar como Entregado?',
      message: `El pedido #${pedido.numero_pedido}${pedido.comprador_nombre ? ` de ${pedido.comprador_nombre}` : ''} pasará a estar finalizado.`,
      confirmText: 'Confirmar',
      cancelText: 'Volver',
      icon: 'check',
      type: 'info'
    });

    if (!confirmacion) return;

    const proceso = this.toastService.loading('Actualizando pedido...');
    this.isLoading.set(true);

    this.pedidosBackend.cambiarEstadoPedido(pedido.id, EstadoPedido.ENTREGADO).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (pedidoActualizado) => {
        const updateStore = () => {
          this.adminStore.actualizarUnPedidoEnLista(pedidoActualizado);
        };

        if (customAction) customAction(updateStore);
        else updateStore();
        
        proceso.success('¡Pedido entregado con éxito!');
      },
      error: (err) => {
        console.error('Error al finalizar:', err);
        proceso.error('No se pudo actualizar el pedido');
      }
    });
  }

  // --- IMPORTAR ENVÍO A CORREO ARGENTINO ---
  async importarEnvioCorreoArg(pedido: PedidoDTO) {
    const confirmacion = await this.confirmService.ask({
      title: '¿Importar a Correo Argentino?',
      message: `Se enviará la orden del pedido #${pedido.numero_pedido} a tu cuenta de MiCorreo. Allí deberás pagar el envío para obtener la etiqueta.`,
      confirmText: 'Importar envío',
      cancelText: 'Volver',
      icon: 'delivery-truck',
      type: 'info'
    });

    if (!confirmacion) return;

    const proceso = this.toastService.loading('Importando envío a MiCorreo...');
    this.isLoading.set(true);

    this.pedidosBackend.importarEnvioCorreoArg(pedido.id).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (pedidoActualizado) => {
        this.adminStore.actualizarUnPedidoEnLista(pedidoActualizado);
        proceso.success('Envío importado a MiCorreo con éxito');
      },
      error: (err) => {
        console.error('Error al importar envío:', err);
        proceso.error(err.error?.error || err.error?.message || 'No se pudo importar el envío');
      }
    });
  }

  // --- MARCAR COMO DESPACHADO (CORREO ARGENTINO) ---
  async despacharPedido(pedido: PedidoDTO, customAction?: (updateStore: () => void) => void) {
    const confirmacion = await this.confirmService.ask({
      title: '¿Marcar como Despachado?',
      message: `El pedido #${pedido.numero_pedido}${pedido.comprador_nombre ? ` de ${pedido.comprador_nombre}` : ''} pasará a estar despachado.`,
      confirmText: 'Despachar',
      cancelText: 'Volver',
      icon: 'despachar',
      type: 'info'
    });

    if (!confirmacion) return;

    const proceso = this.toastService.loading('Actualizando pedido...');
    this.isLoading.set(true);

    this.pedidosBackend.cambiarEstadoPedido(pedido.id, EstadoPedido.DESPACHADO).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (pedidoActualizado) => {
        const updateStore = () => {
          this.adminStore.actualizarUnPedidoEnLista(pedidoActualizado);
        };

        if (customAction) customAction(updateStore);
        else updateStore();

        proceso.success('¡Pedido marcado como despachado!');
      },
      error: (err) => {
        console.error('Error al despachar:', err);
        proceso.error(err.error?.error || 'No se pudo actualizar el pedido');
      }
    });
  }

}