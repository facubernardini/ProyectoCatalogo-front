import { Component, computed, inject, input, signal } from '@angular/core';
import { Producto } from 'src/app/core/models/producto.model';
import { Icon } from "@shared/components/icon";
import { Presentacion } from 'src/app/core/models/presentacion.model';
import { CommonModule } from '@angular/common';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-product-card-indumentaria',
  standalone: true,
  imports: [CommonModule, Icon],
  templateUrl: './product-card-indumentaria.html',
})
export class ProductCardIndumentaria {
  public adminStore = inject(AdminStoreService);
  private router = inject(Router);

  producto = input.required<Producto>();

  public imageLoaded = signal(false);

  portada = computed(() => {
    const prod = this.producto();
    
    if (prod.imagenes && prod.imagenes.length > 0) {
      const general = prod.imagenes.find((img: any) => img.color_asociado === null);
      return general ? general.url : prod.imagenes[0].url;
    }
    
    return prod.imagen;
  });

  imagenHover = computed(() => {
    const prod = this.producto();
    
    if (prod.imagenes && prod.imagenes.length > 1) {
      const portadaUrl = this.portada();
      const hoverImg = prod.imagenes.find((img: any) => img.url !== portadaUrl);
      return hoverImg ? hoverImg.url : null;
    }
    
    return null;
  });

  estaAgotado = computed(() => this.presentacionesDisponibles().length === 0);

  mejorOferta = computed(() => this.getMejorOferta(this.presentacionesDisponibles()));

  presentacionesDisponibles = computed(() => {
    const prod = this.producto();
    const permiteVentaSinStock = this.adminStore.catalogo()?.permitir_ventas_sin_stock ?? false;
    
    return prod.presentaciones.filter(p => {
      const estaActiva = p.activo !== false;
      
      const tieneStock = permiteVentaSinStock || (p.stock === null || p.stock > 0);

      return estaActiva && tieneStock;
    });
  });

  precioEfectivo = computed<number | null>(() => {
    const cheapest = this.mejorOferta();
    const catalogo = this.adminStore.catalogo();
    if (!cheapest || !catalogo) return null;

    const precioVigente = Number(cheapest.precio_descuento || cheapest.precio);

    // 1. Prioridad: precio_contado individual (solo si está habilitado en el catálogo)
    if (
      catalogo.permite_precio_contado_individual &&
      cheapest.precio_contado != null &&
      Number(cheapest.precio_contado) > 0
    ) {
      const precioFijo = Number(cheapest.precio_contado);
      // Si es >= al precio vigente, no muestra descuento ni cae al % global
      return precioFijo < precioVigente ? precioFijo : null;
    }

    // 2. Fallback: descuento global en efectivo
    const descuentoGlobal = Number(catalogo.descuento_en_efectivo || 0);
    if (descuentoGlobal > 0) {
      return Math.round(precioVigente * (1 - descuentoGlobal / 100));
    }

    return null;
  });

  navegarAlDetalle() {
    const prod = this.producto();
        
    const prodSlug = this.crearSlug(prod.nombre);

    this.router.navigate(['/productos', prodSlug]);
  }

  private crearSlug(texto: string): string {
    return texto
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9 -]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }

  getMejorOferta(presentaciones: Presentacion[]): Presentacion | null {
    if (!presentaciones?.length) return null;

    return presentaciones.reduce((prev, curr) => {
      const precioPrev = prev.precio_descuento ?? prev.precio;
      const precioCurr = curr.precio_descuento ?? curr.precio;
      
      return Number(precioCurr) < Number(precioPrev) ? curr : prev;
    });
  }

  calcularPrecioEfectivo(precioActual: number): number {
    const descuentoPorcentaje = this.adminStore.catalogo()?.descuento_en_efectivo || 0;
    
    if (descuentoPorcentaje <= 0) return precioActual;
    
    const descuento = (precioActual * descuentoPorcentaje) / 100;
    return precioActual - descuento;
  }

  calcularPorcentajeOff(precio: number, precioDescuento: number): number {
    if (!precio || !precioDescuento) return 0;
    return Math.round(((precio - precioDescuento) / precio) * 100);
  }

  onImageLoad() {
    this.imageLoaded.set(true);
  }
}