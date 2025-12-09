// ===== CONFIG =====
const API_BASE = 'http://localhost:4000/api'; // change when you deploy
const STORAGE_KEY_ROLE = 'smartqr_role';      // optional remember role

// read table from URL: ?table=T5
const urlParams = new URLSearchParams(window.location.search);
const currentTableId = urlParams.get('table') || 'T1';

const MENU = [
  {id:1,name:'Paneer Tikka',price:220,desc:'Grilled paneer with spices'},
  {id:2,name:'Classic Burger',price:180,desc:'Beef burger with fries'},
  {id:3,name:'Veg Biryani',price:240,desc:'Aromatic saffron rice'},
  {id:4,name:'Caesar Salad',price:150,desc:'Romaine with parmesan'},
  {id:5,name:'Chocolate Mousse',price:140,desc:'Rich chocolate dessert'},
  {id:6,name:'Masala Dosa',price:120,desc:'Crispy dosa with chutney'}
];

const STAFF_PASSWORDS = {
  kitchen: 'kitchen123',
  owner:  'owner123'
};

let cart = {};
let orders = [];
let currentView = 'customer';
let currentRole = 'customer';
let lastPlacedOrderId = null;

// ===== API helpers =====
async function apiGet(path){
  const res = await fetch(`${API_BASE}${path}`);
  if(!res.ok) throw new Error('API GET error ' + path);
  return res.json();
}
async function apiPost(path, body){
  const res = await fetch(`${API_BASE}${path}`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });
  if(!res.ok) throw new Error('API POST error ' + path);
  return res.json();
}
async function apiPatch(path, body){
  const res = await fetch(`${API_BASE}${path}`, {
    method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });
  if(!res.ok) throw new Error('API PATCH error ' + path);
  return res.json();
}

// ===== totals =====
function computeTotals(){
  const totalOrders = orders.length;
  let totalRevenue=0, paidRevenue=0, unpaidRevenue=0;
  orders.forEach(o=>{
    const t = o.total || 0;
    totalRevenue += t;
    if(o.paid) paidRevenue += t; else unpaidRevenue += t;
  });
  return {totalOrders,totalRevenue,paidRevenue,unpaidRevenue};
}
function updateTotalsUI(){
  const t = computeTotals();
  document.getElementById('statOrders').textContent = t.totalOrders;
  document.getElementById('statRevenue').textContent = '₹' + t.totalRevenue;
  document.getElementById('statPaid').textContent = '₹' + t.paidRevenue;
  document.getElementById('statUnpaid').textContent = '₹' + t.unpaidRevenue;
}

// ===== role & nav =====
function setRole(role){
  currentRole = role;
  document.getElementById('roleLabel').textContent =
    'Role: ' + role.charAt(0).toUpperCase() + role.slice(1);

  const staffLinks = document.querySelectorAll('.staff-only');
  staffLinks.forEach(btn=>{
    btn.disabled = (role === 'customer');
    btn.style.opacity = (role === 'customer') ? 0.4 : 1;
  });

  const loginBtn = document.getElementById('loginBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  if(role === 'customer'){
    loginBtn.style.display = 'inline-block';
    logoutBtn.style.display = 'none';
    localStorage.removeItem(STORAGE_KEY_ROLE);
  }else{
    loginBtn.style.display = 'none';
    logoutBtn.style.display = 'inline-block';
    localStorage.setItem(STORAGE_KEY_ROLE, role);
  }

  if(role === 'customer' && (currentView === 'kitchen' || currentView === 'owner')){
    showView('customer');
  }
}

function showView(view){
  if((view === 'kitchen' || view === 'owner') && currentRole === 'customer'){
    alert('Only staff can access this module. Use Staff Login.');
    openLoginModal();
    return;
  }
  currentView = view;
  ['customer','kitchen','owner'].forEach(v=>{
    document.getElementById('view-'+v).style.display = (v===view?'block':'none');
    document.getElementById('nav-'+v).classList.toggle('active', v===view);
  });
}

