import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { NgxChartsModule } from '@swimlane/ngx-charts';
import { BackofficeEstadisticasManagerService } from 'src/app/core/services/backoffice-estadisticas-manager.service';
import { Icon } from 'src/app/shared/components/icon';
import { APP_CONFIG } from 'src/app/shared/constants/app.constants';

@Component({
  selector: 'app-estadisticas-bo',
  imports: [CommonModule, Icon, NgxChartsModule],
  templateUrl: './estadisticas-bo.html',
  styleUrl: './estadisticas-bo.css',
})
export class EstadisticasBo implements OnInit, OnDestroy {
  public statsManager = inject(BackofficeEstadisticasManagerService);

  public mostrarMontos = signal(true);
  public isDropdownMesOpen = signal(false);
  public metricaEvolucion = signal<'pedidos' | 'montoBruto'>('pedidos');

  public opcionesMeses: { valor: number; anio: number; label: string }[] = [];

  private isScrolling = false;
  readonly mesesAnteriores = APP_CONFIG.MESES_ANTERIORES_ESTADISTICAS || 12;

  public colorScheme: any = {
    domain: ['#4F46E5'],
  };

  datosGrafico = computed(() => {
    const metrica = this.metricaEvolucion();
    const datos = this.statsManager.mensual()?.evolucionDiaria;

    if (!datos) return [];

    return datos.map((d) => ({
      name: d.name,
      value: metrica === 'pedidos' ? d.extra.cantidadPedidos : d.extra.montoBruto,
      extra: d.extra,
    }));
  });

  fechasEjeX = computed(() => {
    const datos = this.statsManager.mensual()?.evolucionDiaria;
    if (!datos || datos.length === 0) return [];

    const ultimoIndice = datos.length - 1;

    return datos
      .filter((_, index) => {
        const esUltimoDia = index === ultimoIndice;
        const esMultiploDe5 = index % 5 === 0;

        if (esMultiploDe5 && !esUltimoDia && ultimoIndice - index <= 2) {
          return false;
        }

        return esMultiploDe5 || esUltimoDia;
      })
      .map((item) => item.name);
  });

  ticksEjeY = computed(() => {
    const datos = this.datosGrafico();
    if (!datos || datos.length === 0) return [0];

    const maximo = Math.max(...datos.map((d) => d.value));

    if (this.metricaEvolucion() === 'pedidos') {
      if (maximo === 0) return [0, 1, 2, 3, 4];
      if (maximo < 4) return Array.from({ length: maximo + 1 }, (_, i) => i);

      const techo = Math.ceil(maximo / 4) * 4;
      return [0, techo * 0.25, techo * 0.5, techo * 0.75, techo];
    }

    if (maximo === 0) return [0, 25000, 50000, 75000, 100000];

    const factor = Math.pow(10, Math.floor(Math.log10(maximo)));
    const techo = Math.ceil(maximo / factor) * factor;

    return [0, techo * 0.25, techo * 0.5, techo * 0.75, techo];
  });

  ngOnInit() {
    this.generarMesesPrevios(this.mesesAnteriores);
    this.statsManager.cargarTodoInicial();
    window.addEventListener('scroll', this.onScroll, true);
  }

  ngOnDestroy() {
    window.removeEventListener('scroll', this.onScroll, true);
  }

  cambiarMes(opcion: { valor: number; anio: number }) {
    this.statsManager.cargarMensual(opcion.valor, opcion.anio);
    this.isDropdownMesOpen.set(false);
  }

  obtenerMesSeleccionadoLabel(): string {
    const mes = this.statsManager.mesSeleccionado();
    const anio = this.statsManager.anioSeleccionado();
    const opcion = this.opcionesMeses.find((o) => o.valor === mes && o.anio === anio);
    return opcion ? opcion.label : 'Mes actual';
  }

  formatearEjeY = (valor: number): string => {
    if (this.metricaEvolucion() === 'pedidos') {
      return valor.toString();
    }

    if (valor === 0) return '$0';
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
      notation: 'compact',
      compactDisplay: 'short',
    }).format(valor);
  };

  toggleMontos() {
    this.mostrarMontos.set(!this.mostrarMontos());
  }

  private generarMesesPrevios(cantidad: number) {
    const hoy = new Date();
    const nombresMeses = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];

    for (let i = 0; i < cantidad; i++) {
      const fecha = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
      this.opcionesMeses.push({
        valor: fecha.getMonth() + 1,
        anio: fecha.getFullYear(),
        label: `${nombresMeses[fecha.getMonth()]} ${fecha.getFullYear()}`,
      });
    }
  }

  onScroll = () => {
    if (this.isDropdownMesOpen()) {
      this.isDropdownMesOpen.set(false);
    }

    if (!this.isScrolling) {
      this.isScrolling = true;

      const barras = document.querySelectorAll('ngx-charts-bar-vertical g');
      barras.forEach((barra) => {
        barra.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      });

      document.body.click();

      setTimeout(() => {
        this.isScrolling = false;
      }, 200);
    }
  };
}
