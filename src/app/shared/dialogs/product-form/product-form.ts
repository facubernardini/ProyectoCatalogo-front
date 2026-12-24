import { Component, effect, inject, signal, computed, HostListener } from '@angular/core';
import { Icon } from "@shared/components/icon";
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { ConfirmService } from 'src/app/core/services/confirm.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { ProductFormService } from '@shared/services/product-form.service';
import { SafeHtmlPipe } from "../../../core/pipes/safe-html.pipe";
import { PresentacionForm } from 'src/app/core/models/presentacion.model';
import { CategoriaManagerService } from 'src/app/core/services/categoria-manager.service';
import { CategoryFormService } from '../../services/category-form.service';
import { DisableNumberScrollDirective } from 'src/app/core/directives/disable-number-scroll.directive';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { GaleriaImagenes, ImagenPreview } from './galeria-imagenes/galeria-imagenes';
import { VariantesIndumentaria } from './variantes-indumentaria/variantes-indumentaria';
import { PlantillasDimensionesService } from '../../services/plantillas-dimensiones.service';

@Component({
  selector: 'app-product-form',
  imports: [DisableNumberScrollDirective, Icon, CommonModule, FormsModule, SafeHtmlPipe, GaleriaImagenes, VariantesIndumentaria],
  templateUrl: './product-form.html',
  styleUrl: './product-form.css',
})
export class ProductForm {
  public productFormService = inject(ProductFormService);
  public adminStore = inject(AdminStoreService);
  public authService = inject(AuthService);
  public confirmService = inject(ConfirmService);
  public categoriaManager = inject(CategoriaManagerService);
  public categoryFormService = inject(CategoryFormService);
  private toastService = inject(ToastService);
  private plantillasDimensionesService = inject(PlantillasDimensionesService);

  isTagsDropdownOpen = signal<boolean>(false);
  isTagsMenuUpward = signal<boolean>(false);

  isPlantillasDropdownOpen = signal(false);
  isPlantillasMenuUpward = signal(false);

  dropdownPlantillaAbiertoIdx = signal<number | null>(null);
  menuPlantillaHaciaArriba = signal(false);

  // Indumentaria
  coloresCreados: { nombre: string, hex: string }[] = [];
  imagenesGaleria: ImagenPreview[] = [];
  variantesIndumentaria: any[] = [];

  public producto = {
    nombre: '',
    marca: '',
    descripcion: '' as string | null,
    imagen: '',
    destacado: false,
    permite_envio_correo: true,
    
    plantilla_id: null as number | null,
    
    categorias_ids: [] as number[],
    tags_ids: [] as number[],
    
    presentaciones: this.adminStore.esIndumentaria()
      ? []
      : [{ 
          unidad_venta: '', 
          precio: null, 
          precio_descuento: null, 
          precio_costo: null,
          precio_contado: null,
          stock: null, 
          activo: true,
          plantilla_id: null
        }] as PresentacionForm[]
  };

  private imagenPendiente: File | null = null;
  public imagenPreviewTemporal = signal<string | null>(null);

  MAX_SIZE_MB = 10;

  public isCategoriaDropdownOpen = signal(false);
  public searchQuery = signal('');

  public categoriasFiltradas = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const categorias = this.adminStore.categorias();
    
    const aplanarCategorias = (lista: any[]) => {
      let resultado: any[] = [];
      lista.forEach(cat => {
        resultado.push({ ...cat, _nivel: 0 });
        
        if (cat.subcategorias && cat.subcategorias.length > 0) {
          cat.subcategorias.forEach((sub: any, index: number) => {
            const esUltima = index === cat.subcategorias.length - 1;
            
            resultado.push({ ...sub, _nivel: 1, _isLastSub: esUltima });
          });
        }
      });
      return resultado;
    };

    const categoriasAplanadas = aplanarCategorias(categorias);

    if (!query) return categoriasAplanadas;
    
