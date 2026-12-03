"use strict";
const API = "https://api.thedogapi.com/v1/breeds";
// TheDogAPI exige una API key (gratis en thedogapi.com). Se guarda en localStorage desde la propia app.
const DEFAULT_KEY = "live_DvZCsKe0Q5usNJlI7ysph9IKonhRIFPdbv75TQ9uC9APv5MXMbC1hpo08NtZlR3e";
const keyGet = () => localStorage.getItem("dog_api_key") || DEFAULT_KEY;
let loading = true, loadError = "";
// Perros que aparecen la primera vez que alguien abre la app (cada navegador guarda sus datos aparte).
// "breed" es parte del nombre de la raza. Pega aquí lo que copies con el botón "Copiar perros (JSON)".
const DEFAULT_DOGS = [
  { name: "Luna", breed: "Labrador", age: 2, desc: "Cariñosa y juguetona, ideal para familias." },
  { name: "Max", breed: "German Shepherd", age: 4, desc: "Leal y protector, necesita ejercicio diario." },
  { name: "Rocky", breed: "Beagle", age: 3, desc: "Curioso y amigable, le encanta pasear." },
  { name: "Bella", breed: "Golden Retriever", age: 1, desc: "Dulce y obediente, perfecta para primerizos." }
];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const db = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v))
};
const sha = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("");
const msg = (t, type = "success") => { $("#msg").innerHTML = `<div class="alert alert-${type} alert-dismissible">${esc(t)}<button class="btn-close" data-bs-dismiss="alert" aria-label="Cerrar"></button></div>`; };

let breeds = [];
let session = JSON.parse(sessionStorage.getItem("session") || "null");
let current = "catalog";

const VIEWS = {
  user: [["catalog", "Catálogo"], ["adopt", "En adopción"], ["survey", "Encuesta"], ["mine", "Mis solicitudes"]],
  admin: [["catalog", "Catálogo"], ["adopt", "Gestionar perros"], ["users", "Usuarios"], ["requests", "Solicitudes"]]
};
const isAdmin = () => session?.role === "admin";
const img = b => b?.image?.url || (b?.reference_image_id ? `https://cdn2.thedogapi.com/images/${b.reference_image_id}.jpg` : "");
const breedById = id => breeds.find(b => String(b.id) === String(id));

/*Navegación con control de acceso por rol */
function show(view) {
  if (!session) view = "auth";
  else if (!VIEWS[session.role].some(v => v[0] === view)) view = "catalog";
  current = view;
  document.querySelectorAll(".view").forEach(s => s.classList.add("d-none"));
  $("#v-" + view).classList.remove("d-none");
  $("#menu").innerHTML = session ? VIEWS[session.role].map(([id, t]) =>
    `<li class="nav-item"><a class="nav-link ${id === view ? "active" : ""}" href="#" data-view="${id}" ${id === view ? 'aria-current="page"' : ""}>${t}</a></li>`).join("") : "";
  $("#who").textContent = session ? `${session.name} (${isAdmin() ? "Administrador" : "Usuario"})` : "";
  $("#logout").classList.toggle("d-none", !session);
  ({ catalog: drawCatalog, adopt: drawDogs, survey: drawSurveyLast, mine: drawMine, users: drawUsers, requests: drawReq })[view]?.();
}

/* Autenticación */
$("#t-login").addEventListener("submit", async e => {
  e.preventDefault();
  const u = db.get("users", []).find(x => x.email === $("#le").value.trim().toLowerCase());
  if (!u || u.hash !== await sha($("#lp").value)) return msg("Correo o contraseña incorrectos", "danger");
  session = { email: u.email, name: u.name, role: u.role };
  sessionStorage.setItem("session", JSON.stringify(session));
  e.target.reset(); $("#msg").innerHTML = ""; show("catalog");
});
$("#t-reg").addEventListener("submit", async e => {
  e.preventDefault();
  const users = db.get("users", []), email = $("#re").value.trim().toLowerCase();
  if (users.some(u => u.email === email)) return msg("Ese correo ya está registrado", "warning");
  users.push({ email, name: $("#rn").value.trim(), role: "user", hash: await sha($("#rp").value) });
  db.set("users", users); e.target.reset();
  msg("Cuenta creada. Ya puedes iniciar sesión.");
});
$("#logout").addEventListener("click", () => { sessionStorage.removeItem("session"); session = null; show("auth"); });

