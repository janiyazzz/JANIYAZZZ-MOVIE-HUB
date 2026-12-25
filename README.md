# JANIYAZZZ MOVIES

A responsive JavaScript movie-discovery catalog with search, genre filters, movie detail pages, trailer links, SQLite storage and a password-protected admin panel.

## Requirements
- Node.js 20 or newer
- npm

## Install and run
1. Extract the project ZIP.
2. Open a terminal in the project folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env`.
5. Change `ADMIN_PASSWORD` and `SESSION_SECRET` in `.env` before exposing the site to the internet.
6. Start the site:
   ```bash
   npm start
   ```
7. Open `http://localhost:3000`.

The SQLite database is created automatically at `data/movies.sqlite` and sample catalog entries are inserted on first run.

## Admin panel
Click **Admin** in the site header. Default local development credentials:
- Username: `admin`
- Password: `ChangeMe-Immediately-123!`

Change these in `.env` before deployment. Never use the sample credentials on a public server.

## Features
- Responsive dark cinema-inspired interface
- Search by movie title or synopsis
- Genre filtering and sorting
- Movie details and external trailer links
- Admin login, add/edit/delete movie records
- SQLite persistence
- Basic security headers, request limits, input validation and HTTP-only admin cookie

## Content and image rights
This is a discovery catalog, not a movie-hosting service. Add only movie metadata, poster artwork and trailer links you are authorized to use. The sample entries are fictional demo records and sample remote images. Replace them with licensed images and verified official trailer links before publishing.

## Production notes
- Set `NODE_ENV=production`.
- Use a long, unique `SESSION_SECRET` and a strong unique admin password.
- Serve behind HTTPS (the admin cookie is marked Secure in production).
- Back up `data/movies.sqlite`.
- For a public launch, add CSRF protection and a stronger persistent session store, and review hosting/provider security settings.
