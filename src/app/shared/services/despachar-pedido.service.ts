import { Injectable, signal } from '@angular/core';
import { PedidoDTO } from 'src/app/core/models/pedido.model';

@Injectable({ providedIn: 'root' })
export class DespacharPedidoService {
  isOpen = signal(false);
  pedido = signal<PedidoDTO | null>(null);

  private resolver?: (tracking: string | null) => void;

  ask(pedido: PedidoDTO): Promise<string | null> {
    this.pedido.set(pedido);
    this.isOpen.set(true);
    document.body.style.overflow = 'hidden';

    return new Promise<string | null>((resolve) => {
      this.resolver = resolve;
    });
  }

  confirmar(trackingNumber: string) {
    const codigo = trackingNumber.trim().toUpperCase();
    if (!codigo) return;
    this.cerrarYResolver(codigo);
  }

  cancelar() {
    this.cerrarYResolver(null);
  }

  private cerrarYResolver(resultado: string | null) {
    this.isOpen.set(false);
    this.pedido.set(null);
    document.body.style.overflow = 'auto';

    if (this.resolver) {
      this.resolver(resultado);
      this.resolver = undefined;
    }
  }
}