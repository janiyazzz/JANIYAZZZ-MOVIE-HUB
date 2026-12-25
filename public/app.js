const $ = (s) => document.querySelector(s);
const grid = $("#movieGrid");
let movies = [];
let editingId = null;
let adminMovies = [];

$("#yearNow").textContent = new Date().getFullYear();

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function safeImage(url) {
  try { const u = new URL(url); return ["http:", "https:"].includes(u.protocol) ? u.href : ""; }
  catch { return ""; }
}
async function api(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function movieCard(m) {
  const poster = safeImage(m.poster) || "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=700";
  return `<article class="movie-card" data-id="${m.id}" tabindex="0" role="button" aria-label="View ${escapeHTML(m.title)}">
    <div class="movie-image"><img loading="lazy" src="${escapeHTML(poster)}" alt="${escapeHTML(m.title)} poster" onerror="this.src='https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=700'">
    ${m.featured ? '<span class="featured-tag">FEATURED</span>' : ''}${m.rating != null ? `<span class="rating">★ ${Number(m.rating).toFixed(1)}</span>` : ''}</div>
    <div class="movie-info"><h3>${escapeHTML(m.title)}</h3><p>${escapeHTML(m.year)} <span>•</span> ${escapeHTML(m.genre)}</p></div></article>`;
}
function renderMovies() {
  let list = [...movies];
  const sort = $("#sort").value;
  if (sort === "newest") list.sort((a,b) => b.year-a.year);
  if (sort === "rating") list.sort((a,b) => (b.rating ?? -1)-(a.rating ?? -1));
  if (sort === "az") list.sort((a,b) => a.title.localeCompare(b.title));
  grid.innerHTML = list.map(movieCard).join("") || "";
  $("#resultCount").textContent = `${list.length} ${list.length === 1 ? "TITLE" : "TITLES"} FOUND`;
  $("#empty").classList.toggle("hidden", list.length !== 0);
}
async function loadMovies() {
  grid.innerHTML = '<div class="loading">Loading your movie collection…</div>';
  try {
    const params = new URLSearchParams({ q: $("#search").value, genre: $("#genre").value });
    movies = await api(`/api/movies?${params}`);
    renderMovies();
  } catch (e) { grid.innerHTML = `<div class="loading">${escapeHTML(e.message)}</div>`; }
}
async function loadGenres() {
  const genres = await api("/api/genres");
  $("#genre").innerHTML = '<option value="">All genres</option>' + genres.map(g => `<option value="${escapeHTML(g)}">${escapeHTML(g)}</option>`).join("");
}
function renderCommunity(m) {
  $("#communityRating").textContent = m.community_rating != null ? `★ ${Number(m.community_rating).toFixed(1)} / 10` : "★ No ratings yet";
  $("#ratingCount").textContent = `${m.rating_count || 0} ${(m.rating_count || 0) === 1 ? "rating" : "ratings"}`;
  $("#likeCount").textContent = m.like_count || 0;
  $("#likeLabel").textContent = m.liked_by_me ? "Liked" : "Like";
  $("#likeButton").classList.toggle("is-liked", !!m.liked_by_me);
  $("#likeButton").setAttribute("aria-pressed", String(!!m.liked_by_me));
  $("#ratingButtons").innerHTML = Array.from({length:10}, (_,i) => {
    const value = i + 1, active = value <= (m.my_rating || 0);
    return `<button type="button" class="rate-choice ${active ? "selected" : ""}" data-rating="${value}" aria-label="Rate ${value} out of 10" aria-pressed="${active}">${value}</button>`;
  }).join("");
  $("#interactionNote").textContent = m.my_rating ? `You rated this ${m.my_rating}/10. You can update your rating anytime.` : "Your rating and like are saved on this browser.";
}
async function refreshCurrentMovie(id) {
  await loadMovies();
  const fresh = movies.find(x => String(x.id) === String(id));
  if (fresh) renderCommunity(fresh);
}
$("#likeButton").addEventListener("click", async () => {
  const id = $("#movieModal").dataset.movieId;
  if (!id) return;
  try {
    const result = await api(`/api/movies/${id}/like`, { method:"POST", body:"{}" });
    $("#likeCount").textContent = result.like_count;
    $("#likeLabel").textContent = result.liked ? "Liked" : "Like";
    $("#likeButton").classList.toggle("is-liked", result.liked);
    $("#likeButton").setAttribute("aria-pressed", String(result.liked));
    const movie = movies.find(x => String(x.id) === String(id));
    if (movie) { movie.liked_by_me = result.liked; movie.like_count = result.like_count; }
  } catch (e) { $("#interactionNote").textContent = e.message; }
});
$("#ratingButtons").addEventListener("click", async e => {
  const button = e.target.closest("[data-rating]");
  const id = $("#movieModal").dataset.movieId;
  if (!button || !id) return;
  try {
    await api(`/api/movies/${id}/rating`, { method:"POST", body:JSON.stringify({ rating:Number(button.dataset.rating) }) });
    await refreshCurrentMovie(id);
  } catch (err) { $("#interactionNote").textContent = err.message; }
});
function openMovie(id) {
  const m = movies.find(x => String(x.id) === String(id));
  if (!m) return;
  $("#movieModal").dataset.movieId = String(m.id);
  $("#detailPoster").src = safeImage(m.poster) || "";
  $("#detailPoster").alt = `${m.title} poster`;
  $("#detailTitle").textContent = m.title;
  $("#detailMeta").textContent = `${m.year}  •  ${m.genre}${m.rating != null ? `  •  ★ ${Number(m.rating).toFixed(1)}/10` : ""}`;
  $("#detailSynopsis").textContent = m.synopsis || "No synopsis has been added yet.";
  renderCommunity(m);
  const link = $("#trailerLink");
  if (m.trailer_url) { link.href = m.trailer_url; link.classList.remove("hidden"); }
  else { link.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(m.title + " official trailer")}`; link.classList.remove("hidden"); }
  $("#movieModal").classList.remove("hidden");
}
grid.addEventListener("click", e => { const card = e.target.closest(".movie-card"); if (card) openMovie(card.dataset.id); });
grid.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches(".movie-card")) { e.preventDefault(); openMovie(e.target.dataset.id); } });
let searchTimer;
$("#search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadMovies, 250); });
$("#genre").addEventListener("change", loadMovies);
$("#sort").addEventListener("change", renderMovies);
document.addEventListener("click", e => {
  const target = e.target.closest("[data-close]");
  if (target) $(`#${target.dataset.close}`).classList.add("hidden");
});
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll(".modal").forEach(m => m.classList.add("hidden")); });

