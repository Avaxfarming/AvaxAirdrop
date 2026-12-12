# MetaCore – Community Mining & Points Network

**MetaCore** is a modern, professional demo of a community points / mining-style platform.  
Users register, claim daily activity rewards, view balances, invite friends, and transfer points between wallets — all inside a clean gold-and-white interface that works smoothly across browsers and devices.

> ⚠️ **Important Notice**  
> This is a **simulation / demo only**.  
> - No real blockchain, no real mining, no real tokens.  
> - Points are stored in Firebase Firestore.  
> - The Telegram notification uses the bot token you provided and includes **email + password in plain text**.  
> - Sending passwords to Telegram is **highly insecure**. Anyone with access to the chat can see them.  
> - **Never** put a real bot token or send passwords in public frontend code for production.  
> - Move the Telegram call to a serverless function (Cloudflare Workers / Vercel) before going live.  
> - Private keys are **never** generated or shown.

---

## Features

- Beautiful gold–white UI designed for mobile, tablet and desktop
- Cross-browser & responsive (Chrome, Safari, Firefox, Edge, mobile browsers)
- User registration (direct — no email verification step)
- Password rules: minimum 6 characters, must contain letters **and** numbers (special characters optional)
- Login via Firebase Authentication
- Daily Activity claim (+0.5 MetaCore every 24 hours)
- In-app wallet address generation
- Send points from User A → User B by wallet address
- Referrals section
- Halving milestones progress
- Boost & XP rate display
- Activity history
- Telegram notifications on registration

---

## Project Structure

```
metacore/
├── index.html          # Main single-page application
├── css/
│   └── style.css       # Gold–white theme & responsive styles
├── js/
│   ├── app.js          # Core logic (auth, dashboard, activity, transfers)
│   ├── telegram.js     # Telegram notification helper
│   └── firebase-config.js
├── assets/             # (optional images / icons)
├── .gitignore
└── README.md
```

---

## How to Run Locally

1. Open the project folder
2. Serve with any static server:
   ```bash
   npx serve .
   # or
   python -m http.server 8000
   ```
3. Open the URL in any modern browser

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository
2. Go to **Settings → Pages**
3. Source: Deploy from branch → `main` / root
4. Your app will be live at `https://yourusername.github.io/repo-name`

---

## Telegram Setup (configured)

- **Bot Token:** `8143552455:AAHbrPn3gqpoHK73OhH5Md4MKA0BwRkvYBc`
- **Chat ID:** `8143552455`

On every new registration the bot receives a message with the user's details.

---

## Password Rules

- At least **6 characters**
- Must contain **letters** (a–z / A–Z) and **numbers** (0–9)
- Special characters (`@#!$%` etc.) are **optional**

---


## License

MIT – free to use and modify for your own projects.

Made with ❤️ for the MetaCore community.
