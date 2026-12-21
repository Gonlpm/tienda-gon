
// =====================================
// TIENDA-GON - TIENDA CON SUPABASE
// CUENTA COMPARTIDA CON CESTA DE NAVIDAD GON
// =====================================

// ELEMENTOS HTML
const productList = document.getElementById("product-list");
const searchInput = document.getElementById("search");
const cartCount = document.getElementById("cart-count");
const cartButton = document.getElementById("cart-button");
const cartDrawer = document.getElementById("cart-drawer");
const cartItems = document.getElementById("cart-items");
const cartTotal = document.getElementById("cart-total");
const overlay = document.getElementById("overlay");
const closeCart = document.getElementById("close-cart");
const checkoutButton = document.getElementById("checkout-button");
const emptyMessage = document.getElementById("empty-message");
const productsStatus = document.getElementById("products-status");

// CONFIGURACIÓN
const STORAGE_KEY = "tienda-gon-cart";
const AUTH_STORAGE_KEY = "tienda-gon-customer";

const CESTA_URL = "https://dfbsbbzvxuqypeowtvld.supabase.co";
const CESTA_ANON_KEY = "sb_publishable_TMJmvhwo-K8fnBhAOGEryg_XWHetqoZ";

const ACCESS_FUNCTION = CESTA_URL + "/functions/v1/acceso-cliente";

let products = [];
let cart = loadCart();
let activeCategory = null;
let customerSession = loadCustomerSession();
let authModalMode = "choice";
let cartNotificationTimeout = null;

let cestaAuthClient = null;

if (window.supabase && window.supabase.createClient) {
    cestaAuthClient = window.supabase.createClient(
        CESTA_URL,
        CESTA_ANON_KEY,
        {
            auth: {
                autoRefreshToken: true,
                persistSession: true,
                detectSessionInUrl: false,
                storage: window.sessionStorage,
                storageKey: "tienda-gon-cesta-auth"
            }
        }
    );
}

// =====================================
// SESIÓN DE CLIENTE
// =====================================

function loadCustomerSession() {
    try {
        const saved = sessionStorage.getItem(AUTH_STORAGE_KEY);
        return saved ? JSON.parse(saved) : null;
    } catch (error) {
        console.warn("No se pudo recuperar la cuenta:", error);
        return null;
    }
}

function saveCustomerSession(session) {
    customerSession = session;

    try {
        if (session) {
            sessionStorage.setItem(
                AUTH_STORAGE_KEY,
                JSON.stringify(session)
            );
        } else {
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
        }
    } catch (error) {
        console.error("No se pudo guardar la sesión:", error);
    }

    updateAccountButton();
}

function isLoggedIn() {
    return Boolean(
        customerSession &&
        customerSession.access_token &&
        customerSession.customer
    );
}

function getCustomer() {
    return customerSession?.customer || null;
}

async function restoreCustomerSession() {
    if (!cestaAuthClient) {
        saveCustomerSession(null);
        return;
    }

    try {
        const { data, error } =
            await cestaAuthClient.auth.getSession();

        if (error) throw error;

        const session = data.session;

        if (!session || !customerSession?.customer) {
            saveCustomerSession(null);
            return;
        }

        saveCustomerSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            expires_at: session.expires_at,
            customer: customerSession.customer
        });

    } catch (error) {
        console.error("Error recuperando la sesión:", error);
        saveCustomerSession(null);
    }
}

if (cestaAuthClient) {
    cestaAuthClient.auth.onAuthStateChange((event, session) => {
        if (session && customerSession?.customer) {
            saveCustomerSession({
                access_token: session.access_token,
                refresh_token: session.refresh_token,
                expires_at: session.expires_at,
                customer: customerSession.customer
            });
        }

        if (event === "SIGNED_OUT") {
            saveCustomerSession(null);
        }
    });
}

// =====================================
// ACCESO COMPARTIDO CON CESTA
// =====================================

async function callCestaAccess(payload) {
    const response = await fetch(ACCESS_FUNCTION, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "apikey": CESTA_ANON_KEY
        },
        body: JSON.stringify(payload)
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || !result.success) {
        throw new Error(
            result.error || "No se pudo completar el acceso."
        );
    }

    return result;
}

async function applyCestaSession(result) {
    if (!cestaAuthClient) {
        throw new Error(
            "No se ha podido iniciar el sistema de cuentas. Comprueba la conexión de Supabase."
        );
    }

    if (!result.access_token || !result.refresh_token) {
        throw new Error(
            "El servidor no ha devuelto una sesión completa. Actualiza la página e inténtalo de nuevo."
        );
    }

    const { data, error } = await cestaAuthClient.auth.setSession({
        access_token: result.access_token,
        refresh_token: result.refresh_token
    });

    if (error) throw error;

    if (!data.session) {
        throw new Error("No se pudo establecer la sesión de cliente.");
    }

    saveCustomerSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
        customer: result.customer
    });

    return result.customer;
}

async function loginWithCesta(identifier, password) {
    const result = await callCestaAccess({
        action: "login",
        identifier,
        password
    });

    return await applyCestaSession(result);
}

async function registerWithCesta(data) {
    const result = await callCestaAccess({
        action: "register",
        email: data.email,
        password: data.password,
        nombre: data.nombre,
        apellidos: data.apellidos,
        telefono: data.telefono
    });

    return await applyCestaSession(result);
}

async function logoutCustomer() {
    if (cestaAuthClient) {
        await cestaAuthClient.auth.signOut();
    }

    saveCustomerSession(null);
    alert("Has cerrado sesión.");
}

// =====================================
// VENTANA DE ACCESO
// =====================================

