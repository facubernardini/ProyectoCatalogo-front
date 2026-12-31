import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { Icon } from 'src/app/shared/components/icon';
import { DespacharPedidoService } from 'src/app/shared/services/despachar-pedido.service';

@Component({
  selector: 'app-despachar-pedido',
  standalone: true,
  imports: [CommonModule, Icon],
  templateUrl: './despachar-pedido.html',
})
export class DespacharPedido {
  public dialogService = inject(DespacharPedidoService);

  trackingInput = signal('');

  constructor() {
    // Precarga el código si ya existía o limpia el input al abrir
    effect(() => {
      const abierto = this.dialogService.isOpen();
      const pedido = untracked(() => this.dialogService.pedido());

      if (abierto) {
        this.trackingInput.set(pedido?.detalle_envio?.tracking_number ?? '');
      } else {
        this.trackingInput.set('');
      }
    });
  }

  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && this.dialogService.isOpen()) {
      this.dialogService.cancelar();
    }
  }

  confirmar() {
    const codigo = this.trackingInput().trim().toUpperCase();
    if (!codigo) return;
    this.dialogService.confirmar(codigo);
  }

  cancelar() {
    this.dialogService.cancelar();
  }
}