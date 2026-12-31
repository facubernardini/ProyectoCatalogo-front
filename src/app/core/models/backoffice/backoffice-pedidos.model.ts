import { EstadoPedido } from "../pedido.model";

export interface PedidoBoDTO {
  id: string;
  numero_pedido: number;
  creado_el: string;
  tienda_nombre: string;
  estado: EstadoPedido;
  total_final: number;
  cantidad_items: number;
  metodo_entrega: string;
  metodo_pago: string;
  aplico_cupon: boolean;
}

export interface BackofficePaginationDTO {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface BackofficePedidosResponseDTO {
  data: PedidoBoDTO[];
  pagination: BackofficePaginationDTO;
}

export interface BackofficePedidosFiltros {
  page?: number;
  limit?: number;
  catalogoId?: number | null;
  estado?: EstadoPedido | null;
}