/* Catálogo (API JSON) */
function breedCard(b) {
  const favs = db.get("fav_" + session.email, []), fav = favs.includes(String(b.id));
  return `<div class="col-sm-6 col-lg-4"><article class="card h-100">
    <img class="dog-img card-img-top" src="${img(b)}" alt="Perro de raza ${esc(b.name)}" loading="lazy" onerror="this.style.visibility='hidden'">
    <div class="card-body">
      <h2 class="h5">${esc(b.name)}</h2>
      <p class="mb-1"><span class="badge text-bg-warning">${esc(b.breed_group || "Sin grupo")}</span></p>
      <p class="small text-muted mb-2">${esc(b.temperament || "Temperamento no disponible")}</p>
      <details><summary>Características y cuidados</summary>
        <ul class="small mt-2 mb-0">
          <li>Vida: ${esc(b.life_span)}</li><li>Peso: ${esc(b.weight?.metric)} kg</li><li>Altura: ${esc(b.height?.metric)} cm</li>
          <li>Criado para: ${esc(b.bred_for || "N/D")}</li><li>Origen: ${esc(b.origin || "N/D")}</li>
        </ul></details>
    </div>
    ${isAdmin() ? "" : `<div class="card-footer bg-white border-0"><button class="btn btn-sm ${fav ? "btn-danger" : "btn-outline-danger"}" data-act="fav" data-id="${esc(b.id)}" aria-pressed="${fav}">${fav ? "♥ Favorito" : "♡ Favorito"}</button></div>`}
  </article></div>`;
}
function drawCatalog() {
  const q = $("#q").value.toLowerCase(), g = $("#g").value;
  const list = breeds.filter(b => (!g || b.breed_group === g) && `${b.name} ${b.temperament}`.toLowerCase().includes(q));
  if (!breeds.length) return ($("#catalog").innerHTML = loading ? "<p>Cargando razas…</p>" : keyForm());
  $("#catalog").innerHTML = list.length ? list.map(breedCard).join("") : "<p>Sin resultados.</p>";
}
$("#q").addEventListener("input", drawCatalog); $("#g").addEventListener("change", drawCatalog);

function keyForm() {
  return `<div class="col-12"><form id="key-form" class="card p-3">
    <h2 class="h5">Conecta la API de perros</h2>
    ${loadError ? `<div class="alert alert-danger py-2">${esc(loadError)}</div>` : ""}
    <p class="mb-2">TheDogAPI requiere una API key gratuita. Regístrate en <a href="https://thedogapi.com/signup" target="_blank" rel="noopener">thedogapi.com</a>, copia la key que llega a tu correo y pégala aquí (se guarda solo en tu navegador).</p>
    <label class="form-label" for="api-key">API key</label>
    <input id="api-key" class="form-control mb-2" required autocomplete="off">
    <button class="btn btn-primary align-self-start">Cargar razas</button></form></div>`;
}
document.addEventListener("submit", e => {
  if (e.target.id !== "key-form") return;
  e.preventDefault(); localStorage.setItem("dog_api_key", $("#api-key").value.trim());
  loading = true; loadError = ""; drawCatalog(); loadBreeds();
});

