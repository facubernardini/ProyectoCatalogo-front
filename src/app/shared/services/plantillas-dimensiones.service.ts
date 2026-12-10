import { Injectable, computed, inject, signal } from '@angular/core';
import { ToastService } from 'src/app/core/services/toast.service';
import { ConflictoPlantillaProducto, PlantillaDimensionDTO } from 'src/app/core/models/plantilla-dimension.model';
import { PlantillasDimensionesManagerService } from 'src/app/core/services/plantillas-dimensiones-manager.service';
import { Producto } from 'src/app/core/models/producto.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';

export interface CategoriaOpcion {
  id: number;
  nombre: string;
  etiqueta: string;
}

@Injectable({ providedIn: 'root' })
export class PlantillasDimensionesService {
    private managerService = inject(PlantillasDimensionesManagerService);
    private adminStore = inject(AdminStoreService);
    private toastService = inject(ToastService);

    // Reglas de Correo Argentino
    readonly PESO_MAX_GR = 50000;
    readonly LADO_MAX_CM = 200;
    readonly SUMA_MAX_CM = 300;
    readonly MIN_DIMENSIONES_ORDENADAS = [0.5, 11, 16];

    isOpen = signal(false);
    vistaActual = signal<'lista' | 'formulario' | 'asignar'>('lista');
    // Mantiene el contenido del panel derecho estable durante la animación de vuelta a la lista
    panelDerecho = signal<'formulario' | 'asignar'>('formulario');
    editingPlantilla = signal<PlantillaDimensionDTO | null>(null);

    // --- ESTADO DE ASIGNACIÓN MASIVA POR CATEGORÍA ---
    plantillaAAsignar = signal<PlantillaDimensionDTO | null>(null);
    categoriaSeleccionadaId = signal<number | null>(null);
    // true = aplicar nueva plantilla (y limpiar presentaciones) | false = dejar anterior
    decisionesConflicto = signal<Record<number, boolean>>({});
    isAsignando = computed(() => this.managerService.isLoading());

    // Categorías no agrupadoras del catálogo
    categoriasNoAgrupadoras = computed<CategoriaOpcion[]>(() => {
        const categorias = this.adminStore.categorias() || [];
        const mapaPorId = new Map(categorias.map(c => [c.id, c]));
        const resultado: CategoriaOpcion[] = [];
        const agregadas = new Set<number>();

        const agregarSiNoAgrupadora = (cat: any, nombrePadre?: string) => {
            if (!cat || cat.es_agrupadora || agregadas.has(cat.id)) return;
            agregadas.add(cat.id);

            const padre = nombrePadre ?? (cat.padre_id ? mapaPorId.get(cat.padre_id)?.nombre : undefined);

            resultado.push({
            id: cat.id,
            nombre: cat.nombre,
            etiqueta: padre ? `${padre} · ${cat.nombre}` : cat.nombre
            });
        };

        for (const cat of categorias) {
            if (cat.es_agrupadora) {
            // Si vienen anidadas en `subcategorias` / `hijas`
            const hijas = (cat as any).subcategorias || (cat as any).hijas || [];
            for (const hija of hijas) {
                agregarSiNoAgrupadora(hija, cat.nombre);
            }
            } else {
            agregarSiNoAgrupadora(cat);
            }
        }

        return resultado;
    });

    // Análisis en vivo de los productos de la categoría elegida
    analisisCategoria = computed(() => {
        const plantilla = this.plantillaAAsignar();
        const categoriaId = this.categoriaSeleccionadaId();
        if (!plantilla || !categoriaId) return null;

        const productos = this.adminStore.productos() || [];
        const mapaPlantillas = new Map(
            this.adminStore.plantillasDimensiones().map(p => [p.id, p.nombre])
        );

        // Ajustá `p.categorias` si en tu modelo Producto el campo se llama distinto (ej. `categorias_ids`)
        const productosEnCategoria = productos.filter(p =>
            p.categorias?.some(c => c.id === categoriaId)
        );

        const nuevos: Producto[] = [];
        const yaAsignados: Producto[] = [];
        const conflictos: ConflictoPlantillaProducto[] = [];

        for (const prod of productosEnCategoria) {
            const plantillaProdId = prod.plantilla_id ?? null;
            const cantPresConPlantilla = (prod.presentaciones || []).filter(
                pres => !!pres.plantilla_id
            ).length;

            if (!plantillaProdId && cantPresConPlantilla === 0) {
                nuevos.push(prod);
                continue;
            }

            if (plantillaProdId === plantilla.id && cantPresConPlantilla === 0) {
                yaAsignados.push(prod);
                continue;
            }

            conflictos.push({
                producto: prod,
                plantillaActualNombre: plantillaProdId
                    ? (mapaPlantillas.get(plantillaProdId) ?? 'Otro empaque')
                    : null,
                mismaPlantilla: plantillaProdId === plantilla.id,
                cantPresentacionesConPlantilla: cantPresConPlantilla
            });
        }

        return {
            total: productosEnCategoria.length,
            nuevos,
            yaAsignados,
            conflictos
        };
    });

