# Listalo — Frontend

Aplicación web frontend de **Listalo** (`listalo.com.ar`), plataforma SaaS de gestión de catálogos digitales y comercio electrónico diseñada para que comercios locales gestionen sus productos, reciban pedidos por WhatsApp y administren envíos.

## Stack Tecnológico

* **Framework:** Angular 21
* **Lenguaje:** TypeScript
* **Estilos y UI:** Tailwind
* **Analítica:** Google Analytics (GA4)
* **Almacenamiento de imágenes:** Cloudflare R2 (a través de la API)
* **Despliegue:** Firebase Hosting & Cloudflare (DNS / Subdominios)

## Arquitectura del Proyecto

* **`models/` & `dtos/`:** Separación entre contratos de API y modelos planos de formularios.
* **`services-backend/`:** Comunicación HTTP pura con la API REST.
* **`services/`:** Estado reactivo con Signals y orquestación de acciones con feedback al usuario.
* **Multi-tenant:** Resolución dinámica de tiendas por subdominio e inyección de estilos personalizados por catálogo.

## Funcionalidades Principales

### Tienda Pública (Cliente)
* **Catálogo responsivo:** Filtrado por categorías, carrusel de banners (desktop/mobile), precios promocionales y múltiples presentaciones por producto.
* **Carrito y Checkout:** Cálculo dinámico de subtotales, aplicación de cupones de descuento (porcentuales o fijos) y descuentos por pago en efectivo.
* **Métodos de entrega:** Retiro en local, envío a domicilio (con umbral de envío gratis o tarifa a coordinar) e integración con **Correo Argentino** (cotización en tiempo real por código postal/dimensiones y selección de sucursal o domicilio).
* **Confirmación y Seguimiento:** Generación automática de resumen para WhatsApp y vista pública de seguimiento del pedido.

### Panel de Vendedor (Administración)
* **Gestión de Catálogo:** CRUD de productos y presentaciones, carga masiva desde Excel, gestión de stock y personalización estética de la tienda (logo, eslogan y colores).
* **Marketing:** Creación y administración de cupones de descuento y banners promocionales.
* **Gestión de Pedidos:** Tablero de pedidos activos e historial paginado con edición en vivo, control de estados y flujo integrado para importar órdenes a **MiCorreo (Correo Argentino)** y marcar despachos.

## Probalo en producción

Conocé la plataforma funcionando y creá tu tienda en **[listalo.com.ar](https://listalo.com.ar)**.

## Autor

**Facundo Bernardini** — [GitHub](https://github.com/facubernardini)
