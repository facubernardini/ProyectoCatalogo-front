import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DisableNumberScrollDirective } from 'src/app/core/directives/disable-number-scroll.directive';
import { ConfirmService } from 'src/app/core/services/confirm.service';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { Icon } from '../../components/icon';
import { PlantillasDimensionesService } from '../../services/plantillas-dimensiones.service';
import { PlantillaDimensionDTO } from 'src/app/core/models/plantilla-dimension.model';

@Component({
  selector: 'app-plantillas-dimensiones',
  standalone: true,
  imports: [DisableNumberScrollDirective, Icon, CommonModule, FormsModule],
  templateUrl: './plantillas-dimensiones.html',
  styleUrl: './plantillas-dimensiones.css',
})
export class PlantillasDimensiones {
  public plantillasFormService = inject(PlantillasDimensionesService);
  public adminStore = inject(AdminStoreService);
  private confirmService = inject(ConfirmService);

  menuAbiertoId = signal<number | null>(null);

  toggleMenu(id: number, event: Event) {
    event.stopPropagation();
    this.menuAbiertoId.update(actual => (actual === id ? null : id));
  }

  cerrarMenu() {
    if (this.menuAbiertoId() !== null) {
      this.menuAbiertoId.set(null);
    }
  }

  asignarACategoria(plantilla: PlantillaDimensionDTO, event: Event) {
    event.stopPropagation();
    this.menuAbiertoId.set(null);
    this.plantillasFormService.openAsignar(plantilla);
  }

  marcarPorDefecto(plantilla: PlantillaDimensionDTO, event: Event) {
    event.stopPropagation();
    this.menuAbiertoId.set(null);
    this.plantillasFormService.marcarComoDefault(plantilla.id);
  }

  async eliminar(plantilla: PlantillaDimensionDTO, event?: Event) {
    event?.stopPropagation();
    this.menuAbiertoId.set(null);

    const esDefault = this.plantillasFormService.plantillaDefaultId() === plantilla.id;
    const message = esDefault
      ? `"${plantilla.nombre}" es tu empaque por defecto. Si lo eliminás, los productos sin empaque propio usarán medidas genéricas hasta que elijas otro.`
      : `Si eliminás "${plantilla.nombre}", los productos asociados a este empaque pasarán a usar tu empaque por defecto.`;

    const confirmado = await this.confirmService.ask({
      title: '¿Eliminar empaque?',
      message,
      icon: 'trash',
      type: 'danger',
      confirmText: 'Sí, eliminar',
      cancelText: 'Cancelar'
    });

    if (confirmado) {
      this.plantillasFormService.delete(plantilla.id);
    }
  }
}