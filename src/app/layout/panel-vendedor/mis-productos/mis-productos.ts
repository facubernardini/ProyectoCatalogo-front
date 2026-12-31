import { Component, computed, effect, ElementRef, HostListener, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { Icon } from "@shared/components/icon";
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Producto } from 'src/app/core/models/producto.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ProductoManagerService } from 'src/app/core/services/producto-manager.service';
import { FormsModule } from '@angular/forms';
import { ProductFormService } from '@shared/services/product-form.service';
import { ProductPreviewService } from '@shared/services/product-preview.service';
import { debounceTime, distinctUntilChanged, Subject, Subscription } from 'rxjs';
import { CategoryFormService } from 'src/app/shared/services/category-form.service';
import { APP_CONFIG } from 'src/app/shared/constants/app.constants';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { ContextMenuService } from 'src/app/shared/services/context-menu.service';
import { PlantillasDimensionesService } from 'src/app/shared/services/plantillas-dimensiones.service';

@Component({
  selector: 'app-mis-productos',
  imports: [Icon, CommonModule, FormsModule],
  templateUrl: './mis-productos.html',
  styleUrl: './mis-productos.css',
})
export class MisProductos {
  public adminStore = inject(AdminStoreService);
  private productFormService = inject(ProductFormService);
  private categoryFormService = inject(CategoryFormService);
  private route = inject(ActivatedRoute);
  public authService = inject(AuthService);
  private contextMenu = inject(ContextMenuService);
  private plantillasDimensionesService = inject(PlantillasDimensionesService);
  
  public productManager = inject(ProductoManagerService); 
  public productPreviewService = inject(ProductPreviewService);

  public imageLoaded = signal(false);

  readonly umbralStock = APP_CONFIG.AVISO_BAJO_STOCK;

  private platformId = inject(PLATFORM_ID);
  scrollSentinel = viewChild<ElementRef<HTMLElement>>('scrollSentinel');

  productos = this.adminStore.productos; 
  categorias = this.adminStore.categorias;

  hasCategorias = computed(() => this.categorias().length > 0);
  hasProductos = computed(() => this.productos().length > 0);

  isCategoriaDropdownOpen = signal<boolean>(false);
  isFiltrosOpen = signal<boolean>(false);
  categoriaSeleccionada = signal<string>('todos');
  activeMenuId = signal<number | null>(null);
  isMenuUpward = signal<boolean>(false);
  
  busquedaRaw = signal<string>('');
  filtro = signal<string>('');
  isBuscando = signal<boolean>(false);

  private searchSubject = new Subject<string>();
  private searchSubscription!: Subscription;

  soloDestacados = signal<boolean>(false);
  soloPausados = signal<boolean>(false);
  soloSinFoto = signal<boolean>(false);
  soloConOfertas = signal<boolean>(false);
  soloBajoStock = signal<boolean>(false);

  paginaActual = signal(1);
  itemsPorPagina = 20;