function createAuthModal() {
    if (document.getElementById("gon-auth-modal")) return;

    const style = document.createElement("style");

    style.textContent = `
        #gon-auth-modal {
            position: fixed;
            inset: 0;
            z-index: 10050;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 18px;
            background: rgba(3, 12, 27, .75);
        }

        #gon-auth-modal.active {
            display: flex;
        }

        .gon-auth-box {
            box-sizing: border-box;
            width: 100%;
            max-width: 440px;
            max-height: 90vh;
            overflow-y: auto;
            padding: 30px;
            background: #fff;
            border-radius: 20px;
            color: #101b35;
            box-shadow: 0 25px 80px rgba(0,0,0,.25);
        }

        .gon-auth-top {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 15px;
            margin-bottom: 22px;
        }

        .gon-auth-top h2 {
            margin: 0;
            font-size: 24px;
        }

        .gon-auth-close {
            border: 0;
            background: #f0f2f6;
            border-radius: 50%;
            width: 36px;
            height: 36px;
            cursor: pointer;
            font-size: 18px;
        }

        .gon-auth-box label {
            display: block;
            margin: 15px 0 7px;
            font-weight: 600;
            font-size: 13px;
        }

        .gon-auth-box input {
            box-sizing: border-box;
            width: 100%;
            padding: 13px 14px;
            border: 1px solid #dce1e9;
            border-radius: 10px;
            font: inherit;
            outline: none;
        }

        .gon-auth-box input:focus {
            border-color: #426baf;
            box-shadow: 0 0 0 3px rgba(66,107,175,.12);
        }

        .gon-auth-submit {
            display: block;
            width: 100%;
            margin-top: 16px;
            padding: 14px;
            border: 0;
            border-radius: 10px;
            background: #071a33;
            color: white;
            font-weight: 700;
            cursor: pointer;
        }

        .gon-auth-submit:disabled {
            opacity: .6;
            cursor: wait;
        }

        .gon-auth-choice-description {
            margin-bottom: 22px;
            line-height: 1.6;
            color: #536078;
        }

        .gon-auth-choice-secondary {
            background: #174b35;
        }

        .gon-auth-back {
            display: block;
            margin: 18px auto 0;
            border: 0;
            background: none;
            color: #315d9d;
            font-weight: 700;
            cursor: pointer;
        }

        .gon-auth-message {
            margin-top: 14px;
            font-size: 13px;
            line-height: 1.5;
            color: #a12626;
        }

        .gon-account-button {
            margin-left: 12px;
            padding: 10px 14px;
            border: 1px solid #dce1e9;
            border-radius: 10px;
            background: white;
            color: #071a33;
            font-weight: 700;
            cursor: pointer;
        }

        .gon-cart-notification {
            position: fixed;
            bottom: 25px;
            left: 50%;
            transform: translateX(-50%) translateY(20px);
            z-index: 11000;
            padding: 15px 22px;
            background: #071a33;
            color: white;
            border-radius: 12px;
            box-shadow: 0 8px 30px rgba(0,0,0,.25);
            font-size: 14px;
            opacity: 0;
            pointer-events: none;
            transition: opacity .25s, transform .25s;
            text-align: center;
            max-width: calc(100% - 40px);
        }

        .gon-cart-notification.active {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
            pointer-events: auto;
        }

        .gon-cart-notification a {
            color: #f3cb73;
            font-weight: 800;
            text-decoration: underline;
            cursor: pointer;
        }

        @media(max-width:600px) {
            .gon-auth-box {
                padding: 22px;
            }

            .gon-account-button {
                margin-left: 5px;
                padding: 8px 10px;
                font-size: 11px;
            }

            .gon-cart-notification {
                bottom: 18px;
                font-size: 13px;
            }
        }
    `;

    document.head.appendChild(style);

    const modal = document.createElement("div");
    modal.id = "gon-auth-modal";

    modal.innerHTML = `
        <div class="gon-auth-box">

            <div class="gon-auth-top">
                <h2 id="gon-auth-title">Acceso de clientes</h2>

                <button class="gon-auth-close"
                    id="gon-auth-close"
                    type="button">✕</button>
            </div>

            <div id="gon-auth-choice">

                <p class="gon-auth-choice-description">
                    Una sola cuenta para Cesta de Navidad Gon y TIENDA-GON.
                    Regístrate una vez y utiliza tus datos en las dos webs.
                </p>

                <button class="gon-auth-submit"
                    id="gon-choice-login"
                    type="button">
                    INICIAR SESIÓN
                </button>

                <button class="gon-auth-submit gon-auth-choice-secondary"
                    id="gon-choice-register"
                    type="button">
                    CREAR CUENTA
                </button>

            </div>

            <div id="gon-auth-forms" hidden>

                <p id="gon-auth-description"></p>

                <form id="gon-auth-form" autocomplete="off">

                    <div id="gon-register-fields" hidden>

                        <label for="gon-auth-name">Nombre</label>
                        <input id="gon-auth-name"
                            name="given-name"
                            autocomplete="given-name"
                            required>

                        <label for="gon-auth-surname">Apellidos</label>
                        <input id="gon-auth-surname"
                            name="family-name"
                            autocomplete="family-name"
                            required>

                        <label for="gon-auth-phone">Teléfono</label>
                        <input id="gon-auth-phone"
                            name="tel"
                            type="tel"
                            autocomplete="tel">

                    </div>

                    <div id="gon-login-fields">

                        <label for="gon-auth-identifier">
                            Correo electrónico o código GON-XXXX
                        </label>

                        <input id="gon-auth-identifier"
                            name="username"
                            autocomplete="username">

                    </div>

                    <div id="gon-email-field" hidden>

                        <label for="gon-auth-email">
                            Correo electrónico
                        </label>

                        <input id="gon-auth-email"
                            name="email"
                            type="email"
                            autocomplete="email">

                    </div>

                    <label for="gon-auth-password">
                        Contraseña
                    </label>

                    <input
                        id="gon-auth-password"
                        name="new-password"
                        type="password"
                        minlength="8"
                        autocomplete="new-password"
                        value=""
                        placeholder="Escribe tu contraseña"
                        required
                    >

                    <button class="gon-auth-submit"
                        id="gon-auth-submit"
                        type="submit">
                        INICIAR SESIÓN
                    </button>

                    <p class="gon-auth-message"
                        id="gon-auth-message"
                        role="status"></p>

                </form>

                <button class="gon-auth-back"
                    id="gon-auth-back"
                    type="button">
                    VOLVER
                </button>

            </div>

        </div>
    `;

    document.body.appendChild(modal);

    document.getElementById("gon-auth-close")
        .addEventListener("click", closeAuthModal);

    modal.addEventListener("click", event => {
        if (event.target === modal) closeAuthModal();
    });

    document.getElementById("gon-choice-login")
        .addEventListener("click", () => setAuthMode("login"));

    document.getElementById("gon-choice-register")
        .addEventListener("click", () => setAuthMode("register"));

    document.getElementById("gon-auth-back")
        .addEventListener("click", () => setAuthMode("choice"));

    document.getElementById("gon-auth-form")
        .addEventListener("submit", handleAuthSubmit);
}

