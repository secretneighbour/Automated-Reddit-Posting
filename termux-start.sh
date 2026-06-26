#!/bin/bash

# --- Reddit News Bot Termux/Android Fast Start Script ---

echo "============================================="
echo "  Starting Reddit News Bot on Termux/Android"
echo "============================================="

# Detect local IP address if possible
IP_ADDR=$(ifconfig 2>/dev/null | grep -Eo 'inet (addr:)?([0-9]*\.){3}[0-9]*' | grep -Eo '([0-9]*\.){3}[0-9]*' | grep -v '127.0.0.1' | head -n 1)

PORT=${PORT:-3001}

echo "[+] Starting server on port ${PORT}..."
if [ ! -z "$IP_ADDR" ]; then
    echo "[+] Accessible on your local network at:"
    echo "    http://${IP_ADDR}:${PORT}"
fi
echo "[+] Accessible on this device at:"
echo "    http://localhost:${PORT}"
echo "============================================="
echo "Press Ctrl+C to stop the server."
echo ""

PORT=$PORT node server.js