async function loadBreeds() {
  breeds = db.get("breeds_cache", []);
  const key = keyGet();
  if (!breeds.length && key) {
    try {
      const all = new Map();
      for (let p = 0; p < 20; p++) {
        const r = await fetch(`${API}?limit=100&page=${p}`, { headers: { "x-api-key": key } });
        if (!r.ok) { if (r.status === 401 || r.status === 403) localStorage.removeItem("dog_api_key"); throw new Error("La API respondió " + r.status + (r.status === 401 || r.status === 403 ? " (key inválida)" : "")); }
        const part = await r.json();
        const fresh = (Array.isArray(part) ? part : []).filter(b => !all.has(String(b.id)));
        if (!fresh.length) break;
        fresh.forEach(b => all.set(String(b.id), b));
      }
      breeds = [...all.values()];
      if (breeds.length) db.set("breeds_cache", breeds); else loadError = "La API no devolvió razas.";
    } catch (err) { loadError = "No se pudieron cargar las razas: " + err.message; }
  }
  loading = false;
  if (breeds.length && localStorage.getItem("dogs") === null) {
    const f = n => breeds.find(b => b.name.toLowerCase().includes(n.toLowerCase())) || breeds[0];
    db.set("dogs", DEFAULT_DOGS.map(d => ({ id: crypto.randomUUID(), status: "Disponible", name: d.name, breedId: String(f(d.breed).id), age: d.age, desc: d.desc })));
  }
  const groups = [...new Set(breeds.map(b => b.breed_group).filter(Boolean))].sort();
  $("#g").innerHTML = '<option value="">Todos los grupos</option>' + groups.map(x => `<option>${esc(x)}</option>`).join("");
  $("#d-breed").innerHTML = breeds.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("");
  if (session) show(current);
}

/*CRUD perros en adopción (solo admin escribe) */
function drawDogs() {
  const dogs = db.get("dogs", []);
  $("#adopt-title").textContent = isAdmin() ? "Gestionar perros en adopción" : "Perros en adopción";
  $("#dog-form").classList.toggle("d-none", !isAdmin());
  $("#dogs").innerHTML = dogs.length ? dogs.map(d => {
    const b = breedById(d.breedId), adopted = d.status === "Adoptado";
    return `<div class="col-sm-6 col-lg-4"><article class="card h-100">
      <img class="dog-img card-img-top" src="${img(b)}" alt="${esc(d.name)}, ${esc(b?.name)}" onerror="this.style.visibility='hidden'">
      <div class="card-body"><h2 class="h5">${esc(d.name)} <span class="badge ${adopted ? "text-bg-secondary" : "text-bg-success"}">${esc(d.status)}</span></h2>
      <p class="mb-1">${esc(b?.name)} · ${esc(d.age)} años</p><p class="small text-muted">${esc(d.desc)}</p></div>
      <div class="card-footer bg-white border-0">${isAdmin()
        ? `<button class="btn btn-sm btn-outline-primary" data-act="edit-dog" data-id="${d.id}">Editar</button> <button class="btn btn-sm btn-outline-danger" data-act="del-dog" data-id="${d.id}">Eliminar</button>`
        : `<button class="btn btn-sm btn-primary" data-act="adopt" data-id="${d.id}" ${adopted ? "disabled" : ""}>Solicitar adopción</button>`}</div>
    </article></div>`;
  }).join("") : "<p>Aún no hay perros registrados.</p>";
}
$("#dog-form").addEventListener("submit", e => {
  e.preventDefault();
  if (!isAdmin()) return;
  const dogs = db.get("dogs", []), id = $("#d-id").value;
  const data = { name: $("#d-name").value.trim(), breedId: $("#d-breed").value, age: $("#d-age").value, desc: $("#d-desc").value.trim() };
  if (id) Object.assign(dogs.find(d => d.id === id), data);
  else dogs.push({ id: crypto.randomUUID(), status: "Disponible", ...data });
  db.set("dogs", dogs); resetDogForm(); drawDogs(); msg("Perro guardado");
});
function resetDogForm() { $("#dog-form").reset(); $("#d-id").value = ""; $("#df-title").textContent = "Nuevo perro"; }