  productosFiltrados = computed(() => {
    const seleccion = this.categoriaSeleccionada();
    const termOriginal = this.filtro().trim();
    const destacados = this.soloDestacados();
    const pausados = this.soloPausados();
    const sinFoto = this.soloSinFoto();
    const conOfertas = this.soloConOfertas();
    const bajoStock = this.soloBajoStock();
    
    let lista = this.adminStore.productos();

    // 1. Filtros estrictos
    if (seleccion !== 'todos') {
      lista = lista.filter(prod => prod.categorias?.some(c => c.nombre === seleccion));
    }
    if (destacados) {
      lista = lista.filter(prod => prod.destacado);
    }
    if (pausados) {
      lista = lista.filter(prod => !prod.activo);
    }
    if (sinFoto) {
      lista = lista.filter(prod => !prod.imagen || prod.imagen.trim() === '');
    }
    if (conOfertas) {
      lista = lista.filter(prod => prod.presentaciones?.some(pres => pres.precio_descuento && pres.precio_descuento > 0));
    }
    if (bajoStock) {
      lista = lista.filter(prod => 
        prod.presentaciones?.some(pres => 
          pres.activo && pres.stock !== null && pres.stock <= this.umbralStock
        )
      );
    }

    // 2. Buscador Avanzado y Scoring (Solo por Nombre y Marca)
    if (termOriginal) {
      const queryLimpia = termOriginal.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const terminosBusqueda = queryLimpia.split(' ').filter(t => t.length > 0);
      const queryCompacta = queryLimpia.replace(/\s+/g, "");

      if (terminosBusqueda.length > 0) {
        const primerTermino = terminosBusqueda[0];

        // A. Filtrado base dual
        lista = lista.filter(p => {
          const camposUnidos = [p.nombre, p.marca].filter(Boolean).join(' ');
          const textoProducto = camposUnidos.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const textoProductoCompacto = textoProducto.replace(/\s+/g, "");

          const matchClasico = terminosBusqueda.every(termino => textoProducto.includes(termino));
          const matchCompacto = textoProductoCompacto.includes(queryCompacta);

          return matchClasico || matchCompacto;
        });

        // B. Sistema de Puntaje (Scoring) y ordenamiento
        lista = lista.map(p => {
          const nombre = (p.nombre || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const marca = (p.marca || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          
          const nombreCompacto = nombre.replace(/\s+/g, "");
          const marcaCompacta = marca.replace(/\s+/g, "");

          let score = 0;

          if (nombre === queryLimpia) {
            score = 100;
          } 
          else if (nombre.startsWith(queryLimpia)) {
            score = 90;
          }
          else if (nombre.includes(queryLimpia)) {
            score = 80;
          }
          else if (nombre.startsWith(primerTermino) && terminosBusqueda.every(t => nombre.includes(t))) {
            score = 70;
          }
          else if (terminosBusqueda.every(t => nombre.includes(t))) {
            score = 60;
          } 
          else if (nombreCompacto.includes(queryCompacta)) {
            score = 55;
          }
          else if (marcaCompacta.includes(queryCompacta)) {
            score = 50; 
          }
          else if (terminosBusqueda.some(t => marca.includes(t))) {
            score = 40;
          } 
          else {
            score = 10;
          }

          return { producto: p, score };
        })
        .sort((a, b) => b.score - a.score)
        .map(item => item.producto);
      }
    }

    return lista;
  });

  productosVisibles = computed(() => {
    const todosLosFiltrados = this.productosFiltrados();
    const limite = this.paginaActual() * this.itemsPorPagina;
    return todosLosFiltrados.slice(0, limite);
  });

  categoriasOrdenadas = computed(() => {
    const lista = this.adminStore.categorias();
    let categoriasFiltradas: any[] = [];
    
    lista.forEach(cat => {
      if (!cat.es_agrupadora) {
        categoriasFiltradas.push(cat);
      }
      
      if (cat.subcategorias && cat.subcategorias.length > 0) {
        cat.subcategorias.forEach((sub: any) => {
          categoriasFiltradas.push(sub);
        });
      }
    });

    return categoriasFiltradas.sort((a, b) => Number(b.especial) - Number(a.especial));
  });

  conteosPorCategoria = computed(() => {
    const conteos: Record<string, number> = {};
    
    for (const prod of this.productos()) {
      if (prod.categorias) {
        for (const cat of prod.categorias) {
          conteos[cat.nombre] = (conteos[cat.nombre] || 0) + 1;
        }
      }
    }
    return conteos;
  });

  cantidadDestacados = computed(() => {
    const prods = this.adminStore.productos();
    if (!Array.isArray(prods)) return 0;
    return prods.filter(p => p.destacado).length;
  });

  cantidadPausados = computed(() => {
    const prods = this.adminStore.productos();
    if (!Array.isArray(prods)) return 0;
    return prods.filter(p => !p.activo).length;
  });

  cantidadSinFoto = computed(() => {
    const prods = this.adminStore.productos();
    if (!Array.isArray(prods)) return 0;
    return prods.filter(p => !p.imagen || p.imagen.trim() === '').length;
  });

  cantidadConOfertas = computed(() => {
    const prods = this.adminStore.productos();
    if (!Array.isArray(prods)) return 0;
    return prods.filter(p => p.presentaciones?.some(pres => pres.precio_descuento && pres.precio_descuento > 0)).length;
  });

  cantidadBajoStock = computed(() => {
    const prods = this.adminStore.productos();
    if (!Array.isArray(prods)) return 0;
    return prods.filter(p => p.presentaciones?.some(pres => pres.activo && pres.stock !== null && pres.stock <= this.umbralStock)).length;
  });

  constructor() {
    effect((onCleanup) => {
      const sentinelEl = this.scrollSentinel()?.nativeElement;
      if (!sentinelEl || !isPlatformBrowser(this.platformId)) return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries[0]?.isIntersecting) return;
          if (this.isCategoriaDropdownOpen() || this.isFiltrosOpen()) return;
          if (this.productPreviewService.isOpen() || this.productFormService.isOpen()) return;

          this.cargarMas();
        },
        {
          root: null,
          rootMargin: '200px 0px',
          threshold: 0
        }
      );

      observer.observe(sentinelEl);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const filtroUrl = params['filtro'];
      
      if (filtroUrl) {
        this.limpiarFiltros();
        
        switch (filtroUrl) {
          case 'destacados':
            this.soloDestacados.set(true);
            break;
          case 'ofertas':
            this.soloConOfertas.set(true);
            break;
          case 'bajo_stock':
            this.soloBajoStock.set(true);
            break;
          case 'pausados':
            this.soloPausados.set(true);
            break;
        }
      }
    });

