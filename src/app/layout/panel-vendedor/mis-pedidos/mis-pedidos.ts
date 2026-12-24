import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, signal, OnInit, OnDestroy, ElementRef, PLATFORM_ID, viewChild, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EstadoPedido, PedidoDTO } from 'src/app/core/models/pedido.model';
import { AdminStoreService } from 'src/app/core/services/admin-store.service';
import { PedidosServiceBackend } from 'src/app/core/services-backend/pedidos.ServiceBackend';
import { Icon } from "src/app/shared/components/icon";
import { PedidoCard } from "./pedido-card/pedido-card";
import { PedidoPreviewService } from 'src/app/shared/services/pedido-preview.service';
import { PedidoFormService } from 'src/app/shared/services/pedido-form.service';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { TipoPlanEnum } from 'src/app/shared/enums/tipo-plan.enum';
import { AuthService } from 'src/app/core/services-backend/auth.ServiceBackend';
import { BRAND_DATA } from 'src/app/core/data/brand.data';

@Component({
  selector: 'app-mis-pedidos',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon, PedidoCard],
  templateUrl: './mis-pedidos.html',
  styleUrl: './mis-pedidos.css'
})
export class MisPedidos implements OnInit, OnDestroy {
  public adminStore = inject(AdminStoreService);
  public pedidoPreviewService = inject(PedidoPreviewService);
  public pedidoFormService = inject(PedidoFormService);
  public authService = inject(AuthService);
  private pedidoServiceBackend = inject(PedidosServiceBackend);

  public tipoPlanEnum = TipoPlanEnum;

  viendoHistorial = signal<boolean>(false);
  busquedaRaw = signal<string>('');
  busquedaDebounced = signal<string>('');
  isBuscando = signal<boolean>(false);
  
  private searchSubject = new Subject<string>();
  private searchSubscription!: Subscription;

  historialPedidos = signal<PedidoDTO[]>([]);
  historialPage = signal<number>(1);
  historialHasNext = signal<boolean>(true);
  isLoadingHistorial = signal<boolean>(false);

  // --- Lazy loading ---
  private platformId = inject(PLATFORM_ID);
  private readonly LOTE_RENDER = 10;

  scrollSentinel = viewChild<ElementRef<HTMLElement>>('scrollSentinel');

  limiteRenderizado = signal<number>(this.LOTE_RENDER);

  hayMasActivosPorRenderizar = computed(() =>
    !this.viendoHistorial() && this.limiteRenderizado() < this.pedidosFiltrados().length
  );
  // --- Lazy loading ---

  pedidosFiltrados = computed(() => {
    if (this.viendoHistorial()) {
      return this.historialPedidos();
    } 
    
    const todos = this.adminStore.pedidosActivos(); 
    if (!Array.isArray(todos)) return [];
    
    let activos = todos.filter(p => 
      p.estado === EstadoPedido.PENDIENTE ||
      p.estado === EstadoPedido.EN_PREPARACION ||
      p.estado === EstadoPedido.LISTO_PARA_ENTREGAR
    );
    
    const query = this.busquedaDebounced().toLowerCase().trim();
    if (query) {
      activos = activos.filter(p => 
        p.comprador_nombre?.toLowerCase().includes(query) ||
        p.numero_pedido?.toString().includes(query)
      );
    }
    
    return activos.sort((a, b) => new Date(b.creado_el).getTime() - new Date(a.creado_el).getTime());
  });

  pedidosAgrupados = computed(() => {
    const todos = this.pedidosFiltrados();
    
    const pedidos = this.viendoHistorial()
      ? todos
      : todos.slice(0, this.limiteRenderizado());
    
    // 1. Preparamos las "bolsitas" vacías
    const grupos = [
        { etiqueta: 'Hoy', pedidos: [] as any[] }, // Reemplazá any[] por tu PedidoDTO[] si tenés el tipado
        { etiqueta: 'Última semana', pedidos: [] as any[] },
        { etiqueta: 'Último mes', pedidos: [] as any[] },
        { etiqueta: 'Más antiguos', pedidos: [] as any[] }
    ];

    // 2. Congelamos el inicio del día de hoy a las 00:00 para la matemática exacta
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    // 3. Clasificamos cada pedido
    pedidos.forEach(pedido => {
        const fechaPedido = new Date(pedido.creado_el); // <-- Ajustar campo de fecha si es necesario
        fechaPedido.setHours(0, 0, 0, 0);

        // Diferencia en milisegundos convertida a días
        const diferenciaMs = hoy.getTime() - fechaPedido.getTime();
        const diasDiferencia = Math.floor(diferenciaMs / (1000 * 60 * 60 * 24));

        if (diasDiferencia === 0) {
            grupos[0].pedidos.push(pedido);
        } else if (diasDiferencia > 0 && diasDiferencia <= 7) {
            grupos[1].pedidos.push(pedido);
        } else if (diasDiferencia > 7 && diasDiferencia <= 30) {
            grupos[2].pedidos.push(pedido);
        } else {
            grupos[3].pedidos.push(pedido);
        }
    });

    // 4. Limpiamos: Devolvemos SOLO los grupos que tienen al menos 1 pedido adentro
    return grupos.filter(g => g.pedidos.length > 0);
  });

