# Nightshift API
1. cp .env.example .env and fill GROQ_API_KEY, DATABASE_URL, TELEGRAM_*
2. cp profile/master-profile.example.json profile/master-profile.json and fill with verified facts only
3. npm install && npm run start:dev
Message your bot /start to get TELEGRAM_CHAT_ID. Endpoints: GET /jobs?status=queued, GET /stats, POST /jobs/:id/approve|skip|applied
Deploy: Railway, add Postgres plugin, set the same env vars, start command: npm run build && npm run start:prod
