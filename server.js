import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';

const app = express();
const PORT = 3001;
const JWT_SECRET = 'your-jwt-secret-key';

// Middleware
app.use(cors());
app.use(express.json());

// In-memory database (replace with real database in production)
let users = [
  {
    id: 'admin-1',
    username: 'admin',
    password: '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', // password
    role: 'admin',
    name: 'System Administrator'
  }
];

let suppliers = [
  { id: '1', name: 'Supplier A', contact: 'John Doe', email: 'john@suppliera.com', phone: '+1234567890' },
  { id: '2', name: 'Supplier B', contact: 'Jane Smith', email: 'jane@supplierb.com', phone: '+1234567891' }
];

let customers = [
  { id: '1', name: 'Customer A', contact: 'Alice Johnson', email: 'alice@customera.com', phone: '+1234567892' },
  { id: '2', name: 'Customer B', contact: 'Bob Wilson', email: 'bob@customerb.com', phone: '+1234567893' }
];

let inventory = [
  { id: '1', name: 'Product A', sku: 'PRD-001', quantity: 100, reserved: 20, cost: 50, price: 75 },
  { id: '2', name: 'Product B', sku: 'PRD-002', quantity: 50, reserved: 10, cost: 100, price: 150 },
  { id: '3', name: 'Product C', sku: 'PRD-003', quantity: 200, reserved: 50, cost: 25, price: 40 }
];

let purchaseOrders = [
  {
    id: 'PO-001',
    supplierId: '1',
    status: 'approved',
    items: [{ productId: '1', quantity: 50, cost: 50 }],
    total: 2500,
    createdAt: new Date().toISOString(),
    createdBy: 'admin-1'
  }
];

let salesOrders = [
  {
    id: 'SO-001',
    customerId: '1',
    status: 'shipped',
    items: [{ productId: '1', quantity: 10, price: 75 }],
    total: 750,
    createdAt: new Date().toISOString(),
    createdBy: 'admin-1'
  }
];

let invoices = [
  {
    id: 'INV-001',
    salesOrderId: 'SO-001',
    customerId: '1',
    items: [{ productId: '1', quantity: 10, price: 75 }],
    total: 750,
    createdAt: new Date().toISOString(),
    status: 'paid'
  }
];

let auditLogs = [];

// Auth middleware
const authenticate = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ error: 'Access denied' });
  }
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(400).json({ error: 'Invalid token' });
  }
};

// Role-based access control
const authorize = (roles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Access denied' });
    }
    
    if (roles.length && !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    
    next();
  };
};

// Audit logging
const logAudit = (action, entityType, entityId, userId, details = {}) => {
  auditLogs.push({
    id: uuidv4(),
    action,
    entityType,
    entityId,
    userId,
    details,
    timestamp: new Date().toISOString()
  });
};

// Auth routes
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = users.find(u => u.username === username);
    
    if (!user || !await bcrypt.compare(password, user.password)) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '24h' }
    );
    
    logAudit('login', 'user', user.id, user.id);
    
    res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role, name: user.name }
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Dashboard stats
app.get('/api/dashboard/stats', authenticate, (req, res) => {
  const totalSales = salesOrders.reduce((sum, order) => sum + order.total, 0);
  const totalPurchases = purchaseOrders.reduce((sum, order) => sum + order.total, 0);
  const lowStock = inventory.filter(item => item.quantity < 20);
  const pendingOrders = salesOrders.filter(order => ['created', 'approved'].includes(order.status));
  
  res.json({
    totalSales,
    totalPurchases,
    lowStockItems: lowStock.length,
    pendingOrders: pendingOrders.length,
    topProducts: inventory.slice(0, 5).map(item => ({
      name: item.name,
      sold: Math.floor(Math.random() * 50) // Mock data
    }))
  });
});

// Inventory routes
app.get('/api/inventory', authenticate, (req, res) => {
  res.json(inventory);
});

app.post('/api/inventory', authenticate, authorize(['admin']), (req, res) => {
  const newItem = {
    id: uuidv4(),
    ...req.body,
    quantity: parseInt(req.body.quantity),
    reserved: 0,
    cost: parseFloat(req.body.cost),
    price: parseFloat(req.body.price)
  };
  
  inventory.push(newItem);
  logAudit('create', 'inventory', newItem.id, req.user.id, newItem);
  res.status(201).json(newItem);
});

app.put('/api/inventory/:id', authenticate, authorize(['admin']), (req, res) => {
  const itemIndex = inventory.findIndex(item => item.id === req.params.id);
  if (itemIndex === -1) {
    return res.status(404).json({ error: 'Item not found' });
  }
  
  const updatedItem = { ...inventory[itemIndex], ...req.body };
  inventory[itemIndex] = updatedItem;
  
  logAudit('update', 'inventory', req.params.id, req.user.id, updatedItem);
  res.json(updatedItem);
});

// Suppliers routes
app.get('/api/suppliers', authenticate, (req, res) => {
  res.json(suppliers);
});

app.post('/api/suppliers', authenticate, authorize(['admin']), (req, res) => {
  const newSupplier = { id: uuidv4(), ...req.body };
  suppliers.push(newSupplier);
  logAudit('create', 'supplier', newSupplier.id, req.user.id, newSupplier);
  res.status(201).json(newSupplier);
});

// Customers routes
app.get('/api/customers', authenticate, (req, res) => {
  res.json(customers);
});

