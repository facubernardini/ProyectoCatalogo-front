import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { Icon } from "@shared/components/icon";
import { CommonModule } from '@angular/common';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { CatalogoService } from 'src/app/core/services-backend/catalogo.ServiceBackend';
import { ToastService } from 'src/app/core/services/toast.service';
import { Catalogo, DiaSemana, HorarioDia, TemaCatalogo } from 'src/app/core/models/catalogo.model';
import { FormsModule } from '@angular/forms';
import { ConfigSection } from "./config-section/config-section";
import { catchError, debounceTime, finalize, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { BRAND_DATA } from 'src/app/core/data/brand.data';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { CorreoArgentinoServiceBackend } from 'src/app/core/services-backend/correo-argentino.ServiceBackend';
import { SafeHtmlPipe } from '../../../core/pipes/safe-html.pipe';

@Component({
  selector: 'app-mi-tienda',
  imports: [Icon, FormsModule, CommonModule, ConfigSection, SafeHtmlPipe],
  templateUrl: './mi-tienda.html',
  styleUrl: './mi-tienda.css',
})
export class MiTienda implements OnInit, OnDestroy {
  public adminStore = inject(AdminStoreService);
  public authService = inject(AuthService);
  private catalogoService = inject(CatalogoService);
  private toastService = inject(ToastService);
  private correoArgentinoServiceBackend = inject(CorreoArgentinoServiceBackend);

  private cdr = inject(ChangeDetectorRef);

  BRAND_DATA = BRAND_DATA;
  
  catalogo = signal<Catalogo | null>(null);
  loading = signal(false);

  public slugDisponible = signal<boolean | null>(true);
  public validandoSlug = signal(false);
  private slugSubject = new Subject<string>();

  isDescuentoFocused = false;

  logoPreview: string | null = null;
  imagenLogoPendiente: File | null = null;

  cambiandoCuentaCa = signal(false);
  cargandoCa = signal(false);
  caEmail = signal('');
  caPassword = signal('');

  MAX_SIZE_MB = 10;

  temasDisponibles = [
    { id: TemaCatalogo.MINIMAL, nombre: 'Minimal', bg: '#FFFFFF', accent: '#0A0A0A' },
    { id: TemaCatalogo.MATCHA, nombre: 'Matcha', bg: '#F9FBF7', accent: '#A3B18A' },
    { id: TemaCatalogo.AQUA, nombre: 'Oliva', bg: '#F8FAF0', accent: '#8C9A4D' },
    { id: TemaCatalogo.FOREST, nombre: 'Forest', bg: '#F7F9F6', accent: '#3F6253' },
    { id: TemaCatalogo.TERRACOTA, nombre: 'Terracota', bg: '#F6E8E0', accent: '#C68F5E' },
    { id: TemaCatalogo.SAKURA, nombre: 'Sakura', bg: '#FFF5F8', accent: '#F2A0AC' },
    { id: TemaCatalogo.LAVANDA, nombre: 'Lavanda', bg: '#F8F7FF', accent: '#BDB2FF' },
    { id: TemaCatalogo.ZAFIRO, nombre: 'Zafiro', bg: '#F4F8FA', accent: '#0284C7' },
    { id: TemaCatalogo.MIDNIGHT, nombre: 'Midnight', bg: '#D1E9F6', accent: '#2E5A88' },
    { id: TemaCatalogo.SUNSET, nombre: 'Berry', bg: '#FAF5F6', accent: '#832B47' },
  ];

  ngOnInit() {
    this.configurarDebounceSlug();
    
    const storeData = this.adminStore.catalogo();
    if (storeData) {
      this.cargarDatosAlFormulario();
    }
  }

  ngOnDestroy() {
    this.slugSubject.complete();
  }

  private cargarDatosAlFormulario() {
    const storeData = this.adminStore.catalogo();
    if (!storeData) return;

    const copiaSegura: Catalogo = { ...storeData };

    if (!storeData.horarios || !Array.isArray(storeData.horarios) || storeData.horarios.length === 0) {
      copiaSegura.horarios = this.getHorariosBase();
    } else {
      copiaSegura.horarios = storeData.horarios.map(h => ({ ...h }));
    }

    copiaSegura.medios_pago = storeData.medios_pago ? storeData.medios_pago.map(m => ({ ...m })) : [];

    copiaSegura.datos_transferencia = storeData.datos_transferencia
      ? { ...storeData.datos_transferencia }
      : { alias: null, cbu: null, titular: null, banco: null };

    this.catalogo.set(copiaSegura);

    if (copiaSegura.slug) {
      this.slugDisponible.set(true);
    }
  }

  getTemaInfo(temaId: TemaCatalogo) {
    return this.temasDisponibles.find(t => t.id === temaId) || this.temasDisponibles[0];
  }

  private getHorariosBase(): HorarioDia[] {
    const dias: DiaSemana[] = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    
    return dias.map(dia => ({
      dia,
      abierto: dia !== 'Domingo',
      corrido: true,
      apertura: dia === 'Sábado' ? '10:00' : '09:00',
      cierre: dia === 'Sábado' ? '14:00' : (dia === 'Domingo' ? '18:00' : '20:00'),
      apertura2: null,
      cierre2: null
    }));
  }

  onHorarioCorridoChange(item: HorarioDia) {
    if (!item.corrido) {
      item.cierre = "13:00";
      item.apertura2 = "16:00";
      item.cierre2 = "20:00";
    } else {
      item.cierre = "20:00";
      item.apertura2 = null; 
      item.cierre2 = null;
    }
  }

  isMedioSeleccionado(id: number): boolean {
    return this.catalogo()?.medios_pago?.some(m => m.id === id) ?? false;
  }

  toggleMedioPago(id: number) {
    this.catalogo.update(cat => {
      if (!cat) return cat;
      
      const seleccionado = cat.medios_pago.some(m => m.id === id);
      
      if (seleccionado) {
        cat.medios_pago = cat.medios_pago.filter(m => m.id !== id);
      } else {
        const medioGlobal = this.adminStore.mediosPago().find(m => m.id === id);
        if (medioGlobal) {
          cat.medios_pago = [...cat.medios_pago, medioGlobal];
        }
      }
      return { ...cat };
    });
  }

  cambiarTema(nuevoTema: TemaCatalogo) {
    this.catalogo.update(cat => {
      if (!cat) return cat;
      return { 
        ...cat, 
        tema: nuevoTema, 
        color_personalizado: null 
      };
    });
  }

  onColorPersonalizadoChange(hex: string) {
    this.catalogo.update(cat => {
      if (!cat) return cat;
      return { 
        ...cat, 
        color_personalizado: hex, 
        tema: TemaCatalogo.MINIMAL 
      };
    });
  }

  quitarColorPersonalizado(event: Event) {
    event.stopPropagation();
    event.preventDefault();
    
    this.catalogo.update(cat => {
      if (!cat) return cat;
      return { 
        ...cat, 
        color_personalizado: null, 
        tema: TemaCatalogo.MINIMAL 
      };
    });
  }

  getPreviewVariables(): { bg: string, accent: string } {
    const cat = this.catalogo();
    if (!cat) return { bg: '#FFFFFF', accent: '#0A0A0A' };

    if (cat.color_personalizado) {
      return {
        accent: cat.color_personalizado,
        bg: `color-mix(in srgb, ${cat.color_personalizado} 5%, #F8FAFC)`
      };
    }

    const tema = this.temasDisponibles.find(t => t.id === cat.tema);
    return {
      bg: tema?.bg || '#FFFFFF',
      accent: tema?.accent || '#0A0A0A'
    };
  }

  async onLogoChange(event: any) {
    const file = event.target.files[0];
    
    if (!file) return;

    const MAX_SIZE_BYTES = this.MAX_SIZE_MB * 1024 * 1024;

    if (file.size > MAX_SIZE_BYTES) {
      this.toastService.show(`La imagen es demasiado grande. Máximo ${this.MAX_SIZE_MB}MB.`, 'error');
    
      event.target.value = ''; 
      return;
    }

    try {
      const resizedFile = await this.redimensionarImagen(file, 256, 256);

      this.imagenLogoPendiente = resizedFile;
      
      this.logoPreview = URL.createObjectURL(resizedFile);

      this.cdr.detectChanges();
      
    } catch (error) {
      console.error('Error procesando imagen:', error);
      this.toastService.show('Hubo un error al procesar el logo.', 'error');
    }
  }

  private redimensionarImagen(file: File, maxWidth: number, maxHeight: number): Promise<File> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no soportado'));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob((blob) => {
          if (blob) {
            const resizedFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", {
              type: 'image/webp',
              lastModified: Date.now(),
            });
            resolve(resizedFile);
          } else {
            reject(new Error('Error al comprimir la imagen'));
          }
        }, 'image/webp', 0.9);
      };
      
      img.onerror = (err) => reject(err);
    });
  }

  quitarLogo(event: Event) {
    event.stopPropagation(); 
    
    this.logoPreview = null;
    this.imagenLogoPendiente = null;
    
    this.catalogo.update(cat => {
      if (cat) {
        cat.logo_tienda = '';
      }
      return cat;
    });
    
    this.cdr.detectChanges();
  }

  private configurarDebounceSlug() {
    this.slugSubject.pipe(
      tap(() => {
        this.validandoSlug.set(false);
        this.slugDisponible.set(null);
      }),
      debounceTime(500),
      switchMap(slug => {
        if (!slug || slug.trim() === '') {
          return of({ esActual: false, disponible: null });
        }
        
        const slugGuardado = this.adminStore.catalogo()?.slug;
        if (slug === slugGuardado) {
          return of({ esActual: true, disponible: true });
        }

        this.validandoSlug.set(true);
        const idCatalogo = this.adminStore.catalogoId();
        
        return this.catalogoService.verificarSlugSeller(slug, idCatalogo).pipe(
          catchError((err) => {
            console.error('Error validando slug:', err);
            return of({ esActual: false, disponible: null, error: true });
          })
        ); 
      })
    ).subscribe({
      next: (res: any) => {
        this.validandoSlug.set(false);
        
        if (res && res.error) {
           this.slugDisponible.set(null);
           return;
        }

        if (res) {
          if ('esActual' in res && res.esActual) {
            this.slugDisponible.set(true);
          } else {
            this.slugDisponible.set(res.disponible);
          }
        }
      },
      error: (err) => {
        console.error('Suscripción muerta:', err);
        this.validandoSlug.set(false);
        this.slugDisponible.set(null);
      }
    });
  }

  onSlugChange(value: string) {
    if (!value || value.trim() === '') {
      this.catalogo.update(c => c ? { ...c, slug: '' } : c);
      this.slugSubject.next('');
      return;
    }
    
    const slugLimpio = value.toLowerCase().replace(/[^a-z0-9-]/g, '');
      
    this.catalogo.update(c => c ? { ...c, slug: slugLimpio } : c);
    
    this.slugSubject.next(slugLimpio);
  }

  validarCaracteresSlug(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.key.length > 1) {
      return; 
    }

    const patron = /^[a-zA-Z0-9-]$/;

    if (!patron.test(event.key)) {
      event.preventDefault();
    }
  }

  onCpOrigenChange(valor: string) {
    const soloNumeros = (valor ?? '').replace(/\D/g, '').slice(0, 4);

    this.catalogo.update(cat =>
      cat ? { ...cat, cp_origen: soloNumeros } : cat
    );
  }

  vincularCuentaCorreoArgentino() {
    const email = this.caEmail().trim();
    const password = this.caPassword();

    if (!email || !password || this.cargandoCa()) return;

    this.cargandoCa.set(true);

    this.correoArgentinoServiceBackend.validarUsuario(email, password).pipe(
      finalize(() => this.cargandoCa.set(false))
    ).subscribe({
      next: (response) => {
        if (!response?.customerId) {
          this.toastService.show('No se pudo obtener tu cuenta de MiCorreo.', 'error');
          return;
        }

        this.catalogo.update(cat =>
          cat ? { ...cat, ca_customer_id: response.customerId } : cat
        );

        this.caEmail.set('');
        this.caPassword.set('');
        this.cambiandoCuentaCa.set(false);

        this.toastService.show('Cuenta vinculada. Recordá guardar los cambios.', 'success');
      },
      error: (err) => {
        console.error('Error al validar usuario de MiCorreo:', err);
        const mensaje = err.error?.error || err.error?.message || 'Credenciales incorrectas o cuenta inexistente.';
        this.toastService.show(mensaje, 'error');
      }
    });
  }

  cancelarCambioCuentaCa() {
    this.caEmail.set('');
    this.caPassword.set('');
    this.cambiandoCuentaCa.set(false);
  }

  onCbuChange(valor: string) {
    const soloNumeros = (valor ?? '').replace(/\D/g, '').slice(0, 22);

    this.catalogo.update(cat => {
      if (!cat || !cat.datos_transferencia) return cat;
      return {
        ...cat,
        datos_transferencia: {
          ...cat.datos_transferencia,
          cbu: soloNumeros,
        },
      };
    });
  }

  async guardarCambios(section: ConfigSection) {
    const dataActual = this.catalogo();

    if (!dataActual) {
      this.toastService.show('No hay datos para guardar', 'error');
      return;
    }

    if (!dataActual.slug || dataActual.slug.trim() === '') {
      this.toastService.show('La URL de la tienda no puede estar vacía.', 'error');
      return;
    }

    if (this.slugDisponible() === false) {
      this.toastService.show('La URL seleccionada ya está ocupada.', 'error');
      return;
    }
    
    if (this.validandoSlug()) {
      this.toastService.show('Espera a que termine la validación de la URL.', 'error');
      return;
    }

    dataActual.minimo_compra = dataActual.minimo_compra || 0;
    dataActual.descuento_en_efectivo = dataActual.descuento_en_efectivo || 0;

    if (dataActual.descuento_en_efectivo !== 0 && (dataActual.descuento_en_efectivo < 5 || dataActual.descuento_en_efectivo > 80)) {
      this.toastService.show('El descuento en efectivo debe ser un porcentaje entre 5 y 80.', 'error');
      return;
    }

    const diasInvalidos = dataActual.horarios.filter(item => {
      if (!item.abierto) return false;

      if (item.apertura >= item.cierre) return true;

      if (!item.corrido) {
        if (!item.apertura2 || !item.cierre2) return true; 

        if (item.apertura2 >= item.cierre2) return true;

        if (item.cierre >= item.apertura2) return true;
      }

      return false;
    });

    if (diasInvalidos.length > 0) {
      const nombresDias = diasInvalidos.map(d => d.dia).join(', ');
      this.toastService.show(
        `Revisá los horarios de: ${nombresDias}. Las horas deben ser cronológicas y los turnos no pueden solaparse.`, 
        'error'
      );
      return;
    }

    const cbuLimpio = dataActual.datos_transferencia?.cbu?.replace(/\D/g, '').trim() || '';
    if (cbuLimpio.length > 0 && cbuLimpio.length !== 22) {
      this.toastService.show('El CBU / CVU debe tener exactamente 22 dígitos.', 'error');
      return;
    }

    const aliasLimpio = dataActual.datos_transferencia?.alias?.trim() || '';
    if (aliasLimpio.length > 0) {
      const regexAliasValido = /^(?![.-])(?!.*[.-]$)(?=.*[a-zA-Z])[a-zA-Z0-9.-]{6,20}$/;

      if (!regexAliasValido.test(aliasLimpio)) {
        this.toastService.show(
          'El alias debe tener entre 6 y 20 caracteres (solo letras sin tilde ni ñ, números, puntos o guiones).',
          'error'
        );
        return;
      }
    }
    
    this.loading.set(true);

    const upload$: Observable<{ url: string | null }> = this.imagenLogoPendiente 
      ? this.catalogoService.uploadLogoTienda(this.imagenLogoPendiente, dataActual.id) 
      : of({ url: null });

    upload$.pipe(
      switchMap((res: { url: string | null }) => {
        if (res.url) {
          dataActual.logo_tienda = res.url;
        }

        const dt = dataActual.datos_transferencia;
        const tieneAlgunDatoBancario = !!(
          aliasLimpio || cbuLimpio || dt?.titular?.trim() || dt?.banco?.trim()
        );

        const payload = {
          ...dataActual,
          datos_transferencia: tieneAlgunDatoBancario
            ? {
                alias: aliasLimpio || null,
                cbu: cbuLimpio || null,
                titular: dt?.titular?.trim() || null,
                banco: dt?.banco?.trim() || null,
              }
            : null,
          medios_pago_ids: dataActual.medios_pago.map(m => m.id)
        };
        
        return this.catalogoService.updateCatalogo(this.adminStore.catalogoId(), payload);
      })
    ).subscribe({
      next: (res: Catalogo) => {
        this.adminStore.catalogo.set(res);

        if (res.ofrece_correo_arg && this.adminStore.plantillasDimensiones().length === 0) {
          this.adminStore.refrescarPlantillasDimensiones(res.id);
        }

        this.cargarDatosAlFormulario();

        this.toastService.show('Cambios guardados');

        this.imagenLogoPendiente = null;
        this.logoPreview = null;

        section.forceClose();
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error al guardar:', err);

        const mensajeError = err.error?.message || err.error?.error || 'Hubo un error al guardar la configuración.';
        this.toastService.show(mensajeError, 'error');

        this.loading.set(false);
      }
    });
  }

  resetearValores() {
    this.cancelarCambioCuentaCa();
    this.cargarDatosAlFormulario();
  }
}