$("#adminOpen").addEventListener("click", async () => {
  $("#adminModal").classList.remove("hidden");
  try { await api("/api/admin/check"); showManage(); } catch { showLogin(); }
});
function showLogin() { $("#loginView").classList.remove("hidden"); $("#manageView").classList.add("hidden"); }
async function showManage() { $("#loginView").classList.add("hidden"); $("#manageView").classList.remove("hidden"); await loadAdminMovies(); }
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#loginMessage").textContent = "";
  const form = new FormData(e.currentTarget);
  try {
    await api("/api/admin/login", { method:"POST", body:JSON.stringify({ username:form.get("username"), password:form.get("password") }) });
    e.currentTarget.reset(); await showManage();
  } catch (err) { $("#loginMessage").textContent = err.message; }
});
$("#logoutBtn").addEventListener("click", async () => { await api("/api/admin/logout", { method:"POST", body:"{}" }); showLogin(); });
async function loadAdminMovies() {
  adminMovies = await api("/api/movies");
  $("#adminList").innerHTML = adminMovies.map(m => `<div class="admin-item"><div><strong>${escapeHTML(m.title)}</strong><br><small>${m.year} · ${escapeHTML(m.genre)}</small></div><div class="admin-actions"><button data-edit="${m.id}">Edit</button><button class="delete" data-delete="${m.id}">Delete</button></div></div>`).join("");
}
function resetMovieForm() { editingId = null; $("#movieForm").reset(); $("#saveMovie").textContent = "Add movie ↗"; $("#cancelEdit").classList.add("hidden"); }
$("#cancelEdit").addEventListener("click", resetMovieForm);
$("#adminList").addEventListener("click", async e => {
  const edit = e.target.dataset.edit, del = e.target.dataset.delete;
  if (edit) {
    const m = adminMovies.find(x => String(x.id) === edit); if (!m) return;
    editingId = m.id;
    for (const [key,value] of Object.entries(m)) {
      const field = $("#movieForm").elements.namedItem(key);
      if (field && field.type === "checkbox") field.checked = !!value;
      else if (field) field.value = value ?? "";
    }
    $("#saveMovie").textContent = "Save changes ↗"; $("#cancelEdit").classList.remove("hidden");
  }
  if (del && confirm("Delete this movie from the catalog?")) {
    try { await api(`/api/admin/movies/${del}`, { method:"DELETE" }); await loadAdminMovies(); await loadGenres(); await loadMovies(); }
    catch (err) { alert(err.message); }
  }
});
$("#movieForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#adminMessage").textContent = "";
  const form = new FormData(e.currentTarget);
  const payload = Object.fromEntries(form.entries());
  payload.featured = form.has("featured");
  try {
    await api(editingId ? `/api/admin/movies/${editingId}` : "/api/admin/movies", { method:editingId ? "PUT" : "POST", body:JSON.stringify(payload) });
    resetMovieForm(); $("#adminMessage").textContent = "Saved successfully.";
    await loadAdminMovies(); await loadGenres(); await loadMovies();
  } catch (err) { $("#adminMessage").textContent = err.message; }
});
(async () => { try { await loadGenres(); await loadMovies(); } catch (e) { grid.textContent = e.message; } })();