/* Encuesta*/
const avgW = b => { const m = (b.weight?.metric || "").match(/\d+/g); return m ? m.reduce((a, x) => a + +x, 0) / m.length : 15; };
const energy = b => {
  const t = (b.temperament || "").toLowerCase(); let e = 0;
  ["energetic", "active", "athletic", "lively", "playful", "alert"].forEach(w => t.includes(w) && e++);
  ["calm", "docile", "gentle", "easygoing", "quiet"].forEach(w => t.includes(w) && e--);
  return e >= 2 ? 2 : e <= -1 ? 0 : 1;
};
function score(b, a) {
  const t = (b.temperament || "").toLowerCase(), w = avgW(b), size = w < 10 ? 1 : w < 25 ? 2 : 3;
  let s = -2 * Math.abs(size - a.space) - 2 * Math.abs(energy(b) - a.activity);
  if (a.kids) ["friendly", "gentle", "affectionate", "playful"].forEach(k => t.includes(k) && s++);
  if (a.first) ["stubborn", "dominant", "independent", "aloof", "willful"].forEach(k => t.includes(k) && s--);
  return s;
}
function showSurvey(ids) {
  $("#survey-res").innerHTML = "<h2 class='h5'>Tus razas ideales</h2>" + ids.map(breedById).filter(Boolean).map(breedCard).join("");
}
function drawSurveyLast() { const r = db.get("survey_" + session.email); r ? showSurvey(r.top) : ($("#survey-res").innerHTML = ""); }
$("#survey").addEventListener("submit", e => {
  e.preventDefault();
  if (!breeds.length) return msg("Primero carga el catálogo de razas con tu API key (pestaña Catálogo).", "warning");
  const a = { space: +$("#s1").value, activity: +$("#s2").value, kids: $("#s3").value === "1", first: $("#s4").value === "1" };
  const top = breeds.map(b => ({ id: b.id, s: score(b, a) })).sort((x, y) => y.s - x.s).slice(0, 3).map(x => x.id);
  db.set("survey_" + session.email, { a, top }); showSurvey(top);
});

/* Solicitudes */
function drawMine() {
  const dogs = db.get("dogs", []), rows = db.get("requests", []).filter(r => r.email === session.email);
  $("#t-mine").innerHTML = "<thead><tr><th>Perro</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>" +
    (rows.map(r => `<tr><td>${esc(dogs.find(d => d.id === r.dogId)?.name || "(eliminado)")}</td><td>${esc(r.date)}</td><td>${esc(r.status)}</td></tr>`).join("") || "<tr><td colspan=3>Sin solicitudes</td></tr>") + "</tbody>";
}
function drawReq() {
  const dogs = db.get("dogs", []), rows = db.get("requests", []);
  $("#t-req").innerHTML = "<thead><tr><th>Perro</th><th>Solicitante</th><th>Fecha</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>" +
    (rows.map(r => `<tr><td>${esc(dogs.find(d => d.id === r.dogId)?.name || "(eliminado)")}</td><td>${esc(r.email)}</td><td>${esc(r.date)}</td><td>${esc(r.status)}</td>
      <td>${r.status === "Pendiente" ? `<button class="btn btn-sm btn-success" data-act="approve" data-id="${r.id}">Aprobar</button> <button class="btn btn-sm btn-outline-danger" data-act="reject" data-id="${r.id}">Rechazar</button>` : ""}</td></tr>`).join("") || "<tr><td colspan=5>Sin solicitudes</td></tr>") + "</tbody>";
}

