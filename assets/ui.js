/* =========================================================================
   UI COMPONENTS: photos + lightbox, officials chart, hotline list,
   empty states, and entrance animations. Loaded before app.js; functions run
   only after app.js has set up `state`, `t`, `bi`, `ICONS` and `escapeHtml`.
   ========================================================================= */

function renderEmptyState(iconName, message) {
  return `
    <div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">${ICONS[iconName] || ICONS.services}</span>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

const NEW_POST_WINDOW_MS = 48 * 60 * 60 * 1000;

function isRecentPost(ann) {
  const age = Date.now() - Number(ann.timestampMs || 0);
  return Boolean(ann.timestampMs) && age >= 0 && age < NEW_POST_WINDOW_MS;
}

/* -------------------------------------------------------------------------
   Photos: every photo is a button that opens the lightbox. Buttons sharing a
   `group` can be swiped through together.
   ------------------------------------------------------------------------- */
function renderPhotoButton({ url, alt, imgClass, group, fallback, hideOnError }) {
  return `<button type="button" class="photo-btn" data-photo="${escapeHtml(url)}" data-photo-group="${escapeHtml(group || "")}" data-photo-alt="${escapeHtml(alt)}" ${hideOnError ? "data-hide-on-error" : ""} aria-label="${escapeHtml(`${t("photoOpenAria")}: ${alt}`)}"><img src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="${imgClass}" />${fallback || ""}</button>`;
}

function bindPhotoButtons(root) {
  root.querySelectorAll(".photo-btn").forEach((btn) => {
    const img = btn.querySelector("img");
    btn.addEventListener("click", () => {
      const group = btn.dataset.photoGroup;
      const items = group
        ? Array.from(root.querySelectorAll(".photo-btn:not(:disabled)")).filter((b) => b.dataset.photoGroup === group)
        : [btn];
      openLightbox(items.map((b) => ({ url: b.dataset.photo, alt: b.dataset.photoAlt })), items.indexOf(btn));
    });
    img.addEventListener("error", () => {
      btn.disabled = true;
      img.style.display = "none";
      if (btn.hasAttribute("data-hide-on-error")) {
        btn.parentElement.style.display = "none";
      } else if (img.nextElementSibling) {
        img.nextElementSibling.style.display = "flex";
      }
    });
  });
}

const lightbox = { el: null, items: [], index: 0, touchX: null };

function isLightboxOpen() {
  return Boolean(lightbox.el && lightbox.el.open);
}

function ensureLightbox() {
  if (lightbox.el) return lightbox.el;
  const el = document.createElement("dialog");
  el.className = "lightbox";
  el.innerHTML = `
    <img class="lightbox-img" alt="" referrerpolicy="no-referrer" />
    <p class="lightbox-caption"></p>
    <span class="lightbox-count tabular-nums"></span>
    <button type="button" class="lightbox-btn is-close">${ICONS.close}</button>
    <button type="button" class="lightbox-btn is-prev">&#8249;</button>
    <button type="button" class="lightbox-btn is-next">&#8250;</button>
  `;
  document.body.appendChild(el);
  el.querySelector(".is-close").addEventListener("click", () => el.close());
  el.querySelector(".is-prev").addEventListener("click", () => stepLightbox(-1));
  el.querySelector(".is-next").addEventListener("click", () => stepLightbox(1));
  el.addEventListener("click", (e) => { if (e.target === el) el.close(); });
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") stepLightbox(-1);
    if (e.key === "ArrowRight") stepLightbox(1);
  });
  el.addEventListener("touchstart", (e) => {
    lightbox.touchX = e.touches.length === 1 ? e.touches[0].clientX : null;
  }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (lightbox.touchX === null) return;
    const dx = e.changedTouches[0].clientX - lightbox.touchX;
    lightbox.touchX = null;
    if (Math.abs(dx) > 45) stepLightbox(dx < 0 ? 1 : -1);
  });
  lightbox.el = el;
  return el;
}

function showLightboxItem() {
  const { el, items, index } = lightbox;
  const item = items[index];
  const img = el.querySelector(".lightbox-img");
  /* Show the copy already on screen, then swap in the larger one once loaded */
  img.src = item.url;
  img.alt = item.alt;
  const large = item.url.replace(/([?&]sz=)w\d+/, "$1w1600");
  if (large !== item.url) {
    const loader = new Image();
    loader.referrerPolicy = "no-referrer";
    loader.onload = () => { if (lightbox.items[lightbox.index] === item) img.src = large; };
    loader.src = large;
  }
  el.querySelector(".lightbox-caption").textContent = item.alt;
  el.querySelector(".lightbox-count").textContent = items.length > 1 ? t("photoCounter")(index + 1, items.length) : "";
}

function stepLightbox(delta) {
  const n = lightbox.items.length;
  if (n < 2) return;
  lightbox.index = (lightbox.index + delta + n) % n;
  showLightboxItem();
}

function openLightbox(items, index) {
  const el = ensureLightbox();
  lightbox.items = items;
  lightbox.index = Math.max(0, index);
  el.classList.toggle("is-single", items.length < 2);
  el.querySelector(".is-close").setAttribute("aria-label", t("closeLabel"));
  el.querySelector(".is-prev").setAttribute("aria-label", t("galleryPrevAria"));
  el.querySelector(".is-next").setAttribute("aria-label", t("galleryNextAria"));
  showLightboxItem();
  el.showModal();
}

/* -------------------------------------------------------------------------
   Officials: Punong Barangay first, then Kagawad, then SK / Secretary /
   Treasurer, whatever order the rows have in the sheet.
   ------------------------------------------------------------------------- */
function officialInitials(rawName) {
  const parts = String(rawName || "")
    .replace(/\b(Hon|Kgd|Kagawad|Kap|Sec|Treas|Sk|Mr|Ms|Mrs|Dr|Engr|Atty)\b\.?/gi, "")
    .trim()
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p) && !/^(jr|sr|i{1,3}|iv)\.?$/i.test(p));
  if (parts.length === 0) return "BP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function officialRank(off) {
  const pos = `${(off.position && off.position.en) || ""} ${(off.position && off.position.fil) || ""}`.toLowerCase();
  if (/\bsk\b|sangguniang kabataan/.test(pos)) return 2;
  if (/secretary|kalihim/.test(pos)) return 3;
  if (/treasurer|ingat/.test(pos)) return 4;
  if (/kagawad|councilor/.test(pos)) return 1;
  if (/punong barangay|captain|kapitan/.test(pos)) return 0;
  return 5;
}

function renderOfficialCard(off, featured) {
  const initials = `<span class="official-initials" ${off.photoUrl ? 'style="display:none;"' : ""} aria-hidden="true">${escapeHtml(officialInitials(off.name))}</span>`;
  const photo = off.photoUrl
    ? renderPhotoButton({ url: off.photoUrl, alt: `${off.name}, ${bi(off.position)}`, imgClass: "official-photo", group: "officials", fallback: initials })
    : initials;
  return `
    <article class="official-card ${featured ? "is-captain" : ""}">
      <div class="official-portrait">${photo}</div>
      <div class="official-body">
        <p class="official-role">${escapeHtml(bi(off.position))}</p>
        <h3 class="official-name">${escapeHtml(off.name)}</h3>
        ${bi(off.committee) ? `<p class="official-committee">${escapeHtml(bi(off.committee))}</p>` : ""}
        ${bi(off.location) ? `<p class="official-meta"><span class="sr-only">${t("officeLocLabel")}</span>${ICONS.place}<span>${escapeHtml(bi(off.location))}</span></p>` : ""}
        ${off.officePhone ? `<p class="official-meta tabular-nums"><span class="sr-only">${t("officePhoneLabel")}</span>${ICONS.emergency}<span>${escapeHtml(off.officePhone)}</span></p>` : ""}
      </div>
    </article>
  `;
}

function renderOfficialsMarkup(officials) {
  const ranked = officials.map((off) => ({ off, rank: officialRank(off) }));
  const captain = ranked.find((r) => r.rank === 0);
  const rest = ranked.filter((r) => r !== captain).sort((a, b) => a.rank - b.rank);
  const groups = [
    { title: t("officialsKagawad"), list: rest.filter((r) => r.rank === 1) },
    { title: t("officialsStaff"), list: rest.filter((r) => r.rank >= 2 && r.rank <= 4) },
    { title: t("officialsOthers"), list: rest.filter((r) => r.rank === 0 || r.rank === 5) }
  ].filter((g) => g.list.length > 0);
  return `
    ${captain ? renderOfficialCard(captain.off, true) : ""}
    ${groups.map((g) => `
      <h3 class="officials-group-title">${g.title}</h3>
      <div class="officials-grid">${g.list.map((r) => renderOfficialCard(r.off, false)).join("")}</div>
    `).join("")}
  `;
}

/* -------------------------------------------------------------------------
   Emergency hotlines
   ------------------------------------------------------------------------- */
function hotlineType(hl) {
  if (hl.tel === "911") return "national";
  const s = `${hl.id} ${(hl.name && hl.name.fil) || ""} ${(hl.name && hl.name.en) || ""}`.toLowerCase();
  if (/pnp|pulis|police/.test(s)) return "police";
  if (/bfp|bumbero|\bfire\b|sunog/.test(s)) return "fire";
  if (/drrmo|rescue|sakuna|disaster/.test(s)) return "rescue";
  if (/health|kalusugan|ambulan|medical|ospital|hospital|klinika/.test(s)) return "medical";
  if (/barangay|tanod|bpat/.test(s)) return "barangay";
  return "city";
}

const HOTLINE_ICONS = { national: "emergency", police: "police", fire: "fire", rescue: "rescue", medical: "medical", barangay: "home", city: "building" };

function renderHotlinesMarkup(hotlines) {
  return `
    <ul class="hotline-list">
      ${hotlines.map((hl) => {
        const type = hotlineType(hl);
        return `
          <li class="hotline-row is-${type}">
            <span class="hotline-icon">${ICONS[HOTLINE_ICONS[type]]}</span>
            <div class="hotline-info">
              <span class="hotline-type">${t("hotlineTypes")[type]}</span>
              <h3 class="hotline-name">${escapeHtml(bi(hl.name))}</h3>
              <p class="hotline-desc">${escapeHtml(bi(hl.desc))}</p>
              <p class="hotline-number tabular-nums">${escapeHtml(hl.display)}</p>
            </div>
            <a href="tel:${escapeHtml(hl.tel)}" class="hotline-call tabular-nums" aria-label="${escapeHtml(`${t("callNow")} ${bi(hl.name)}, ${hl.display}`)}">
              ${ICONS.emergency}<span>${escapeHtml(hl.display)}</span>
            </a>
          </li>
        `;
      }).join("")}
    </ul>
  `;
}

/* -------------------------------------------------------------------------
   Entrance animation. Runs only when a page is opened, never on the redraws
   that follow a data refresh or a filter tap. Content is hidden only while an
   observer is there to show it again.
   ------------------------------------------------------------------------- */
let revealObserver = null;

function playViewEntrance(viewChanged) {
  if (!viewChanged) return;
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const main = document.getElementById("app-main");
  main.classList.remove("is-entering");
  void main.offsetWidth;
  main.classList.add("is-entering");
  /* Drop the class when done, or every later redraw would replay the entrance */
  setTimeout(() => main.classList.remove("is-entering"), 300);

  if (revealObserver) revealObserver.disconnect();
  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.remove("is-waiting");
      revealObserver.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -6% 0px" });
  const fold = window.innerHeight;
  const mainTop = main.getBoundingClientRect().top;
  main.querySelectorAll(".section-block").forEach((el) => {
    if (el.getBoundingClientRect().top - mainTop < fold) return;
    el.classList.add("reveal", "is-waiting");
    revealObserver.observe(el);
  });
}

/* -------------------------------------------------------------------------
   Press feedback. CSS dips a control while it is held; this eases it back on
   release. Many taps redraw their own button, so when the tapped element is
   gone the ease-back plays on its replacement instead.
   ------------------------------------------------------------------------- */
const PRESSABLE = "button, .btn, .quick-tile, .hotline-call, .urgent-link, .drawer-link, .dropdown-link, .nav-trigger, .search-result-item, .bottom-tab";
const FILTER_ATTRS = ["data-project-filter", "data-bfdp-filter", "data-safety-tab", "data-report-tab"];
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

function findRedrawn(el) {
  if (el.isConnected) return el;
  if (el.id) return document.getElementById(el.id);
  const attr = FILTER_ATTRS.find((a) => el.hasAttribute(a));
  if (attr) return document.querySelector(`[${attr}="${CSS.escape(el.getAttribute(attr))}"]`);
  if (el.classList.contains("bottom-tab")) return document.querySelector(`.bottom-tab[href="${CSS.escape(el.getAttribute("href"))}"]`);
  return null;
}

/* iOS Safari only applies :active styles when a touch listener exists */
document.addEventListener("touchstart", () => {}, { passive: true });

document.addEventListener("click", (e) => {
  const pressed = e.target.closest && e.target.closest(PRESSABLE);
  if (!pressed || pressed.classList.contains("photo-btn")) return;
  if (!pressed.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  /* Wait out the redraw (tab links redraw one task later, on hashchange) */
  setTimeout(() => requestAnimationFrame(() => {
    const el = findRedrawn(pressed);
    if (!el) return;
    const target = el.classList.contains("bottom-tab") ? el.querySelector("svg") : el;
    target.animate({ scale: [0.95, 1] }, { duration: 260, easing: EASE_OUT });
    if (!FILTER_ATTRS.some((a) => el.hasAttribute(a))) return;
    let next = el.closest(".filter-bar").nextElementSibling;
    for (; next; next = next.nextElementSibling) {
      next.animate({ opacity: [0, 1], transform: ["translateY(8px)", "none"] }, { duration: 260, easing: EASE_OUT });
    }
  }), 0);
}, true);
