# Reddit News Bot

**Repository:** [https://github.com/secretneighbour/Automated-Reddit-Posting](https://github.com/secretneighbour/Automated-Reddit-Posting)

This directory contains the dedicated Node.js backend server for the Reddit News Bot application. This server handles all communication with external services like the Reddit API and RSS feeds, making the application self-contained and reliable.

## Why this architecture?

-   **Reliability:** The app no longer depends on public, third-party proxy services that can be slow or unavailable.
-   **Performance:** A dedicated backend handles network requests efficiently.
-   **No CORS Issues:** By moving all external API calls to the server, we completely eliminate browser-based Cross-Origin Resource Sharing (CORS) problems.

## Setup and Installation

### 1. Navigate to Project Directory

Open your terminal or command prompt and navigate into the main project directory.

### 2. Install Dependencies

Run the following command to install the required packages (express, cors, node-fetch).

```bash
npm install
```

### 3. Build & Run (Single Port Production Mode)

This application can bundle both the backend and frontend together into a high-performance single-port service. Perfect for lightweight environments like Android and Termux!

```bash
# 1. Build the React frontend
npm run build

# 2. Start the unified server (hosts both backend & frontend on port 3001)
npm start
```

Once started, open `http://localhost:3001` in your web browser.

---

## 📱 Run on Android & Termux

You can easily run and host this bot 24/7 on your Android device using **Termux**!

### 1. Initial Termux Setup
Install Termux from F-Droid (or GitHub Releases), open it and run:
```bash
pkg update -y
pkg install git nodejs -y
```

### 2. Clone and Setup the Bot
```bash
# Clone the repository
git clone https://github.com/secretneighbour/Reddit-news-bot.git
cd Reddit-news-bot

# Run the automated installer script
sh termux-install.sh
```

### 3. Start the Server
```bash
sh termux-start.sh
```

Once started, open your Android Chrome/Firefox browser and visit:
`http://localhost:3001`

---

## How to Use

1. Start the server (using `node server.js` or `sh termux-start.sh`).
2. Open `http://localhost:3001` in your browser.
3. Configure your Reddit API credentials in the **Settings** tab.
4. Start the bot from the **Dashboard**.