/* Usuarios (admin) */
function drawUsers() {
  $("#t-users").innerHTML = "<thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th></th></tr></thead><tbody>" +
    db.get("users", []).map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td>
      <td><select class="form-select form-select-sm" data-act="role" data-id="${esc(u.email)}" aria-label="Rol de ${esc(u.name)}" ${u.email === session.email ? "disabled" : ""}>
        <option value="user" ${u.role === "user" ? "selected" : ""}>Usuario</option><option value="admin" ${u.role === "admin" ? "selected" : ""}>Administrador</option></select></td>
      <td>${u.email === session.email ? "" : `<button class="btn btn-sm btn-outline-danger" data-act="del-user" data-id="${esc(u.email)}">Eliminar</button>`}</td></tr>`).join("") + "</tbody>";
}

/*Delegación de eventos */
document.addEventListener("click", e => {
  const nav = e.target.closest("[data-view]");
  if (nav) { e.preventDefault(); return show(nav.dataset.view); }
  const el = e.target.closest("[data-act]"); if (!el || !session) return;
  const { act, id } = el.dataset, dogs = db.get("dogs", []), reqs = db.get("requests", []);
  const adminOnly = ["export-dogs", "edit-dog", "del-dog", "approve", "reject", "del-user"];
  if (adminOnly.includes(act) && !isAdmin()) return; // seguridad en frontend
  if (act === "fav") {
    const k = "fav_" + session.email, f = db.get(k, []), n = f.includes(id) ? f.filter(x => x !== id) : [...f, id];
    db.set(k, n); drawCatalog();
  } else if (act === "adopt") {
    if (reqs.some(r => r.dogId === id && r.email === session.email)) return msg("Ya enviaste una solicitud para este perro", "warning");
    reqs.push({ id: crypto.randomUUID(), dogId: id, email: session.email, date: new Date().toLocaleDateString("es-MX"), status: "Pendiente" });
    db.set("requests", reqs); msg("Solicitud enviada. Revisa su estado en 'Mis solicitudes'.");
  } else if (act === "edit-dog") {
    const d = dogs.find(x => x.id === id);
    $("#d-id").value = d.id; $("#d-name").value = d.name; $("#d-breed").value = d.breedId; $("#d-age").value = d.age; $("#d-desc").value = d.desc;
    $("#df-title").textContent = "Editar perro"; $("#d-name").focus();
  } else if (act === "export-dogs") {
    const out = JSON.stringify(dogs.map(d => ({ name: d.name, breed: breedById(d.breedId)?.name || "", age: +d.age, desc: d.desc })), null, 2);
    navigator.clipboard?.writeText(out).then(() => msg("JSON copiado. Pégalo en DEFAULT_DOGS de app.js"), () => prompt("Copia este JSON:", out));
  } else if (act === "cancel-dog") resetDogForm();
  else if (act === "del-dog") { if (confirm("¿Eliminar este perro?")) { db.set("dogs", dogs.filter(d => d.id !== id)); drawDogs(); } }
  else if (act === "approve" || act === "reject") {
    const r = reqs.find(x => x.id === id); r.status = act === "approve" ? "Aprobada" : "Rechazada";
    if (act === "approve") { const d = dogs.find(x => x.id === r.dogId); if (d) d.status = "Adoptado"; db.set("dogs", dogs); }
    db.set("requests", reqs); drawReq();
  } else if (act === "del-user") {
    if (confirm("¿Eliminar este usuario?")) { db.set("users", db.get("users", []).filter(u => u.email !== id)); drawUsers(); }
  }
});
document.addEventListener("change", e => {
  if (e.target.dataset.act === "role" && isAdmin()) {
    const users = db.get("users", []); users.find(u => u.email === e.target.dataset.id).role = e.target.value;
    db.set("users", users); msg("Rol actualizado");
  }
});

/* Inicio */
(async () => {
  const users = db.get("users", []);
  for (const d of [
    { email: "admin@perros.com", name: "Administrador", role: "admin", pass: "Admin123" },
    { email: "usuario@perros.com", name: "Usuario de prueba", role: "user", pass: "Usuario123" }
  ]) if (!users.some(u => u.email === d.email)) users.push({ email: d.email, name: d.name, role: d.role, hash: await sha(d.pass) });
  db.set("users", users);
  show(session ? "catalog" : "auth");
  loadBreeds();
})();
