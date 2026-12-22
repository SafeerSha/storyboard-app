# REQly Task Timer Extension (Chrome & Edge)

Automatically tracks your active REQly task timer in the browser toolbar and pops out a compact floating timer window—even on login or when the main browser window is minimized.

## Install (Developer Mode)
1. Open **`chrome://extensions`** (Chrome) or **`edge://extensions`** (Microsoft Edge).
2. Enable **Developer mode** (top-right / left toggle).
3. Click **Load unpacked** and select:
   `packages/timer-extension`

## How It Works
- Syncs with `http://localhost:3000/api/tasks/timer/active` using your existing browser session cookie.
- Shows a live gold badge (`12m`) on the extension icon.
- Automatically opens the compact Midnight Synth floating timer window (`widget.html`) whenever a timer is active, with a 1-click **Stop** button.
