# Ecommerce_Frontend_PP3
Codigo Frontend del proyecto de microservicios de PP3

Frontend original de [PabloHD2024](https://github.com/PabloHD2024/Ecommerce_Frontend_PP3), con su historial conservado. Adaptación en `pp3/gateway-frontend`, repositorio [ignaci0vidal/pp3-frontend-alternativo](https://github.com/ignaci0vidal/pp3-frontend-alternativo).

Sitio estático: HTML, CSS y JavaScript sin build ni dependencias de ejecución.
La URL pública del Gateway se configura en `API_BASE` de `app.js`; no lleva secretos.

## Modo demo

El Gateway solo acepta pedidos (CORS) desde los orígenes listados en `GATEWAY_ORIGINS` de `app.js`.
Desde cualquier otro origen (localhost, GitHub Pages, portfolio) la tienda arranca en **modo demo**:
`data/demo-api.js` simula en el navegador todas las rutas del Gateway (catálogo, login/registro, perfil,
carrito, pedidos, pago simulado, comprobante y cancelación) y guarda los datos en `localStorage`.

- Usuario: `demo@techstore.com` / `demo1234` (o crear una cuenta nueva).
- Cupones: `DEMO10` (10 %) y `BIENVENIDO15` (15 %).
- El catálogo sale de `data/productos.js`, copia de los productos reales del Gateway.
- Forzar un modo con `?modo=demo` o `?modo=gateway` en la URL. El banner tiene un botón para reiniciar la demo.
- Para usar el Gateway real desde otro dominio, agregar ese dominio a `GATEWAY_ORIGINS` y a la lista CORS del Gateway.

Pruebas locales (Node 18 o posterior):

```sh
node --check app.js
node --test test/frontend.test.cjs
git diff --check
```

Ver [contrato, evidencia y pendientes](docs/gateway-contract.md), incluida la configuración futura de Vercel y CORS.

Última revisión: [08/11/2026 — correcciones, pruebas y bloqueos de integración](docs/revision-integral-2026-11-08.md).
