import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { BannerPublicoDTO } from 'src/app/core/models/banner.model';
import { CategoriaVendedor } from 'src/app/core/models/categoriaVendedor.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { Icon } from 'src/app/shared/components/icon';
import { CategoryViewService } from 'src/app/shared/services/category-view.service';
import { ExploradorProductosService } from 'src/app/shared/services/explorador-productos.service';

@Component({
  selector: 'app-banners-carousel',
  imports: [CommonModule, Icon],
  templateUrl: './banners-carousel.html',
  styleUrl: './banners-carousel.css',
})
export class BannersCarousel {
  private router = inject(Router);
  private adminStore = inject(AdminStoreService);
  private categoryViewService = inject(CategoryViewService);
  private exploradorProductosService = inject(ExploradorProductosService);

  imagenesCargadas = signal<Set<string>>(new Set());

  public esDesktop = signal(
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  banners = computed(() => {
    const todos = this.adminStore.bannersPublicos();
    const desktop = this.esDesktop();

    return todos.filter((b) => (desktop ? Boolean(b.imagen_desktop) : Boolean(b.imagen_mobile)));
  });

  private readonly UMBRAL_SWIPE_PX = 50;

  indiceActual = signal(0);
  isDragging = signal(false);
  dragOffsetPx = signal(0);

  tieneMultiples = computed(() => this.banners().length > 1);

  private touchStartX = 0;
  private touchStartY = 0;
  private anchoContenedor = 0;
  private ejeBloqueado: 'horizontal' | 'vertical' | null = null;
  private huboSwipe = false;

  constructor() {
    effect(() => {
      const total = this.banners().length;
      if (total > 0 && untracked(() => this.indiceActual()) >= total) {
        this.indiceActual.set(0);
      }
    });
  }

  onImageLoad(url: string | null | undefined): void {
    if (!url) return;
    this.imagenesCargadas.update((set) => {
      const nuevoSet = new Set(set);
      nuevoSet.add(url);
      return nuevoSet;
    });
  }

  isImageLoaded(url: string | null | undefined): boolean {
    if (!url) return false;
    return this.imagenesCargadas().has(url);
  }

  siguiente(): void {
    const total = this.banners().length;
    if (total <= 1) return;

    this.indiceActual.update((i) => (i + 1) % total);
  }

  anterior(): void {
    const total = this.banners().length;
    if (total <= 1) return;

    this.indiceActual.update((i) => (i - 1 + total) % total);
  }

  irA(indice: number): void {
    if (indice < 0 || indice >= this.banners().length) return;

    this.indiceActual.set(indice);
  }

  onTouchStart(event: TouchEvent): void {
    if (!this.tieneMultiples()) return;

    const touch = event.touches[0];
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.anchoContenedor = (event.currentTarget as HTMLElement).clientWidth || window.innerWidth;
    this.ejeBloqueado = null;
    this.huboSwipe = false;
    this.dragOffsetPx.set(0);
  }

  onTouchMove(event: TouchEvent): void {
    if (!this.tieneMultiples()) return;

    const touch = event.touches[0];
    const deltaX = touch.clientX - this.touchStartX;
    const deltaY = touch.clientY - this.touchStartY;

    if (!this.ejeBloqueado) {
      if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;

      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        this.ejeBloqueado = 'horizontal';
        this.isDragging.set(true);
        this.huboSwipe = true;
      } else {
        this.ejeBloqueado = 'vertical';
        return;
      }
    }

    if (this.ejeBloqueado !== 'horizontal') return;

    event.preventDefault();

    let offset = Math.max(-this.anchoContenedor, Math.min(this.anchoContenedor, deltaX));

    const esPrimero = this.indiceActual() === 0 && offset > 0;
    const esUltimo = this.indiceActual() === this.banners().length - 1 && offset < 0;
    if (esPrimero || esUltimo) {
      offset *= 0.35;
    }

    this.dragOffsetPx.set(offset);
  }

  onTouchEnd(event: TouchEvent): void {
    if (!this.tieneMultiples()) return;

    if (this.ejeBloqueado === 'horizontal') {
      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - this.touchStartX;

      if (deltaX < -this.UMBRAL_SWIPE_PX) {
        this.siguiente();
      } else if (deltaX > this.UMBRAL_SWIPE_PX) {
        this.anterior();
      }
    }

    this.finalizarArrastre();
  }

  onTouchCancel(): void {
    this.finalizarArrastre();
  }

  private finalizarArrastre(): void {
    this.isDragging.set(false);
    this.dragOffsetPx.set(0);
    this.ejeBloqueado = null;
  }

  abrirCategoriaDesdeBanner(banner: BannerPublicoDTO): void {
    if (this.huboSwipe) {
      this.huboSwipe = false;
      return;
    }

    if (!banner.categoria_id) return;

    const categoria = this.buscarCategoriaPorId(banner.categoria_id);
    if (!categoria) return;

    // Rubro indumentaria: navega por ruta tanto en mobile como en desktop
    if (this.adminStore.esIndumentaria()) {
      const slug = this.crearSlug(categoria.nombre);
      this.router.navigate(['/', slug]);
      return;
    }

    const esDesktop = window.matchMedia('(min-width: 768px)').matches;

    const data: any = {
      nombre: categoria.nombre,
      es_agrupadora: categoria.es_agrupadora || false,
    };

    if (categoria.es_agrupadora && categoria.subcategorias?.length) {
      data.nombres_hijas = categoria.subcategorias.map((s) => s.nombre);
    }

    if (esDesktop) {
      this.exploradorProductosService.verCategoria(data);
      return;
    }

    this.categoryViewService.open(data, false);
  }

  private buscarCategoriaPorId(id: number): CategoriaVendedor | null {
    for (const cat of this.adminStore.categorias()) {
      if (cat.id === id) return cat;
      if (cat.subcategorias?.length) {
        const hija = cat.subcategorias.find((s) => s.id === id);
        if (hija) return hija;
      }
    }
    return null;
  }

  private crearSlug(texto: string): string {
    if (!texto) return '';
    return texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9 -]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
}