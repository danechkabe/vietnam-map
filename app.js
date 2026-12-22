const KIND = {
  city: { label: "Місто", pin: "🏙", color: "#247eaf" },
  nature: { label: "Природа", pin: "⛰", color: "#2aa84a" },
  attraction: { label: "Пам'ятка", pin: "📸", color: "#e0b21b" },
  venue: { label: "Заклад", pin: "🎟", color: "#d6336c" },
  route: { label: "Маршрут", pin: "🛣", color: "#8a5cf6" },
};

const map = L.map("map", { zoomControl: true, scrollWheelZoom: true }).setView([16.0, 106.5], 6);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
  maxZoom: 19,
}).addTo(map);

const $ = (id) => document.getElementById(id);
const layoutNode = $("map-layout");
const panelNode = $("parcel-panel");
const panelContentNode = $("panel-content");
const countsNode = $("map-counts");
const lightboxNode = $("photo-lightbox");
const lightboxImageNode = $("lightbox-image");
const lightboxCreditNode = $("lightbox-credit");

let places = [];
let kindFilter = "all";
let selectedId = "";
let lightboxPhotos = [];
let lightboxIndex = 0;

const clusterLayer = L.markerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: 44,
  iconCreateFunction(cluster) {
    const count = cluster.getChildCount();
    const size = count >= 10 ? "medium" : "small";
    const dim = count >= 10 ? 42 : 36;
    return L.divIcon({ html: `<div class="marker-cluster marker-cluster--${size}">${count}</div>`, className: "marker-cluster-wrapper", iconSize: [dim, dim] });
  },
}).addTo(map);

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function icon(p, selected = false) {
  const k = KIND[p.kind] || KIND.attraction;
  return L.divIcon({
    className: "parcel-marker",
    html: `<div class="emoji-pin" style="--marker-accent:${selected ? "#111" : k.color}">${k.pin}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

function row(label, value) {
  if (!value) return "";
  return `<div class="detail-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
}

function linkRow(label, url) {
  if (!url) return "";
  const href = /^https?:/.test(url) ? url : `https://${url}`;
  return `<div class="detail-row"><span>${esc(label)}</span><strong><a href="${esc(href)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a></strong></div>`;
}

function panelMarkup(p) {
  const k = KIND[p.kind] || KIND.attraction;
  const photos = p.photos || [];
  const btn = (ph, i, mod = "") => `
    <button class="parcel-photo ${mod}" type="button" data-photo-index="${i}">
      <img src="${esc(ph.src)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer" />
      <span class="photo-credit">${esc(ph.credit || "")}</span>
    </button>`;
  const gallery = photos.slice(1);
  const photoMarkup = photos.length
    ? `<div class="photo-stack">
        <div class="photo-main">${btn(photos[0], 0)}</div>
        ${gallery.length ? `<div class="photo-gallery">${gallery.map((ph, i) => btn(ph, i + 1, `parcel-photo--gallery${gallery.length % 2 === 1 && i === gallery.length - 1 ? " parcel-photo--gallery-last" : ""}`)).join("")}</div>` : ""}
      </div>`
    : "";
  const reels = (p.reels || []).map((r) => `
    <a class="reel-card" href="${esc(r.url)}" target="_blank" rel="noopener">
      ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : "<span></span>"}
      <div>
        <div class="reel-author">@${esc(r.author)}</div>
        <div class="reel-says">${esc(r.says)}</div>
        <div class="reel-open">Відкрити рілс ↗</div>
      </div>
    </a>`).join("");
  return `
    <article class="parcel-details">
      <h2>${esc(p.name)} <span class="panel-title-heart">${k.pin}</span></h2>
      <p class="place-sub">${esc([k.label, p.name_local, p.region].filter(Boolean).join(" · "))}</p>
      <p class="place-desc">${esc(p.description)}</p>
      <div class="details-list">
        ${row("Рейтинг Google", p.rating ? `★ ${p.rating}` : "")}
        ${row("Години роботи", p.hours)}
        ${row("Вартість", p.price)}
        ${row("Адреса", p.address)}
        ${linkRow("Сайт", p.website)}
      </div>
      ${photoMarkup}
      ${(p.notes || []).map((n) => `<div class="tip-card">💬 ${esc(n)}</div>`).join("")}
      ${(p.reels || []).length ? `<div class="section-label">Рілси про це місце · ${p.reels.length}</div><div class="reel-list">${reels}</div>` : ""}
      <div class="panel-actions">
        <a class="action-link action-link--maps" href="${esc(p.google_maps_url)}" target="_blank" rel="noopener">
          <img src="./assets/maps.png" alt="" /><span>Google Maps</span>
        </a>
      </div>
    </article>`;
}

function visible() {
  return places.filter((p) => kindFilter === "all" || p.kind === kindFilter);
}

function render({ fit = false } = {}) {
  clusterLayer.clearLayers();
  const items = visible();
  items.forEach((p) => {
    const m = L.marker([p.lat, p.lng], { icon: icon(p, p.id === selectedId), title: p.name });
    m.on("click", () => openPanel(p));
    m.bindTooltip(esc(p.name), { direction: "top", offset: [0, -16] });
    clusterLayer.addLayer(m);
  });
  const reels = new Set(places.flatMap((p) => (p.reels || []).map((r) => r.code)));
  countsNode.textContent = `${items.length} місць з ${reels.size} рілсів · оновлено ${window.__updated || ""}`;
  if (fit && items.length) map.fitBounds(L.latLngBounds(items.map((p) => [p.lat, p.lng])), { padding: [30, 30] });
}

function openPanel(p, { push = true } = {}) {
  selectedId = p.id;
  panelContentNode.innerHTML = panelMarkup(p);
  panelContentNode.scrollTop = 0;
  layoutNode.classList.add("panel-open");
  panelNode.setAttribute("aria-hidden", "false");
  if (push) history.replaceState(null, "", `#${encodeURIComponent(p.id)}`);
  map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), p.kind === "city" ? 12 : 14), { duration: 0.8 });
  render();
  setTimeout(() => map.invalidateSize(), 260);
}

