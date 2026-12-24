import { CommonModule } from '@angular/common';
import { Component, input } from '@angular/core';
import { PedidoBoDTO } from 'src/app/core/models/backoffice/backoffice-pedidos.model';
import { EstadoPedido } from 'src/app/core/models/pedido.model';
import { Icon } from 'src/app/shared/components/icon';
import { MEDIO_PAGO_ICONS, MedioPago } from 'src/app/shared/enums/medio-pago.enum';
import { METODO_ENTREGA_ICONS, MetodoEntrega } from 'src/app/shared/enums/metodo-entrega.enum';

@Component({
  selector: 'app-pedido-bo-card',
  standalone: true,
  imports: [CommonModule, Icon],
  templateUrl: './pedido-bo-card.html',
  styleUrl: './pedido-bo-card.css',
})
export class PedidoBoCard {
  pedido = input.required<PedidoBoDTO>();

  estadoPedido = EstadoPedido;
  metodoEntregaIcons = METODO_ENTREGA_ICONS;
  medioPagoIcons = MEDIO_PAGO_ICONS;

  getIconoEntrega(metodo: string): string {
    return this.metodoEntregaIcons[metodo as MetodoEntrega] || 'shop';
  }

  getIconoPago(metodo: string): string {
    return this.medioPagoIcons[metodo as MedioPago] || 'wallet';
  }

  getLabelEstado(estado: EstadoPedido): string {
    const labels: Record<EstadoPedido, string> = {
      [EstadoPedido.PENDIENTE]: 'Pendiente',
      [EstadoPedido.EN_PREPARACION]: 'En preparación',
      [EstadoPedido.LISTO_PARA_ENTREGAR]: 'Listo',
      [EstadoPedido.DESPACHADO]: 'Despachado',
      [EstadoPedido.ENTREGADO]: 'Entregado',
      [EstadoPedido.CANCELADO]: 'Cancelado',
    };
    return labels[estado] ?? estado;
  }
}