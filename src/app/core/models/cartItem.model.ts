export interface CartItem {
  productoId: number;
  presentacionId: number;
  nombre: string;
  unidad: string;
  precio: number;
  precio_base: number;
  precio_contado?: number | null;
  cantidad: number;
  imagen: string | null;
}