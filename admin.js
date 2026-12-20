
 // ============================================
 // TIENDA-GON - PANEL DE ADMINISTRACIÓN
 // ============================================

const SUPABASE_URL = "https://redozhixbotczclxtdug.supabase.co";
const SUPABASE_KEY = "sb_publishable_JpR7uKrZh3im3adgym89qQ_ME0yROwg";

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ELEMENTOS
const loginForm = document.getElementById("login-form");
const loginSection = document.getElementById("login-section");
const adminSection = document.getElementById("admin-section");
const loginMessage = document.getElementById("login-message");
const productMessage = document.getElementById("product-message");
const productsList = document.getElementById("products-list");

const saleForm = document.getElementById("sale-form");
const saleProduct = document.getElementById("sale-product");
const salePrice = document.getElementById("sale-price");
const saleMessage = document.getElementById("sale-message");

let products = [];
let inventory = [];

// ============================================
// FUNCIONES GENERALES
// ============================================

function mostrarMensaje(elemento, mensaje, error = false) {
    if (!elemento) return;
    elemento.textContent = mensaje;
    elemento.style.color = error ? "#d93025" : "#16803c";
}

function escapar(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[caracter]);
}

function formatoEuro(cantidad) {
    return Number(cantidad || 0).toLocaleString("es-ES", {
        style: "currency",
        currency: "EUR"
    });
}

function crearSlug(texto) {
    return texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

function obtenerFotosAdicionales() {
    const fotos = [];

    for (let i = 2; i <= 11; i++) {
        const campo = document.getElementById(`product-image-${i}`);
        const url = campo?.value.trim();

        if (url) fotos.push(url);
    }

    return fotos;
}

// ============================================
// INICIAR SESIÓN
// ============================================

loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    mostrarMensaje(loginMessage, "Comprobando acceso...");

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        mostrarMensaje(loginMessage, error.message, true);
        return;
    }

    const usuario = data.user;

    if (usuario?.app_metadata?.role !== "admin") {
        await db.auth.signOut();
        mostrarMensaje(loginMessage, "No tienes permisos de administrador.", true);
        return;
    }

    loginSection.hidden = true;
    adminSection.hidden = false;

    await cargarPanel();
});

// ============================================
// COMPROBAR SESIÓN EXISTENTE
// ============================================

async function comprobarSesion() {
    const { data: { session } } = await db.auth.getSession();

    if (!session) return;

    const { data: { user }, error } = await db.auth.getUser();

    if (error || user?.app_metadata?.role !== "admin") {
        await db.auth.signOut();
        return;
    }

    loginSection.hidden = true;
    adminSection.hidden = false;

    await cargarPanel();
}

document.getElementById("logout-button").addEventListener("click", async () => {
    await db.auth.signOut();
    location.reload();
});

// ============================================
// CARGAR PANEL
// ============================================

async function cargarPanel() {
    await cargarProductos();
    await cargarFinanzas();
}

document.getElementById("refresh-button").addEventListener("click", cargarPanel);

// ============================================
// CARGAR PRODUCTOS E INVENTARIO
// ============================================

async function cargarProductos() {
    productsList.textContent = "Cargando productos...";

    const [productosResultado, inventarioResultado] = await Promise.all([
        db.from("products").select("*").order("created_at", { ascending: false }),
        db.from("inventory_items").select("*")
    ]);

    if (productosResultado.error) {
        productsList.textContent = "Error: " + productosResultado.error.message;
        return;
    }

    if (inventarioResultado.error) {
        productsList.textContent = "Error: " + inventarioResultado.error.message;
        return;
    }

    products = productosResultado.data || [];
    inventory = inventarioResultado.data || [];

    actualizarContadores();
    mostrarProductos();
    actualizarDesplegableVentas();
}

// ============================================
// CONTADORES
// ============================================

function actualizarContadores() {
    const disponibles = inventory.filter(x => x.status === "available").length;
    const reservados = inventory.filter(x => x.status === "reserved").length;
    const vendidos = inventory.filter(x => x.status === "sold").length;

    document.getElementById("total-products").textContent = products.length;
    document.getElementById("available-products").textContent = disponibles;
    document.getElementById("reserved-products").textContent = reservados;
    document.getElementById("sold-products").textContent = vendidos;
}