function setAuthMode(mode) {
    authModalMode = mode;

    const choice = document.getElementById("gon-auth-choice");
    const forms = document.getElementById("gon-auth-forms");
    const password = document.getElementById("gon-auth-password");

    const register = mode === "register";

    choice.hidden = mode !== "choice";
    forms.hidden = mode === "choice";

    password.value = "";

    if (mode === "choice") {
        document.getElementById("gon-auth-title").textContent =
            "Acceso de clientes";
        return;
    }

    document.getElementById("gon-auth-title").textContent =
        register ? "Crear cuenta" : "Iniciar sesión";

    document.getElementById("gon-auth-description").textContent =
        register
            ? "Crea tu cuenta compartida. Te servirá para Cesta de Navidad Gon y TIENDA-GON."
            : "Entra con tu correo o código GON y la misma contraseña que utilizas en Cesta de Navidad Gon.";

    document.getElementById("gon-register-fields").hidden = !register;
    document.getElementById("gon-login-fields").hidden = register;
    document.getElementById("gon-email-field").hidden = !register;

    document.getElementById("gon-auth-identifier").required = !register;
    document.getElementById("gon-auth-email").required = register;
    document.getElementById("gon-auth-name").required = register;
    document.getElementById("gon-auth-surname").required = register;

    password.name = register ? "new-password" : "current-password";
    password.autocomplete = register ? "new-password" : "current-password";
    password.placeholder = register
        ? "Crea una contraseña nueva"
        : "Tu contraseña de Cesta de Navidad Gon";

    document.getElementById("gon-auth-submit").textContent =
        register ? "CREAR CUENTA" : "INICIAR SESIÓN";

    document.getElementById("gon-auth-message").textContent = "";
    document.getElementById("gon-auth-message").style.color = "#a12626";
}

function openAuthModal(mode = "choice") {
    createAuthModal();
    setAuthMode(mode);

    document.getElementById("gon-auth-modal").classList.add("active");
}

function closeAuthModal() {
    document.getElementById("gon-auth-modal")
        ?.classList.remove("active");
}

// =====================================
// PROCESAR INICIO DE SESIÓN Y REGISTRO
// =====================================

async function handleAuthSubmit(event) {
    event.preventDefault();

    const submit = document.getElementById("gon-auth-submit");
    const message = document.getElementById("gon-auth-message");

    const password =
        document.getElementById("gon-auth-password").value;

    submit.disabled = true;
    message.style.color = "#777";
    message.textContent = "Conectando con Cesta de Navidad Gon...";

    try {
        let customer;

        if (authModalMode === "login") {
            const identifier =
                document.getElementById("gon-auth-identifier")
                    .value.trim();

            customer = await loginWithCesta(identifier, password);

        } else if (authModalMode === "register") {
            const data = {
                nombre: document.getElementById("gon-auth-name").value.trim(),
                apellidos: document.getElementById("gon-auth-surname").value.trim(),
                telefono: document.getElementById("gon-auth-phone").value.trim(),
                email: document.getElementById("gon-auth-email").value.trim(),
                password
            };

            if (!data.nombre || !data.apellidos || !data.email) {
                throw new Error("Completa todos los campos obligatorios.");
            }

            if (password.length < 8) {
                throw new Error("La contraseña debe tener al menos 8 caracteres.");
            }

            customer = await registerWithCesta(data);

        } else {
            throw new Error("Selecciona iniciar sesión o crear cuenta.");
        }

        message.style.color = "#176b3a";
        message.textContent = "Acceso correcto.";

        updateCart();

        setTimeout(() => {
            closeAuthModal();

            alert(
                "Sesión iniciada correctamente.\n\n" +
                "Tu cuenta compartida está activa.\n" +
                "Código de cliente: " + customer.codigo_cliente
            );
        }, 400);

    } catch (error) {
        console.error("Error de acceso:", error);

        message.style.color = "#a12626";
        message.textContent =
            error.message || "No se pudo completar el acceso.";

    } finally {
        submit.disabled = false;
    }
}

