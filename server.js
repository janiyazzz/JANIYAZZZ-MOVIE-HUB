require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET || "dev-only-change-this-secret";
const adminUser = process.env.ADMIN_USERNAME || "admin";
const adminPass = process.env.ADMIN_PASSWORD || "ChangeMe-Immediately-123!";

if (isProd && sessionSecret === "dev-only-change-this-secret") {
  throw new Error("Set a strong SESSION_SECRET in production.");
}
if (isProd && adminPass === "ChangeMe-Immediately-123!") {
  throw new Error("Set a unique ADMIN_PASSWORD in production.");
}

const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "movies.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    year INTEGER,
    genre TEXT NOT NULL DEFAULT 'Other',
    rating REAL,
    poster TEXT,
    synopsis TEXT,
    trailer_url TEXT,
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS movie_likes (
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (movie_id, visitor_id)
  );
  CREATE TABLE IF NOT EXISTS movie_ratings (
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 10),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (movie_id, visitor_id)
  );
`);

const count = db.prepare("SELECT COUNT(*) AS n FROM movies").get().n;
if (!count) {
  const seed = [
    ["The Silent Horizon", 2025, "Sci-Fi", 8.1, "https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=700", "A small crew follows a mysterious signal beyond the edge of mapped space.", "https://www.youtube.com/results?search_query=sci+fi+movie+trailers", 1],
    ["Midnight Runway", 2024, "Thriller", 7.6, "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=700", "A night-shift journalist uncovers a story that changes everything.", "https://www.youtube.com/results?search_query=thriller+movie+trailers", 1],
    ["Kingdom of Ashes", 2023, "Fantasy", 8.4, "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=700", "An unlikely alliance sets out to restore a lost kingdom.", "https://www.youtube.com/results?search_query=fantasy+movie+trailers", 0],
    ["Last Light", 2022, "Drama", 7.9, "https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=700", "Two strangers find hope during one unforgettable summer.", "https://www.youtube.com/results?search_query=drama+movie+trailers", 0],
    ["Velocity", 2025, "Action", 7.8, "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=700", "A former driver is pulled into one final high-stakes mission.", "https://www.youtube.com/results?search_query=action+movie+trailers", 1],
    ["Blue Planet", 2021, "Documentary", 9.0, "https://images.unsplash.com/photo-1500375592092-40eb2168fd21?w=700", "A visual journey through extraordinary natural environments.", "https://www.youtube.com/results?search_query=nature+documentary+trailers", 0]
  ];
  const insert = db.prepare("INSERT INTO movies (title,year,genre,rating,poster,synopsis,trailer_url,featured) VALUES (?,?,?,?,?,?,?,?)");
  const tx = db.transaction(rows => rows.forEach(row => insert.run(...row)));
  // Safe, working seed image URLs are assigned below for consistent loading.
  seed[1][4] = "https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=700";
  seed[5][4] = "https://images.unsplash.com/photo-1500375592092-40eb2168fd21?w=700";
  tx(seed);
}

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json({ limit: "30kb" }));
app.use(cookieParser(sessionSecret));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const sessions = new Map();
const tokenFor = username => crypto.createHmac("sha256", sessionSecret).update(username).digest("hex");
function requireAdmin(req, res, next) {
  const token = req.cookies.admin_session;
  const expected = tokenFor(adminUser);
  if (!token || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
    return res.status(401).json({ error: "Admin login required." });
  }
  next();
}
function cleanMovie(body) {
  const title = String(body.title || "").trim().slice(0, 120);
  const year = Number(body.year);
  const genre = String(body.genre || "Other").trim().slice(0, 40);
  const rating = body.rating === "" || body.rating == null ? null : Number(body.rating);
  const poster = String(body.poster || "").trim().slice(0, 500);
  const synopsis = String(body.synopsis || "").trim().slice(0, 1200);
  const trailer = String(body.trailer_url || "").trim().slice(0, 500);
  const featured = body.featured ? 1 : 0;
  if (!title) throw new Error("Movie title is required.");
  if (!Number.isInteger(year) || year < 1888 || year > 2100) throw new Error("Enter a valid release year.");
  if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 10)) throw new Error("Rating must be between 0 and 10.");
  for (const url of [poster, trailer].filter(Boolean)) {
    let parsed; try { parsed = new URL(url); } catch { throw new Error("Poster and trailer must be valid URLs."); }
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only HTTP and HTTPS URLs are allowed.");
  }
  return { title, year, genre, rating, poster, synopsis, trailer_url: trailer, featured };
}

// Give each browser a signed, anonymous visitor ID so likes/ratings persist without exposing accounts.
app.use("/api", (req, res, next) => {
  let visitorId = req.signedCookies.movie_visitor;
  if (!visitorId || typeof visitorId !== "string" || visitorId.length > 80) {
    visitorId = crypto.randomUUID();
    res.cookie("movie_visitor", visitorId, {
      signed: true, httpOnly: true, sameSite: "lax", secure: isProd,
      maxAge: 365 * 24 * 60 * 60 * 1000
    });
  }
  req.visitorId = visitorId;
  next();
});

app.get("/api/movies", (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 80);
  const genre = String(req.query.genre || "").trim().slice(0, 40);
  const rows = db.prepare(`
    SELECT m.*,
      (SELECT COUNT(*) FROM movie_likes l WHERE l.movie_id=m.id) AS like_count,
      EXISTS(SELECT 1 FROM movie_likes l WHERE l.movie_id=m.id AND l.visitor_id=?) AS liked_by_me,
      (SELECT COUNT(*) FROM movie_ratings r WHERE r.movie_id=m.id) AS rating_count,
      (SELECT ROUND(AVG(r.rating),1) FROM movie_ratings r WHERE r.movie_id=m.id) AS community_rating,
      (SELECT r.rating FROM movie_ratings r WHERE r.movie_id=m.id AND r.visitor_id=?) AS my_rating
    FROM movies m
    WHERE (? = '' OR m.title LIKE ? OR m.synopsis LIKE ?)
      AND (? = '' OR m.genre = ?)
    ORDER BY m.featured DESC, m.year DESC, m.title COLLATE NOCASE
  `).all(req.visitorId, req.visitorId, q, `%${q}%`, `%${q}%`, genre, genre);
  res.json(rows);
});
app.post("/api/movies/:id/like", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || !db.prepare("SELECT id FROM movies WHERE id=?").get(id))
    return res.status(404).json({ error: "Movie not found." });
  const existing = db.prepare("SELECT 1 FROM movie_likes WHERE movie_id=? AND visitor_id=?").get(id, req.visitorId);
  if (existing) db.prepare("DELETE FROM movie_likes WHERE movie_id=? AND visitor_id=?").run(id, req.visitorId);
  else db.prepare("INSERT INTO movie_likes (movie_id,visitor_id) VALUES (?,?)").run(id, req.visitorId);
  const like_count = db.prepare("SELECT COUNT(*) AS n FROM movie_likes WHERE movie_id=?").get(id).n;
  res.json({ liked: !existing, like_count });
});
app.post("/api/movies/:id/rating", (req, res) => {
  const id = Number(req.params.id), rating = Number(req.body.rating);
  if (!Number.isSafeInteger(id) || !db.prepare("SELECT id FROM movies WHERE id=?").get(id))
    return res.status(404).json({ error: "Movie not found." });
  if (!Number.isInteger(rating) || rating < 1 || rating > 10)
    return res.status(400).json({ error: "Choose a rating from 1 to 10." });
  db.prepare(`INSERT INTO movie_ratings (movie_id,visitor_id,rating) VALUES (?,?,?)
    ON CONFLICT(movie_id,visitor_id) DO UPDATE SET rating=excluded.rating, created_at=CURRENT_TIMESTAMP`)
    .run(id, req.visitorId, rating);
  const stats = db.prepare("SELECT ROUND(AVG(rating),1) AS community_rating, COUNT(*) AS rating_count FROM movie_ratings WHERE movie_id=?").get(id);
  res.json({ my_rating: rating, ...stats });
});

app.get("/api/genres", (_req, res) => {
  res.json(db.prepare("SELECT DISTINCT genre FROM movies ORDER BY genre").all().map(x => x.genre));
});
app.post("/api/admin/login", rateLimit({ windowMs: 15 * 60_000, limit: 8 }), (req, res) => {
  const username = String(req.body.username || "");
  const password = String(req.body.password || "");
  const a = Buffer.from(username), b = Buffer.from(adminUser);
  const c = Buffer.from(password), d = Buffer.from(adminPass);
  const ok = a.length === b.length && c.length === d.length &&
    crypto.timingSafeEqual(a, b) && crypto.timingSafeEqual(c, d);
  if (!ok) return res.status(401).json({ error: "Incorrect username or password." });
  res.cookie("admin_session", tokenFor(adminUser), {
    httpOnly: true, sameSite: "strict", secure: isProd, maxAge: 8 * 60 * 60 * 1000
  });
  res.json({ ok: true });
});
app.post("/api/admin/logout", (_req, res) => {
  res.clearCookie("admin_session");
  res.json({ ok: true });
});
app.get("/api/admin/check", requireAdmin, (_req, res) => res.json({ ok: true }));
app.post("/api/admin/movies", requireAdmin, (req, res) => {
  try {
    const m = cleanMovie(req.body);
    const result = db.prepare(`INSERT INTO movies (title,year,genre,rating,poster,synopsis,trailer_url,featured)
      VALUES (@title,@year,@genre,@rating,@poster,@synopsis,@trailer_url,@featured)`).run(m);
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.put("/api/admin/movies/:id", requireAdmin, (req, res) => {
  try {
    const m = cleanMovie(req.body);
    const result = db.prepare(`UPDATE movies SET title=@title,year=@year,genre=@genre,rating=@rating,
      poster=@poster,synopsis=@synopsis,trailer_url=@trailer_url,featured=@featured WHERE id=@id`).run({ ...m, id: Number(req.params.id) });
    if (!result.changes) return res.status(404).json({ error: "Movie not found." });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/admin/movies/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM movies WHERE id=?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Movie not found." });
  res.json({ ok: true });
});
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`JANIYAZZZ MOVIES running at http://localhost:${PORT}`));
