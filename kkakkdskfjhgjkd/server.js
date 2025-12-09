// server.js
const express = require('express');
const cors = require('cors');
const db = require('./db');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

const VALID_STATUSES = ['placed', 'preparing', 'ready', 'completed'];

function generateOrderId() {
  return 'ORD-' + uuidv4().slice(0, 8);
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, message: 'SmartQR backend running' });
});

// GET /api/orders?status=placed
app.get('/api/orders', (req, res) => {
  const { status } = req.query;
  let sql = 'SELECT * FROM orders';
  const params = [];

  if (status && VALID_STATUSES.includes(status)) {
    sql += ' WHERE status = ?';
    params.push(status);
  }
  sql += ' ORDER BY datetime(createdAt) DESC';

  db.all(sql, params, (err, rows) => {
    if (err) {
      console.error('Error fetching orders:', err);
      return res.status(500).json({ error: 'DB error' });
    }
    const formatted = rows.map(row => ({
      id: row.id,
      tableId: row.tableId,
      items: JSON.parse(row.items || '[]'),
      status: row.status,
      paid: !!row.paid,
      total: row.total,
      createdAt: row.createdAt,
      paymentInfo: row.paymentInfo ? JSON.parse(row.paymentInfo) : null
    }));
    res.json(formatted);
  });
});

// GET /api/orders/:id
app.get('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  db.get('SELECT * FROM orders WHERE id = ?', [id], (err, row) => {
    if (err) {
      console.error('Error fetching order:', err);
      return res.status(500).json({ error: 'DB error' });
    }
    if (!row) return res.status(404).json({ error: 'Order not found' });

    res.json({
      id: row.id,
      tableId: row.tableId,
      items: JSON.parse(row.items || '[]'),
      status: row.status,
      paid: !!row.paid,
      total: row.total,
      createdAt: row.createdAt,
      paymentInfo: row.paymentInfo ? JSON.parse(row.paymentInfo) : null
    });
  });
});

// POST /api/orders
// body: { tableId, items:[{id,name,price,qty}], total }
app.post('/api/orders', (req, res) => {
  const { tableId, items, total } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Items array required' });
  }
  if (typeof total !== 'number') {
    return res.status(400).json({ error: 'Total must be a number' });
  }

  const id = generateOrderId();
  const now = new Date().toISOString();
  const itemsJson = JSON.stringify(items);

  db.run(
    `INSERT INTO orders (id, tableId, items, status, paid, total, createdAt, paymentInfo)
     VALUES (?,?,?,?,?,?,?,?)`,
    [id, tableId || null, itemsJson, 'placed', 0, total, now, null],
    function (err) {
      if (err) {
        console.error('Error creating order:', err);
        return res.status(500).json({ error: 'DB error' });
      }
      res.status(201).json({
        id,
        tableId: tableId || null,
        items,
        status: 'placed',
        paid: false,
        total,
        createdAt: now,
        paymentInfo: null
      });
    }
  );
});

// PATCH /api/orders/:id/status  { status }
app.patch('/api/orders/:id/status', (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  db.run(
    'UPDATE orders SET status = ? WHERE id = ?',
    [status, id],
    function (err) {
      if (err) {
        console.error('Error updating status:', err);
        return res.status(500).json({ error: 'DB error' });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Order not found' });
      }
      res.json({ success: true, id, status });
    }
  );
});

// PATCH /api/orders/:id/pay  { cardName, last4 }
app.patch('/api/orders/:id/pay', (req, res) => {
  const { id } = req.params;
  const { cardName, last4 } = req.body;

  if (!cardName || !last4) {
    return res.status(400).json({ error: 'cardName and last4 required' });
  }

  const paymentInfo = {
    method: 'card',
    cardName,
    last4,
    time: new Date().toISOString()
  };

  db.run(
    'UPDATE orders SET paid = 1, paymentInfo = ? WHERE id = ?',
    [JSON.stringify(paymentInfo), id],
    function (err) {
      if (err) {
        console.error('Error marking paid:', err);
        return res.status(500).json({ error: 'DB error' });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Order not found' });
      }
      res.json({ success: true, id, paymentInfo });
    }
  );
});

// (optional) DELETE /api/orders/:id
app.delete('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM orders WHERE id = ?', [id], function (err) {
    if (err) {
      console.error('Error deleting order:', err);
      return res.status(500).json({ error: 'DB error' });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ success: true, id });
  });
});

app.listen(PORT, () => {
  console.log(`SmartQR backend listening on port ${PORT}`);
});