    // Lista final de IDs que se enviarán al backend
    productosAActualizarIds = computed(() => {
        const analisis = this.analisisCategoria();
        if (!analisis) return [];

        const decisiones = this.decisionesConflicto();
        const idsNuevos = analisis.nuevos.map(p => p.id);
        const idsConflictosReemplazar = analisis.conflictos
            .filter(c => decisiones[c.producto.id] === true)
            .map(c => c.producto.id);

        return [...idsNuevos, ...idsConflictosReemplazar];
    });

    plantillaDefaultId = computed(
        () => this.adminStore.catalogo()?.plantilla_dimension_default_id ?? null
    );

    formData = signal({
        nombre: '',
        peso_gr: null as number | null,
        alto_cm: null as number | null,
        ancho_cm: null as number | null,
        largo_cm: null as number | null,
    });

    // Alertas reactivas para mostrar en vivo en la UI sin bloquear el botón
    advertenciasEnVivo = computed(() => {
        const { peso_gr, alto_cm, ancho_cm, largo_cm } = this.formData();
        const alertas: string[] = [];

        if (peso_gr !== null && peso_gr > this.PESO_MAX_GR) {
            alertas.push('El peso máximo permitido es de 50 kg (50.000 g).');
        }

        const lados = [alto_cm, ancho_cm, largo_cm].filter((v): v is number => v !== null && v > 0);

        if (lados.some(lado => lado > this.LADO_MAX_CM)) {
            alertas.push('Ningún lado puede superar los 200 cm.');
        }

        if (alto_cm && ancho_cm && largo_cm) {
            const suma = alto_cm + ancho_cm + largo_cm;
            if (suma > this.SUMA_MAX_CM) {
                alertas.push(`La suma de los lados es ${suma} cm (máximo permitido: 300 cm).`);
            }

            const ordenados = [...lados].sort((a, b) => a - b);
            const cumpleMinimo =
                ordenados[0] >= this.MIN_DIMENSIONES_ORDENADAS[0] &&
                ordenados[1] >= this.MIN_DIMENSIONES_ORDENADAS[1] &&
                ordenados[2] >= this.MIN_DIMENSIONES_ORDENADAS[2];

            if (!cumpleMinimo) {
                alertas.push('Las medidas mínimas del paquete deben ser al menos 11 x 16 x 0,5 cm.');
            }
        }

        return alertas;
    });

    openManager() {
        this.vistaActual.set('lista');
        this.isOpen.set(true);
        document.body.style.overflow = 'hidden';
    }

    close() {
        this.isOpen.set(false);
        setTimeout(() => {
            this.resetForm();
            this.resetAsignacion();
            this.vistaActual.set('lista');
        }, 300);
        document.body.style.overflow = 'auto';
    }

    openCreate() {
        this.editingPlantilla.set(null);
        this.resetForm();
        this.panelDerecho.set('formulario');
        this.isOpen.set(true);
        this.vistaActual.set('formulario');
    }

    openEdit(plantilla: PlantillaDimensionDTO) {
        this.editingPlantilla.set({ ...plantilla });
        this.mapearAlFormulario(plantilla);
        this.panelDerecho.set('formulario');
        this.vistaActual.set('formulario');
    }

    openAsignar(plantilla: PlantillaDimensionDTO) {
        this.plantillaAAsignar.set(plantilla);
        this.categoriaSeleccionadaId.set(null);
        this.decisionesConflicto.set({});
        this.panelDerecho.set('asignar');
        this.vistaActual.set('asignar');
    }

    volverALista() {
        this.vistaActual.set('lista');
        setTimeout(() => {
            this.resetForm();
            this.resetAsignacion();
        }, 500);
    }

    seleccionarCategoria(categoriaId: number | null) {
        this.categoriaSeleccionadaId.set(categoriaId);
        // Por defecto dejamos los conflictos en "Mantener" (false) para evitar pisar por accidente
        this.decisionesConflicto.set({});
    }