  constructor() {
    effect((onCleanup) => {
      const sentinelEl = this.scrollSentinel()?.nativeElement;
      if (!sentinelEl || !isPlatformBrowser(this.platformId)) return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries[0]?.isIntersecting) return;

          if (this.viendoHistorial()) {
            this.cargarHistorial();
          } else if (this.limiteRenderizado() < this.pedidosFiltrados().length) {
            this.limiteRenderizado.update(n => n + this.LOTE_RENDER);
          }
        },
        {
          root: null, // Observa respecto al viewport (funciona en desktop y mobile)
          rootMargin: '200px 0px', // Dispara 200px antes de llegar al final
          threshold: 0
        }
      );

      observer.observe(sentinelEl);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnInit() {
    this.searchSubscription = this.searchSubject.pipe(
      debounceTime(400),
      distinctUntilChanged()
    ).subscribe(query => {
      this.busquedaDebounced.set(query);
      
      if (query.length > 0) {
        if (this.viendoHistorial()) {
          this.cargarHistorial(true);
        } else {
          this.isBuscando.set(false);
        }
      }
    });
  }

  ngOnDestroy() {
    if (this.searchSubscription) this.searchSubscription.unsubscribe();
  }

  onSearchInput(valor: string) {
    this.busquedaRaw.set(valor);
    const queryTrim = valor.trim();
    
    if (queryTrim.length > 0) {
      this.isBuscando.set(true);
      this.searchSubject.next(queryTrim);
    } else {
      this.limpiarBusqueda();
    }
  }

  limpiarBusqueda() {
    this.busquedaRaw.set('');
    this.busquedaDebounced.set('');
    this.isBuscando.set(false);
    this.limiteRenderizado.set(this.LOTE_RENDER);
    
    this.searchSubject.next(''); 

    if (this.viendoHistorial()) {
      this.cargarHistorial(true);
    }
  }

  toggleHistorial() {
    const entraraHistorial = !this.viendoHistorial();
    
    this.busquedaRaw.set('');
    this.busquedaDebounced.set('');
    this.isBuscando.set(false);
    this.limiteRenderizado.set(this.LOTE_RENDER);
    this.searchSubject.next('');
    
    this.viendoHistorial.set(entraraHistorial);
    
    if (entraraHistorial) {
      this.cargarHistorial(true);
    }
  }

  cargarHistorial(reset: boolean = false) {
    const catalogoId = this.adminStore.catalogo()?.id;
    if (!catalogoId) return;

    if (reset) {
      this.historialPage.set(1);
      this.historialHasNext.set(true);
      
      this.historialPedidos.set([]); 
    }

    if (!this.historialHasNext() || this.isLoadingHistorial()) return;

    this.isLoadingHistorial.set(true);
    
    if (!reset || this.busquedaDebounced().length > 0) {
      this.isBuscando.set(true); 
    }

    this.pedidoServiceBackend.getHistorialPedidos(
      catalogoId,
      this.historialPage(),
      15,
      this.busquedaDebounced()
    ).subscribe({
      next: (res) => {
        if (reset) {
          this.historialPedidos.set(res.data);
        } else {
          this.historialPedidos.update(prev => [...prev, ...res.data]);
        }
        
        this.historialHasNext.set(res.meta.hasNextPage);
        if (res.meta.hasNextPage) {
          this.historialPage.update(p => p + 1);
        }
        
        this.isLoadingHistorial.set(false);
        this.isBuscando.set(false); 
      },
      error: (err) => {
        console.error('Error cargando historial', err);
        this.isLoadingHistorial.set(false);
        this.isBuscando.set(false);
      }
    });
  }

  abrirModalDetalle(pedido: PedidoDTO) {
    this.pedidoPreviewService.open(pedido);
  }

  registrarNuevoPedido() {
    this.pedidoFormService.open();
  }

  abrirModalUpgrade() {
    const numeroLimpio = BRAND_DATA.contact.whatsapp.replace(/\D/g, '');
        
    const mensaje = encodeURIComponent('Hola, quiero mejorar el plan de mi tienda a PREMIUM');
    
    const url = `https://wa.me/${numeroLimpio}?text=${mensaje}`;
    
    window.open(url, '_blank');
  }
}