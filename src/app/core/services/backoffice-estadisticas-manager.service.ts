import { inject, Injectable, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { ToastService } from 'src/app/core/services/toast.service';
import { BackofficeEstadisticasServiceBackend } from 'src/app/core/services-backend/backoffice-estadisticas.ServiceBackend';
import { BackofficeHistoricoDTO, BackofficeMensualDTO } from '../models/backoffice/backoffice-estadisticas.model';

@Injectable({
  providedIn: 'root',
})
export class BackofficeEstadisticasManagerService {
    private api = inject(BackofficeEstadisticasServiceBackend);
    private toastService = inject(ToastService);

    private hoy = new Date();

    public historico = signal<BackofficeHistoricoDTO | null>(null);
    public mensual = signal<BackofficeMensualDTO | null>(null);

    public isLoadingHistorico = signal(false);
    public isLoadingMensual = signal(false);

    public mesSeleccionado = signal(this.hoy.getMonth() + 1);
    public anioSeleccionado = signal(this.hoy.getFullYear());

    cargarTodoInicial() {
        this.cargarHistorico();
        this.cargarMensual(this.mesSeleccionado(), this.anioSeleccionado());
    }

    cargarHistorico() {
        this.isLoadingHistorico.set(true);
        this.api
            .obtenerHistorico()
            .pipe(finalize(() => this.isLoadingHistorico.set(false)))
            .subscribe({
                next: (data) => this.historico.set(data),
                error: () => this.toastService.show('Error al cargar el histórico general', 'error'),
            });
    }

    cargarMensual(mes: number, anio: number) {
        this.mesSeleccionado.set(mes);
        this.anioSeleccionado.set(anio);
        this.isLoadingMensual.set(true);

        this.api
            .obtenerMensual(mes, anio)
            .pipe(finalize(() => this.isLoadingMensual.set(false)))
            .subscribe({
                next: (data) => this.mensual.set(data),
                error: () => this.toastService.show('Error al cargar las estadísticas del mes', 'error'),
        });
    }
}