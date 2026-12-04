import { Component } from '@angular/core';

@Component({
  selector: 'app-panel-vendedor-skeleton',
  standalone: true,
  templateUrl: './panel-vendedor-skeleton.html',
})
export class PanelVendedorSkeleton {
  readonly navPrincipalItems = ['w-14', 'w-20', 'w-16', 'w-24', 'w-16', 'w-20'];
  readonly navAjustesItems = ['w-16', 'w-28'];
  readonly pedidosMock = [1, 2];
  readonly stockMock = [1, 2];
  readonly accesosMock = [1, 2, 3];
  readonly mobileNavMock = [1, 2, 3, 4, 5];
}