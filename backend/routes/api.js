const express = require('express');
const router = express.Router();
const db = require('../database');

// ==========================================
// Módulo A: Configuración de la Empresa
// ==========================================
router.get('/empresa', (req, res) => {
    db.get('SELECT * FROM empresa LIMIT 1', (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(row);
    });
});

router.put('/empresa', (req, res) => {
    const { nombre, nit, direccion, ciudad, contacto, alerta_stock_minimo, factor_holgura, cupo_base_inicial } = req.body;
    const query = `UPDATE empresa SET 
        nombre = ?, nit = ?, direccion = ?, ciudad = ?, contacto = ?, 
        alerta_stock_minimo = ?, factor_holgura = ?, cupo_base_inicial = ? 
        WHERE id = 1`;
    db.run(query, [nombre, nit, direccion, ciudad, contacto, alerta_stock_minimo, factor_holgura, cupo_base_inicial], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Empresa actualizada correctamente' });
    });
});

// ==========================================
// Módulo B: Gestión de Tanques
// ==========================================
router.get('/tanques', (req, res) => {
    db.all('SELECT * FROM tanque', (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// ==========================================
// Módulo C: Gestión de Clientes
// ==========================================
router.get('/clientes', (req, res) => {
    db.all('SELECT * FROM cliente', (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// ==========================================
// Módulo D: Transacciones (Ingresos)
// ==========================================
router.post('/ingresos', (req, res) => {
    const { tanque_id, cantidad_litros, nro_factura_remision } = req.body;
    db.run('BEGIN TRANSACTION');
    
    const insertQuery = `INSERT INTO ingreso (tanque_id, cantidad_litros, nro_factura_remision) VALUES (?, ?, ?)`;
    db.run(insertQuery, [tanque_id, cantidad_litros, nro_factura_remision], function(err) {
        if (err) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: err.message });
        }
        
        // Actualizar stock del tanque
        db.run('UPDATE tanque SET stock_actual = stock_actual + ? WHERE id = ?', [cantidad_litros, tanque_id], function(err2) {
            if (err2) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: err2.message });
            }
            db.run('COMMIT');
            res.json({ message: 'Ingreso registrado correctamente' });
        });
    });
});

// ==========================================
// Módulo D: Transacciones (Salidas/Ventas)
// ==========================================

// Obtener límite de compra para una placa
router.get('/ventas/limite/:placa', (req, res) => {
    const placa = req.params.placa.toUpperCase();
    
    // 1. Obtener configuración de empresa
    db.get('SELECT * FROM empresa LIMIT 1', (errEmp, empresa) => {
        if (errEmp) return res.status(500).json({ error: errEmp.message });
        
        // 2. Buscar cliente
        db.get('SELECT * FROM cliente WHERE UPPER(placa_vehiculo) = ?', [placa], (errCli, cliente) => {
            if (errCli) return res.status(500).json({ error: errCli.message });
            
            if (!cliente) {
                // Cliente nuevo, devolver cupo base inicial
                return res.json({
                    cliente_registrado: false,
                    placa: placa,
                    limite: empresa.cupo_base_inicial,
                    estado: 'Habilitado'
                });
            }
            
            if (cliente.estado !== 'Activo') {
                return res.json({
                    cliente_registrado: true,
                    cliente: cliente,
                    limite: 0,
                    estado: 'Suspendido'
                });
            }

            // 3. Calcular Promedio Semanal ($P_s$) de los últimos 28 días
            const limiteDias = 28;
            const numeroSemanas = 4;
            const queryVentas = `
                SELECT SUM(cantidad_litros) as total_comprado 
                FROM venta 
                WHERE cliente_id = ? 
                AND fecha_hora >= date('now', '-${limiteDias} days')
            `;
            
            db.get(queryVentas, [cliente.id], (errVentas, rowVentas) => {
                if (errVentas) return res.status(500).json({ error: errVentas.message });
                
                const totalComprado = rowVentas.total_comprado || 0;
                let limiteFinal = 0;
                
                if (totalComprado === 0) {
                    // Si no tiene compras en los últimos 28 días, usar cupo base inicial
                    limiteFinal = empresa.cupo_base_inicial;
                } else {
                    // P_s = (Total comprado / 4 semanas) * factor_holgura
                    const p_s = totalComprado / numeroSemanas;
                    limiteFinal = p_s * empresa.factor_holgura;
                }
                
                res.json({
                    cliente_registrado: true,
                    cliente: cliente,
                    limite: limiteFinal,
                    estado: 'Habilitado'
                });
            });
        });
    });
});

// Procesar Venta
router.post('/ventas', (req, res) => {
    const { placa_vehiculo, documento, nombre_completo, tipo_cliente, tanque_id, cantidad_litros } = req.body;
    const placa = placa_vehiculo.toUpperCase();
    
    // Primero, obtener límite para validar en backend
    db.get('SELECT * FROM empresa LIMIT 1', (errEmp, empresa) => {
        if (errEmp) return res.status(500).json({ error: errEmp.message });
        
        db.get('SELECT * FROM cliente WHERE UPPER(placa_vehiculo) = ?', [placa], (errCli, cliente) => {
            if (errCli) return res.status(500).json({ error: errCli.message });
            
            let clienteId = null;
            let limiteFinal = empresa.cupo_base_inicial;
            
            const procesarDescuento = (cId, limiteCalculado) => {
                if (cantidad_litros > limiteCalculado) {
                    return res.status(400).json({ 
                        error: `La cantidad excede el límite permitido de ${limiteCalculado.toFixed(2)} Litros.` 
                    });
                }
                
                // Verificar stock del tanque
                db.get('SELECT * FROM tanque WHERE id = ?', [tanque_id], (errTanq, tanque) => {
                    if (errTanq) return res.status(500).json({ error: errTanq.message });
                    if (!tanque) return res.status(404).json({ error: 'Tanque no encontrado' });
                    
                    if (tanque.stock_actual < cantidad_litros) {
                        return res.status(400).json({ error: 'Stock insuficiente en el tanque' });
                    }
                    
                    // Procesar la venta (transacción)
                    db.run('BEGIN TRANSACTION');
                    const insertVenta = `INSERT INTO venta (cliente_id, tanque_id, cantidad_litros, limite_permitido_momento_venta) VALUES (?, ?, ?, ?)`;
                    
                    db.run(insertVenta, [cId, tanque_id, cantidad_litros, limiteCalculado], function(errInsert) {
                        if (errInsert) {
                            db.run('ROLLBACK');
                            return res.status(500).json({ error: errInsert.message });
                        }
                        
                        const updateTanque = `UPDATE tanque SET stock_actual = stock_actual - ? WHERE id = ?`;
                        db.run(updateTanque, [cantidad_litros, tanque_id], function(errUpd) {
                            if (errUpd) {
                                db.run('ROLLBACK');
                                return res.status(500).json({ error: errUpd.message });
                            }
                            db.run('COMMIT');
                            res.json({ message: 'Venta procesada exitosamente' });
                        });
                    });
                });
            };

            if (!cliente) {
                // Registrar cliente automáticamente
                const insertCli = `INSERT INTO cliente (documento, nombre_completo, placa_vehiculo, tipo_cliente) VALUES (?, ?, ?, ?)`;
                db.run(insertCli, [documento || '', nombre_completo || 'Cliente Nuevo', placa, tipo_cliente || 'Particular'], function(errNewCli) {
                    if (errNewCli) return res.status(500).json({ error: errNewCli.message });
                    procesarDescuento(this.lastID, empresa.cupo_base_inicial);
                });
            } else {
                clienteId = cliente.id;
                if (cliente.estado !== 'Activo') {
                    return res.status(403).json({ error: 'El cliente está suspendido.' });
                }
                
                // Calcular límite
                const queryVentas = `SELECT SUM(cantidad_litros) as total_comprado FROM venta WHERE cliente_id = ? AND fecha_hora >= date('now', '-28 days')`;
                db.get(queryVentas, [clienteId], (errVentas, rowVentas) => {
                    if (errVentas) return res.status(500).json({ error: errVentas.message });
                    const totalComprado = rowVentas.total_comprado || 0;
                    if (totalComprado > 0) {
                        limiteFinal = (totalComprado / 4) * empresa.factor_holgura;
                    }
                    procesarDescuento(clienteId, limiteFinal);
                });
            }
        });
    });
});

module.exports = router;