// ============================================
// MOSTRAR PRODUCTOS
// ============================================

function mostrarProductos() {
    if (!products.length) {
        productsList.textContent = "Todavía no hay productos.";
        return;
    }

    productsList.innerHTML = products.map(producto => {
        const item = inventory.find(
            x => x.id === producto.inventory_item_id
        );

        const estado = item?.status || "available";
        const stock = Math.max(0, Number(producto.stock) || 0);

        const fotos = Array.isArray(producto.image_urls)
            ? producto.image_urls
            : [];

        const totalFotos = (producto.image_url ? 1 : 0) + fotos.length;

        return `
            <article class="product-item">
                <div class="product-info">
                    ${producto.image_url ? `
                        <img
                            src="${escapar(producto.image_url)}"
                            alt="${escapar(producto.name)}"
                            style="width:85px;height:85px;object-fit:cover;border-radius:10px"
                        >
                    ` : ""}

                    <div>
                        <h3>${escapar(producto.name)}</h3>
                        <p>${escapar(producto.category)}</p>
                        <strong>${formatoEuro(producto.price)}</strong>
                        <p>Estado: ${escapar(estado)}</p>
                        <p><strong>Cantidad disponible: ${stock}</strong></p>
                        <p>${totalFotos} foto(s)</p>
                    </div>
                </div>

                <div class="product-actions">
                    <select class="status-select" data-id="${producto.id}">
                        <option value="available" ${estado === "available" ? "selected" : ""}>Disponible</option>
                        <option value="reserved" ${estado === "reserved" ? "selected" : ""}>Reservado</option>
                        <option value="sold" ${estado === "sold" ? "selected" : ""}>Vendido</option>
                        <option value="hidden" ${estado === "hidden" ? "selected" : ""}>Oculto</option>
                    </select>

                    <button class="delete-product secondary" data-id="${producto.id}">
                        Eliminar
                    </button>
                </div>
            </article>
        `;
    }).join("");
}

// ============================================
// DESPLEGABLE DE VENTAS
// ============================================

function actualizarDesplegableVentas() {
    const seleccionAnterior = saleProduct.value;

    const disponibles = products.filter(producto => {
        const item = inventory.find(
            x => x.id === producto.inventory_item_id
        );

        return (
            producto.is_active === true &&
            Number(producto.stock) > 0 &&
            producto.inventory_item_id &&
            item?.status === "available"
        );
    });

    if (!disponibles.length) {
        saleProduct.innerHTML = `
            <option value="">No hay productos disponibles</option>
        `;
        return;
    }

    saleProduct.innerHTML = `
        <option value="">Selecciona un producto</option>
        ${disponibles.map(producto => `
            <option value="${escapar(producto.id)}">
                ${escapar(producto.name)} — ${formatoEuro(producto.price)}
                | Stock: ${Number(producto.stock) || 0}
                (${escapar(producto.category)})
            </option>
        `).join("")}
    `;

    if (disponibles.some(p => p.id === seleccionAnterior)) {
        saleProduct.value = seleccionAnterior;
    }
}

// ============================================
// REGISTRAR VENTA MANUAL
// Descuenta una unidad por cada venta registrada
// ============================================

