import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Icon } from '@shared/components/icon';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { BannerFormService } from '../../services/banners-form.service';

interface CategoriaPlana {
  id: number;
  nombre: string;
  es_agrupadora?: boolean;
  _nivel: 0 | 1;
  _isLastSub?: boolean;
}

@Component({
  selector: 'app-banners-form',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon],
  templateUrl: './banners-form.html',
  styleUrl: './banners-form.css',
})
export class BannersForm {
  public formService = inject(BannerFormService);
  public adminStore = inject(AdminStoreService);

  searchQuery = signal('');
  isCategoriaDropdownOpen = signal(false);

  private categoriasAplanadas = computed<CategoriaPlana[]>(() => {
    const resultado: CategoriaPlana[] = [];

    for (const cat of this.adminStore.categorias()) {
      resultado.push({ ...cat, _nivel: 0 });

      if (cat.subcategorias && cat.subcategorias.length > 0) {
        cat.subcategorias.forEach((sub: any, index: number) => {
          const esUltima = index === cat.subcategorias!.length - 1;
          resultado.push({ ...sub, _nivel: 1, _isLastSub: esUltima });
        });
      }
    }

    return resultado;
  });

  public categoriasFiltradas = computed<CategoriaPlana[]>(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const lista = this.categoriasAplanadas();

    if (!query) return lista;

    return lista.filter((c) => c.nombre.toLowerCase().includes(query));
  });

  public categoriaSeleccionada = computed<CategoriaPlana | null>(() => {
    const id = this.formService.formData().categoria_id;
    if (!id) return null;

    return this.categoriasAplanadas().find((c) => c.id === id && !c.es_agrupadora) ?? null;
  });

  // Lo que se ve en el input: si está abierto busca, si está cerrado muestra la elegida
  public valorInput = computed(() => {
    if (this.isCategoriaDropdownOpen()) {
      return this.searchQuery();
    }
    return this.categoriaSeleccionada()?.nombre ?? '';
  });

  constructor() {
    effect(() => {
      if (!this.formService.isOpen()) {
        this.isCategoriaDropdownOpen.set(false);
        this.searchQuery.set('');
      }
    });
  }

  abrirDropdown(): void {
    this.searchQuery.set('');
    this.isCategoriaDropdownOpen.set(true);
  }

  cerrarDropdown(): void {
    this.isCategoriaDropdownOpen.set(false);
    this.searchQuery.set('');
  }

  onInputChange(valor: string): void {
    if (!this.isCategoriaDropdownOpen()) {
      this.isCategoriaDropdownOpen.set(true);
    }
    this.searchQuery.set(valor);
  }

  isCategoriaSelected(categoriaId: number): boolean {
    return this.formService.formData().categoria_id === categoriaId;
  }

  seleccionarCategoria(categoriaId: number): void {
    const actual = this.formService.formData().categoria_id;
    const nuevoId = actual === categoriaId ? null : categoriaId;

    this.formService.setCategoria(nuevoId);
    this.cerrarDropdown();
  }

  limpiarCategoria(event: Event): void {
    event.stopPropagation();
    this.formService.setCategoria(null);
    this.searchQuery.set('');
  }
}