// ===== customer: menu/cart =====
function renderMenu(){
  const grid = document.getElementById('menuGrid');
  grid.innerHTML = '';
  MENU.forEach(m=>{
    const card = document.createElement('div');
    card.className = 'menu-item';
    card.innerHTML = `
      <div class="thumb">${m.name.split(' ').map(w=>w[0]).slice(0,2).join('')}</div>
      <div class="mi-info">
        <div class="mi-name">${m.name}</div>
        <div class="muted">${m.desc}</div>
      </div>
      <div class="mi-actions">
        <div class="price">₹${m.price}</div>
        <button class="btn small" data-add="${m.id}">Add</button>
      </div>
    `;
    grid.appendChild(card);
  });
  grid.querySelectorAll('[data-add]').forEach(btn=>{
    btn.addEventListener('click', e=>{
      addToCart(+e.currentTarget.dataset.add);
    });
  });
}
function renderCart(){
  const area = document.getElementById('cartArea');
  area.innerHTML = '';
  const keys = Object.keys(cart);
  if(keys.length===0){
    area.innerHTML = '<div class="muted">Your cart is empty</div>';
    document.getElementById('paymentArea').style.display='none';
    updateCartTotal();
    return;
  }
  keys.forEach(k=>{
    const it = MENU.find(x=>x.id==k);
    const qty = cart[k];
    const row = document.createElement('div');
    row.className = 'cart-row';
    row.innerHTML = `
      <div>
        <strong>${it.name}</strong>
        <div class="muted">₹${it.price} each</div>
      </div>
      <div class="cart-controls">
        <div class="qty">
          <button data-qminus="${it.id}">-</button>
          <span>${qty}</span>
          <button data-qplus="${it.id}">+</button>
        </div>
        <div>₹${it.price * qty}</div>
      </div>
    `;
    area.appendChild(row);
  });
  area.querySelectorAll('[data-qminus]').forEach(btn=>{
    btn.addEventListener('click', e=>{
      changeQty(+e.currentTarget.dataset.qminus, -1);
    });
  });
  area.querySelectorAll('[data-qplus]').forEach(btn=>{
    btn.addEventListener('click', e=>{
      changeQty(+e.currentTarget.dataset.qplus, 1);
    });
  });
  document.getElementById('paymentArea').style.display='block';
  updateCartTotal();
}
function updateCartTotal(){
  let total=0;
  Object.keys(cart).forEach(k=>{
    const it = MENU.find(x=>x.id==k);
    total += it.price * cart[k];
  });
  document.getElementById('cartTotal').textContent = '₹' + total;
}
function addToCart(id){
  cart[id] = (cart[id]||0)+1;
  renderCart();
}
function changeQty(id, delta){
  cart[id] = (cart[id]||0)+delta;
  if(cart[id]<=0) delete cart[id];
  renderCart();
}
function clearCart(){
  if(confirm('Clear cart?')){
    cart={};
    renderCart();
  }
}

// ===== API-connected actions =====
async function reloadOrders(){
  orders = await apiGet('/orders');
  if(currentView === 'kitchen') renderKitchen();
  if(currentView === 'owner') renderOwner();
  updateTotalsUI();
}

async function placeOrder(){
  if(Object.keys(cart).length===0){
    alert('Cart is empty');
    return;
  }
  const items = Object.entries(cart).map(([id,qty])=>{
    const it = MENU.find(m=>m.id==id);
    return {id: it.id, name: it.name, price: it.price, qty};
  });
  const total = items.reduce((s,it)=>s + it.price * it.qty, 0);

  try{
    const order = await apiPost('/orders', {
      tableId: currentTableId,
      items,
      total
    });
    lastPlacedOrderId = order.id;
    cart = {};
    renderCart();
    await reloadOrders();
    alert('Order placed! Now complete payment below (demo).');
  }catch(err){
    console.error(err);
    alert('Error placing order. Check backend console.');
  }
}

async function payOrder(){
  let targetId = lastPlacedOrderId;
  if(!targetId){
    // fallback: most recent unpaid order for this table
    const unpaid = orders.find(o => !o.paid && o.tableId === currentTableId);
    if(unpaid) targetId = unpaid.id;
  }
  if(!targetId){
    alert('No unpaid order found for this table.');
    return;
  }
  const name = document.getElementById('cardName').value.trim();
  const num  = document.getElementById('cardNumber').value.replace(/\s/g,'');
  if(!name || !num){
    alert('Please enter name and card number (demo only).');
    return;
  }
  try{
    await apiPatch(`/orders/${targetId}/pay`, {
      cardName: name,
      last4: num.slice(-4)
    });
    await reloadOrders();
    alert('Payment simulated – order marked PAID in backend.');
  }catch(err){
    console.error(err);
    alert('Error calling payment API.');
  }
}

async function updateStatus(id,newStatus){
  try{
    await apiPatch(`/orders/${id}/status`, { status: newStatus });
    await reloadOrders();
  }catch(err){
    console.error(err);
    alert('Error updating status.');
  }
}