saleForm.addEventListener("submit", async event => {
    event.preventDefault();

    const boton = document.getElementById("sale-submit-button");
    const productoId = saleProduct.value;
    const precioFinal = Number(salePrice.value);

    if (!productoId) {
        mostrarMensaje(saleMessage, "Selecciona un producto.", true);
        return;
    }

    if (!Number.isFinite(precioFinal) || precioFinal <= 0) {
        mostrarMensaje(saleMessage, "Introduce un precio de venta válido.", true);
        return;
    }

    const producto = products.find(p => p.id === productoId);

    if (!producto || !producto.inventory_item_id) {
        mostrarMensaje(saleMessage, "No se encuentra el inventario del producto.", true);
        return;
    }

    const articulo = inventory.find(
        x => x.id === producto.inventory_item_id
    );

    if (!articulo || articulo.status !== "available") {
        mostrarMensaje(saleMessage, "Este producto ya no está disponible.", true);
        await cargarProductos();
        return;
    }

    // Todos los anuncios que comparten el mismo artículo
    const anunciosVinculados = products.filter(
        p => p.inventory_item_id === producto.inventory_item_id
    );

    const stockActual = Number(producto.stock) || 0;

    if (stockActual <= 0) {
        mostrarMensaje(saleMessage, "No queda stock disponible.", true);
        await cargarProductos();
        return;
    }

    const nuevoStock = stockActual - 1;

    if (!confirm(
        `¿Confirmas la venta de "${producto.name}" por ${formatoEuro(precioFinal)}?\n\n` +
        `Stock actual: ${stockActual}\n` +
        `Stock después de la venta: ${nuevoStock}`
    )) {
        return;
    }

    boton.disabled = true;
    mostrarMensaje(saleMessage, "Registrando venta...");

    const fechaVenta = new Date().toISOString();
    const stocksAnteriores = anunciosVinculados.map(p => ({
        id: p.id,
        stock: Number(p.stock) || 0,
        is_active: p.is_active
    }));

    try {
        // Descontar una unidad en todos los anuncios vinculados
        for (const anuncio of anunciosVinculados) {
            const stockAnuncio = Math.max(
                0,
                (Number(anuncio.stock) || 0) - 1
            );

            const { error } = await db
                .from("products")
                .update({
                    stock: stockAnuncio,
                    is_active: stockAnuncio > 0
                })
                .eq("id", anuncio.id);

            if (error) throw error;
        }

        // Registrar el ingreso real
        const { error: errorVenta } = await db
            .from("sales")
            .insert({
                inventory_item_id: producto.inventory_item_id,
                product_name: producto.name,
                platform: "website",
                gross_amount: precioFinal,
                platform_fee: 0,
                shipping_cost: 0,
                sold_at: fechaVenta,
                notes: "Venta registrada manualmente desde administración."
            });

        if (errorVenta) throw errorVenta;

        // Si ya no queda ninguna unidad, marcar el artículo como vendido
        if (nuevoStock === 0) {
            const { error: errorInventario } = await db
                .from("inventory_items")
                .update({
                    status: "sold",
                    sold_at: fechaVenta,
                    updated_at: fechaVenta
                })
                .eq("id", producto.inventory_item_id);

            if (errorInventario) {
                mostrarMensaje(
                    saleMessage,
                    "Venta registrada, pero no se pudo actualizar el estado del inventario: " +
                    errorInventario.message,
                    true
                );
            }
        }

        if (nuevoStock > 0) {
            mostrarMensaje(
                saleMessage,
                `¡Venta registrada! Has cobrado ${formatoEuro(precioFinal)}. Quedan ${nuevoStock} unidades.`
            );
        } else {
            mostrarMensaje(
                saleMessage,
                `¡Venta registrada! Has cobrado ${formatoEuro(precioFinal)}. Producto agotado.`
            );
        }

        saleForm.reset();

        await cargarProductos();
        await cargarFinanzas();

    } catch (error) {
        console.error("Error registrando venta:", error);

        // Intentar restaurar el stock si la operación falla
        for (const anterior of stocksAnteriores) {
            await db
                .from("products")
                .update({
                    stock: anterior.stock,
                    is_active: anterior.is_active
                })
                .eq("id", anterior.id);
        }

        mostrarMensaje(
            saleMessage,
            error.message || "No se pudo registrar la venta. Comprueba el inventario.",
            true
        );

        await cargarProductos();

    } finally {
        boton.disabled = false;
    }
});

// ============================================
// CAMBIAR ESTADO
// ============================================

