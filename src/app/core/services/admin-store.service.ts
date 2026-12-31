import { inject, Injectable, signal, computed } from "@angular/core";
import { ProductoService } from "../services-backend/productos.ServiceBackend";
import { CategoriaService } from "../services-backend/categorias.ServiceBackend";
import { Producto, Tag } from "../models/producto.model";
import { forkJoin, of } from "rxjs";
import { CategoriaVendedor } from "../models/categoriaVendedor.model";
import { Catalogo, MedioPago } from "../models/catalogo.model";
import { CatalogoService } from "../services-backend/catalogo.ServiceBackend";
import { Cupon } from "../models/cupon.model";
import { CuponServiceBackend } from "../services-backend/cupones.ServiceBackend";
import { MediosPagoServiceBackend } from "../services-backend/medios-pago.ServiceBackend";
import { TagService } from "../services-backend/tags.ServiceBackend";
import { VendedorBackoffice } from "../models/backoffice/vendedorBackoffice.model";
import { VendedorService } from "../services-backend/vendedores.ServiceBackend";
import { CatalogoBackoffice } from "../models/backoffice/catalogoBackoffice.mode";
import { HistorialSuscripcion, PlanSuscripcion } from "../models/backoffice/suscripcion.model";
import { SuscripcionesService } from "../services-backend/suscripciones.ServiceBackend";
import { HttpErrorResponse } from "@angular/common/http";
import { Router } from "@angular/router";
import { PedidoDTO } from "../models/pedido.model";
import { PedidosServiceBackend } from "../services-backend/pedidos.ServiceBackend";
import { EstadisticasServiceBackend } from "../services-backend/estadisticas.ServiceBackend";
import { ResumenDiarioGraficoDTO, ResumenMensualDTO, TopCategoriaDTO, TopProductoDTO } from "../models/estadisticas.model";
import { SuscripcionEstado } from "src/app/shared/enums/suscripcion.enum";
import { AuthService } from "../services-backend/auth.ServiceBackend";
import { RUBROS } from "src/app/shared/constants/rubros.constants";
import { TipoPlanEnum } from "src/app/shared/enums/tipo-plan.enum";
import { PlantillasDimensionesServiceBackend } from "../services-backend/plantillas-dimensiones.ServiceBackend";
import { PlantillaDimensionDTO } from "../models/plantilla-dimension.model";
import { BannersServiceBackend } from "../services-backend/banners.service.backend";
import { BannerAdminDTO } from "../models/banner.model";

declare var gtag: Function;

const MAX_BANNERS_POR_CATALOGO = 6;

@Injectable({ providedIn: 'root' })
export class AdminStoreService {
  private authService = inject(AuthService);
  private router = inject(Router);
  private productoService = inject(ProductoService);
  private categoriaService = inject(CategoriaService);
  private catalogoService = inject(CatalogoService);
  private vendedorService = inject(VendedorService);
  private suscripcionService = inject(SuscripcionesService);
  private cuponService = inject(CuponServiceBackend);
  private mediosPagoService = inject(MediosPagoServiceBackend);
  private tagsService = inject(TagService);
  private pedidosService = inject(PedidosServiceBackend);
  private estadisticasService = inject(EstadisticasServiceBackend);
  private plantillasDimensionesBackend = inject(PlantillasDimensionesServiceBackend);
  private bannersService = inject(BannersServiceBackend);

  // PUBLIC & SELLER
  catalogo = signal<Catalogo | null>(null);
  categorias = signal<CategoriaVendedor[]>([]);
  productos = signal<Producto[]>([]);

  // PUBLIC (viajan incrustados en CatalogoDTO)
  bannersPublicos = computed(() => this.catalogo()?.banners ?? []);

  // ONLY SELLER
  vendedor = computed(() => this.authService.vendedorActual());
  banners = signal<BannerAdminDTO[]>([]);
  puedeAgregarBanner = computed(() => this.banners().length < MAX_BANNERS_POR_CATALOGO);
  cupones = signal<Cupon[]>([]);
  mediosPago = signal<MedioPago[]>([]);
  tags = signal<Tag[]>([]);
  pedidosActivos = signal<PedidoDTO[]>([]);
  plantillasDimensiones = signal<PlantillaDimensionDTO[]>([]);

  resumenMensual = signal<ResumenMensualDTO | null>(null);
  evolucionDiaria = signal<ResumenDiarioGraficoDTO[]>([]);
  topProductos = signal<TopProductoDTO[]>([]);
  topCategorias = signal<TopCategoriaDTO[]>([]);