// ===== kitchen render =====
function renderKitchen(){
  const area = document.getElementById('kitchenOrders');
  area.innerHTML = '';
  if(orders.length===0){
    area.innerHTML = '<div class="muted">No orders yet</div>';
    return;
  }
  const active = orders.filter(o=>o.status!=='completed');
  if(active.length===0){
    area.innerHTML = '<div class="muted">No active orders</div>';
    return;
  }
  active.forEach(o=>{
    const card = document.createElement('div');
    card.className = 'order-card';
    card.innerHTML = `
      <div class="order-head">
        <div><strong>${o.id}</strong> <span class="muted" style="font-size:11px;">${new Date(o.createdAt).toLocaleTimeString()}</span></div>
        <div>${o.paid ? '<span class="pill paid">PAID</span>' : '<span class="pill unpaid">UNPAID</span>'}</div>
      </div>
      <div class="order-items">
        ${o.items.map(it=>`
          <div class="order-item-row">
            <span>${it.qty} × ${it.name}</span>
            <span class="muted">₹${it.price * it.qty}</span>
          </div>
        `).join('')}
      </div>
      <div class="order-actions">
        ${o.status==='placed' ? `<button class="btn small" data-kstatus="${o.id}|preparing">Start Preparing</button>` : ''}
        ${o.status==='preparing' ? `<button class="btn small ghost" data-kstatus="${o.id}|ready">Mark Ready</button>` : ''}
        ${o.status==='ready' ? `<button class="btn small" data-kstatus="${o.id}|completed">Complete</button>` : ''}
        <span class="muted">Status: <strong style="text-transform:capitalize">${o.status}</strong></span>
      </div>
    `;
    area.appendChild(card);
  });

  area.querySelectorAll('[data-kstatus]').forEach(btn=>{
    btn.addEventListener('click', e=>{
      const [id,newStatus] = e.currentTarget.dataset.kstatus.split('|');
      updateStatus(id,newStatus);
    });
  });
}

// ===== owner render =====
function renderOwner(){
  const filter = document.getElementById('ownerFilter').value;
  const tbody = document.getElementById('ownerTbody');
  tbody.innerHTML = '';

  const filtered = orders.filter(o=> filter==='all' ? true : o.status===filter);
  document.getElementById('ownerTotalCount').textContent = filtered.length;

  if(filtered.length===0){
    tbody.innerHTML = '<tr><td colspan="8" class="muted">No orders</td></tr>';
    return;
  }
  filtered.forEach(o=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${o.id}</td>
      <td>${new Date(o.createdAt).toLocaleString()}</td>
      <td>${o.tableId || '-'}</td>
      <td>${o.items.map(i=>i.qty+'×'+i.name).join(', ')}</td>
      <td>₹${o.total}</td>
      <td>${o.paid ? 'Yes ('+(o.paymentInfo?.last4||'')+')' : 'No'}</td>
      <td style="text-transform:capitalize">${o.status}</td>
      <td>${o.status!=='completed'
        ? `<button class="btn small" data-ostatus="${o.id}">Set</button>`
        : '—'
      }</td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('[data-ostatus]').forEach(btn=>{
    btn.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.ostatus;
      const s = prompt('Set new status (placed / preparing / ready / completed)');
      if(!s) return;
      const allowed = ['placed','preparing','ready','completed'];
      if(!allowed.includes(s)) return alert('Invalid status');
      updateStatus(id,s);
    });
  });

  updateTotalsUI();
}

// ===== staff login modal =====
function openLoginModal(){
  document.getElementById('loginModal').style.display='flex';
}
function closeLoginModal(){
  document.getElementById('loginModal').style.display='none';
  document.getElementById('loginPassword').value='';
}
function handleLogin(){
  const role = document.getElementById('loginRole').value;
  const pw   = document.getElementById('loginPassword').value;
  if(pw === STAFF_PASSWORDS[role]){
    setRole(role);
    showView(role==='kitchen'?'kitchen':'owner');
    closeLoginModal();
  }else{
    alert('Wrong password (demo).');
  }
}

// ===== init =====
window.addEventListener('DOMContentLoaded', async ()=>{
  document.getElementById('tableLabel').textContent = currentTableId;

  // restore role if previously staff
  const savedRole = localStorage.getItem(STORAGE_KEY_ROLE);
  if(savedRole === 'kitchen' || savedRole === 'owner'){
    setRole(savedRole);
  }else{
    setRole('customer');
  }

  // nav events
  document.getElementById('nav-customer').addEventListener('click', ()=>showView('customer'));
  document.getElementById('nav-kitchen').addEventListener('click', ()=>showView('kitchen'));
  document.getElementById('nav-owner').addEventListener('click', ()=>showView('owner'));

  // cart buttons
  document.getElementById('clearCartBtn').addEventListener('click', clearCart);
  document.getElementById('placeOrderBtn').addEventListener('click', placeOrder);
  document.getElementById('payBtn').addEventListener('click', payOrder);

  // login buttons
  document.getElementById('loginBtn').addEventListener('click', openLoginModal);
  document.getElementById('logoutBtn').addEventListener('click', ()=>setRole('customer'));
  document.getElementById('loginSubmit').addEventListener('click', handleLogin);
  document.getElementById('loginCancel').addEventListener('click', closeLoginModal);
  document.getElementById('loginModal').addEventListener('click', e=>{
    if(e.target.id === 'loginModal') closeLoginModal();
  });

  document.getElementById('ownerFilter').addEventListener('change', renderOwner);

  // initial view
  showView('customer');
  renderMenu();
  renderCart();

  try{
    orders = await apiGet('/orders');
    renderKitchen();
    renderOwner();
    updateTotalsUI();
  }catch(err){
    console.error(err);
    alert('Cannot load orders from backend. Is server running on port 4000?');
  }
});