productsList.addEventListener("change", async event => {
    if (!event.target.classList.contains("status-select")) return;

    const productId = event.target.dataset.id;
    const nuevoEstado = event.target.value;

    const producto = products.find(x => x.id === productId);

    if (!producto?.inventory_item_id) {
        alert("Este producto no tiene un artículo de inventario asociado.");
        return;
    }

    const cambios = {
        status: nuevoEstado,
        updated_at: new Date().toISOString()
    };

    if (nuevoEstado === "sold") {
        cambios.sold_at = new Date().toISOString();
    } else {
        cambios.sold_at = null;
    }

    const { error } = await db
        .from("inventory_items")
        .update(cambios)
        .eq("id", producto.inventory_item_id);

    if (error) {
        alert("Error al cambiar el estado: " + error.message);
        return;
    }

    // Actualizar todos los anuncios vinculados
    const { error: errorProductos } = await db
        .from("products")
        .update({
            is_active: nuevoEstado === "available" &&
                Number(producto.stock) > 0
        })
        .eq("inventory_item_id", producto.inventory_item_id);

    if (errorProductos) {
        alert("Error actualizando los anuncios: " + errorProductos.message);
    }

    await cargarProductos();
});

// ============================================
// ELIMINAR PRODUCTO Y SUS GASTOS ASOCIADOS
// ============================================

productsList.addEventListener("click", async event => {
    const boton = event.target.closest(".delete-product");
    if (!boton) return;

    const id = boton.dataset.id;
    const producto = products.find(x => x.id === id);

    if (!producto) {
        alert("No se ha encontrado el producto.");
        return;
    }

    if (!confirm("¿Quieres eliminar este producto de TIENDA-GON?")) {
        return;
    }

    boton.disabled = true;

    try {
        const inventoryId = producto.inventory_item_id;

        const { error: errorProducto } = await db
            .from("products")
            .delete()
            .eq("id", id);

        if (errorProducto) throw errorProducto;

        if (inventoryId) {
            const { data: otrosAnuncios, error: errorAnuncios } = await db
                .from("products")
                .select("id")
                .eq("inventory_item_id", inventoryId);

            if (errorAnuncios) throw errorAnuncios;

            if (!otrosAnuncios || otrosAnuncios.length === 0) {
                const { error: errorGastos } = await db
                    .from("expenses")
                    .delete()
                    .eq("inventory_item_id", inventoryId);

                if (errorGastos) throw errorGastos;

                const { error: errorInventario } = await db
                    .from("inventory_items")
                    .update({
                        cost_price: 0,
                        status: "hidden",
                        updated_at: new Date().toISOString()
                    })
                    .eq("id", inventoryId);

                if (errorInventario) throw errorInventario;
            }
        }

        alert("Producto eliminado correctamente.");

        await cargarProductos();
        await cargarFinanzas();

    } catch (error) {
        alert("Aviso: " + error.message);
        await cargarProductos();
        await cargarFinanzas();
    }
});

// ============================================
// AÑADIR PRODUCTO CON HASTA 11 FOTOS Y STOCK
// ============================================

