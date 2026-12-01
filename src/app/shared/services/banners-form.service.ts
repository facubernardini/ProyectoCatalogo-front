import { computed, inject, Injectable, signal } from '@angular/core';
import { BannerAdminDTO, BannerFormData } from 'src/app/core/models/banner.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { BannersManagerService } from 'src/app/core/services/banners-manager.service';
import { ToastService } from 'src/app/core/services/toast.service';

@Injectable({ providedIn: 'root' })
export class BannerFormService {
  private bannersManager = inject(BannersManagerService);
  private adminStore = inject(AdminStoreService);
  private toastService = inject(ToastService);

  readonly MAX_BANNERS = 6;

  isOpen = signal(false);
  editingBanner = signal<BannerAdminDTO | null>(null);

  formData = signal<BannerFormData>(this.crearFormVacio());

  previewDesktop = signal<string | null>(null);
  previewMobile = signal<string | null>(null);

  isSaving = this.bannersManager.isSaving;

  tieneAlMenosUnaImagen = computed(() => {
    const f = this.formData();
    return Boolean(f.imagen_desktop || f.archivo_desktop || f.imagen_mobile || f.archivo_mobile);
  });

  openCreate(): void {
    if (!this.adminStore.puedeAgregarBanner()) {
      this.toastService.show(`Alcanzaste el límite máximo de ${this.MAX_BANNERS} portadas.`, 'error');
      return;
    }

    this.limpiarPreviewsLocales();
    this.editingBanner.set(null);
    this.formData.set(this.crearFormVacio());
    this.isOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  openEdit(banner: BannerAdminDTO): void {
    this.limpiarPreviewsLocales();
    this.editingBanner.set({ ...banner });
    this.formData.set({
      id: banner.id,
      titulo: banner.titulo ?? '',
      imagen_desktop: banner.imagen_desktop,
      imagen_mobile: banner.imagen_mobile,
      categoria_id: banner.categoria_id,
      activo: banner.activo,
      archivo_desktop: null,
      archivo_mobile: null,
    });
    this.isOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  seleccionarImagen(event: Event, tipo: 'desktop' | 'mobile'): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.toastService.show('Seleccioná un archivo de imagen válido (JPG, PNG o WebP).', 'error');
      input.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      this.toastService.show('La imagen no puede superar los 10 MB.', 'error');
      input.value = '';
      return;
    }

    const objectUrl = URL.createObjectURL(file);

    if (tipo === 'desktop') {
      this.revocarUrl(this.previewDesktop());
      this.previewDesktop.set(objectUrl);
      this.formData.update((f) => ({ ...f, archivo_desktop: file }));
    } else {
      this.revocarUrl(this.previewMobile());
      this.previewMobile.set(objectUrl);
      this.formData.update((f) => ({ ...f, archivo_mobile: file }));
    }

    input.value = '';
  }

  quitarImagen(tipo: 'desktop' | 'mobile'): void {
    if (tipo === 'desktop') {
      this.revocarUrl(this.previewDesktop());
      this.previewDesktop.set(null);
      this.formData.update((f) => ({ ...f, imagen_desktop: null, archivo_desktop: null }));
    } else {
      this.revocarUrl(this.previewMobile());
      this.previewMobile.set(null);
      this.formData.update((f) => ({ ...f, imagen_mobile: null, archivo_mobile: null }));
    }
  }

	setCategoria(categoriaId: number | null): void {
    this.formData.update((f) => ({ ...f, categoria_id: categoriaId }));
  }

  close(): void {
    if (this.isSaving()) return;
    this.forzarCierre();
  }

  private forzarCierre(): void {
    this.limpiarPreviewsLocales();
    this.isOpen.set(false);
    this.editingBanner.set(null);
    this.formData.set(this.crearFormVacio());
    document.body.style.overflow = 'auto';
  }

  save(): void {
    if (this.isSaving()) return;

    if (!this.tieneAlMenosUnaImagen()) {
      this.toastService.show('Debés cargar al menos una imagen (computadora o celular).', 'error');
      return;
    }

    this.bannersManager.guardarBanner(this.formData()).subscribe({
      next: () => this.forzarCierre(),
    });
  }

  private crearFormVacio(): BannerFormData {
    return {
      titulo: '',
      imagen_desktop: null,
      imagen_mobile: null,
      categoria_id: null,
      activo: true,
      archivo_desktop: null,
      archivo_mobile: null,
    };
  }

  private revocarUrl(url: string | null): void {
    if (url) URL.revokeObjectURL(url);
  }

  private limpiarPreviewsLocales(): void {
    this.revocarUrl(this.previewDesktop());
    this.revocarUrl(this.previewMobile());
    this.previewDesktop.set(null);
    this.previewMobile.set(null);
  }
}