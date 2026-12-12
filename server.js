import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import SQLiteStoreFactory from 'connect-sqlite3';
import bcrypt from 'bcryptjs';
import helmet from 'helmet';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const STORE_NAME = process.env.STORE_NAME || 'TILIN VENTAS';
const DB_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
const DB_FILE = path.join(DB_DIR, 'store.json');

await fs.mkdir(DB_DIR, { recursive: true });
await fs.mkdir(UPLOAD_DIR, { recursive: true });

const SQLiteStore = SQLiteStoreFactory(session);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: DB_DIR }),
  secret: process.env.SESSION_SECRET || 'CAMBIA-ESTA-CLAVE-ANTES-DE-PUBLICAR',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

let data = { users: [], products: [], orders: [] };
try {
  data = JSON.parse(await fs.readFile(DB_FILE, 'utf8'));
} catch {
  await fs.writeFile(DB_FILE, JSON.stringify(data, null, 2));
}
let writeQueue = Promise.resolve();
function save() {
  writeQueue = writeQueue.then(() =>
    fs.writeFile(DB_FILE + '.tmp', JSON.stringify(data, null, 2))
      .then(() => fs.rename(DB_FILE + '.tmp', DB_FILE))
  );
  return writeQueue;
}
const id = () => crypto.randomUUID();
const money = n => '$' + Number(n || 0).toFixed(2) + ' MXN';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
const layout = (title, body, user = null) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${esc(STORE_NAME)}</title><link rel="stylesheet" href="/style.css"></head>
<body><header class="top"><a class="brand" href="/">💎 ${esc(STORE_NAME)}</a>
<nav>${user ? `<span class="welcome">Hola, ${esc(user.name)}</span><a href="/cuenta">Mi cuenta</a>${user.role === 'admin' ? '<a href="/admin">Administrar</a>' : ''}<form method="post" action="/salir"><button class="linkbtn">Salir</button></form>` : '<a href="/login">Iniciar sesión</a><a class="navbtn" href="/registro">Crear cuenta</a>'}</nav></header>
<main>${body}</main><footer>© ${new Date().getFullYear()} ${esc(STORE_NAME)} · Tienda virtual</footer></body></html>`;

function currentUser(req) {
  return data.users.find(u => u.id === req.session.userId) || null;
}
function requireAuth(req, res, next) {
  if (!currentUser(req)) return res.redirect('/login');
  next();
}
function requireAdmin(req, res, next) {
  const u = currentUser(req);
  if (!u || u.role !== 'admin') return res.status(403).send(layout('Acceso denegado',
    '<section class="card"><h1>Acceso denegado</h1><p>No tienes permiso para entrar aquí.</p><a href="/">Volver a la tienda</a></section>', u));
  next();
}
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false });

if (!data.users.some(u => u.role === 'admin')) {
  const password = process.env.ADMIN_PASSWORD || 'CambiaEstaClave123!';
  data.users.push({
    id: id(), name: process.env.ADMIN_NAME || 'Administrador',
    email: (process.env.ADMIN_EMAIL || 'admin@tilinventas.local').toLowerCase(),
    password: await bcrypt.hash(password, 12), role: 'admin',
    createdAt: new Date().toISOString()
  });
  await save();
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, crypto.randomUUID() + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.mimetype))
      return cb(new Error('Solo se permiten imágenes JPG, PNG, WEBP o GIF.'));
    cb(null, true);
  }
});

app.get('/', (req, res) => {
  const user = currentUser(req);
  const products = data.products.filter(p => p.active);
  const cards = products.length ? products.map(p => `<article class="product">
    ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : '<div class="placeholder">💎</div>'}
    <div class="productinfo"><span class="tag">${esc(p.category || 'Producto')}</span><h3>${esc(p.name)}</h3>
    <p>${esc(p.description || '')}</p><strong>${money(p.price)}</strong>
    <form method="post" action="/pedido"><input type="hidden" name="productId" value="${esc(p.id)}">
    <label>Cantidad <input type="number" name="quantity" value="1" min="1" max="20" required></label>
    <button class="primary" ${!user ? 'formaction="/login" formmethod="get"' : ''}>${user ? 'Comprar' : 'Inicia sesión para comprar'}</button></form></div></article>`).join('') :
    '<div class="empty">Todavía no hay productos publicados. Vuelve pronto 💜</div>';
  res.send(layout('Inicio', `<section class="hero"><div><span class="eyebrow">TU TIENDA DIGITAL</span><h1>Bienvenido a <em>${esc(STORE_NAME)}</em></h1>
  <p>Diamantes, pases y servicios digitales. Compra de forma sencilla y consulta tus pedidos desde tu cuenta.</p>
  <a class="primary inline" href="#productos">Ver productos</a></div><div class="heroicon">💎</div></section>
  <section id="productos"><div class="sectionhead"><div><span class="eyebrow">CATÁLOGO</span><h2>Productos disponibles</h2></div></div><div class="grid">${cards}</div></section>`, user));
});

app.get('/registro', (req, res) => {
  if (currentUser(req)) return res.redirect('/cuenta');
  res.send(layout('Crear cuenta', `<section class="auth card"><span class="eyebrow">NUEVA CUENTA</span><h1>Regístrate</h1>
  <form method="post" action="/registro"><label>Nombre<input name="name" maxlength="60" required></label>
  <label>Correo electrónico<input type="email" name="email" maxlength="120" required></label>
  <label>Contraseña<input type="password" name="password" minlength="8" required></label>
  <button class="primary">Crear cuenta</button></form><p>¿Ya tienes cuenta? <a href="/login">Inicia sesión</a></p></section>`));
});
app.post('/registro', authLimiter, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8)
    return res.status(400).send(layout('Revisa tus datos', '<section class="card"><h2>Revisa tus datos</h2><p>Escribe un nombre, correo válido y contraseña de al menos 8 caracteres.</p><a href="/registro">Volver</a></section>'));
  if (data.users.some(u => u.email === email))
    return res.status(409).send(layout('Correo registrado', '<section class="card"><h2>Ese correo ya está registrado.</h2><a href="/login">Iniciar sesión</a></section>'));
  const user = { id: id(), name, email, password: await bcrypt.hash(password, 12), role: 'customer', createdAt: new Date().toISOString() };
  data.users.push(user); await save();
  req.session.userId = user.id; res.redirect('/cuenta');
});
app.get('/login', (req, res) => {
  if (currentUser(req)) return res.redirect('/cuenta');
  res.send(layout('Iniciar sesión', `<section class="auth card"><span class="eyebrow">QUÉ BUENO VERTE</span><h1>Iniciar sesión</h1>
  <form method="post" action="/login"><label>Correo electrónico<input type="email" name="email" required></label>
  <label>Contraseña<input type="password" name="password" required></label><button class="primary">Entrar</button></form>
  <p>¿No tienes cuenta? <a href="/registro">Regístrate</a></p></section>`));
});
app.post('/login', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = data.users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.password)))
    return res.status(401).send(layout('Error de acceso', '<section class="card auth"><h2>Correo o contraseña incorrectos.</h2><a href="/login">Intentar de nuevo</a></section>'));
  req.session.regenerate(err => {
    if (err) return res.status(500).send('No se pudo iniciar sesión.');
    req.session.userId = user.id;
    res.redirect(user.role === 'admin' ? '/admin' : '/cuenta');
  });
});
app.post('/salir', requireAuth, (req, res) => req.session.destroy(() => res.redirect('/')));

app.get('/cuenta', requireAuth, (req, res) => {
  const u = currentUser(req);
  const orders = data.orders.filter(o => o.userId === u.id).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  res.send(layout('Mi cuenta', `<section class="pagehead"><span class="eyebrow">TU ESPACIO</span><h1>Hola, ${esc(u.name)} 👋</h1><p>Consulta el estado de tus compras.</p></section>
  <section class="card"><h2>Mis pedidos</h2>${orders.length ? `<div class="tablewrap"><table><tr><th>Pedido</th><th>Producto</th><th>Total</th><th>Estado</th></tr>${orders.map(o=>`<tr><td>#${o.id.slice(0,8)}</td><td>${esc(o.productName)} × ${o.quantity}</td><td>${money(o.total)}</td><td><span class="status">${esc(o.status)}</span></td></tr>`).join('')}</table></div>` : '<p>Aún no tienes pedidos.</p>'}</section>`, u));
});

