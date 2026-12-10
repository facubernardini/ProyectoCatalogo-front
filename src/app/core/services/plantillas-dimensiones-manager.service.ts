import { inject, Injectable, signal } from '@angular/core';
import { AdminStoreService } from './admin-store.service';
import { ToastService } from './toast.service';
import { finalize } from 'rxjs';
import { PlantillaDimensionDTO } from '../models/plantilla-dimension.model';
import { PlantillasDimensionesServiceBackend } from '../services-backend/plantillas-dimensiones.ServiceBackend';

@Injectable({ providedIn: 'root' })
export class PlantillasDimensionesManagerService {
  private plantillasBackend = inject(PlantillasDimensionesServiceBackend);
  private adminStore = inject(AdminStoreService);
  private toastService = inject(ToastService);

  public isLoading = signal(false);

  // --- CREAR O EDITAR ---
  guardar(plantillaData: any, currentPlantilla?: PlantillaDimensionDTO | null) {
    const catalogoId = this.adminStore.catalogo()?.id;

    if (!catalogoId) {
      this.toastService.show('Ocurrió un error inesperado al obtener tu tienda', 'error');
      return;
    }

    const proceso = this.toastService.loading(currentPlantilla ? 'Actualizando empaque...' : 'Creando empaque...');

    this.isLoading.set(true);

    const finalData = { 
      ...plantillaData,
      catalogo_id: catalogoId 
    };

    const request = currentPlantilla && currentPlantilla.id
      ? this.plantillasBackend.updatePlantilla(currentPlantilla.id, finalData)
      : this.plantillasBackend.createPlantilla(finalData);

    request.pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (res) => {
        if (currentPlantilla) {
          this.adminStore.updatePlantillaEnLista(res);
          proceso.success('Empaque actualizado');
        } else {
          this.adminStore.agregarPlantillaALista(res);
          proceso.success('Empaque creado con éxito');
        }
      },
      error: (err) => {
        console.error('Error al guardar empaque:', err);
        const mensajeError = err.error?.mensaje || 'Hubo un error al guardar el empaque';
        proceso.error(mensajeError);
      }
    });
  }

  // --- ELIMINAR ---
  eliminar(id: number) {
    const proceso = this.toastService.loading('Eliminando empaque...');

    this.isLoading.set(true);
    
    this.plantillasBackend.deletePlantilla(id).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: () => {
        this.adminStore.eliminarPlantillaDeLista(id);

        if (this.adminStore.catalogo()?.plantilla_dimension_default_id === id) {
          this.adminStore.catalogo.update(cat =>
            cat ? { ...cat, plantilla_dimension_default_id: null } : cat
          );
        }
        
        proceso.success('Empaque eliminado con éxito');
      },
      error: (err) => {
        console.error('Error al eliminar empaque:', err);
        const mensajeError = err.error?.mensaje || 'No se pudo eliminar el empaque';
        proceso.error(mensajeError);
      }
    });
  }

  // --- ASIGNAR PLANTILLA A TODOS LOS PRODUCTOS DE UNA CATEGORIA ---
  asignarACategoria(
    plantillaId: number,
    categoriaId: number,
    productoIds: number[],
    onSuccess?: () => void
  ) {
    const proceso = this.toastService.loading('Aplicando empaque a la categoría...');
    this.isLoading.set(true);

    this.plantillasBackend
      .asignarACategoria(plantillaId, {
        categoria_id: categoriaId,
        producto_ids: productoIds
      })
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.adminStore.refrescarProductos();
          const texto = res.actualizados === 1
            ? 'Empaque aplicado a 1 producto'
            : `Empaque aplicado a ${res.actualizados} productos`;
          proceso.success(texto);
          onSuccess?.();
        },
        error: (err) => {
          console.error('Error al asignar empaque a categoría:', err);
          proceso.error(err.error?.mensaje || 'No se pudo asignar el empaque a la categoría');
        }
      });
  }

  // --- ASIGNAR UNA PLANTILLA POR DEFECTO A TODA LA TIENDA ---
  marcarComoDefault(plantillaId: number) {
    const proceso = this.toastService.loading('Actualizando empaque por defecto...');
    this.isLoading.set(true);

    this.plantillasBackend
      .marcarComoDefault(plantillaId)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: ({ plantilla_dimension_default_id }) => {
          this.adminStore.catalogo.update(cat =>
            cat ? { ...cat, plantilla_dimension_default_id } : cat
          );
          proceso.success('Empaque por defecto actualizado');
        },
        error: (err) => {
          proceso.error(err.error?.mensaje || 'No se pudo actualizar el empaque por defecto');
        },
      });
  }
}