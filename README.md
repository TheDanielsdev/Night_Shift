# Nightshift

Finds jobs worldwide, scores and tailors your CV with Groq, and queues each application for one-tap approval in Telegram and the dashboard.

    nightshift/
      web/   Next.js dashboard (port 3000, mock data for now)
      api/   NestJS backend (port 4000)

## First run
1. `npm install` then `npm run install:all`
2. `cp api/.env.example api/.env` and fill in GROQ_API_KEY, DATABASE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
3. `cp api/profile/master-profile.example.json api/profile/master-profile.json` and fill in verified facts only
4. `npm run dev` runs both. Dashboard: http://localhost:3000, API: http://localhost:4000/stats

To see the UI alone, skip steps 2 and 3 and run `npm --prefix web run dev`.