app.post('/pedido', requireAuth, async (req, res) => {
  const product = data.products.find(p => p.id === req.body.productId && p.active);
  const quantity = Math.max(1, Math.min(20, parseInt(req.body.quantity, 10) || 1));
  if (!product) return res.status(404).send('Producto no disponible.');
  const u = currentUser(req);
  data.orders.push({
    id: id(), userId: u.id, customerName: u.name, customerEmail: u.email,
    productId: product.id, productName: product.name, quantity,
    total: Number((product.price * quantity).toFixed(2)),
    status: 'Pendiente', createdAt: new Date().toISOString()
  });
  await save(); res.redirect('/cuenta');
});

app.get('/admin', requireAuth, requireAdmin, (req, res) => {
  const u = currentUser(req);
  const products = data.products.slice().reverse();
  const orders = data.orders.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const users = data.users.filter(x=>x.role==='customer');
  res.send(layout('Administración', `<section class="pagehead"><span class="eyebrow">PANEL DE CONTROL</span><h1>Administración</h1><p>Gestiona el catálogo, clientes y pedidos de ${esc(STORE_NAME)}.</p></section>
  <div class="stats"><div class="stat"><b>${products.length}</b><span>Productos</span></div><div class="stat"><b>${orders.length}</b><span>Pedidos</span></div><div class="stat"><b>${users.length}</b><span>Clientes</span></div></div>
  <section class="card"><h2>Agregar producto</h2><form class="adminform" method="post" action="/admin/productos" enctype="multipart/form-data">
  <label>Nombre<input name="name" maxlength="100" required></label><label>Categoría<select name="category"><option>Diamantes Free Fire</option><option>Pases</option><option>Servicios</option><option>Otros</option></select></label>
  <label>Precio (MXN)<input name="price" type="number" min="0.01" step="0.01" required></label><label>Imagen<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif"></label>
  <label class="wide">Descripción<textarea name="description" maxlength="1000"></textarea></label><button class="primary">Publicar producto</button></form></section>
  <section class="card"><h2>Productos</h2>${products.length ? `<div class="tablewrap"><table><tr><th>Producto</th><th>Precio</th><th>Visible</th><th>Acción</th></tr>${products.map(p=>`<tr><td>${esc(p.name)}</td><td>${money(p.price)}</td><td>${p.active?'Sí':'No'}</td><td><form method="post" action="/admin/productos/${esc(p.id)}/toggle"><button class="smallbtn">${p.active?'Ocultar':'Publicar'}</button></form> <form method="post" action="/admin/productos/${esc(p.id)}/delete" onsubmit="return confirm('¿Eliminar este producto?')"><button class="smallbtn danger">Eliminar</button></form></td></tr>`).join('')}</table></div>` : '<p>No hay productos todavía.</p>'}</section>
  <section class="card"><h2>Pedidos</h2>${orders.length ? `<div class="tablewrap"><table><tr><th>Pedido</th><th>Cliente</th><th>Producto</th><th>Total</th><th>Estado</th><th>Actualizar</th></tr>${orders.map(o=>`<tr><td>#${o.id.slice(0,8)}</td><td>${esc(o.customerName)}<br><small>${esc(o.customerEmail)}</small></td><td>${esc(o.productName)} × ${o.quantity}</td><td>${money(o.total)}</td><td>${esc(o.status)}</td><td><form method="post" action="/admin/pedidos/${esc(o.id)}"><select name="status"><option ${o.status==='Pendiente'?'selected':''}>Pendiente</option><option ${o.status==='En proceso'?'selected':''}>En proceso</option><option ${o.status==='Completado'?'selected':''}>Completado</option><option ${o.status==='Cancelado'?'selected':''}>Cancelado</option></select><button class="smallbtn">Guardar</button></form></td></tr>`).join('')}</table></div>` : '<p>No hay pedidos todavía.</p>'}</section>
  <section class="card"><h2>Datos de pago e información</h2><p>Los pagos se coordinan manualmente con el administrador. Agrega tus instrucciones en el archivo <code>.env</code> usando <code>PAYMENT_INSTRUCTIONS</code>. No se cobran tarjetas automáticamente.</p></section>`, u));
});