    setDecisionConflicto(productoId: number, reemplazar: boolean) {
        this.decisionesConflicto.update(prev => ({
            ...prev,
            [productoId]: reemplazar
        }));
    }

    setDecisionTodosLosConflictos(reemplazar: boolean) {
        const analisis = this.analisisCategoria();
        if (!analisis) return;

        const nuevasDecisiones: Record<number, boolean> = {};
        for (const c of analisis.conflictos) {
            nuevasDecisiones[c.producto.id] = reemplazar;
        }
        this.decisionesConflicto.set(nuevasDecisiones);
    }

    aplicarACategoria() {
        const plantilla = this.plantillaAAsignar();
        const categoriaId = this.categoriaSeleccionadaId();
        const ids = this.productosAActualizarIds();

        if (!plantilla || !categoriaId) {
            this.toastService.show('Seleccioná una categoría primero.', 'error');
            return;
        }

        if (ids.length === 0) {
            this.toastService.show('No hay productos seleccionados para actualizar.', 'error');
            return;
        }

        this.managerService.asignarACategoria(plantilla.id, categoriaId, ids, () => {
            this.volverALista();
        });
    }

    private resetAsignacion() {
        this.plantillaAAsignar.set(null);
        this.categoriaSeleccionadaId.set(null);
        this.decisionesConflicto.set({});
    }

    marcarComoDefault(id: number) {
        this.managerService.marcarComoDefault(id);
    }

    private mapearAlFormulario(plantilla: PlantillaDimensionDTO) {
        this.formData.set({
            nombre: plantilla.nombre || '',
            peso_gr: plantilla.peso_gr > 0 ? plantilla.peso_gr : null,
            alto_cm: plantilla.alto_cm > 0 ? plantilla.alto_cm : null,
            ancho_cm: plantilla.ancho_cm > 0 ? plantilla.ancho_cm : null,
            largo_cm: plantilla.largo_cm > 0 ? plantilla.largo_cm : null,
        });
    }

    private resetForm() {
        this.editingPlantilla.set(null);
        this.formData.set({
            nombre: '', peso_gr: null, alto_cm: null, ancho_cm: null, largo_cm: null
        });
    }

    private validarYNotificar(): boolean {
        const { nombre, peso_gr, alto_cm, ancho_cm, largo_cm } = this.formData();

        if (!nombre?.trim()) {
            this.toastService.show('Ingresá un nombre para el empaque.', 'error');
            return false;
        }

        if (!peso_gr || peso_gr <= 0) {
            this.toastService.show('Ingresá un peso mayor a 0 gramos.', 'error');
            return false;
        }

        if (peso_gr > this.PESO_MAX_GR) {
            this.toastService.show('El peso no puede superar los 50 kg (50.000 g).', 'error');
            return false;
        }

        if (!alto_cm || alto_cm <= 0 || !ancho_cm || ancho_cm <= 0 || !largo_cm || largo_cm <= 0) {
            this.toastService.show('Completá alto, ancho y largo con valores mayores a cero.', 'error');
            return false;
        }

        if (alto_cm > this.LADO_MAX_CM || ancho_cm > this.LADO_MAX_CM || largo_cm > this.LADO_MAX_CM) {
            this.toastService.show('Ninguna de las medidas (alto, ancho o largo) puede superar los 200 cm.', 'error');
            return false;
        }

        if (alto_cm + ancho_cm + largo_cm > this.SUMA_MAX_CM) {
            this.toastService.show('La suma de alto, ancho y largo no puede superar los 300 cm.', 'error');
            return false;
        }

        const ordenados = [alto_cm, ancho_cm, largo_cm].sort((a, b) => a - b);
        if (
            ordenados[0] < this.MIN_DIMENSIONES_ORDENADAS[0] ||
            ordenados[1] < this.MIN_DIMENSIONES_ORDENADAS[1] ||
            ordenados[2] < this.MIN_DIMENSIONES_ORDENADAS[2]
        ) {
            this.toastService.show('Las medidas mínimas deben ser de al menos 11 x 16 x 0,5 cm.', 'error');
            return false;
        }

        return true;
    }

    save() {
        if (!this.validarYNotificar()) return;

        const data = this.formData();
        const payload = {
            nombre: data.nombre.trim(),
            peso_gr: data.peso_gr!,
            alto_cm: data.alto_cm!,
            ancho_cm: data.ancho_cm!,
            largo_cm: data.largo_cm!
        };

        this.managerService.guardar(payload, this.editingPlantilla());
        this.volverALista();
    }

    delete(id: number) {
        this.managerService.eliminar(id);
    }
}