function closePanel() {
  selectedId = "";
  layoutNode.classList.remove("panel-open");
  panelNode.setAttribute("aria-hidden", "true");
  history.replaceState(null, "", location.pathname);
  render();
  setTimeout(() => map.invalidateSize(), 260);
}

function showPhoto(i) {
  if (!lightboxPhotos.length) return;
  lightboxIndex = (i + lightboxPhotos.length) % lightboxPhotos.length;
  const ph = lightboxPhotos[lightboxIndex];
  lightboxImageNode.src = ph.src;
  const link = ph.reel ? `https://www.instagram.com/reel/${ph.reel}/` : ph.page;
  lightboxCreditNode.innerHTML = link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(ph.credit || "джерело")} ↗</a>` : esc(ph.credit || "");
}

function closeLightbox() {
  lightboxNode.setAttribute("aria-hidden", "true");
  lightboxNode.classList.remove("is-open");
}

$("panel-close").addEventListener("click", closePanel);
panelContentNode.addEventListener("click", (e) => {
  const b = e.target.closest(".parcel-photo");
  if (!b) return;
  const p = places.find((x) => x.id === selectedId);
  lightboxPhotos = p.photos;
  lightboxNode.setAttribute("aria-hidden", "false");
  lightboxNode.classList.add("is-open");
  showPhoto(Number(b.dataset.photoIndex || 0));
});
$("lightbox-close").addEventListener("click", closeLightbox);
$("lightbox-prev").addEventListener("click", (e) => { e.stopPropagation(); showPhoto(lightboxIndex - 1); });
$("lightbox-next").addEventListener("click", (e) => { e.stopPropagation(); showPhoto(lightboxIndex + 1); });
$("lightbox-stage").addEventListener("click", (e) => { if (e.target.id === "lightbox-stage") closeLightbox(); });
document.addEventListener("keydown", (e) => {
  if (lightboxNode.getAttribute("aria-hidden") === "false") {
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") showPhoto(lightboxIndex - 1);
    if (e.key === "ArrowRight") showPhoto(lightboxIndex + 1);
  } else if (e.key === "Escape") closePanel();
});
document.querySelectorAll(".kind-chip").forEach((chip) =>
  chip.addEventListener("click", () => {
    kindFilter = chip.dataset.kind;
    document.querySelectorAll(".kind-chip").forEach((c) => c.classList.toggle("is-active", c === chip));
    render({ fit: true });
  }),
);

fetch("./data/places.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((d) => {
    places = d.places;
    window.__updated = d.updated;
    render({ fit: true });
    const id = decodeURIComponent(location.hash.slice(1));
    const p = id && places.find((x) => x.id === id);
    if (p) openPanel(p, { push: false });
  });