app.post('/admin/productos', requireAuth, requireAdmin, (req, res) => {
  upload.single('image')(req, res, async err => {
    if (err) return res.status(400).send(layout('Error', `<section class="card"><p>${esc(err.message)}</p><a href="/admin">Volver</a></section>`, currentUser(req)));
    const name = String(req.body.name || '').trim();
    const price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price <= 0) return res.redirect('/admin');
    data.products.push({ id: id(), name, category: String(req.body.category || 'Otros'), description: String(req.body.description || '').trim(), price, image: req.file ? '/uploads/' + req.file.filename : '', active: true, createdAt: new Date().toISOString() });
    await save(); res.redirect('/admin');
  });
});
app.post('/admin/productos/:id/toggle', requireAuth, requireAdmin, async (req,res) => {
  const p = data.products.find(p=>p.id===req.params.id); if(p) p.active=!p.active;
  await save(); res.redirect('/admin');
});
app.post('/admin/productos/:id/delete', requireAuth, requireAdmin, async (req,res) => {
  data.products = data.products.filter(p=>p.id!==req.params.id); await save(); res.redirect('/admin');
});
app.post('/admin/pedidos/:id', requireAuth, requireAdmin, async (req,res) => {
  const allowed = ['Pendiente','En proceso','Completado','Cancelado'];
  const o = data.orders.find(o=>o.id===req.params.id);
  if(o && allowed.includes(req.body.status)) o.status=req.body.status;
  await save(); res.redirect('/admin');
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send(layout('Error', '<section class="card"><h1>Ocurrió un error</h1><a href="/">Volver al inicio</a></section>', currentUser(req)));
});
app.listen(PORT, '0.0.0.0', () => console.log(`${STORE_NAME} funcionando en el puerto ${PORT}`));
