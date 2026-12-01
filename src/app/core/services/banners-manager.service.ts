import { inject, Injectable, signal } from '@angular/core';
import { finalize, forkJoin, Observable, of, switchMap, tap } from 'rxjs';
import { AdminStoreService } from './admin-store.service';
import { ToastService } from './toast.service';
import { ConfirmService } from './confirm.service';
import {
  ActualizarBannerRequest,
  BannerAdminDTO,
  BannerFormData,
  CrearBannerRequest,
} from '../models/banner.model';
import { BannersServiceBackend } from '../services-backend/banners.service.backend';

@Injectable({ providedIn: 'root' })
export class BannersManagerService {
  private bannersService = inject(BannersServiceBackend);
  private adminStore = inject(AdminStoreService);
  private toastService = inject(ToastService);
  private confirmService = inject(ConfirmService);

  isSaving = signal(false);
  processingId = signal<number | null>(null);

  // --- CREAR O EDITAR ---
  guardarBanner(form: BannerFormData): Observable<BannerAdminDTO> {
    const catalogoId = this.adminStore.catalogoId();
    const proceso = this.toastService.loading(
      form.id ? 'Actualizando portada...' : 'Creando portada...'
    );
    this.isSaving.set(true);

    const subirDesktop$ = form.archivo_desktop
      ? this.bannersService.uploadImagen(form.archivo_desktop, catalogoId)
      : of(null);

    const subirMobile$ = form.archivo_mobile
      ? this.bannersService.uploadImagen(form.archivo_mobile, catalogoId)
      : of(null);

    return forkJoin({ desktop: subirDesktop$, mobile: subirMobile$ }).pipe(
      switchMap(({ desktop, mobile }) => {
        const imagenDesktopFinal = desktop ? desktop.url : form.imagen_desktop;
        const imagenMobileFinal = mobile ? mobile.url : form.imagen_mobile;

        const payload: CrearBannerRequest | ActualizarBannerRequest = {
          titulo: form.titulo.trim() || null,
          imagen_desktop: imagenDesktopFinal || null,
          imagen_mobile: imagenMobileFinal || null,
          categoria_id: form.categoria_id ? Number(form.categoria_id) : null,
          activo: form.activo,
        };

        if (form.id) {
          return this.bannersService.updateBanner(catalogoId, form.id, payload).pipe(
            tap({
              next: (actualizado) => {
                this.adminStore.updateBannerEnLista(actualizado);
                proceso.success('Portada actualizada');
              },
              error: (err) => {
                console.error('Error al actualizar portada:', err);
                proceso.error(err?.error?.error || 'No se pudo actualizar la portada');
              },
            })
          );
        }

        return this.bannersService.createBanner(catalogoId, payload).pipe(
          tap({
            next: (creado) => {
              this.adminStore.agregarBannerALista(creado);
              proceso.success('Portada creada con éxito');
            },
            error: (err) => {
              console.error('Error al crear portada:', err);
              proceso.error(err?.error?.error || 'No se pudo crear la portada');
            },
          })
        );
      }),
      finalize(() => this.isSaving.set(false))
    );
  }

  // --- PAUSAR / REANUDAR ---
  async toggleActivo(banner: BannerAdminDTO): Promise<void> {
    const estaActivo = banner.activo;

    const confirmacion = await this.confirmService.ask({
      title: estaActivo ? '¿Pausar portada?' : '¿Activar portada?',
      message: estaActivo
        ? 'Tus clientes dejarán de ver esta portada en el inicio del catálogo hasta que la actives de nuevo.'
        : 'La portada volverá a mostrarse en el inicio de tu catálogo.',
      confirmText: estaActivo ? 'Pausar' : 'Activar',
      cancelText: 'Volver',
      icon: estaActivo ? 'pause' : 'play',
      type: estaActivo ? 'warning' : 'info',
    });

    if (!confirmacion) return;

    const catalogoId = this.adminStore.catalogoId();
    const proceso = this.toastService.loading(
      estaActivo ? 'Pausando portada...' : 'Activando portada...'
    );

    this.processingId.set(banner.id);

    this.bannersService
      .updateBanner(catalogoId, banner.id, { activo: !estaActivo })
      .pipe(finalize(() => this.processingId.set(null)))
      .subscribe({
        next: (actualizado) => {
          this.adminStore.updateBannerEnLista(actualizado);
          proceso.success(estaActivo ? 'Portada pausada' : '¡Portada activada!');
        },
        error: (err) => {
          console.error('Error al cambiar estado de portada:', err);
          proceso.error('No se pudo cambiar el estado de la portada');
        },
      });
  }

  // --- ELIMINAR ---
  async eliminar(banner: BannerAdminDTO): Promise<void> {
    const nombre = banner.titulo ? `"${banner.titulo}"` : 'esta portada';

    const confirmacion = await this.confirmService.ask({
      title: '¿Eliminar portada?',
      message: `¿Estás seguro de que querés eliminar ${nombre} junto con sus imágenes? Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      icon: 'trash',
      type: 'danger',
    });

    if (!confirmacion) return;

    const catalogoId = this.adminStore.catalogoId();
    const proceso = this.toastService.loading('Eliminando portada...');

    this.processingId.set(banner.id);

    this.bannersService
      .deleteBanner(catalogoId, banner.id)
      .pipe(finalize(() => this.processingId.set(null)))
      .subscribe({
        next: () => {
          this.adminStore.eliminarBannerDeLista(banner.id);
          proceso.success('Portada eliminada definitivamente');
        },
        error: (err) => {
          console.error('Error al eliminar portada:', err);
          proceso.error('Hubo un error al intentar eliminar la portada');
        },
      });
  }

  // --- REORDENAR ---
  reordenar(bannersOrdenados: BannerAdminDTO[]): void {
    const catalogoId = this.adminStore.catalogoId();
    const estadoAnterior = this.adminStore.banners();

    this.adminStore.reordenarBannersEnLista(bannersOrdenados);

    const ids = bannersOrdenados.map((b) => b.id);
    this.bannersService.reordenarBanners(catalogoId, ids).subscribe({
      next: () => this.toastService.show('Orden actualizado', 'success'),
      error: (err) => {
        console.error('Error al reordenar portadas:', err);
        this.adminStore.reordenarBannersEnLista(estadoAnterior);
        this.toastService.show('No se pudo guardar el nuevo orden', 'error');
      },
    });
  }
}