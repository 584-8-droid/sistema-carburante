const API_URL = '/api';

document.addEventListener('DOMContentLoaded', () => {
    initNavigation();
    cargarDatosGenerales();

    // Listeners Módulo Configuración
    document.getElementById('form-config').addEventListener('submit', guardarConfiguracion);

    // Listeners Módulo Ingresos
    document.getElementById('form-ingreso').addEventListener('submit', registrarIngreso);

    // Listeners Módulo Ventas
    document.getElementById('btn-consultar-limite').addEventListener('click', consultarLimiteVenta);
    document.getElementById('form-venta').addEventListener('submit', procesarVenta);
    
    // Al cambiar la placa, resetear el formulario de venta
    document.getElementById('venta-placa').addEventListener('input', () => {
        document.getElementById('venta-info-cliente').classList.add('hidden');
        document.getElementById('venta-nuevo-cliente').classList.add('hidden');
        document.getElementById('venta-cantidad').disabled = true;
        document.getElementById('btn-procesar-venta').disabled = true;
        document.getElementById('msg-venta').innerHTML = '';
    });
});

// ==========================================
// NAVEGACIÓN SPA
// ==========================================
function initNavigation() {
    const btns = document.querySelectorAll('.nav-btn');
    const modulos = document.querySelectorAll('.modulo');

    btns.forEach(btn => {
        btn.addEventListener('click', () => {
            btns.forEach(b => b.classList.remove('active'));
            modulos.forEach(m => m.classList.remove('active'));
            
            btn.classList.add('active');
            const targetId = btn.getAttribute('data-target');
            document.getElementById(targetId).classList.add('active');

            // Recargar datos si es necesario al cambiar de pestaña
            if(targetId === 'modulo-tanques') cargarTanques(true);
        });
    });
}

// ==========================================
// CARGA INICIAL DE DATOS
// ==========================================
async function cargarDatosGenerales() {
    try {
        // Cargar Empresa
        const resEmpresa = await fetch(`${API_URL}/empresa`);
        const empresa = await resEmpresa.json();
        
        document.getElementById('empresa-nombre').innerText = empresa.nombre;
        
        // Llenar form config
        document.getElementById('conf-nombre').value = empresa.nombre;
        document.getElementById('conf-nit').value = empresa.nit;
        document.getElementById('conf-direccion').value = empresa.direccion;
        document.getElementById('conf-alerta').value = empresa.alerta_stock_minimo;
        document.getElementById('conf-holgura').value = empresa.factor_holgura;
        document.getElementById('conf-cupo').value = empresa.cupo_base_inicial;

        // Cargar Tanques en selects y tablas
        await cargarTanques();
    } catch (error) {
        console.error('Error cargando datos generales', error);
    }
}

async function cargarTanques(renderTable = false) {
    const res = await fetch(`${API_URL}/tanques`);
    const tanques = await res.json();
    
    const selectVenta = document.getElementById('venta-tanque');
    const selectIngreso = document.getElementById('ingreso-tanque');
    
    selectVenta.innerHTML = '';
    selectIngreso.innerHTML = '';
    
    let tableHtml = '';

    tanques.forEach(t => {
        const option = `<option value="${t.id}">${t.id} - ${t.tipo_carburante} (Stock: ${t.stock_actual}L)</option>`;
        selectVenta.innerHTML += option;
        selectIngreso.innerHTML += option;

        if(renderTable) {
            const status = t.stock_actual <= t.stock_minimo_seguridad ? 
                `<span style="color: red; font-weight: bold;">¡Alerta Mínimo!</span>` : 
                `<span style="color: green;">Normal</span>`;
            
            tableHtml += `
                <tr>
                    <td>${t.id}</td>
                    <td>${t.tipo_carburante}</td>
                    <td>${t.capacidad_maxima}</td>
                    <td><strong>${t.stock_actual}</strong></td>
                    <td>${t.stock_minimo_seguridad}</td>
                    <td>${status}</td>
                </tr>
            `;
        }
    });

    if(renderTable) {
        document.getElementById('tabla-tanques-body').innerHTML = tableHtml;
    }
}