document.getElementById("product-form").addEventListener("submit", async event => {
    event.preventDefault();

    const boton = event.submitter;
    if (boton) boton.disabled = true;

    mostrarMensaje(productMessage, "Guardando producto...");

    let articuloCreado = null;

    try {
        const nombre = document.getElementById("product-name").value.trim();
        const descripcion = document.getElementById("product-description").value.trim();
        const precio = Number(document.getElementById("product-price").value);
        const cantidad = Number(document.getElementById("product-stock").value);
        const imagenPrincipal = document.getElementById("product-image").value.trim();
        const categoria = document.getElementById("product-category").value;
        const enlaceExterno = document.getElementById("product-external").value.trim();
        const coste = Number(document.getElementById("product-cost").value || 0);

        const fotosAdicionales = obtenerFotosAdicionales();

        if (!nombre || !Number.isFinite(precio) || precio < 0) {
            throw new Error("Comprueba el nombre y el precio.");
        }

        if (
            !Number.isInteger(cantidad) ||
            cantidad < 0
        ) {
            throw new Error("La cantidad debe ser un número entero igual o superior a cero.");
        }

        if (!Number.isFinite(coste) || coste < 0) {
            throw new Error("Introduce un coste válido.");
        }

        // Crear artículo de inventario
        const { data: articulo, error: errorInventario } = await db
            .from("inventory_items")
            .insert({
                status: cantidad > 0 ? "available" : "hidden",
                cost_price: coste
            })
            .select()
            .single();

        if (errorInventario) throw errorInventario;

        articuloCreado = articulo;

        // Guardar producto con la cantidad indicada
        const { error: errorProducto } = await db
            .from("products")
            .insert({
                slug: crearSlug(nombre) + "-" + Date.now(),
                name: nombre,
                description: descripcion,
                price: precio,
                image_url: imagenPrincipal || null,
                image_urls: fotosAdicionales,
                category: categoria,
                stock: cantidad,
                is_active: cantidad > 0,
                external_url: enlaceExterno || null,
                inventory_item_id: articulo.id
            });

        if (errorProducto) throw errorProducto;

        document.getElementById("product-form").reset();

        mostrarMensaje(
            productMessage,
            `¡Producto guardado! Cantidad disponible: ${cantidad} unidad(es).`
        );

        await cargarProductos();
        await cargarFinanzas();

    } catch (error) {
        console.error("Error guardando producto:", error);

        if (articuloCreado) {
            await db
                .from("inventory_items")
                .delete()
                .eq("id", articuloCreado.id);
        }

        mostrarMensaje(
            productMessage,
            error.message || "No se pudo guardar el producto.",
            true
        );

    } finally {
        if (boton) boton.disabled = false;
    }
});

// ============================================
// BUSCAR FOTO EN ENLACE EXTERNO
// ============================================

const externalLinkInput = document.getElementById("product-external");
const imageInput = document.getElementById("product-image");

async function buscarFotoProducto() {
    const enlace = externalLinkInput.value.trim();

    if (!enlace || imageInput.value.trim()) return;

    try {
        const respuesta = await fetch(
            "https://api.microlink.io/?url=" + encodeURIComponent(enlace)
        );

        const resultado = await respuesta.json();
        const foto = resultado?.data?.image?.url;

        if (foto && !imageInput.value.trim()) {
            imageInput.value = foto;
        }
    } catch (error) {
        console.log("No se pudo obtener automáticamente la imagen.");
    }
}

externalLinkInput.addEventListener("blur", buscarFotoProducto);

// ============================================
// VENTAS Y GASTOS
// ============================================

async function cargarFinanzas() {
    const [ventasResultado, gastosResultado, inventarioResultado] = await Promise.all([
        db.from("sales").select("gross_amount, platform_fee, shipping_cost"),
        db.from("expenses").select("amount"),
        db.from("inventory_items").select("cost_price")
    ]);

    if (ventasResultado.error || gastosResultado.error || inventarioResultado.error) {
        console.error(
            "Error cargando finanzas:",
            ventasResultado.error || gastosResultado.error || inventarioResultado.error
        );
        return;
    }

    const ventas = ventasResultado.data || [];
    const gastos = gastosResultado.data || [];
    const inventarioActualizado = inventarioResultado.data || [];

    const ingresos = ventas.reduce(
        (total, venta) => total + Number(venta.gross_amount || 0),
        0
    );

    const comisiones = ventas.reduce(
        (total, venta) => total + Number(venta.platform_fee || 0),
        0
    );

    const envios = ventas.reduce(
        (total, venta) => total + Number(venta.shipping_cost || 0),
        0
    );

    const otrosGastos = gastos.reduce(
        (total, gasto) => total + Number(gasto.amount || 0),
        0
    );

    const costeProductos = inventarioActualizado.reduce(
        (total, item) => total + Number(item.cost_price || 0),
        0
    );

    const totalGastos = comisiones + envios + otrosGastos + costeProductos;
    const beneficio = ingresos - totalGastos;

    document.getElementById("total-income").textContent = formatoEuro(ingresos);
    document.getElementById("total-expenses").textContent = formatoEuro(totalGastos);
    document.getElementById("total-profit").textContent = formatoEuro(beneficio);
}

// ============================================
// INICIAR
// ============================================

comprobarSesion();