    this.searchSubscription = this.searchSubject.pipe(
      debounceTime(400),
      distinctUntilChanged()
    ).subscribe(valor => {
      this.filtro.set(valor);
      this.isBuscando.set(false);
    });

    if (this.adminStore.catalogo()?.ofrece_correo_arg){
      this.contextMenu.setOpciones([
        {
          label: 'Pesos y medidas',
          icon: 'box-edit',
          action: () => this.plantillasDimensionesService.openManager()
        }
      ]);
    }
  }

  ngOnDestroy() {
    if (this.searchSubscription) {
      this.searchSubscription.unsubscribe();
    }

    this.contextMenu.limpiar();
  }

  manejarClickProducto(producto: any) {
    if (!this.adminStore.esIndumentaria()) {
      this.productPreviewService.open(producto);
    }
  }

  getTotalProductos(): number {
    return this.productos().length;
  }

  getCantidadPorCategoria(categoriaNombre: string): number {
    return this.conteosPorCategoria()[categoriaNombre] || 0;
  }

  getMejorOferta(presentaciones: any[]) {
    if (!presentaciones || presentaciones.length === 0) return null;

    let mejorOferta = null;
    let mayorPorcentaje = 0;

    for (const pres of presentaciones) {
      if (pres.activo !== false && pres.precio_descuento && pres.precio_descuento < pres.precio) {
          
        const porcentajeDescuento = ((pres.precio - pres.precio_descuento) / pres.precio) * 100;

        if (porcentajeDescuento > mayorPorcentaje) {
          mayorPorcentaje = porcentajeDescuento;
          mejorOferta = pres;
        }
      }
    }

    return mejorOferta;
  }

  onImageLoad() {
    this.imageLoaded.set(true);
  }

  toggleDestacados() {
    const activar = !this.soloDestacados();
    
    this.soloDestacados.set(activar);
    this.soloPausados.set(false);
    this.soloSinFoto.set(false);
    this.soloConOfertas.set(false);
    this.soloBajoStock.set(false);
    
    this.paginaActual.set(1);
  }

  togglePausados() {
    const activar = !this.soloPausados();
    
    this.soloPausados.set(activar);
    this.soloDestacados.set(false);
    this.soloSinFoto.set(false);
    this.soloConOfertas.set(false);
    this.soloBajoStock.set(false);
    
    this.paginaActual.set(1);
  }

  toggleSinFoto() {
    const activar = !this.soloSinFoto();
    
    this.soloSinFoto.set(activar);
    this.soloDestacados.set(false);
    this.soloPausados.set(false);
    this.soloConOfertas.set(false);
    this.soloBajoStock.set(false);
    
    this.paginaActual.set(1);
  }

  toggleConOfertas() {
    const activar = !this.soloConOfertas();
    
    this.soloConOfertas.set(activar);
    this.soloDestacados.set(false);
    this.soloPausados.set(false);
    this.soloSinFoto.set(false);
    this.soloBajoStock.set(false);
    
    this.paginaActual.set(1);
  }

  toggleBajoStock() {
    const activar = !this.soloBajoStock();
    
    this.soloBajoStock.set(activar);
    this.soloDestacados.set(false);
    this.soloPausados.set(false);
    this.soloSinFoto.set(false);
    this.soloConOfertas.set(false);
    
    this.paginaActual.set(1);
  }

  onSearchInput(valor: string) {
    this.busquedaRaw.set(valor);
    this.paginaActual.set(1);
    
    if (valor.trim().length > 0) {
      this.isBuscando.set(true);
    } else {
      this.isBuscando.set(false);
    }

    this.searchSubject.next(valor);
  }

  limpiarBusqueda() {
    this.busquedaRaw.set('');
    this.filtro.set('');
    this.isBuscando.set(false);
    this.paginaActual.set(1);
    this.searchSubject.next('');
  }

  limpiarFiltros() {
    this.soloDestacados.set(false);
    this.soloPausados.set(false);
    this.soloSinFoto.set(false);
    this.soloConOfertas.set(false);
    this.soloBajoStock.set(false);

    this.isFiltrosOpen.set(false);
    this.paginaActual.set(1);
  }

  toggleFiltrosDropdown() {
    if (!this.hasProductos()) return;
    this.isFiltrosOpen.set(!this.isFiltrosOpen());
    this.isCategoriaDropdownOpen.set(false);
  }

  toggleCategoriaDropdown() {
    if (!this.hasProductos()) return;
    this.isCategoriaDropdownOpen.set(!this.isCategoriaDropdownOpen());
    this.isFiltrosOpen.set(false);
  }

  seleccionarCategoriaCustom(nombre: string) {
    this.categoriaSeleccionada.set(nombre);
    this.isCategoriaDropdownOpen.set(false);
    this.paginaActual.set(1);
  }
  
  onAddCategoria() {
    this.categoryFormService.openCreate();
  }

  onAdd() {
    this.productFormService.openCreate();
  }

  onEdit(prod: Producto, event: Event) {
    event.stopPropagation();
    this.productFormService.openEdit(prod);
  }

  toggleMenu(id: number, event: Event) {
    event.stopPropagation();
    
    if (this.activeMenuId() === id) {
      this.activeMenuId.set(null);
      return;
    }

    const button = event.currentTarget as HTMLElement;
    const rect = button.getBoundingClientRect();
    
    this.isMenuUpward.set(window.innerHeight - rect.bottom < 250);
    this.activeMenuId.set(id);
  }

  @HostListener('document:click')
  closeMenu() {
    this.activeMenuId.set(null);
    this.isMenuUpward.set(false); 
  }

  cerrarMenuAlScrollear() {
    if (this.activeMenuId() !== null) {
      this.activeMenuId.set(null);
      this.isMenuUpward.set(false);
    }
  }

  cargarMas() {
    const totalMostrados = this.paginaActual() * this.itemsPorPagina;
    const totalDisponibles = this.productosFiltrados().length;

    if (totalMostrados < totalDisponibles) {
      this.paginaActual.update(p => p + 1);
    }
  }

  onEliminar(producto: Producto) {
    this.productManager.eliminar(producto);
  }
  
  onToggleActivo(producto: Producto) {
    this.productManager.toggleActivo(producto);
  }

  onDestacar(producto: Producto) {
    this.productManager.toggleDestacado(producto);
  }

  onDuplicar(producto: Producto) {
    this.productManager.duplicar(producto);
  }
}