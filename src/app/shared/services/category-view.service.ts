import { Injectable, signal } from '@angular/core';
import { CategoriaViewData } from 'src/app/core/models/categoriaVendedor.model';

@Injectable({ providedIn: 'root' })
export class CategoryViewService {
  isOpen = signal(false);
  categoria = signal<CategoriaViewData | null>(null);

  abrirMenuAlCerrar = signal(true);

  open(data: CategoriaViewData, abrirMenu = true) {
    this.categoria.set(data);
    this.abrirMenuAlCerrar.set(abrirMenu);
    this.isOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  close() {
    this.isOpen.set(false);
    setTimeout(() => this.categoria.set(null), 300);
    this.abrirMenuAlCerrar.set(true);
    document.body.style.overflow = 'auto';
  }
}