// ==========================================
// MÓDULO: CONFIGURACIÓN
// ==========================================
async function guardarConfiguracion(e) {
    e.preventDefault();
    const payload = {
        nombre: document.getElementById('conf-nombre').value,
        nit: document.getElementById('conf-nit').value,
        direccion: document.getElementById('conf-direccion').value,
        alerta_stock_minimo: parseFloat(document.getElementById('conf-alerta').value),
        factor_holgura: parseFloat(document.getElementById('conf-holgura').value),
        cupo_base_inicial: parseFloat(document.getElementById('conf-cupo').value)
    };

    try {
        const res = await fetch(`${API_URL}/empresa`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        mostrarMensaje('msg-config', data.message || data.error, res.ok);
        if(res.ok) {
            document.getElementById('empresa-nombre').innerText = payload.nombre;
        }
    } catch (error) {
        mostrarMensaje('msg-config', 'Error de conexión', false);
    }
}

// ==========================================
// MÓDULO: INGRESOS
// ==========================================
async function registrarIngreso(e) {
    e.preventDefault();
    const payload = {
        tanque_id: document.getElementById('ingreso-tanque').value,
        cantidad_litros: parseFloat(document.getElementById('ingreso-cantidad').value),
        nro_factura_remision: document.getElementById('ingreso-factura').value
    };

    try {
        const res = await fetch(`${API_URL}/ingresos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        mostrarMensaje('msg-ingreso', data.message || data.error, res.ok);
        if(res.ok) {
            e.target.reset();
            cargarTanques(); // Actualizar listados
        }
    } catch (error) {
        mostrarMensaje('msg-ingreso', 'Error de conexión', false);
    }
}

// ==========================================
// MÓDULO: VENTAS (SALIDAS)
// ==========================================
let limiteGlobalActual = 0;

async function consultarLimiteVenta() {
    const placa = document.getElementById('venta-placa').value.trim();
    if(!placa) {
        alert("Ingrese la placa del vehículo.");
        return;
    }

    try {
        const res = await fetch(`${API_URL}/ventas/limite/${placa}`);
        const data = await res.json();

        const infoBox = document.getElementById('venta-info-cliente');
        const formNuevo = document.getElementById('venta-nuevo-cliente');
        const inputCantidad = document.getElementById('venta-cantidad');
        const btnProcesar = document.getElementById('btn-procesar-venta');
        const msgDiv = document.getElementById('msg-venta');
        msgDiv.innerHTML = '';

        infoBox.classList.remove('hidden');
        document.getElementById('info-estado').innerText = data.estado;
        document.getElementById('info-limite').innerText = data.limite.toFixed(2);
        
        limiteGlobalActual = data.limite;

        if (data.estado === 'Suspendido') {
            inputCantidad.disabled = true;
            btnProcesar.disabled = true;
            formNuevo.classList.add('hidden');
            mostrarMensaje('msg-venta', 'Cliente suspendido. Venta bloqueada.', false);
            return;
        }

        if (!data.cliente_registrado) {
            formNuevo.classList.remove('hidden');
        } else {
            formNuevo.classList.add('hidden');
        }

        inputCantidad.disabled = false;
        
        // Lógica en tiempo real para bloquear botón si se pasa del límite
        inputCantidad.oninput = function() {
            const val = parseFloat(this.value || 0);
            if (val > limiteGlobalActual) {
                btnProcesar.disabled = true;
                mostrarMensaje('msg-venta', `Excede el límite permitido de ${limiteGlobalActual.toFixed(2)} Litros.`, false);
            } else if (val <= 0) {
                btnProcesar.disabled = true;
            } else {
                btnProcesar.disabled = false;
                msgDiv.innerHTML = '';
            }
        };

    } catch (error) {
        mostrarMensaje('msg-venta', 'Error consultando límite', false);
    }
}

async function procesarVenta(e) {
    e.preventDefault();
    
    const placa = document.getElementById('venta-placa').value.trim();
    const doc = document.getElementById('venta-doc').value.trim();
    const nombre = document.getElementById('venta-nombre').value.trim();
    const tipo = document.getElementById('venta-tipo').value;
    const tanqueId = document.getElementById('venta-tanque').value;
    const cantidad = parseFloat(document.getElementById('venta-cantidad').value);

    const payload = {
        placa_vehiculo: placa,
        documento: doc,
        nombre_completo: nombre,
        tipo_cliente: tipo,
        tanque_id: tanqueId,
        cantidad_litros: cantidad
    };

    try {
        const res = await fetch(`${API_URL}/ventas`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        mostrarMensaje('msg-venta', data.message || data.error, res.ok);
        
        if(res.ok) {
            // Reiniciar flujo
            document.getElementById('form-venta').reset();
            document.getElementById('venta-info-cliente').classList.add('hidden');
            document.getElementById('venta-nuevo-cliente').classList.add('hidden');
            document.getElementById('venta-cantidad').disabled = true;
            document.getElementById('btn-procesar-venta').disabled = true;
            cargarTanques();
        }
    } catch (error) {
        mostrarMensaje('msg-venta', 'Error procesando venta', false);
    }
}

// Utilidades
function mostrarMensaje(divId, msj, esExito) {
    const div = document.getElementById(divId);
    div.innerHTML = `<div class="alert ${esExito ? 'alert-success' : 'alert-error'}">${msj}</div>`;
}