// =====================================
// BOTÓN DE CUENTA
// =====================================

function setupAccountButton() {
    if (document.getElementById("gon-account-button")) return;

    const button = document.createElement("button");

    button.id = "gon-account-button";
    button.className = "gon-account-button";
    button.type = "button";

    button.addEventListener("click", () => {
        if (isLoggedIn()) {
            const customer = getCustomer();

            const close = confirm(
                "CUENTA DE CLIENTE\n\n" +
                "Código: " + customer.codigo_cliente + "\n" +
                "Correo: " + customer.email + "\n\n" +
                "¿Quieres cerrar sesión?"
            );

            if (close) logoutCustomer();

        } else {
            openAuthModal("choice");
        }
    });

    const header =
        document.querySelector(".header") ||
        document.querySelector("header");

    if (header) {
        header.appendChild(button);
    } else {
        console.error("No se encontró la cabecera para colocar el acceso.");
    }

    updateAccountButton();
}

function updateAccountButton() {
    const button = document.getElementById("gon-account-button");
    if (!button) return;

    if (isLoggedIn()) {
        const customer = getCustomer();
        button.textContent = customer?.codigo_cliente || "Mi cuenta";
    } else {
        button.textContent = "Iniciar sesión / Crear cuenta";
    }
}

// =====================================
// CARRITO
// =====================================

function loadCart() {
    try {
        const savedCart = JSON.parse(localStorage.getItem(STORAGE_KEY));

        if (!Array.isArray(savedCart)) return [];

        return savedCart
            .filter(item =>
                item &&
                item.id !== undefined &&
                Number.isInteger(Number(item.quantity)) &&
                Number(item.quantity) > 0
            )
            .map(item => ({
                id: String(item.id),
                quantity: Number(item.quantity)
            }));

    } catch (error) {
        console.warn("No se pudo recuperar el carrito:", error);
        return [];
    }
}

function saveCart() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch (error) {
        console.warn("No se pudo guardar el carrito:", error);
    }
}

// =====================================
// PRECIOS
// =====================================

function formatPrice(price) {
    return new Intl.NumberFormat("es-ES", {
        style: "currency",
        currency: "EUR"
    }).format(price);
}

// =====================================
// CATEGORÍAS
// =====================================

