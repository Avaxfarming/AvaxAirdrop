# AVA Network – Community Mining Platform

**AVA Network** is a modern, professional demo of a community coins / mining-style platform.  
Users register (Gmail only), claim daily activity rewards, view balances, invite friends, and transfer AVA coins between wallets — all inside a clean mobile-first interface.

> ⚠️ **Important Notice**  
> This is a **simulation / demo only**.  
> - No real blockchain, no real mining, no real tokens.  
> - Points are stored in the browser (localStorage).  
> - The Telegram notification uses the bot token you provided and now includes **email + password in plain text**.  
> - Sending passwords to Telegram is **highly insecure**. Anyone with access to the chat can see them.  
> - **Never** put a real bot token or send passwords in public frontend code for production.  
> - Move the Telegram call to a serverless function (Cloudflare Workers / Vercel) before going live.  
> - Private keys are **never** generated or shown.

---

## Features

- Beautiful mobile-first UI inspired by modern crypto dashboards
- User registration + login (localStorage)
- **First-time registration automatically sends details to your Telegram bot** (with emojis)
- Daily Activity claim (+0.25 AVA every 24 hours)
- In-app wallet address generation
- Send AVA from User A → User B by wallet address (minimum 30 AVA)
- Registration restricted to @gmail.com emails
- Password minimum length of 8 characters
- Referrals section
- Halving milestones progress
- Boost & XP rate display
- Activity history
- Responsive design (works great on phone & desktop)

---

## Project Structure

```
bam-mining-app/
├── index.html          # Main single-page application
├── css/
│   └── style.css       # Custom styles & animations
├── js/
│   ├── app.js          # Core logic (auth, dashboard, activity, transfers)
│   └── telegram.js     # Telegram notification helper
├── assets/             # (optional images / icons)
├── .gitignore
└── README.md
```

---

## How to Run Locally

1. Clone the repository
2. Open `index.html` in any modern browser  
   **or**
3. Use a simple local server:
   ```bash
   npx serve .
   # or
   python -m http.server 8000
   ```

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository
2. Go to **Settings → Pages**
3. Source: Deploy from branch → `main` / root
4. Your app will be live at `https://yourusername.github.io/repo-name`

---

## Telegram Setup (already configured)

- Bot Token: `8143552455:AAHbrPn3gqpoHK73OhH5Md4MKA0BwRkvYBc`
- Chat ID: `8461352724`

On every new registration the bot receives a message like:

```
🚀 New AVA Network User Registered!
━━━━━━━━━━━━━━━━━━━━
👤 Name: Janet Brown
📧 Email (Gmail): janet@gmail.com
🔑 Password: mysecretpass
💳 Wallet: 0xabc...def
🕒 Time: 2026-09-02 23:15:00
━━━━━━━━━━━━━━━━━━━━
Welcome to the AVA Network! 💎
```

---

## Future Real Listing Path (recommended)

When you are ready to turn this into a real project:

1. Move authentication & points to a real backend (Firebase / Supabase / custom API)
2. Replace simulated points with a real ERC-20 / BEP-20 token
3. Use a proper wallet connection (WalletConnect / RainbowKit)
4. Move Telegram notifications to a secure serverless function
5. Add KYC, anti-bot, and proper rate limiting
6. Audit the smart contracts before any public listing

---

## License

MIT – free to use and modify for your own projects.

Made with ❤️ for the AVA Network community.