  mesEstadisticas = signal<number>(new Date().getMonth() + 1);
  anioEstadisticas = signal<number>(new Date().getFullYear());
  isLoadingEstadisticas = signal(false);

  // BACKOFFICE
  vendedoresBackoffice = signal<VendedorBackoffice[]>([]);
  catalogosBackoffice = signal<CatalogoBackoffice[]>([]);
  suscripcionesHistorialBackoffice = signal<HistorialSuscripcion[]>([]);
  planesSuscripcionBackoffice = signal<PlanSuscripcion[]>([]);
  
  public isLoading = signal(false);

  catalogoId = computed(() => this.catalogo()?.id ?? 0);
  esIndumentaria = computed(() => this.catalogo()?.rubro_id === RUBROS.INDUMENTARIA);

  // Obtener plan del vendedor dueño del catalogo publico
  get esPrueba(): boolean {
    return this.catalogo()?.plan_vendedor === TipoPlanEnum.PRUEBA;
  }

  get esBasico(): boolean {
    return this.catalogo()?.plan_vendedor === TipoPlanEnum.BASICO;
  }

  get esPremium(): boolean {
    return this.catalogo()?.plan_vendedor === TipoPlanEnum.PREMIUM;
  }

  get esUltra(): boolean {
    return this.catalogo()?.plan_vendedor === TipoPlanEnum.ULTRA;
  }

  cargarDatosPublicos(slug: string) {
    this.isLoading.set(true);
    
    forkJoin({
      catalogo: this.catalogoService.getCatalogoBySlug(slug),
      productos: this.productoService.getProductosBySlug(slug),
      categorias: this.categoriaService.getCategoriasBySlug(slug) 
    }).subscribe({
      next: ({ catalogo, productos, categorias }) => {
        this.catalogo.set(catalogo);
        this.productos.set(productos);
        this.categorias.set(categorias);

        this.registrarVisita();
        
        this.isLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        if (err.status === 403 || err.status === 404) {
          this.router.navigate(['/not-found']);
        }
      }
    });
  }