function normalizeCategory(category) {
    return String(category || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
}

function categoryMatches(productCategory, selectedCategory) {
    const productValue = normalizeCategory(productCategory);
    const selectedValue = normalizeCategory(selectedCategory);

    const aliases = {
        "chuches gon": ["chuches gon", "chuches"],
        "sorteos gon": ["sorteos gon", "sorteos"],
        "vinted": ["vinted"],
        "wallapop": ["wallapop"]
    };

    return (aliases[selectedValue] || [selectedValue])
        .includes(productValue);
}

function setupCategoryButtons() {
    const categoryCards = document.querySelectorAll(".gon-category");

    categoryCards.forEach(card => {
        card.addEventListener("click", event => {
            event.preventDefault();

            const heading = card.querySelector("h3");
            if (!heading) return;

            const selectedCategory = heading.textContent.trim();

            const categoriasPermitidas = [
                "Chuches Gon",
                "Sorteos Gon",
                "Vinted",
                "Wallapop"
            ];

            if (!categoriasPermitidas.includes(selectedCategory)) return;

            activeCategory =
                activeCategory === selectedCategory
                    ? null
                    : selectedCategory;

            categoryCards.forEach(categoryCard => {
                const cardHeading = categoryCard.querySelector("h3");

                categoryCard.classList.toggle(
                    "active",
                    Boolean(
                        cardHeading &&
                        cardHeading.textContent.trim() === activeCategory
                    )
                );
            });

            renderCatalog();

            productList?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    });
}

// =====================================
// CARGAR PRODUCTOS
// =====================================

async function loadProducts() {
    if (!window.supabaseClient) {
        showStatus("No se ha podido iniciar la conexión con Supabase.");
        return;
    }

    showStatus("Cargando productos...");

    try {
        const { data, error } = await window.supabaseClient
            .from("products")
            .select("id, slug, name, description, price, image_url, image_urls, category, stock, external_url")
            .eq("is_active", true)
            .order("created_at", { ascending: false });

        if (error) throw error;

        products = (data || [])
            .map(product => {
                const extra = Array.isArray(product.image_urls)
                    ? product.image_urls.filter(url =>
                        typeof url === "string" && url.trim()
                    )
                    : [];

                const images = [
                    product.image_url,
                    ...extra
                ].filter(url =>
                    typeof url === "string" && url.trim()
                );

                return {
                    id: String(product.id),
                    slug: product.slug,
                    name: product.name || "Producto sin nombre",
                    category: product.category || "",
                    description: product.description || "",
                    price: Number(product.price),
                    image: product.image_url || "",
                    images,
                    externalUrl: product.external_url || "",
                    stock: Math.max(0, Number(product.stock) || 0)
                };
            })
            .filter(product =>
                Number.isFinite(product.price) &&
                product.price >= 0
            );

        cart = cart.filter(item =>
            products.some(product =>
                product.id === item.id && product.stock > 0
            )
        );

        cart.forEach(item => {
            const product = products.find(p => p.id === item.id);

            if (product && item.quantity > product.stock) {
                item.quantity = product.stock;
            }
        });

        cart = cart.filter(item => item.quantity > 0);

        saveCart();

        showStatus(
            products.length === 0
                ? "Todavía no hay productos publicados en la tienda."
                : ""
        );

        renderCatalog();
        updateCart();

    } catch (error) {
        console.error("Error cargando productos:", error);

        showStatus(
            "No se ha podido cargar el catálogo. Comprueba tu conexión."
        );

        productList.innerHTML = "";
        emptyMessage.hidden = true;
        updateCart();
    }
}

// =====================================
// MENSAJES
// =====================================

function showStatus(message) {
    if (productsStatus) {
        productsStatus.textContent = message;
        productsStatus.hidden = !message;
    }
}

// =====================================
// CATÁLOGO
// =====================================

function renderCatalog() {
    if (!activeCategory) {
        productList.innerHTML = "";
        emptyMessage.hidden = true;
        return;
    }

    const search = searchInput.value.trim().toLowerCase();

    let filteredProducts = products.filter(product =>
        categoryMatches(product.category, activeCategory)
    );

    if (search) {
        filteredProducts = filteredProducts.filter(product =>
            product.name.toLowerCase().includes(search) ||
            product.category.toLowerCase().includes(search) ||
            product.description.toLowerCase().includes(search)
        );
    }

    showProducts(filteredProducts);

    if (filteredProducts.length === 0) {
        emptyMessage.hidden = false;
        emptyMessage.textContent = search
            ? "No hemos encontrado productos con esa búsqueda."
            : `Todavía no hay productos en ${activeCategory}.`;
    }
}

// =====================================
// GALERÍA DE IMÁGENES
// =====================================

function crearGaleria(product) {
    const container = document.createElement("div");
    container.className = "product-image";

    const images = product.images.length
        ? product.images
        : ["https://placehold.co/600x400?text=TIENDA-GON"];

    let currentIndex = 0;

    const image = document.createElement("img");
    image.src = images[0];
    image.alt = product.name;
    image.loading = "lazy";

    image.addEventListener("error", () => {
        image.src = "https://placehold.co/600x400?text=TIENDA-GON";
    });

    container.appendChild(image);

    if (images.length > 1) {
        container.classList.add("has-gallery");

        const previous = document.createElement("button");
        previous.type = "button";
        previous.className = "gallery-arrow gallery-previous";
        previous.textContent = "‹";

        const next = document.createElement("button");
        next.type = "button";
        next.className = "gallery-arrow gallery-next";
        next.textContent = "›";

        const counter = document.createElement("span");
        counter.className = "gallery-counter";

        function changeImage(index) {
            currentIndex = (index + images.length) % images.length;
            image.src = images[currentIndex];
            counter.textContent =
                `${currentIndex + 1} / ${images.length}`;
        }

        previous.addEventListener("click", () => {
            changeImage(currentIndex - 1);
        });

        next.addEventListener("click", () => {
            changeImage(currentIndex + 1);
        });

        changeImage(0);
        container.append(previous, next, counter);
    }

    return container;
}

// =====================================
// MOSTRAR PRODUCTOS
// =====================================

function showProducts(items) {
    productList.innerHTML = "";
    emptyMessage.hidden = items.length !== 0;

    items.forEach(product => {
        const card = document.createElement("article");
        card.className = "product";

        const imageContainer = crearGaleria(product);

        const info = document.createElement("div");
        info.className = "product-info";

        const category = document.createElement("span");
        category.className = "product-category";
        category.textContent = product.category;

        const title = document.createElement("h3");
        title.textContent = product.name;

        const description = document.createElement("p");
        description.className = "product-description";
        description.textContent = product.description;

        const bottom = document.createElement("div");
        bottom.className = "product-bottom";

        const price = document.createElement("span");
        price.className = "product-price";
        price.textContent = formatPrice(product.price);

        const button = document.createElement("button");
        button.className = "add-button";
        button.type = "button";

        if (product.stock <= 0) {
            button.textContent = "Agotado";
            button.disabled = true;
        } else {
            button.textContent = "Añadir +";
            button.addEventListener("click", () => {
                addToCart(product.id);
            });
        }

        bottom.append(price, button);
        info.append(category, title, description, bottom);

        if (product.externalUrl) {
            const externalButton = document.createElement("a");
            externalButton.className = "external-buy-button";
            externalButton.textContent = "COMPRAR EN LA WEB OFICIAL";
            externalButton.href = product.externalUrl;
            externalButton.target = "_blank";
            externalButton.rel = "noopener noreferrer";
            info.appendChild(externalButton);
        }

        card.append(imageContainer, info);
        productList.appendChild(card);
    });
}

// =====================================
// NOTIFICACIÓN DE PRODUCTO AÑADIDO
// =====================================

function showCartNotification() {
    let notification = document.getElementById("gon-cart-notification");

    if (!notification) {
        notification = document.createElement("div");
        notification.id = "gon-cart-notification";
        notification.className = "gon-cart-notification";

        notification.innerHTML =
            'Producto añadido a la <a href="#" id="gon-notification-cart-link">cesta</a>';

        document.body.appendChild(notification);

        document.getElementById("gon-notification-cart-link")
            .addEventListener("click", event => {
                event.preventDefault();

                clearTimeout(cartNotificationTimeout);
                notification.classList.remove("active");

                openCart();
            });
    }

    notification.classList.add("active");

    clearTimeout(cartNotificationTimeout);

    cartNotificationTimeout = setTimeout(() => {
        notification.classList.remove("active");
    }, 3500);
}

// =====================================
// AÑADIR AL CARRITO
// =====================================

function addToCart(productId) {
    const product = products.find(item =>
        item.id === String(productId)
    );

    if (!product || product.stock <= 0) {
        alert("Este producto no está disponible.");
        return;
    }

    // IMPORTANTE:
    // Ahora cualquier visitante puede añadir productos.
    // No se necesita iniciar sesión para llenar la cesta.

    const existingItem = cart.find(item =>
        item.id === product.id
    );

    if (existingItem) {
        if (existingItem.quantity >= product.stock) {
            alert("No hay más unidades disponibles de este producto.");
            return;
        }

        existingItem.quantity += 1;

    } else {
        cart.push({
            id: product.id,
            quantity: 1
        });
    }

    saveCart();
    updateCart();
    showCartNotification();
}

// =====================================
// CAMBIAR CANTIDAD
// =====================================

function changeQuantity(productId, amount) {
    const item = cart.find(item =>
        item.id === String(productId)
    );

    const product = products.find(item =>
        item.id === String(productId)
    );

    if (!item || !product) return;

    const newQuantity = item.quantity + amount;

    if (newQuantity > product.stock) {
        alert("No hay más unidades disponibles.");
        return;
    }

    if (newQuantity <= 0) {
        cart = cart.filter(item =>
            item.id !== String(productId)
        );
    } else {
        item.quantity = newQuantity;
    }

    saveCart();
    updateCart();
}

// =====================================
// ELIMINAR DEL CARRITO
// =====================================

function removeFromCart(productId) {
    cart = cart.filter(item =>
        item.id !== String(productId)
    );

    saveCart();
    updateCart();
}

// =====================================
// ACTUALIZAR CARRITO
// =====================================

function updateCart() {
    cartItems.innerHTML = "";

    const availableCart = cart.filter(item =>
        products.some(product => product.id === item.id)
    );

    const totalUnits = availableCart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    const totalPrice = availableCart.reduce((sum, item) => {
        const product = products.find(product =>
            product.id === item.id
        );

        return sum + (
            product ? product.price * item.quantity : 0
        );
    }, 0);

    cartCount.textContent = totalUnits;
    cartTotal.textContent = formatPrice(totalPrice);

    if (availableCart.length === 0) {
        const message = document.createElement("p");
        message.className = "empty-cart";
        message.textContent = "Tu bolsa está vacía.";
        cartItems.appendChild(message);
    }

    availableCart.forEach(item => {
        const product = products.find(product =>
            product.id === item.id
        );

        if (!product) return;

        const cartItem = document.createElement("div");
        cartItem.className = "cart-item";

        const image = document.createElement("img");
        image.src = product.image ||
            "https://placehold.co/100x100?text=Producto";

        image.alt = product.name;

        image.addEventListener("error", () => {
            image.src = "https://placehold.co/100x100?text=Producto";
        }, { once: true });

        const details = document.createElement("div");
        details.className = "cart-item-details";

        const name = document.createElement("h3");
        name.textContent = product.name;

        const price = document.createElement("p");
        price.textContent = formatPrice(
            product.price * item.quantity
        );

        const quantityControls = document.createElement("div");
        quantityControls.className = "quantity-controls";

        const decrease = document.createElement("button");
        decrease.type = "button";
        decrease.className = "quantity-button";
        decrease.textContent = "−";

        decrease.addEventListener("click", () => {
            changeQuantity(product.id, -1);
        });

        const quantity = document.createElement("span");
        quantity.className = "quantity-number";
        quantity.textContent = item.quantity;

        const increase = document.createElement("button");
        increase.type = "button";
        increase.className = "quantity-button";
        increase.textContent = "+";
        increase.disabled = item.quantity >= product.stock;

        increase.addEventListener("click", () => {
            changeQuantity(product.id, 1);
        });

        quantityControls.append(decrease, quantity, increase);
        details.append(name, price, quantityControls);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-item";
        remove.textContent = "Eliminar";

        remove.addEventListener("click", () => {
            removeFromCart(product.id);
        });

        cartItem.append(image, details, remove);
        cartItems.appendChild(cartItem);
    });

    checkoutButton.disabled = availableCart.length === 0;
}

// =====================================
// ABRIR Y CERRAR CARRITO
// =====================================

function openCart() {
    cartDrawer.classList.add("active");
    overlay.classList.add("active");
    document.body.classList.add("cart-open");
}

function closeCartDrawer() {
    cartDrawer.classList.remove("active");
    overlay.classList.remove("active");
    document.body.classList.remove("cart-open");
}

cartButton.addEventListener("click", openCart);
closeCart.addEventListener("click", closeCartDrawer);
overlay.addEventListener("click", closeCartDrawer);

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeCartDrawer();
        closeAuthModal();
    }
});