app.post('/api/customers', authenticate, authorize(['admin']), (req, res) => {
  const newCustomer = { id: uuidv4(), ...req.body };
  customers.push(newCustomer);
  logAudit('create', 'customer', newCustomer.id, req.user.id, newCustomer);
  res.status(201).json(newCustomer);
});

// Purchase orders routes
app.get('/api/purchase-orders', authenticate, (req, res) => {
  const ordersWithDetails = purchaseOrders.map(order => {
    const supplier = suppliers.find(s => s.id === order.supplierId);
    const itemsWithDetails = order.items.map(item => {
      const product = inventory.find(p => p.id === item.productId);
      return { ...item, product };
    });
    return { ...order, supplier, items: itemsWithDetails };
  });
  res.json(ordersWithDetails);
});

app.post('/api/purchase-orders', authenticate, (req, res) => {
  const newOrder = {
    id: `PO-${String(purchaseOrders.length + 1).padStart(3, '0')}`,
    ...req.body,
    status: 'created',
    createdAt: new Date().toISOString(),
    createdBy: req.user.id
  };
  
  purchaseOrders.push(newOrder);
  logAudit('create', 'purchase_order', newOrder.id, req.user.id, newOrder);
  res.status(201).json(newOrder);
});

app.put('/api/purchase-orders/:id/status', authenticate, authorize(['admin']), (req, res) => {
  const orderIndex = purchaseOrders.findIndex(order => order.id === req.params.id);
  if (orderIndex === -1) {
    return res.status(404).json({ error: 'Order not found' });
  }
  
  const { status } = req.body;
  purchaseOrders[orderIndex].status = status;
  
  // Update inventory if receiving goods
  if (status === 'received') {
    purchaseOrders[orderIndex].items.forEach(item => {
      const inventoryIndex = inventory.findIndex(inv => inv.id === item.productId);
      if (inventoryIndex !== -1) {
        inventory[inventoryIndex].quantity += item.quantity;
      }
    });
  }
  
  logAudit('update_status', 'purchase_order', req.params.id, req.user.id, { status });
  res.json(purchaseOrders[orderIndex]);
});

// Sales orders routes
app.get('/api/sales-orders', authenticate, (req, res) => {
  const ordersWithDetails = salesOrders.map(order => {
    const customer = customers.find(c => c.id === order.customerId);
    const itemsWithDetails = order.items.map(item => {
      const product = inventory.find(p => p.id === item.productId);
      return { ...item, product };
    });
    return { ...order, customer, items: itemsWithDetails };
  });
  res.json(ordersWithDetails);
});

app.post('/api/sales-orders', authenticate, (req, res) => {
  const newOrder = {
    id: `SO-${String(salesOrders.length + 1).padStart(3, '0')}`,
    ...req.body,
    status: 'created',
    createdAt: new Date().toISOString(),
    createdBy: req.user.id
  };
  
  // Reserve inventory
  newOrder.items.forEach(item => {
    const inventoryIndex = inventory.findIndex(inv => inv.id === item.productId);
    if (inventoryIndex !== -1) {
      inventory[inventoryIndex].reserved += item.quantity;
    }
  });
  
  salesOrders.push(newOrder);
  logAudit('create', 'sales_order', newOrder.id, req.user.id, newOrder);
  res.status(201).json(newOrder);
});

app.put('/api/sales-orders/:id/status', authenticate, authorize(['admin']), (req, res) => {
  const orderIndex = salesOrders.findIndex(order => order.id === req.params.id);
  if (orderIndex === -1) {
    return res.status(404).json({ error: 'Order not found' });
  }
  
  const { status } = req.body;
  const oldStatus = salesOrders[orderIndex].status;
  salesOrders[orderIndex].status = status;
  
  // Update inventory if shipping
  if (status === 'shipped' && oldStatus !== 'shipped') {
    salesOrders[orderIndex].items.forEach(item => {
      const inventoryIndex = inventory.findIndex(inv => inv.id === item.productId);
      if (inventoryIndex !== -1) {
        inventory[inventoryIndex].quantity -= item.quantity;
        inventory[inventoryIndex].reserved -= item.quantity;
      }
    });
  }
  
  logAudit('update_status', 'sales_order', req.params.id, req.user.id, { status });
  res.json(salesOrders[orderIndex]);
});

// Invoices routes
app.get('/api/invoices', authenticate, (req, res) => {
  const invoicesWithDetails = invoices.map(invoice => {
    const customer = customers.find(c => c.id === invoice.customerId);
    const itemsWithDetails = invoice.items.map(item => {
      const product = inventory.find(p => p.id === item.productId);
      return { ...item, product };
    });
    return { ...invoice, customer, items: itemsWithDetails };
  });
  res.json(invoicesWithDetails);
});

app.post('/api/invoices', authenticate, (req, res) => {
  const newInvoice = {
    id: `INV-${String(invoices.length + 1).padStart(3, '0')}`,
    ...req.body,
    createdAt: new Date().toISOString(),
    status: 'unpaid'
  };
  
  invoices.push(newInvoice);
  logAudit('create', 'invoice', newInvoice.id, req.user.id, newInvoice);
  res.status(201).json(newInvoice);
});

// Audit logs
app.get('/api/audit-logs', authenticate, authorize(['admin']), (req, res) => {
  const logsWithUserNames = auditLogs.map(log => {
    const user = users.find(u => u.id === log.userId);
    return { ...log, userName: user?.name || 'Unknown' };
  });
  res.json(logsWithUserNames.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)));
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});