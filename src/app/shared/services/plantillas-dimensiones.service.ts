import { Injectable, computed, inject, signal } from '@angular/core';
import { ToastService } from 'src/app/core/services/toast.service';
import { PlantillaDimensionDTO } from 'src/app/core/models/plantilla-dimension.model';
import { PlantillasDimensionesManagerService } from 'src/app/core/services/plantillas-dimensiones-manager.service';

@Injectable({ providedIn: 'root' })
export class PlantillasDimensionesService {
    private managerService = inject(PlantillasDimensionesManagerService);
    private toastService = inject(ToastService);

    // Reglas de Correo Argentino
    readonly PESO_MAX_GR = 50000; // 50 kg
    readonly LADO_MAX_CM = 200;
    readonly SUMA_MAX_CM = 300;
    readonly MIN_DIMENSIONES_ORDENADAS = [0.5, 11, 16]; // 11 x 16 x 0,5 cm

    isOpen = signal(false);
    vistaActual = signal<'lista' | 'formulario'>('lista');
    editingPlantilla = signal<PlantillaDimensionDTO | null>(null);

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
            this.vistaActual.set('lista');
        }, 300);
        document.body.style.overflow = 'auto';
    }

    openCreate() {
        this.editingPlantilla.set(null);
        this.resetForm();
        this.isOpen.set(true);
        this.vistaActual.set('formulario');
    }

    openEdit(plantilla: PlantillaDimensionDTO) {
        this.editingPlantilla.set({ ...plantilla });
        this.mapearAlFormulario(plantilla);
        this.vistaActual.set('formulario');
    }

    volverALista() {
        this.vistaActual.set('lista');
        setTimeout(() => this.resetForm(), 500);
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