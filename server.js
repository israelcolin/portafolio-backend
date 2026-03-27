  const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());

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
  const { emisora_id, cuenta_id, precio, titulos, fecha } = req.body;
  const total = precio * titulos;

  // guardar compra
  await supabase.from('compras').insert([{
    emisora_id, cuenta_id, precio_compra: precio, titulos, fecha, total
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
// VENTAS
// =====================
app.post('/ventas', async (req, res) => {
  const { emisora_id, cuenta_id, precio, titulos, fecha } = req.body;

  const { data: pos } = await supabase
    .from('posiciones')
    .select('*')
    .eq('emisora_id', emisora_id)
    .eq('cuenta_id', cuenta_id)
    .single();

  if (!pos || pos.titulos < titulos) {
    return res.status(400).json({ error: 'No hay títulos suficientes' });
  }

  const total = precio * titulos;

  await supabase.from('ventas').insert([{
    emisora_id, cuenta_id, precio_venta: precio, titulos, fecha, total
  }]);

  await supabase.from('posiciones')
    .update({ titulos: pos.titulos - titulos })
    .eq('emisora_id', emisora_id)
    .eq('cuenta_id', cuenta_id);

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

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log('Servidor corriendo en puerto', PORT);
});