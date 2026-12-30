# Dirty Dishes — Easy-to-Follow Recipe Studio

A full-stack recipe web app that converts recipe **URLs**, **pasted text**, or **pictures** into clean, scalable cooking pages with **Grams/kg** conversion, **Cook Mode**, **step timers**, **tags**, and **Meal Groups**, backed by a persistent SQLite database.

## Local Development

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API & SQLite DB (`./data/dirty-dishes.db`): `http://localhost:3001`

## Permanent Hosting

### Option 1: Render (1-Click Blueprint with Persistent Disk)
1. Push this repository to GitHub.
2. In [Render](https://render.com), click **New → Blueprint** and select your repo (`render.yaml` is included).
3. *(Optional)* Add `GEMINI_API_KEY` in the service's Environment settings for AI-powered photo OCR and subtitle generation.

### Option 2: Railway / Fly.io / Docker
A `Dockerfile` is included:
- **Build**: `npm install && npm run build`
- **Start**: `npm start`
- **Persistent Volume**: Mount a volume at `/data` and set `DATA_DIR=/data` so your recipes and meal groups persist across redeploys.
