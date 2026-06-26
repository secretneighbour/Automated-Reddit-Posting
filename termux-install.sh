#!/bin/bash

# --- Reddit News Bot Termux/Android Installer ---
# This script makes it painless to set up and run the bot on Termux/Android.

echo "============================================="
echo "  Reddit News Bot - Android/Termux Setup"
echo "============================================="

# 1. Check if running inside Termux
if [ -d "/data/data/com.termux" ]; then
    echo "[+] Termux environment detected!"
    
    # Check if node is installed
    if ! command -v node &> /dev/null; then
        echo "[*] Node.js is not installed. Installing nodejs..."
        pkg update -y
        pkg install nodejs -y
    else
        echo "[+] Node.js is already installed: $(node -v)"
    fi
else
    echo "[!] Non-Termux environment detected. Running standard installer."
fi

# 2. Install NPM dependencies
echo "[*] Installing dependencies..."
npm install

# 3. Compile the frontend production build
echo "[*] Building the frontend app (Vite production build)..."
npm run build

echo ""
echo "============================================="
echo "       SETUP COMPLETED SUCCESSFULLY!"
echo "============================================="
echo "The application is now fully built and self-contained."
echo "You can host BOTH the frontend and backend on a SINGLE port (3001)!"
echo ""
echo "To start the bot server, simply run:"
echo "  node server.js"
echo ""
echo "To customized the port (e.g. 8080):"
echo "  PORT=8080 node server.js"
echo ""
echo "Once started, open this URL in your Android browser:"
echo "  http://localhost:3001"
echo "============================================="