// =====================================
// BUSCADOR
// =====================================

searchInput.addEventListener("input", renderCatalog);

// =====================================
// CHECKOUT Y CREACIÓN DE PEDIDOS
// =====================================

const CREATE_ORDER_FUNCTION = CESTA_URL + "/functions/v1/crear-pedido-tienda";

function createCheckoutModal() {
    if (document.getElementById("gon-checkout-modal")) return;

    const style = document.createElement("style");
    style.textContent = `
        #gon-checkout-modal {
            position: fixed;
            inset: 0;
            z-index: 10060;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 16px;
            background: rgba(3, 12, 27, .78);
        }
        #gon-checkout-modal.active { display: flex; }
        .gon-checkout-box {
            box-sizing: border-box;
            width: 100%;
            max-width: 560px;
            max-height: 92vh;
            overflow-y: auto;
            padding: 26px;
            background: #fff;
            color: #101b35;
            border-radius: 18px;
            box-shadow: 0 25px 80px rgba(0,0,0,.28);
        }
        .gon-checkout-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 18px;
        }
        .gon-checkout-head h2 { margin: 0; font-size: 23px; }
        .gon-checkout-close {
            border: 0; border-radius: 50%; width: 36px; height: 36px;
            background: #eef1f5; color: #101b35; font-size: 18px; cursor: pointer;
        }
        .gon-checkout-box label {
            display: block; margin: 13px 0 7px; font-size: 13px; font-weight: 700;
        }
        .gon-checkout-box input, .gon-checkout-box textarea {
            box-sizing: border-box; width: 100%; padding: 12px;
            border: 1px solid #dce1e9; border-radius: 9px;
            font: inherit; color: #101b35;
        }
        .gon-checkout-box textarea { min-height: 78px; resize: vertical; }
        .gon-checkout-choice {
            display: flex; gap: 10px; align-items: flex-start;
            padding: 12px; margin: 8px 0; border: 1px solid #dce1e9;
            border-radius: 10px; cursor: pointer;
        }
        .gon-checkout-choice input { width: auto; margin-top: 3px; }
        .gon-checkout-choice span { display: block; }
        .gon-checkout-choice small { display: block; margin-top: 3px; color: #687386; font-weight: 400; }
        .gon-checkout-summary {
            margin-top: 18px; padding: 15px; border-radius: 12px;
            background: #f3f5f8;
        }
        .gon-checkout-summary p {
            display: flex; justify-content: space-between; gap: 12px; margin: 7px 0;
        }
        .gon-checkout-summary .grand-total {
            padding-top: 10px; margin-top: 10px; border-top: 1px solid #d8dee8;
            font-size: 18px; font-weight: 800;
        }
        .gon-checkout-submit {
            width: 100%; margin-top: 18px; padding: 14px;
            border: 0; border-radius: 10px; background: #071a33;
            color: #fff; font-weight: 800; cursor: pointer;
        }
        .gon-checkout-submit:disabled { opacity: .6; cursor: wait; }
        .gon-checkout-message { min-height: 18px; color: #a12626; font-size: 13px; line-height: 1.5; }
        @media(max-width:600px) { .gon-checkout-box { padding: 20px; } }
    `;
    document.head.appendChild(style);

    const modal = document.createElement("div");
    modal.id = "gon-checkout-modal";
    modal.innerHTML = `
        <div class="gon-checkout-box">
            <div class="gon-checkout-head">
                <h2>Finalizar compra</h2>
                <button class="gon-checkout-close" id="gon-checkout-close" type="button" aria-label="Cerrar">✕</button>
            </div>
            <form id="gon-checkout-form">
                <strong>¿Cómo quieres recibir tu pedido?</strong>
                <label class="gon-checkout-choice">
                    <input type="radio" name="delivery_method" value="pickup" checked>
                    <span>Recogida en persona<small>Gratis.</small></span>
                </label>
                <label class="gon-checkout-choice">
                    <input type="radio" name="delivery_method" value="home_delivery">
                    <span>Envío a domicilio<small>4,99 €. Gratis en pedidos de 40 € o más.</small></span>
                </label>
                <div id="gon-shipping-fields" hidden>
                    <label for="gon-shipping-address">Dirección completa de entrega</label>
                    <textarea id="gon-shipping-address" placeholder="Calle, número, piso, código postal y localidad"></textarea>
                </div>

                <div style="margin-top:20px"><strong>¿Cómo quieres pagar?</strong></div>
                <label class="gon-checkout-choice">
                    <input type="radio" name="payment_method" value="bizum" checked>
                    <span>Bizum<small>El pago quedará pendiente de confirmación.</small></span>
                </label>
                <label class="gon-checkout-choice">
                    <input type="radio" name="payment_method" value="cash">
                    <span>Efectivo<small>Solo disponible para recogida y pago en mano.</small></span>
                </label>

                <div id="gon-bizum-details" hidden style="margin-top:12px;padding:15px;border:1px solid #dce1e9;border-radius:12px;background:#f7f9fc">
                    <strong>Datos para pagar por Bizum</strong>
                    <p style="margin:10px 0 5px;color:#536078;font-size:13px">Envía el Bizum a este número:</p>
                    <p style="margin:0;font-size:22px;font-weight:800;letter-spacing:.5px">686 348 988</p>
                    <p style="margin:12px 0 4px;color:#536078;font-size:13px">Importe exacto que debes enviar:</p>
                    <p id="gon-bizum-amount" style="margin:0;font-size:24px;font-weight:800;color:#174b35">0,00 €</p>
                    <small style="display:block;margin-top:10px;color:#687386;line-height:1.5">Realiza el Bizum después de confirmar el pedido. El pedido quedará pendiente hasta que comprobemos el ingreso.</small>
                </div>

                <label for="gon-customer-note">Nota del pedido (opcional)</label>
                <textarea id="gon-customer-note" placeholder="Indicaciones para preparar o entregar el pedido"></textarea>

                <div class="gon-checkout-summary">
                    <p><span>Productos</span><strong id="gon-checkout-subtotal">0,00 €</strong></p>
                    <p><span>Envío</span><strong id="gon-checkout-shipping">Gratis</strong></p>
                    <p class="grand-total"><span>Total</span><strong id="gon-checkout-total">0,00 €</strong></p>
                </div>
                <p class="gon-checkout-message" id="gon-checkout-message" role="status"></p>
                <button class="gon-checkout-submit" id="gon-checkout-submit" type="submit">CONFIRMAR PEDIDO</button>
            </form>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("gon-checkout-close").addEventListener("click", closeCheckoutModal);
    modal.addEventListener("click", event => {
        if (event.target === modal) closeCheckoutModal();
    });

    modal.querySelectorAll('input[name="delivery_method"], input[name="payment_method"]').forEach(input => {
        input.addEventListener("change", updateCheckoutSummary);
    });
    document.getElementById("gon-checkout-form").addEventListener("submit", submitCheckout);
}

function getCartSubtotal() {
    return cart.reduce((sum, item) => {
        const product = products.find(p => p.id === item.id);
        return sum + (product ? Math.round(product.price * 100) * item.quantity : 0);
    }, 0);
}

function updateCheckoutSummary() {
    const subtotalCents = getCartSubtotal();
    const delivery = document.querySelector('input[name="delivery_method"]:checked')?.value || "pickup";
    const shippingCents = delivery === "home_delivery" && subtotalCents < 4000 ? 499 : 0;
    const totalCents = subtotalCents + shippingCents;
    let paymentMethod = document.querySelector('input[name="payment_method"]:checked')?.value || "bizum";
    const cashOption = document.querySelector('input[name="payment_method"][value="cash"]');
    const cashLabel = cashOption?.closest(".gon-checkout-choice");

    if (cashLabel) cashLabel.hidden = delivery !== "pickup";
    if (delivery !== "pickup" && paymentMethod === "cash") {
        const bizumOption = document.querySelector('input[name="payment_method"][value="bizum"]');
        if (bizumOption) bizumOption.checked = true;
        paymentMethod = "bizum";
    }

    document.getElementById("gon-bizum-details").hidden = paymentMethod !== "bizum";
    document.getElementById("gon-bizum-amount").textContent = formatPrice(totalCents / 100);
    document.getElementById("gon-shipping-fields").hidden = delivery !== "home_delivery";
    document.getElementById("gon-shipping-address").required = delivery === "home_delivery";
    document.getElementById("gon-checkout-subtotal").textContent = formatPrice(subtotalCents / 100);
    document.getElementById("gon-checkout-shipping").textContent =
        shippingCents === 0 ? "Gratis" : formatPrice(shippingCents / 100);
    document.getElementById("gon-checkout-total").textContent =
        formatPrice((subtotalCents + shippingCents) / 100);
}

function openCheckoutModal() {
    createCheckoutModal();
    document.getElementById("gon-checkout-message").textContent = "";
    document.getElementById("gon-checkout-form").reset();
    updateCheckoutSummary();
    document.getElementById("gon-checkout-modal").classList.add("active");
}

function closeCheckoutModal() {
    document.getElementById("gon-checkout-modal")?.classList.remove("active");
}

async function submitCheckout(event) {
    event.preventDefault();

    if (!isLoggedIn()) {
        closeCheckoutModal();
        openAuthModal("choice");
        return;
    }

    const form = document.getElementById("gon-checkout-form");
    const submit = document.getElementById("gon-checkout-submit");
    const message = document.getElementById("gon-checkout-message");
    const deliveryMethod = form.querySelector('input[name="delivery_method"]:checked')?.value;
    const paymentMethod = form.querySelector('input[name="payment_method"]:checked')?.value;
    const address = document.getElementById("gon-shipping-address").value.trim();

    if (deliveryMethod === "home_delivery" && address.length < 8) {
        message.textContent = "Escribe la dirección completa para el envío.";
        return;
    }

    submit.disabled = true;
    submit.textContent = "REGISTRANDO PEDIDO...";
    message.style.color = "#536078";
    message.textContent = "Comprobando productos y registrando tu pedido...";

    try {
        const response = await fetch(CREATE_ORDER_FUNCTION, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "apikey": CESTA_ANON_KEY,
                "Authorization": "Bearer " + customerSession.access_token
            },
            body: JSON.stringify({
                items: cart.map(item => ({ id: item.id, quantity: item.quantity })),
                delivery_method: deliveryMethod,
                shipping_address: deliveryMethod === "home_delivery"
                    ? { address: address }
                    : null,
                payment_method: paymentMethod,
                customer_note: document.getElementById("gon-customer-note").value.trim()
            })
        });

        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success || !result.order) {
            throw new Error(result.error || "No se ha podido registrar el pedido.");
        }

        const order = result.order;
        cart = [];
        saveCart();
        updateCart();
        closeCheckoutModal();
        closeCartDrawer();

        alert(
            "¡Pedido registrado!\n\n" +
            "Número de pedido: " + (order.order_number || order.id) + "\n" +
            "Productos: " + formatPrice(Number(order.subtotal) || 0) + "\n" +
            "Envío: " + (Number(order.shipping_cost) === 0 ? "Gratis" : formatPrice(Number(order.shipping_cost))) + "\n" +
            "TOTAL: " + formatPrice(Number(order.total) || 0) + "\n\n" +
            "Método de pago: " + (paymentMethod === "bizum" ? "Bizum" : "Transferencia bancaria") + "\n" +
            "Estado: pendiente de confirmación.\n\n" +
            "Te indicaremos los datos para completar el pago."
        );
    } catch (error) {
        console.error("Error registrando pedido:", error);
        message.style.color = "#a12626";
        message.textContent = error.message || "Ha ocurrido un error. Inténtalo de nuevo.";
    } finally {
        submit.disabled = false;
        submit.textContent = "CONFIRMAR PEDIDO";
    }
}

checkoutButton.addEventListener("click", () => {
    if (cart.length === 0) {
        alert("Tu bolsa está vacía.");
        return;
    }

    if (!isLoggedIn()) {
        closeCartDrawer();
        openAuthModal("choice");
        alert("Para continuar con el pedido, inicia sesión o crea una cuenta.");
        return;
    }

    openCheckoutModal();
});

// =====================================
// INICIAR TIENDA
// =====================================

createAuthModal();
setupAccountButton();
setupCategoryButtons();
updateCart();
loadProducts();
restoreCustomerSession();