  cargarSoloCatalogo(slug: string) {
    if (this.catalogo()?.slug === slug) return;

    this.catalogoService.getCatalogoBySlug(slug).subscribe({
      next: (catalogo) => {
        this.catalogo.set(catalogo);
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 403 || err.status === 404) {
          this.router.navigate(['/not-found']);
        }
      }
    });
  }

  cargarDatosPanelVendedor(catalogoId: number) {
    const esBasico = this.authService.esPlanBasico();
    
    forkJoin({
      catalogo: this.catalogoService.getCatalogoById(catalogoId),
      productos: this.productoService.getProductosByCatalogo(catalogoId),
      categorias: this.categoriaService.getCategoriasByCatalogo(catalogoId),
      banners: this.bannersService.getBannersAdmin(catalogoId),
      mediosPago: this.mediosPagoService.getMediosDePago(),
      tags: this.tagsService.getTagsByCatalogo(catalogoId),
      cupones: esBasico ? of([]) : this.cuponService.getCuponesByCatalogo(catalogoId),
      pedidosActivos: esBasico ? of([]) : this.pedidosService.obtenerPedidosActivos(),
      plantillas: this.plantillasDimensionesBackend.getPlantillasByCatalogo(catalogoId),
    }).subscribe({
      next: ({ catalogo, productos, categorias, banners, mediosPago, tags, cupones, pedidosActivos, plantillas }) => {
        this.catalogo.set(catalogo);
        this.productos.set(productos);
        this.categorias.set(categorias);
        this.banners.set(banners);
        this.cupones.set(cupones);
        this.mediosPago.set(mediosPago);
        this.tags.set(tags);
        this.pedidosActivos.set(pedidosActivos);
        this.plantillasDimensiones.set(plantillas);

        this.isLoading.set(false);
      },
      error: (err) => console.error('Error cargando el panel', err)
    });
  }

  cargarEstadisticasVendedor(mes?: number, anio?: number) {
    const targetMes = mes || this.mesEstadisticas();
    const targetAnio = anio || this.anioEstadisticas();

    this.mesEstadisticas.set(targetMes);
    this.anioEstadisticas.set(targetAnio);

    this.isLoadingEstadisticas.set(true);

    forkJoin({
      resumen: this.estadisticasService.getResumenMensual(targetMes, targetAnio),
      evolucion: this.estadisticasService.getEvolucionDiaria(targetMes, targetAnio),
      topProductos: this.estadisticasService.getTopProductos(targetMes, targetAnio, 5),
      topCategorias: this.estadisticasService.getTopCategorias(targetMes, targetAnio, 5),
    }).subscribe({
      next: ({ resumen, evolucion, topProductos, topCategorias }) => {
        this.resumenMensual.set(resumen);
        this.evolucionDiaria.set(evolucion);
        this.topProductos.set(topProductos);
        this.topCategorias.set(topCategorias);
        
        this.isLoadingEstadisticas.set(false);
      },
      error: (err) => {
        console.error('Error cargando las estadísticas', err);
        this.isLoadingEstadisticas.set(false);
      }
    });
  }

  cargarDatosPanelBackoffice() {
    this.isLoading.set(true);
    
    forkJoin({
      vendedores: this.vendedorService.getVendedores(),
      catalogos: this.catalogoService.getCatalogos(),
      historialSuscripciones: this.suscripcionService.getHistorialSuscripciones(),
      planes: this.suscripcionService.getPlanes(),
    }).subscribe({
      next: ({ vendedores, catalogos, historialSuscripciones, planes }) => {
        this.vendedoresBackoffice.set(vendedores);
        this.catalogosBackoffice.set(catalogos);
        this.suscripcionesHistorialBackoffice.set(historialSuscripciones);
        this.planesSuscripcionBackoffice.set(planes);
        
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Error cargando el backoffice', err);
        this.isLoading.set(false);
      }
    });
  }

  refrescarProductos() {
    const id = this.catalogoId();

    if (id > 0) {
      this.productoService.getProductosByCatalogo(id).subscribe({
        next: (productosActualizados) => this.productos.set(productosActualizados),
        error: (err) => console.error('Error al refrescar productos', err)
      });
    }
  }

  refrescarCategorias() {
    const id = this.catalogoId();

    if (id > 0) {
      this.categoriaService.getCategoriasByCatalogo(id).subscribe({
        next: (cats) => this.categorias.set(cats),
        error: (err) => console.error('Error al refrescar categorías por ID', err)
      });
    }
  }

  refrescarBanners() {
    const id = this.catalogoId();

    if (id > 0) {
      this.bannersService.getBannersAdmin(id).subscribe({
        next: (bannersActualizados) => this.banners.set(bannersActualizados),
        error: (err) => console.error('Error al refrescar banners', err)
      });
    }
  }

  refrescarPlantillasDimensiones(catalogoId = this.catalogoId()) {
    if (!catalogoId) return;

    this.plantillasDimensionesBackend
      .getPlantillasByCatalogo(catalogoId)
      .subscribe({
        next: (plantillas) => this.plantillasDimensiones.set(plantillas),
        error: (err) => console.error('Error recargando plantillas de dimensiones', err),
      });
  }

  refrescarDatosBackoffice() {
    this.isLoading.set(true);
    forkJoin({
      vendedores: this.vendedorService.getVendedores(),
      catalogos: this.catalogoService.getCatalogos(),
      historialSuscripciones: this.suscripcionService.getHistorialSuscripciones(),
      planes: this.suscripcionService.getPlanes(),
    }).subscribe({
      next: ({ vendedores, catalogos, historialSuscripciones, planes }) => {
        this.vendedoresBackoffice.set(vendedores);
        this.catalogosBackoffice.set(catalogos);
        this.suscripcionesHistorialBackoffice.set(historialSuscripciones);
        this.planesSuscripcionBackoffice.set(planes);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Error al refrescar el backoffice', err);
        this.isLoading.set(false);
      }
    });
  }

  private registrarVisita(): void {
    if (typeof gtag === 'function') {
      const hostname = window.location.hostname;
      const subdominio = hostname.split('.')[0];

      gtag('event', 'visita_tienda', {
        tienda_id: subdominio,
        origen: 'web'
      });
    }
  }

  // --- MÉTODOS PARA BANNERS ---

  agregarBannerALista(nuevoBanner: BannerAdminDTO) {
    this.banners.update(list => [...list, nuevoBanner].sort((a, b) => a.orden - b.orden));
  }

  updateBannerEnLista(bannerActualizado: BannerAdminDTO) {
    this.banners.update(list =>
      list
        .map(b => (b.id === bannerActualizado.id ? bannerActualizado : b))
        .sort((a, b) => a.orden - b.orden)
    );
  }

  reordenarBannersEnLista(bannersOrdenados: BannerAdminDTO[]) {
    this.banners.set(
      bannersOrdenados.map((banner, index) => ({
        ...banner,
        orden: index
      }))
    );
  }

  eliminarBannerDeLista(bannerId: number) {
    this.banners.update(list =>
      list
        .filter(b => b.id !== bannerId)
        .map((banner, index) => ({ ...banner, orden: index }))
    );
  }

  // --- MÉTODOS PARA PRODUCTOS ---

  agregarProductoALista(nuevo: Producto) {
    this.productos.update(list => [nuevo, ...list]);
  }

  updateProductoEnLista(editado: Producto) {
    this.productos.update(list => 
      list.map(p => p.id === editado.id ? editado : p)
    );
  }

  eliminarProductoDeLista(id: number) {
    const productoAEliminar = this.productos().find(p => p.id === id);

    this.productos.update(prods => prods.filter(p => p.id !== id));

    if (productoAEliminar && productoAEliminar.categorias?.length) {
      const idsCategoriasAfectadas = productoAEliminar.categorias.map(c => c.id);

      this.categorias.update(categoriasActuales => 
        categoriasActuales.map(cat => {
          if (idsCategoriasAfectadas.includes(cat.id) && cat.productos_count > 0) {
            return { ...cat, productos_count: cat.productos_count - 1 };
          }
          return cat;
        })
      );
    }
  }

  moverProductosACategoria(catOrigenId: number, catDestinoId: number) {
    const nuevaCategoria = this.categorias().find(c => c.id === catDestinoId);
    if (!nuevaCategoria) return;

    let cantidadMovidos = 0;

    this.productos.update(productos => productos.map(p => {
      const tieneCategoriaVieja = p.categorias?.some(c => c.id === catOrigenId);
      
      if (tieneCategoriaVieja) {
        cantidadMovidos++;
        
        const categoriasActualizadas = p.categorias!.filter(c => c.id !== catOrigenId);
        categoriasActualizadas.push(nuevaCategoria);

        return { ...p, categorias: categoriasActualizadas };
      }
      
      return p;
    }));

    if (cantidadMovidos > 0) {
      this.categorias.update(categoriasActuales => 
        categoriasActuales.map(cat => 
          cat.id === catDestinoId 
            ? { ...cat, productos_count: (cat.productos_count || 0) + cantidadMovidos }
            : cat
        )
      );
    }
  }

  eliminarProductosPorCategoria(categoriaId: number) {
    this.productos.update(productos => {
      const productosSobrevivientes = productos.filter(p => 
        !(p.categorias?.length === 1 && p.categorias[0].id === categoriaId)
      );

      return productosSobrevivientes.map(p => {
        if (p.categorias?.some(c => c.id === categoriaId)) {
          return {
            ...p,
            categorias: p.categorias.filter(c => c.id !== categoriaId)
          };
        }
        
        return p; 
      });
    });
  }

  // --- MÉTODOS PARA CATEGORÍAS ---

  agregarCategoriaALista(nueva: CategoriaVendedor) {
    const nuevaConConteo = { 
      ...nueva, 
      productos_count: nueva.productos_count ?? 0,
      subcategorias: nueva.subcategorias ?? [] 
    };
    
    this.categorias.update(list => {
      let currentList = [...list];

      if (nuevaConConteo.parent_id) {
        currentList = currentList.map(parent => {
          if (parent.id === nuevaConConteo.parent_id) {
            const nuevasSub = [...(parent.subcategorias || []), nuevaConConteo].sort((a, b) => a.nombre.localeCompare(b.nombre));
            return { ...parent, subcategorias: nuevasSub };
          }
          return parent;
        });
      } else {
        currentList.push(nuevaConConteo);
      }
      
      return currentList.sort((a, b) => a.nombre.localeCompare(b.nombre));
    });
  }

  updateCategoriaEnLista(editada: CategoriaVendedor) {
    this.categorias.update(list => {
      let listaLimpia: CategoriaVendedor[] = list
        .filter(c => c.id !== editada.id)
        .map(parent => ({
          ...parent,
          subcategorias: (parent.subcategorias || []).filter(sub => sub.id !== editada.id)
        }));

      if (editada.parent_id) {
        listaLimpia = listaLimpia.map(parent => {
          if (parent.id === editada.parent_id) {
            const nuevasSub = [...(parent.subcategorias || []), editada].sort((a, b) => a.nombre.localeCompare(b.nombre));
            return { ...parent, subcategorias: nuevasSub };
          }
          return parent;
        });
      } else {
        listaLimpia.push(editada);
      }

      return listaLimpia.sort((a, b) => a.nombre.localeCompare(b.nombre));
    });

    // Sincroniza el nombre de la categoría si algún banner la tiene vinculada
    this.banners.update(banners =>
      banners.map(b =>
        b.categoria_id === editada.id ? { ...b, categoria_nombre: editada.nombre } : b
      )
    );
  }

  eliminarCategoriaDeLista(id: number) {
    this.categorias.update(list => {
      const categoriaAEliminar = list.find(c => c.id === id);
      let hijasHuerfanas: CategoriaVendedor[] = [];
      
      if (categoriaAEliminar && categoriaAEliminar.es_agrupadora && categoriaAEliminar.subcategorias) {
        hijasHuerfanas = categoriaAEliminar.subcategorias.map(sub => ({ ...sub, parent_id: null }));
      }

      let nuevaLista: CategoriaVendedor[] = list
        .filter(c => c.id !== id)
        .map(parent => ({
          ...parent,
          subcategorias: (parent.subcategorias || []).filter(sub => sub.id !== id)
        }));

      if (hijasHuerfanas.length > 0) {
        nuevaLista = [...nuevaLista, ...hijasHuerfanas];
      }

      return nuevaLista.sort((a, b) => a.nombre.localeCompare(b.nombre));
    });

    // Limpia la referencia de categoría en los banners locales (refleja el onDelete: SetNull del backend)
    this.banners.update(banners =>
      banners.map(b =>
        b.categoria_id === id ? { ...b, categoria_id: null, categoria_nombre: null } : b
      )
    );
  }

  // --- MÉTODOS PARA GESTIÓN DE CUPONES ---

  agregarCuponALista(nuevoCupon: Cupon) {
    this.cupones.update(cuponesActuales => {
      return [nuevoCupon, ...cuponesActuales];
    });
  }

  updateCuponEnLista(cuponActualizado: Cupon) {
    this.cupones.update(cuponesActuales => 
      cuponesActuales.map(cupon => 
        cupon.id === cuponActualizado.id ? cuponActualizado : cupon
      )
    );
  }

  eliminarCuponDeLista(idCupon: number) {
    this.cupones.update(cuponesActuales => 
      cuponesActuales.filter(cupon => cupon.id !== idCupon)
    );
  }

  // --- MÉTODOS PARA GESTIÓN DE PEDIDOS ---

  actualizarUnPedidoEnLista(pedidoActualizado: Partial<PedidoDTO>) {
    this.pedidosActivos.update(pedidos => 
      pedidos.map(p => {
        if (p.id === pedidoActualizado.id) {
          return { ...p, ...pedidoActualizado } as PedidoDTO;
        }
        return p;
      })
    );
  }

  agregarNuevoPedidoALista(nuevoPedido: PedidoDTO) {
    this.pedidosActivos.update(pedidos => {
      return [nuevoPedido, ...pedidos];
    });
  }

  removerPedidoDeLista(idPedido: string) {
    this.pedidosActivos.update(pedidos => 
      pedidos.filter(p => p.id !== idPedido)
    );
  }

  // --- MÉTODOS PARA PLANTILLAS DE DIMENSIONES ---

  agregarPlantillaALista(plantilla: PlantillaDimensionDTO) {
    this.plantillasDimensiones.update((lista) => [...lista, plantilla]);
  }

  updatePlantillaEnLista(plantillaActualizada: PlantillaDimensionDTO) {
    this.plantillasDimensiones.update((lista) =>
      lista.map((p) => p.id === plantillaActualizada.id ? plantillaActualizada : p)
    );
  }

  eliminarPlantillaDeLista(id: number) {
    this.plantillasDimensiones.update((lista) => 
      lista.filter((p) => p.id !== id)
    );
  }

  // --- MÉTODOS PARA VENDEDORES (BACKOFFICE) ---

  updateVendedorEnLista(vendedorActualizado: Partial<VendedorBackoffice>) {
    this.vendedoresBackoffice.update(vendedores => 
      vendedores.map(vendedor => {
        if (vendedor.id !== vendedorActualizado.id) {
          return vendedor;
        }

        const vendedorModificado = { ...vendedor, ...vendedorActualizado } as VendedorBackoffice;

        if (vendedorActualizado.activo !== undefined && vendedor.suscripcion) {
          
          vendedorModificado.suscripcion = {
            ...vendedor.suscripcion,
            estado: vendedorActualizado.activo ? SuscripcionEstado.ACTIVA : SuscripcionEstado.CANCELADA
          } as any; 
        }

        return vendedorModificado;
      })
    );
  }
}