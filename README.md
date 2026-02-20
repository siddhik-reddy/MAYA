# 🔐 FingerLock – Complete Setup Guide

Unlock your laptop from your phone using your fingerprint. Built with Node.js, MongoDB, Socket.io, and WebAuthn.

---

## How It Works

```
Phone (WebAuthn fingerprint) ──► Koyeb Server ──► WebSocket ──► Laptop browser
                                      │
                                  MongoDB stores
                                  fingerprint IDs
```

1. **Laptop** opens the laptop client in a browser → connects to server via WebSocket
2. **Phone** opens the phone client → registers fingerprint using WebAuthn (device biometrics)
3. **To unlock**: Phone scans fingerprint → server verifies → sends `unlock` event to laptop via WebSocket
4. **Laptop** receives the event → screen wakes

---

## Step 1 – Deploy Server to Koyeb

### Option A: Deploy via Koyeb Dashboard (Recommended)

1. Push the `server/` folder to a GitHub repo
2. Go to [koyeb.com](https://koyeb.com) → New Service → GitHub
3. Set:
   - **Build command**: `npm install`
   - **Run command**: `node server.js`
   - **Port**: `3000`
4. Click Deploy → wait ~2 min → copy your URL like `https://fingerlock-xxx.koyeb.app`

### Option B: Deploy via Koyeb CLI

```bash
koyeb app create fingerlock
koyeb service create fingerlock-server \
  --app fingerlock \
  --git github.com/YOUR_USER/YOUR_REPO \
  --git-branch main \
  --ports 3000:http \
  --routes /:3000 \
  --env PORT=3000
```

---

## Step 2 – Set Up the Laptop

### A. Open the Laptop Client

Open `laptop-client/index.html` in Chrome or Edge on your laptop.

> **Important**: Serve it via HTTPS or localhost for WebAuthn to work.
> Quick option: use VS Code Live Server, or run `npx serve laptop-client`

### B. Register the Laptop

1. Enter your Koyeb server URL (e.g. `https://fingerlock-xxx.koyeb.app`)
2. Enter a laptop name
3. Click **Register This Laptop**
4. A popup shows your **Laptop ID** and **Secret Token** — these are auto-saved to localStorage
5. The app connects via WebSocket and shows the lock/unlock status

### C. (Windows) Install the OS-Level Helper

The browser client shows unlock visually, but to actually **unlock the Windows screen** you need the Python helper:

```bash
pip install requests
python windows_helper.py \
  --laptop-id YOUR_LAPTOP_ID \
  --token YOUR_SECRET_TOKEN \
  --server https://fingerlock-xxx.koyeb.app
```

This polls the server every 3 seconds. When it sees the lock state change to `unlocked`, it triggers Windows screen wake.

> **Why can't the browser do this?** Browsers are sandboxed and cannot call Windows APIs. The Python helper bridges this gap. For full auto-unlock without user password, consider running the laptop in auto-login mode and using this to control the screensaver lock.

---

## Step 3 – Set Up the Phone

### A. Open the Phone Client

Host `phone-client/index.html` as a static site — options:

**Option 1**: Add it to Koyeb (put it in `server/public/phone/index.html` and add `app.use('/phone', express.static('public/phone'))` to server.js)

**Option 2**: Use GitHub Pages — push `phone-client/` to a GitHub repo and enable Pages

**Option 3**: Use Netlify Drop — drag `phone-client/index.html` to [netlify.com/drop](https://netlify.com/drop)

> **Must be HTTPS** — WebAuthn requires HTTPS on the phone.

### B. Configure the Phone App

1. Open the phone app in your mobile browser (Chrome on Android, Safari on iOS)
2. Go to **Settings** tab
3. Enter your Koyeb server URL
4. Enter your **Laptop ID** (shown on laptop client screen, tap Copy)
5. Tap **Save & Connect**

### C. Register Your Fingerprint

1. Go to **Fingerprints** tab
2. Enter a label (e.g. "Right Thumb")
3. Tap **+ Register Fingerprint**
4. Your phone will prompt for biometric (fingerprint or Face ID)
5. Done! The fingerprint credential is stored in MongoDB

---

## Step 4 – Daily Use

### Unlock:
1. Open the phone app
2. Tap **Unlock Laptop**
3. Authenticate with your fingerprint
4. Laptop unlocks within 1–2 seconds

### Lock:
1. Open the phone app
2. Tap **🔒 Lock Now**
3. Laptop locks immediately

---

## How Permission Works (Security Model)

```
Phone registers fingerprint
       │
       ▼
WebAuthn creates a key pair on the phone's Secure Enclave
- Private key: NEVER leaves the phone hardware
- Public key + credential ID: stored in MongoDB
       │
       ▼
When unlocking:
Phone signs a challenge with the private key
       │
       ▼
Server verifies the signature matches the stored credential
(This proves the physical phone owner authorized the unlock)
       │
       ▼
Server emits `unlock` event to the laptop via WebSocket
       │
       ▼
Laptop screen unlocks
```

**The laptop grants permission by:**
1. Running the laptop client and connecting to the server with its **Secret Token**
2. The server only sends unlock events to authenticated laptops
3. A laptop can only be unlocked if it's running and connected — it cannot be unlocked remotely when off

---

## File Structure

```
fingerlock/
├── server/
│   ├── server.js          ← Koyeb backend (Node.js + Express + Socket.io + MongoDB)
│   └── package.json
├── laptop-client/
│   ├── index.html         ← Open this in Chrome on your laptop
│   └── windows_helper.py  ← Optional: actual Windows screen lock/unlock
├── phone-client/
│   └── index.html         ← Host this on HTTPS, open on phone
└── koyeb.yaml             ← Koyeb deployment config
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "WebAuthn not supported" | Use Chrome on Android or Safari on iOS |
| "Cannot reach server" | Check your Koyeb URL, make sure service is running |
| Laptop shows offline | Browser tab must be open and connected to internet |
| Fingerprint fails | Delete and re-register the fingerprint |
| CORS errors | Verify your Koyeb URL doesn't have a trailing slash |
| Windows doesn't unlock | Run windows_helper.py and check for errors |

---

## MongoDB Collections

- **devices** — registered laptops (id, name, secretToken, locked state)
- **fingerprints** — WebAuthn credential IDs per laptop

Your MongoDB connection string is already configured in `server.js`.
