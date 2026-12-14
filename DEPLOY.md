# Deployment & Play Store Release Guide ($0 Extra Cost Stack)

## 1. Local Full-Stack Development
```bash
# 1. Start local PostgreSQL & Redis (free via Docker)
docker compose up -d

# 2. Install & build all workspace packages
npm install
npm run build

# 3. Run backend (port 3001) & web frontend (port 5173)
npm run dev --workspace=@mrg/server
npm run dev --workspace=@mrg/web
```

---

## 2. Deploy Web + Backend to Vercel (Existing Paid Plan)
1. **Provision Free Databases via Vercel Marketplace:**
   - Add **Upstash Redis** (Free Tier) to your Vercel project $\to$ injects `REDIS_URL`.
   - Add **Neon** or **Supabase** (Free Tier) to your Vercel project $\to$ injects `DATABASE_URL`.
2. **Run Initial SQL Migration:**
   - Execute `packages/database/migrations/001_init.sql` against your Neon/Supabase Postgres database.
3. **Set Environment Variables in Vercel Project Settings:**
   - `JWT_SECRET`: a strong random 64-char secret.
   - `PUBLIC_WS_URL`: `wss://<your-vercel-domain>/ws`
4. **Deploy:**
   ```bash
   npx vercel --prod
   ```

---

## 3. Package Android App Bundle (`.aab`) for Google Play Store
1. Set `VITE_API_URL=https://<your-vercel-domain>` in `apps/web/.env.production`.
2. Build web assets & sync Capacitor Android project:
   ```bash
   npm run build --workspace=@mrg/web
   npx cap add android   # first time only (run inside apps/web)
   npx cap sync android
   npx cap open android  # opens Android Studio to generate signed .aab
   ```
3. In Android Studio: **Build > Generate Signed Bundle / APK > Android App Bundle (`.aab`)**, then upload to **Google Play Console**.
