import { Component, HostListener, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ProductForm } from "@shared/dialogs/product-form/product-form";
import { Toast } from "src/app/shared/components/toast/toast";
import { CategoryForm } from "@shared/dialogs/category-form/category-form";
import { ConfirmDialog } from "@shared/dialogs/confirm-dialog/confirm-dialog";
import { ProductPreview } from "@shared/dialogs/product-preview/product-preview";
import { CategoryDelete } from "@shared/dialogs/category-delete/category-delete";
import { CuponForm } from "@shared/dialogs/cupon-form/cupon-form";
import { CategoryPreview } from "@shared/dialogs/category-preview/category-preview";
import { ProductImportPreview } from "src/app/shared/dialogs/product-import-preview/product-import-preview";
import { PanelNavbar } from "./navbar/navbar";
import { Header } from "./header/header";
import { MenuPrincipal } from "src/app/shared/dialogs/menu-principal/menu-principal";
import { PedidoPreview } from "src/app/shared/dialogs/pedido-preview/pedido-preview";
import { PedidoForm } from "src/app/shared/dialogs/pedido-form/pedido-form";
import { MenuLateralVendedor } from "./menu-lateral-vendedor/menu-lateral-vendedor";
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { PlanesDialog } from 'src/app/shared/dialogs/planes-dialog/planes-dialog';
import { PlantillasDimensiones } from 'src/app/shared/dialogs/plantillas-dimensiones/plantillas-dimensiones';
import { HeaderDesktop } from './header-desktop/header-desktop';
import { BannersForm } from 'src/app/shared/dialogs/banners-form/banners-form';
import { PanelVendedorSkeleton } from 'src/app/shared/components/panel-vendedor-skeleton/panel-vendedor-skeleton';
import { DespacharPedido } from 'src/app/shared/dialogs/despachar-pedido/despachar-pedido';

@Component({
  selector: 'app-panel-vendedor',
  imports: [RouterOutlet, ProductForm, Toast, CategoryForm, ConfirmDialog, ProductPreview, CategoryDelete, CuponForm, CategoryPreview, ProductImportPreview, PanelNavbar, Header, MenuPrincipal, PedidoPreview, PedidoForm, MenuLateralVendedor, PlanesDialog, PlantillasDimensiones, HeaderDesktop, BannersForm, PanelVendedorSkeleton, DespacharPedido],
  templateUrl: './panel-vendedor.html',
  styleUrl: './panel-vendedor.css',
})
export class PanelVendedor {
  public adminStore = inject(AdminStoreService);
  private authService = inject(AuthService);
  private router = inject(Router);

  isDesktop = signal(window.innerWidth >= 768);

  @HostListener('window:resize')
  onResize() {
    this.isDesktop.set(window.innerWidth >= 768);
  }

  ngOnInit() {
    this.adminStore.isLoading.set(true);
    this.authService.refrescarSesion().subscribe({
      next: () => {
        const vendedor = this.authService.vendedorActual();
        
        if (vendedor && vendedor.catalogoId) {
          this.adminStore.cargarDatosPanelVendedor(vendedor.catalogoId);
        }
        else {
          this.adminStore.isLoading.set(false);
          this.authService.logoutExpirado();
        }
      },
      error: () => {
        this.adminStore.isLoading.set(false);
      }
    });
  }

  public tituloPanelActual = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.obtenerTitulo(this.router.url))
    ),
    { initialValue: this.obtenerTitulo(this.router.url) }
  );

  // Diccionario de rutas a títulos
  private obtenerTitulo(url: string): string {
    if (url.includes('inicio')) return 'Resumen General';
    if (url.includes('perfil')) return 'Mi Perfil';
    if (url.includes('mis-productos')) return 'Gestión de Productos';
    if (url.includes('mis-pedidos')) return 'Bandeja de Pedidos';
    if (url.includes('estadisticas')) return 'Estadísticas y Ventas';
    if (url.includes('mi-tienda')) return 'Configuración de la Tienda';
    if (url.includes('mis-cupones')) return 'Cupones de Descuento';
    if (url.includes('mis-categorias')) return 'Organización de Categorías';
    if (url.includes('carga-inicial')) return 'Importar productos desde Excel';
    
    return 'Panel Vendedor';
  }
}
