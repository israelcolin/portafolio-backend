  const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());

console.log("🔥 Archivo cargando...");

// 🔐 CONFIGURA ESTO
const supabase = createClient(
  'https://lebcblfmigvgrojydluz.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxlYmNibGZtaWd2Z3JvanlkbHV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ1NjM1NjUsImV4cCI6MjA5MDEzOTU2NX0.h1x3vdQ-RBIz-OqJMtJ7-NpXEInrlqPXZn2wREFkanc'
);

// =====================
// EMISORAS CRUD
// =====================
app.get('/emisoras', async (req, res) => {
  const { data } = await supabase.from('emisoras').select('*');
  res.json(data);
});

app.post('/emisoras', async (req, res) => {
  const { nombre } = req.body;
  const { data } = await supabase.from('emisoras').insert([{ nombre }]);
  res.json(data);
});

// =====================
// CUENTAS CRUD
// =====================
app.get('/cuentas', async (req, res) => {
  const { data } = await supabase.from('cuentas').select('*');
  res.json(data);
});

app.post('/cuentas', async (req, res) => {
  const { nombre } = req.body;
  const { data } = await supabase.from('cuentas').insert([{ nombre }]);
  res.json(data);
});

// =====================
// COMPRAS
// =====================
app.post('/compras', async (req, res) => {
  const { emisora_id, cuenta_id, precio, titulos, fecha, titulos_disponibles } = req.body;
  const total = precio * titulos;

  // guardar compra
  await supabase.from('compras').insert([{
    emisora_id, cuenta_id, precio_compra: precio, titulos, fecha, total, titulos_disponibles
  }]);

  // actualizar posiciones
  const { data: pos } = await supabase
    .from('posiciones')
    .select('*')
    .eq('emisora_id', emisora_id)
    .eq('cuenta_id', cuenta_id)
    .single();

  if (pos) {
    await supabase.from('posiciones')
      .update({ titulos: pos.titulos + titulos })
      .eq('emisora_id', emisora_id)
      .eq('cuenta_id', cuenta_id);
  } else {
    await supabase.from('posiciones')
      .insert([{ emisora_id, cuenta_id, titulos }]);
  }

  res.json({ ok: true });
});

// =====================
// DIVIDENDOS
// =====================
app.post('/dividendos', async (req, res) => {
  const { emisora_id, monto_total, dividendo_por_titulo, fecha } = req.body;

  const { data: div } = await supabase.from('dividendos')
    .insert([{ emisora_id, monto_total, dividendo_por_titulo, fecha }])
    .select()
    .single();

  const { data: posiciones } = await supabase
    .from('posiciones')
    .select('*')
    .eq('emisora_id', emisora_id);

  for (let p of posiciones) {
    const monto = p.titulos * dividendo_por_titulo;

    await supabase.from('dividendos_detalle').insert([{
      dividendo_id: div.id,
      cuenta_id: p.cuenta_id,
      titulos: p.titulos,
      monto
    }]);
  }

  res.json({ ok: true });
});

// =====================
// DISPONIBLES POR CUENTA
// =====================
app.get('/disponibles/:cuenta_id', async (req, res) => {
  const { cuenta_id } = req.params;

  const { data, error } = await supabase
    .from('compras')
    .select(`
      id,
      emisora_id,
      precio_compra,
      fecha,
      titulos_disponibles,
      emisoras(nombre)
    `)
    .eq('cuenta_id', cuenta_id)
    .gt('titulos_disponibles', 0)
    .order('fecha', { ascending: true });

  if (error) return res.status(500).json(error);

  res.json(data);
});

// =====================
// VENTAS
// =====================
app.post('/ventas', async (req, res) => {
  const { compra_id, titulos, precio_venta } = req.body;

  if (!compra_id || !titulos || !precio_venta) {
    return res.status(400).json({ error: "Datos incompletos" });
  }

  const { data: compra } = await supabase
    .from('compras')
    .select('*')
    .eq('id', compra_id)
    .single();

  const rendimiento = (precio_venta - compra.precio_compra) * titulos;

  const total = precio_venta * titulos;

const { data: ventaInsert, error: errorVenta } = await supabase
  .from('ventas')
  .insert([{
    emisora_id: compra.emisora_id,
    cuenta_id: compra.cuenta_id,
    fecha: new Date(),
    precio_venta: Number(precio_venta),
    titulos: Number(titulos),
    total
  }])
  .select();

if (errorVenta) {
  console.error("Error insertando venta:", errorVenta);
  return res.status(500).json(errorVenta);
}

console.log("Venta insertada:", ventaInsert);

  await supabase.from('compras')
    .update({
      titulos_disponibles: compra.titulos_disponibles - titulos
    })
    .eq('id', compra_id);


    // 🔽 obtener posición actual
const { data: pos } = await supabase
  .from('posiciones')
  .select('*')
  .eq('cuenta_id', compra.cuenta_id)
  .eq('emisora_id', compra.emisora_id)
  .single();

const nuevosTitulos = pos.titulos - titulos;

// 🔥 AQUÍ VA TU IF
if (!pos) {
  return res.status(400).json({ error: "Posición no encontrada" });
}
if (nuevosTitulos <= 0) {
  // eliminar registro si ya no hay títulos
  await supabase
    .from('posiciones')
    .delete()
    .eq('id', pos.id);
} else {
  // actualizar normalmente
  await supabase
    .from('posiciones')
    .update({ titulos: nuevosTitulos })
    .eq('id', pos.id);
}

  res.json({ ok: true });
});

// =====================
// DASHBOARD
// =====================

app.get('/dashboard-financiero', async (req, res) => {

  // compras activas
  const { data: compras } = await supabase
    .from('compras')
    .select(`
      precio_compra,
      titulos,
      titulos_disponibles,
      cuenta_id,
      emisora_id,
      cuentas(nombre),
      emisoras(nombre)
    `);

  // ventas
  const { data: ventas, error: errorVentas } = await supabase
  .from('ventas')
  .select(`
    cuenta_id,
    emisora_id,
    precio_venta,
    titulos,
    total
  `);

if (errorVentas) {
  console.error("Error ventas:", errorVentas);
  return res.status(500).json(errorVentas);
}

  let totalInvertido = 0;
  let totalActual = 0;

  let porCuenta = {};
  let porEmisora = {};
  let gananciasCuenta = {};

  // 📊 compras
  compras.forEach(c => {
    const invertido = c.precio_compra * c.titulos;
    const actual = c.precio_compra * c.titulos_disponibles;

    totalInvertido += invertido;
    totalActual += actual;

    const cuenta = c.cuentas?.nombre || 'Sin cuenta';
    const emisora = c.emisoras?.nombre || 'Sin emisora';

    porCuenta[cuenta] = (porCuenta[cuenta] || 0) + actual;
    porEmisora[emisora] = (porEmisora[emisora] || 0) + actual;
  });

const comprasSafe = compras || [];
const ventasSafe = ventas || [];
  
  // 💰 ventas
 ventasSafe.forEach(v => {
  const cuenta = v.cuenta_id;

  // aproximación: total venta (puedes mejorar luego)
  gananciasCuenta[cuenta] = (gananciasCuenta[cuenta] || 0) + v.total;
});

  res.json({
    totalInvertido,
    totalActual,
    totalGanancia: totalActual - totalInvertido,
    porCuenta,
    porEmisora,
    gananciasCuenta,
    compras
  });
});

const PORT = process.env.PORT || 3000;
console.log("🔥 Antes de levantar server...");

app.listen(PORT, () => {
  console.log('Servidor corriendo en puerto', PORT);
});