    return categoriasAplanadas.filter(c => c.nombre.toLowerCase().includes(query));
  });

  constructor() {
    effect(() => {
      const isOpen = this.productFormService.isOpen();
      const editing = this.productFormService.editingProduct();

      if (isOpen) {
        if (editing) {
          const p = JSON.parse(JSON.stringify(editing));
          p.categorias_ids = editing.categorias?.map((c: any) => c.id) || [];
          p.tags_ids = editing.tags?.map((t: any) => t.id) || [];
          p.marca = p.marca || '';
          p.presentaciones = p.presentaciones.map((pres: any) => ({
             ...pres,
             precio_contado: pres.precio_contado !== undefined ? pres.precio_contado : null,
             precio_costo: pres.precio_costo !== undefined ? pres.precio_costo : null,
             stock: pres.stock !== undefined ? pres.stock : null
          }));
          
          this.producto = p;
        } else {
          this.resetForm();
        }
      } else {
        this.resetForm();
      }
    });
  }

  getPlaceholderPrecioContado(pres: PresentacionForm): string {
    const descuento = this.adminStore.catalogo()?.descuento_en_efectivo || 0;
    if (descuento <= 0) return 'Opcional';

    const precioBase = Number(pres.precio) || 0;
    const precioOferta = Number(pres.precio_descuento) || 0;

    const base =
      precioOferta > 0 && precioBase > 0 && precioOferta < precioBase
        ? precioOferta
        : precioBase;

    if (base <= 0) return `Automático (${descuento}% OFF)`;

    const montoAuto = Math.round(base * (1 - descuento / 100));
    return `${montoAuto} (${descuento}% OFF)`;
  }

  // Indumentaria
  actualizarColores(colores: any[]) {
    this.coloresCreados = colores;
  }

  actualizarVariantes(variantes: any[]) {
    this.variantesIndumentaria = variantes;
  }

  actualizarImagenes(imagenes: any[]) {
    this.imagenesGaleria = imagenes;
  }

  // --- LÓGICA DE CATEGORÍAS Y BUSCADOR ---

  crearNuevaCategoriaRapida() {
    const query = this.searchQuery().trim(); 

    if (!query) {
      this.abrirFormularioNuevaCategoria();
    }
    else {
      this.isCategoriaDropdownOpen.set(false);
    
      const nuevaCategoria = {
        nombre: query,
        activo: true,
        especial: false
      };

      this.categoriaManager.guardar(nuevaCategoria, null);

      this.searchQuery.set('');
    }
  }

  abrirFormularioNuevaCategoria() {
    this.isCategoriaDropdownOpen.set(false);
    this.categoryFormService.openCreate();
    this.searchQuery.set(''); 
  }

  abrirDropdownYScroll(container: HTMLElement) {
    this.isCategoriaDropdownOpen.set(true);
    setTimeout(() => {
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }

  cerrarDropdown() {
    this.isCategoriaDropdownOpen.set(false);
    this.searchQuery.set('');
  }

  toggleCategoria(id: number) {
    if (!this.producto.categorias_ids) {
      this.producto.categorias_ids = [];
    }
    
    const index = this.producto.categorias_ids.indexOf(id);
    if (index > -1) {
      this.producto.categorias_ids.splice(index, 1);
    } else {
      this.producto.categorias_ids.push(id);
    }

    this.searchQuery.set('');
    this.cerrarDropdown();
  }

  isCategoriaSelected(id: number): boolean {
    return this.producto.categorias_ids?.includes(id) || false;
  }

  // --- LÓGICA DE TAGS ---

  toggleTagsDropdown(event: Event) {
    if (this.adminStore.tags().length === 0) return;

    if (this.isTagsDropdownOpen()) {
      this.isTagsDropdownOpen.set(false);
      return;
    }

    const button = event.currentTarget as HTMLElement;
    const rect = button.getBoundingClientRect();
    const espacioAbajo = window.innerHeight - rect.bottom;
    
    this.isTagsMenuUpward.set(espacioAbajo < 250);
    this.isTagsDropdownOpen.set(true);
  }

  toggleTag(id: number) {
    if (!this.producto.tags_ids) {
      this.producto.tags_ids = [];
    }
    
    const index = this.producto.tags_ids.indexOf(id);
    if (index > -1) {
      this.producto.tags_ids.splice(index, 1);
    } else {
      this.producto.tags_ids.push(id);
    }
  }

  isTagSelected(id: number): boolean {
    return this.producto.tags_ids?.includes(id) || false;
  }

  resetForm() {
    this.producto = {
      nombre: '',
      marca: '',
      descripcion: '',
      imagen: '',
      destacado: false,
      permite_envio_correo: true,
      plantilla_id: null,
      categorias_ids: [],
      tags_ids: [],
      presentaciones: this.adminStore.esIndumentaria()
      ? [] 
      : [{ unidad_venta: '', precio: null, precio_descuento: null, precio_costo: null, precio_contado: null, stock: null, activo: true }] as PresentacionForm[]
    };

    this.imagenPendiente = null;
    this.imagenPreviewTemporal.set(null);
    this.searchQuery.set('');
    this.isCategoriaDropdownOpen.set(false);

    this.coloresCreados = [];
    this.imagenesGaleria = [];
    this.variantesIndumentaria = [];
  }

  onFileChange(event: any) {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.toastService.show('Formato no soportado. Por favor subí un archivo de imagen válido.', 'error');
      event.target.value = '';
      return;
    }

    const MAX_SIZE_BYTES = this.MAX_SIZE_MB * 1024 * 1024;

    if (file.size > MAX_SIZE_BYTES) {
      this.toastService.show(`La imagen es demasiado grande. Máximo ${this.MAX_SIZE_MB}MB.`, 'error');
      event.target.value = ''; 
      return;
    }

    this.imagenPendiente = file;
    this.imagenPreviewTemporal.set(URL.createObjectURL(file));
  }

  togglePlantillasDropdown(event: MouseEvent) {
    event.stopPropagation();
    
    this.isTagsDropdownOpen.set(false); 
    
    const isOpen = !this.isPlantillasDropdownOpen();
    this.isPlantillasDropdownOpen.set(isOpen);

    if (isOpen) {
      const target = event.currentTarget as HTMLElement;
      const rect = target.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const menuHeight = 240;

      this.isPlantillasMenuUpward.set(spaceBelow < menuHeight);
    }
  }

  seleccionarPlantilla(id: number | null) {
    this.producto.plantilla_id = id;
    this.isPlantillasDropdownOpen.set(false);
  }

  obtenerNombrePlantillaSeleccionada(): string {
    if (!this.producto.plantilla_id) return '';
    
    const plantilla = this.adminStore.plantillasDimensiones()
      .find(p => p.id === this.producto.plantilla_id);
        
    return plantilla ? plantilla.nombre : 'Plantilla eliminada';
  }

  togglePlantillasDropdownPresentacion(event: MouseEvent, index: number) {
    event.stopPropagation();
    
    if (this.dropdownPlantillaAbiertoIdx() === index) {
      this.dropdownPlantillaAbiertoIdx.set(null);
    } else {
      this.dropdownPlantillaAbiertoIdx.set(index);
      
      const target = event.currentTarget as HTMLElement;
      const rect = target.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const menuHeight = 240; 
      
      this.menuPlantillaHaciaArriba.set(spaceBelow < menuHeight);
    }
  }

  seleccionarPlantillaPresentacion(index: number, idPlantilla: number | null) {
    this.producto.presentaciones[index].plantilla_id = idPlantilla;
    this.dropdownPlantillaAbiertoIdx.set(null); // Cierra el menú al elegir
  }

  obtenerNombrePlantillaPresentacion(index: number): string {
    const id = this.producto.presentaciones[index].plantilla_id;
    if (!id) return '';
    
    const plantilla = this.adminStore.plantillasDimensiones().find(p => p.id === id);
    return plantilla ? plantilla.nombre : 'Plantilla eliminada';
  }

  abrirFormularioNuevaPlantilla() {
    this.plantillasDimensionesService.openCreate();
  }

  agregarPresentacion() {
    this.producto.presentaciones.push({ 
      unidad_venta: '', 
      precio: null, 
      precio_descuento: null, 
      precio_contado: null,
      precio_costo: null, 
      stock: null, 
      activo: true,
      plantilla_id: null
    });
  }

  async eliminarPresentacion(index: number) {
    const sinCategorias = !this.producto.categorias_ids || this.producto.categorias_ids.length === 0;
    if (sinCategorias) {
      this.toastService.show('Primero debes asignarle una categoría a tu producto', 'error');
    }
    else {
      const presentaciones = this.producto.presentaciones;
      const presAEliminar = presentaciones[index];
  
      const confirmacion = await this.confirmService.ask({
        title: '¿Eliminar presentación?',
        message: `Estás por borrar "${presAEliminar.unidad_venta}" de "${this.producto.nombre}".`,
        confirmText: 'Sí, eliminar',
        cancelText: 'Volver',
        icon: 'trash',
        type: 'danger'
      });
  
      if (confirmacion) {
        if (this.producto.presentaciones.length > 1) {
          this.producto.presentaciones.splice(index, 1);
        }
      }
    }
  }

  guardar() {
    if (!this.producto.nombre || this.producto.nombre.trim().length === 0) {
      this.toastService.show('El producto debe tener un nombre', 'error');
      return;
    }

    if (!this.producto.categorias_ids || this.producto.categorias_ids.length === 0) {
      this.toastService.show('Debes seleccionar al menos una categoría', 'error');
      return;
    }

    if (this.adminStore.esIndumentaria()) {
      if (this.variantesIndumentaria.length === 0) {
        this.toastService.show('Debes crear al menos una variante (Talle/Color)', 'error');
        return;
      }
      this.producto.presentaciones = this.variantesIndumentaria;
    }

    for (let i = 0; i < this.producto.presentaciones.length; i++) {
      const pres = this.producto.presentaciones[i];
      const numeroV = i + 1;

      if (!pres.activo) continue; 

      if (!pres.unidad_venta || pres.unidad_venta.trim() === '') {
        this.toastService.show(`Variante ${numeroV}: Falta indicar la unidad de venta`, 'error');
        return;
      }

      if (pres.precio === null || pres.precio <= 0) {
        this.toastService.show(`Variante ${numeroV}: El precio de venta debe ser mayor a 0`, 'error');
        return;
      }

      if (pres.precio_contado !== null && pres.precio_contado !== undefined && Number(pres.precio_contado) < 0) {
        this.toastService.show(`Variante ${numeroV}: El precio de contado no puede ser negativo`, 'error');
        return;
      }

      if (pres.precio_descuento !== null && pres.precio !== null && Number(pres.precio_descuento) >= Number(pres.precio)) {
        this.toastService.show(`Variante ${numeroV}: El precio de oferta no puede ser mayor o igual al precio base`, 'error');
        return;
      }

      if (pres.stock !== null && (pres.stock === 0 || pres.stock < 0)) {
        this.toastService.show(`Variante ${numeroV}: El stock debe mayor a 0`, 'error');
        return;
      }
    }

    this.productFormService.save(this.producto, this.imagenPendiente, this.imagenesGaleria);
  }

  @HostListener('window:scroll')
  onScroll() {
    this.isTagsDropdownOpen.set(false);
  }
}