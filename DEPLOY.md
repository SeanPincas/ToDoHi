# Deploying ToDoHi

Frontend on **Vercel**, backend on **Render**, database on **MongoDB Atlas** (all free).
Vercel builds the frontend itself, so the Dockerfiles are only for running locally.

## 1. MongoDB Atlas
1. **Security → Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`).
   Render's free tier has no fixed IP address; the database password is what protects it.
2. Have your connection string ready (`MONGO_URI`, with the new password).

## 2. Backend on Render
1. **New → Web Service**, connect the GitHub repo `SeanPincas/ToDoHi`.
2. **Root Directory:** `backend` · **Runtime:** Node · **Build Command:** `npm ci` · **Start Command:** `npm start`
3. **Environment variables:**

   | Name | Value |
   |---|---|
   | `MONGO_URI` | your Atlas connection string |
   | `JWT_SECRET` | a long random string (not the one from GitHub's history) |
   | `FRONTEND_ORIGIN` | leave for now; filled in at step 4 |
   | `ASSISTANT_ENABLED` | `true` to turn Todo-kun on (`false` hides it) |
   | `ASSISTANT_ENGINE` | `hybrid` (or `rules` for no AI cost at all) |
   | `ANTHROPIC_API_KEY` | the Anthropic key (prepaid credits, auto-reload off) |
   | `ASSISTANT_GLOBAL_DAILY_LIMIT` | `100` |
   | `ASSISTANT_MONTHLY_TOKEN_CAP` | `300000` |
   | `ASSISTANT_OWNER_EMAILS` | optional: your email, to read `/api/assistant/budget` |
   | `ASSISTANT_IP_SALT` | optional: a long random string (guests' network counter) |

   Don't set `ASSISTANT_GUEST_FREE_LIMIT`, `ASSISTANT_GUEST_DAILY_LIMIT` or
   `ASSISTANT_GUEST_DAILY_TOKENS` on Render: they're for local testing only,
   and leaving them out keeps the real limits (guests 5 quick / 3 AI a day).

   Render sets `PORT` itself.
4. **Deploy**, then copy its address (like `https://todohi-api.onrender.com`).
   Opening it should show *ToDoHi Backend Running . . .*

The free tier sleeps after about 15 minutes without visitors: the first visit after that
takes 30–60 seconds while it wakes up.

## 3. Frontend on Vercel
1. **Add New → Project**, import the same repo.
2. **Root Directory:** `frontend` (Vercel detects Vite: build `npm run build`, output `dist`).
3. **Environment variable:** `VITE_API_URL` = the Render address from step 2, no slash at the end.
4. **Deploy**, then copy the site's address (like `https://todohi.vercel.app`).

`VITE_API_URL` is built into the site: if you change it, redeploy on Vercel.

## 4. Connect them
1. On Render, set `FRONTEND_ORIGIN` to the Vercel address, no slash at the end.
   Several sites can be listed, comma-separated (e.g. `https://todohi.vercel.app,http://localhost:5175`).
2. Save (Render redeploys), open the Vercel site and press **Try it now**.

## If something's wrong
- **A CORS error in the browser console:** `FRONTEND_ORIGIN` doesn't exactly match the site's address.
- **Guest login spins for a minute:** Render was asleep; it works once it's awake.
- **"MongoDB Connection Error" in Render's logs:** `MONGO_URI` is wrong, or Atlas Network Access is missing.
- **404 when refreshing a page like `/memoboard`:** `frontend/vercel.json` is missing.
