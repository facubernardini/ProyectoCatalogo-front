import { Component } from '@angular/core';

@Component({
  selector: 'app-backoffice-skeleton',
  standalone: true,
  templateUrl: './backoffice-skeleton.html',
})
export class BackofficeSkeleton {
  readonly sidebarItems = ['w-14', 'w-24', 'w-20'];
  readonly metricasMock = [1, 2];
  readonly pendientesPagoMock = [1];
  readonly actividadMock = [1, 2];
  readonly mobileNavMock = ['w-10', 'w-16', 'w-14'];
}