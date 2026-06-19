const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'database.sqlite');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error conectando a la base de datos:', err.message);
    } else {
        console.log('Conectado a la base de datos SQLite.');
        inicializarBaseDeDatos();
    }
});

function inicializarBaseDeDatos() {
    db.serialize(() => {
        // Habilitar claves foráneas
        db.run('PRAGMA foreign_keys = ON;');

        // 1. Tabla Empresa
        db.run(`CREATE TABLE IF NOT EXISTS empresa (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            nit TEXT NOT NULL,
            direccion TEXT,
            ciudad TEXT,
            contacto TEXT,
            alerta_stock_minimo REAL DEFAULT 1000,
            factor_holgura REAL DEFAULT 1.10,
            cupo_base_inicial REAL DEFAULT 50
        )`);

        // 2. Tabla Tanque
        db.run(`CREATE TABLE IF NOT EXISTS tanque (
            id TEXT PRIMARY KEY,
            tipo_carburante TEXT NOT NULL,
            capacidad_maxima REAL NOT NULL,
            stock_minimo_seguridad REAL NOT NULL,
            stock_actual REAL DEFAULT 0
        )`);

        // 3. Tabla Cliente
        db.run(`CREATE TABLE IF NOT EXISTS cliente (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            documento TEXT,
            nombre_completo TEXT,
            placa_vehiculo TEXT UNIQUE NOT NULL,
            tipo_cliente TEXT,
            estado TEXT DEFAULT 'Activo'
        )`);

        // 4. Tabla Ingreso (Abastecimiento)
        db.run(`CREATE TABLE IF NOT EXISTS ingreso (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tanque_id TEXT NOT NULL,
            cantidad_litros REAL NOT NULL,
            nro_factura_remision TEXT,
            fecha_hora DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(tanque_id) REFERENCES tanque(id)
        )`);

        // 5. Tabla Venta (Salidas)
        db.run(`CREATE TABLE IF NOT EXISTS venta (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cliente_id INTEGER NOT NULL,
            tanque_id TEXT NOT NULL,
            cantidad_litros REAL NOT NULL,
            fecha_hora DATETIME DEFAULT CURRENT_TIMESTAMP,
            limite_permitido_momento_venta REAL,
            FOREIGN KEY(cliente_id) REFERENCES cliente(id),
            FOREIGN KEY(tanque_id) REFERENCES tanque(id)
        )`);

        // Insertar datos por defecto
        db.get('SELECT COUNT(*) as count FROM empresa', (err, row) => {
            if (!err && row.count === 0) {
                // Aqui el usuario puede cambiar su nombre. Usamos un default asociado a iniciales.
                db.run(`INSERT INTO empresa (nombre, nit, direccion, ciudad, contacto) 
                        VALUES ('CHQUR Petrol', '123456789', 'Av. Principal S/N', 'Ciudad Autónoma', '777-1234')`);
                console.log('Datos de empresa por defecto insertados.');
            }
        });

        db.get('SELECT COUNT(*) as count FROM tanque', (err, row) => {
            if (!err && row.count === 0) {
                db.run(`INSERT INTO tanque (id, tipo_carburante, capacidad_maxima, stock_minimo_seguridad, stock_actual) 
                        VALUES ('T-01', 'Gasolina', 10000, 1000, 5000),
                               ('T-02', 'Diésel', 15000, 1500, 7500)`);
                console.log('Tanques por defecto insertados.');
            }
        });
    });
}

module.exports = db;
