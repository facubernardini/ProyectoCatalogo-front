import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { BannerAdminDTO } from 'src/app/core/models/banner.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { BannersManagerService } from 'src/app/core/services/banners-manager.service';
import { Icon } from 'src/app/shared/components/icon';
import { BannerFormService } from 'src/app/shared/services/banners-form.service';

@Component({
  selector: 'app-banners',
  standalone: true,
  imports: [CommonModule, Icon],
  templateUrl: './banners.html',
})
export class Banners {
  readonly adminStore = inject(AdminStoreService);
  readonly bannersManager = inject(BannersManagerService);
  readonly formService = inject(BannerFormService);

  readonly MAX_BANNERS = 6;

  imagenesCargadas = signal<Set<string>>(new Set());

  banners = this.adminStore.banners;
  puedeAgregar = this.adminStore.puedeAgregarBanner;

  onImageLoad(key: string): void {
    this.imagenesCargadas.update((set) => {
      const nuevoSet = new Set(set);
      nuevoSet.add(key);
      return nuevoSet;
    });
  }

  isImageLoaded(key: string): boolean {
    return this.imagenesCargadas().has(key);
  }

  toggleActivo(banner: BannerAdminDTO): void {
    this.bannersManager.toggleActivo(banner);
  }

  eliminar(banner: BannerAdminDTO): void {
    this.bannersManager.eliminar(banner);
  }

  moverPosicion(index: number, direccion: -1 | 1): void {
    const lista = [...this.banners()];
    const nuevoIndex = index + direccion;
    if (nuevoIndex < 0 || nuevoIndex >= lista.length) return;

    [lista[index], lista[nuevoIndex]] = [lista[nuevoIndex], lista[index]];
    this.bannersManager.reordenar(lista);
  }
}