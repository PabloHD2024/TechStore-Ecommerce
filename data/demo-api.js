/* =========================================================
   TechStore — Modo demo
   Simula en el navegador las rutas del API Gateway (mismo contrato que
   docs/gateway-contract.md). Los datos se guardan en localStorage, solo en
   el navegador de quien visita la página. No hay servidor ni datos reales.
   Requiere data/productos.js (window.LOCAL_CATALOG).
   ========================================================= */
(function () {
  const DB_KEY = "techstore_demo_db";
  const DEMO_USER = { email: "demo@techstore.com", password: "demo1234" };
  const COUPONS = { DEMO10: 0.10, BIENVENIDO15: 0.15 };
  const LATENCY_MS = 250;

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const catalog = () => window.LOCAL_CATALOG || { productos: [], categorias: [] };

  function fail(status, message) {
    const error = new Error(message);
    error.status = status;
    error.data = { error: message };
    throw error;
  }

  function freshDb() {
    return {
      nextUserId: 2,
      nextOrderId: 1001,
      users: [{
        id: 1, name: "Usuario", apellido: "Demo", email: DEMO_USER.email, password: DEMO_USER.password,
        role: "client", dni: null, telefono: null, direccion: "Av. Siempre Viva 742, CABA",
      }],
      sessions: {},
      carts: {},
      orders: [],
      attempts: {},
      sold: {},
    };
  }

  let memoryDb = null;
  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* almacenamiento no disponible: se usa memoria */ }
    return memoryDb || (memoryDb = freshDb());
  }
  function saveDb(db) {
    memoryDb = db;
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* sigue en memoria */ }
  }

  function publicUser(u) {
    const { password, ...rest } = u;
    return clone(rest);
  }

  function productWithStock(db, p) {
    return { ...clone(p), stock: Math.max(0, Number(p.stock) - (db.sold[p.id] || 0)) };
  }
  function findProduct(db, id) {
    const p = catalog().productos.find((x) => String(x.id) === String(id));
    return p ? productWithStock(db, p) : null;
  }

  function currentUser(db, headers) {
    const auth = headers?.Authorization || headers?.authorization || "";
    const token = auth.replace(/^Bearer\s+/i, "");
    const userId = db.sessions[token];
    const user = db.users.find((u) => u.id === userId);
    if (!user) fail(401, "Sesión expirada. Iniciá sesión nuevamente.");
    return user;
  }

  function ownOrder(db, user, id) {
    const order = db.orders.find((o) => String(o.id) === String(id) && o.userId === user.id);
    if (!order) fail(404, "Pedido no encontrado");
    return order;
  }

  function publicOrder(o) {
    const { userId, comprobante, ...rest } = o;
    return clone(rest);
  }

  function validateCart(db, carrito) {
    if (!Array.isArray(carrito)) fail(400, "Carrito inválido");
    return carrito.map((i) => {
      const quantity = Number(i.quantity);
      if (!findProduct(db, i.productId) || !Number.isSafeInteger(quantity) || quantity <= 0) fail(400, "Artículo de carrito inválido");
      return { productId: String(i.productId), quantity };
    });
  }

  /* ---------- Rutas ---------- */
  function route(method, url, body, headers) {
    const db = loadDb();
    const path = url.pathname;
    let m;

    // Catálogo (público)
    if (method === "GET" && path === "/api/categorias") return clone(catalog().categorias);
    if (method === "GET" && path === "/api/productos") {
      const cat = url.searchParams.get("categoria");
      const q = (url.searchParams.get("nombre") || "").toLowerCase();
      const items = catalog().productos
        .filter((p) => (!cat || p.categoria === cat) && (!q || String(p.nombre).toLowerCase().includes(q)))
        .map((p) => productWithStock(db, p));
      const limit = 100;
      const totalPages = Math.max(1, Math.ceil(items.length / limit));
      const page = Math.min(Math.max(1, Number(url.searchParams.get("page")) || 1), totalPages);
      return {
        productos: items.slice((page - 1) * limit, page * limit),
        pagination: { page, limit, totalItems: items.length, totalPages, hasPreviousPage: page > 1, hasNextPage: page < totalPages },
      };
    }
    if (method === "GET" && (m = path.match(/^\/api\/productos\/([^/]+)$/))) {
      return findProduct(db, decodeURIComponent(m[1])) || fail(404, "Producto no encontrado");
    }

    // Sesión y registro
    if (method === "POST" && path === "/api/sesiones") {
      const email = String(body.email || "").trim().toLowerCase();
      const user = db.users.find((u) => u.email.toLowerCase() === email && u.password === body.password);
      if (!user) fail(401, "Email o contraseña incorrectos");
      const token = `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      db.sessions[token] = user.id;
      saveDb(db);
      return { token, user: publicUser(user) };
    }
    if (method === "POST" && path === "/api/usuarios") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!body.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Completá nombre y un email válido");
      if (String(body.password || "").length < 6) fail(400, "La contraseña debe tener al menos 6 caracteres");
      if (db.users.some((u) => u.email.toLowerCase() === email)) fail(409, "Ya existe una cuenta con ese email");
      const user = {
        id: db.nextUserId++, name: String(body.name).trim(), apellido: String(body.apellido || "").trim(),
        email, password: body.password, role: "client", dni: null, telefono: null, direccion: null,
      };
      db.users.push(user);
      saveDb(db);
      return { success: true, user: publicUser(user) };
    }

    // A partir de acá, rutas autenticadas
    const user = currentUser(db, headers);

    if (path === "/api/usuarios/me") {
      if (method === "GET") return { success: true, user: publicUser(user) };
      if (method === "PUT") {
        const { name, apellido, dni, telefono, direccion } = body;
        if (!String(name || "").trim()) fail(400, "El nombre es obligatorio");
        if (dni && !/^\d{7,8}$/.test(dni)) fail(400, "El DNI debe tener 7 u 8 dígitos");
        if (telefono && !/^\d+$/.test(telefono)) fail(400, "El teléfono solo admite dígitos");
        if (direccion && direccion.length > 300) fail(400, "La dirección admite hasta 300 caracteres");
        Object.assign(user, { name: name.trim(), apellido: apellido || "", dni: dni || null, telefono: telefono || null, direccion: direccion || null });
        saveDb(db);
        return { success: true, user: publicUser(user) };
      }
    }

    if (path === "/api/usuarios/me/carrito") {
      if (method === "GET") return { success: true, carrito: clone(db.carts[user.id] || []) };
      if (method === "PUT") {
        db.carts[user.id] = validateCart(db, body.carrito);
        saveDb(db);
        return { success: true, carrito: clone(db.carts[user.id]) };
      }
    }

    if (method === "GET" && path === "/api/pedidos") {
      return db.orders.filter((o) => o.userId === user.id).sort((a, b) => b.id - a.id).map(publicOrder);
    }

    if (method === "POST" && path === "/api/pedidos") {
      const key = headers?.["Idempotency-Key"];
      if (!key) fail(400, "Falta Idempotency-Key");
      if (db.attempts[key]) return { pedido: publicOrder(ownOrder(db, user, db.attempts[key])) };

      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) fail(400, "El pedido no tiene productos");
      const direccionEntrega = String(body.direccionEntrega || "").trim();
      if (!direccionEntrega || direccionEntrega.length > 500) fail(400, "Ingresá una dirección de hasta 500 caracteres");
      const couponCode = body.couponCode ? String(body.couponCode).toUpperCase() : null;
      if (couponCode && !(couponCode in COUPONS)) fail(422, `El cupón ${couponCode} no es válido`);

      const detalles = items.map((i) => {
        const p = findProduct(db, i.productId);
        const cantidad = Number(i.quantity);
        if (!p) fail(422, `El producto ${i.productId} no existe`);
        if (!Number.isSafeInteger(cantidad) || cantidad <= 0) fail(400, "Cantidad inválida");
        if (cantidad > p.stock) fail(409, `Stock insuficiente para ${p.nombre}`);
        return { producto_id: p.id, nombre_producto: p.nombre, cantidad, precio_unitario: Number(p.precio) };
      });
      const subtotal = detalles.reduce((s, d) => s + d.precio_unitario * d.cantidad, 0);
      const descuento = couponCode ? Math.round(subtotal * COUPONS[couponCode] * 100) / 100 : 0;
      detalles.forEach((d) => { db.sold[d.producto_id] = (db.sold[d.producto_id] || 0) + d.cantidad; });

      const order = {
        id: db.nextOrderId++, userId: user.id, estado: "confirmed", fecha: new Date().toISOString(),
        direccionEntrega, cuponCodigo: couponCode, subtotal, descuento, total: subtotal - descuento, detalles,
      };
      db.orders.push(order);
      db.attempts[key] = order.id;
      saveDb(db);
      return { pedido: publicOrder(order) };
    }

    if (method === "GET" && (m = path.match(/^\/api\/pedidos\/operaciones\/([^/]+)$/))) {
      const id = db.attempts[decodeURIComponent(m[1])];
      if (!id) fail(404, "Intento de compra no encontrado");
      return publicOrder(ownOrder(db, user, id));
    }

    if ((m = path.match(/^\/api\/pedidos\/(\d+)$/))) {
      const order = ownOrder(db, user, m[1]);
      if (method === "GET") return publicOrder(order);
      if (method === "PATCH") {
        if (body.estado !== "cancelled") fail(400, "Estado no permitido");
        if (order.estado !== "confirmed") fail(409, "Solo se pueden cancelar pedidos confirmados sin pagar");
        order.estado = "cancelled";
        order.detalles.forEach((d) => { db.sold[d.producto_id] = Math.max(0, (db.sold[d.producto_id] || 0) - d.cantidad); });
        saveDb(db);
        return { pedido: publicOrder(order) };
      }
    }

    if (method === "POST" && (m = path.match(/^\/api\/pedidos\/(\d+)\/pagar$/))) {
      const order = ownOrder(db, user, m[1]);
      if (order.estado !== "confirmed") fail(409, "El pedido no está pendiente de pago");
      if (!["tarjeta", "transferencia"].includes(body.metodo)) fail(400, "Método de pago inválido");
      const pago = { metodo: body.metodo, estado: body.resultadoSimulado === "aprobado" ? "aprobado" : "rechazado", fecha: new Date().toISOString() };
      if (pago.estado === "rechazado") {
        return { estadoPedido: "Confirmado", pago, comprobante: null, mensaje: "Pago rechazado (simulación). Podés intentar nuevamente." };
      }
      order.estado = "paid";
      order.comprobante = {
        numero: `0001-${String(order.id).padStart(8, "0")}`,
        pedidoId: order.id,
        tipoFactura: "Comprobante no fiscal (demo)",
        fecha: new Date().toLocaleString("es-AR"),
        cliente: `${user.name} ${user.apellido || ""}`.trim(),
        metodoPago: pago.metodo,
        estadoPago: "aprobado",
        productos: order.detalles.map((d) => ({ nombreProducto: d.nombre_producto, cantidad: d.cantidad, subtotal: d.precio_unitario * d.cantidad })),
        subtotal: order.subtotal,
        descuento: order.descuento,
        cupon: order.cuponCodigo,
        total: order.total,
      };
      saveDb(db);
      return { estadoPedido: "Pagado", pago, comprobante: clone(order.comprobante), mensaje: "Pago aprobado (simulación)" };
    }

    if (method === "GET" && (m = path.match(/^\/api\/pedidos\/(\d+)\/comprobante$/))) {
      const order = ownOrder(db, user, m[1]);
      if (!order.comprobante) fail(409, "El pedido todavía no tiene comprobante");
      return clone(order.comprobante);
    }

    fail(404, `Ruta no disponible en modo demo: ${method} ${path}`);
  }

  async function request(path, options = {}) {
    await new Promise((r) => setTimeout(r, LATENCY_MS));
    const method = (options.method || "GET").toUpperCase();
    const url = new URL(path, "https://demo.invalid");
    const body = options.body ? JSON.parse(options.body) : {};
    return route(method, url, body, options.headers || {});
  }

  function reset() {
    memoryDb = null;
    try { localStorage.removeItem(DB_KEY); } catch { /* nada que limpiar */ }
  }

  window.DemoApi = { request, reset, credentials: DEMO_USER, coupons: Object.keys(COUPONS) };
})();
