# Family Hub — Setup Guide

*Last updated: 2026-10-21*

Family Hub is a web dashboard made of four files (`family-hub.html`, `hub-theme.css`, `family-hub.css` and `family-hub.js`) and a `fonts/` folder, plus a small `config.js` that holds your Google and Firebase IDs. They run together in your browser. No installation is required, but a handful of free cloud accounts are needed to unlock the full feature set. This guide walks through every account, every step, and every value you need to configure.

---

## Quick Overview — What Accounts You Need

| Service | Used For | Cost |
|---|---|---|
| Google Cloud Console | Calendar sync, Google sign-in, background photos | Free |
| Firebase | Shared real-time Shopping, To-Do, Budget, Meal Plans, Family Members & Chore Chart | Free tier |
| Google AI Studio | Meal Planning AI suggestions | Free tier (or pay-as-you-go) |

---

## Before You Start — Choose How to Run Family Hub

Google OAuth and the Photos Picker **will not work** when you open the HTML file directly from your filesystem (`file://`). You need to serve it over HTTP or HTTPS. Two options:

### Option A — Netlify (recommended, accessible from any device)

The original Family Hub runs at **https://familial.netlify.app**, but that site is tied to its owner's Google and Firebase projects and only lets their family's accounts in. To run Family Hub for your own family, deploy your own copy:

1. **Fork** [mattohara42/family-hub](https://github.com/mattohara42/family-hub) on GitHub. Forking (rather than copying the files) lets you pull in future updates later.
2. Go to [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project**
3. Connect GitHub → select your fork. `netlify.toml` already sets the publish directory, build command and functions folder, so keep the defaults.
4. Click **Deploy site** and note the assigned URL (e.g. `https://family-hub-xyz.netlify.app`). Until you finish Steps 1 and 2, this first deploy still carries the original owner's IDs and sign-in won't work for you. That's expected.
5. Complete Steps 1, 2 and 4 below. You never edit a file: everything goes into Netlify environment variables (summarised in [Netlify environment variables](#netlify-environment-variables)), and then you redeploy.

You don't need to change the code at all. On every deploy, the build step (`netlify-build.js`) writes `config.js` from your `GOOGLE_CLIENT_ID` and `FIREBASE_CONFIG` variables. Your fork never diverges from the original, so updates merge cleanly.

### Option B — Local server (for development or offline use)

1. Make sure Python 3 is installed (it comes pre-installed on Mac)
2. Open Terminal
3. `cd` to the folder containing `family-hub.html`, `hub-theme.css`, `family-hub.css` and `family-hub.js`
4. Run:
   ```
   python3 -m http.server 8080
   ```
5. Open your browser to: `http://localhost:8080/family-hub.html`

Leave that Terminal window open whenever you use Family Hub locally.

Locally there's no build step, so the app reads `config.js` exactly as committed. To point a local copy at your own projects, edit the values in `config.js` directly, and don't commit that change if you deploy through Netlify env vars.

> **On Windows:** Python 3 may need to be installed from [python.org](https://www.python.org). The command is the same.

---

## Step 1 — Google Cloud Console (Calendar + Photos + Sign-In)

This gives you Google sign-in, Google Calendar sync, and the Google Photos background picker.

### 1a. Create a project

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Click the project dropdown at the top → **New Project**
3. Name it `Family Hub` → **Create**
4. Make sure this project is selected in the dropdown before continuing

### 1b. Enable required APIs

Go to **APIs & Services → Library** and enable each of these (search by name):

- **Google Calendar API**
- **Photos Picker API**

Click each one → **Enable**.

### 1c. Configure the OAuth consent screen

1. Go to **APIs & Services → OAuth consent screen**
2. Select **External** → **Create**
3. Fill in:
   - App name: `Family Hub`
   - User support email: your email
   - Developer contact: your email
4. On the **Scopes** screen, click **Add or Remove Scopes** and add:
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/calendar.readonly`
   - `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` (background photos)
   - `https://www.googleapis.com/auth/userinfo.profile` and `https://www.googleapis.com/auth/userinfo.email` (your name and email, used for sign-in)

   These five are exactly what the app requests (`GOOGLE_SCOPES` in `family-hub.js`). The Photos Picker scope only appears in the list once you've enabled the Photos Picker API in 1b.
   Then click **Update** and **Save and Continue**
5. On the **Test users** screen, click **Add users** and add the Google accounts for every family member who will use the app
6. Click **Save and Continue** → **Back to Dashboard**

### 1d. Create an OAuth Client ID

1. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**
2. Application type: **Web application**
3. Name: `Family Hub`
4. Under **Authorized JavaScript origins**, click **Add URI** and add:
   - Your Netlify URL, e.g. `https://family-hub-xyz.netlify.app` (if using Netlify)
   - `http://localhost:8080` (only if you'll also run it locally)
5. Click **Create**
6. Copy the **Client ID** — it looks like `123480809-abcdefg.apps.googleusercontent.com`

### 1e. Put the Client ID in the app

**On Netlify:** go to your site → **Project configuration → Environment variables → Add a variable** and add `GOOGLE_CLIENT_ID` with the Client ID as its value. It's a public identifier, so it doesn't need to be marked secret.

**Running locally:** paste it into `googleClientId` in `config.js` instead.

> **Don't want to set up Google OAuth?** You can skip Step 1 entirely and still
> see your calendars: in ⚙️ **Settings → 📅 Calendar → 📡 ICS Subscriptions**,
> paste a calendar's **public or secret `.ics` URL** (Google, Outlook, school or
> sports feeds all provide one). These are **read-only** — you won't be able to
> add/edit events from the app — but they need no sign-in. Recurring events and
> time zones are handled automatically. *(On local dev without Netlify, feeds
> that block cross-origin requests — like Google's — only load once deployed.)*

---

## Step 2 — Firebase (Shared Real-Time Data)

The following features sync in real time across all family members' devices via Firebase Firestore: Shopping List, To-Do List, Budget, Meal Plans, Family Members, and the Chore Chart.

Use the **same Google account** for this step as for Step 1 (Firebase can even reuse the Google Cloud project from Step 1).

### 2a. Create a Firebase project

1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project**
3. Name it `Family Hub`
4. Disable Google Analytics if you don't want it → **Create project**

### 2b. Create a Firestore database

1. In the left sidebar, click **Firestore Database → Create database**
2. Select **Start in production mode**. You'll replace its locked-down default rules in Step 2e.
3. Choose a region close to you → **Enable**

### 2c. Get your Firebase config

1. Click the ⚙️ gear icon → **Project settings**
2. Scroll down to **Your apps** → click **< />** (Web app)
3. Register the app with any name (e.g. `Family Hub Web`)
4. Copy the `firebaseConfig` object — it looks like:
   ```js
   const firebaseConfig = {
     apiKey: "AIzaSy...",
     authDomain: "your-project.firebaseapp.com",
     projectId: "your-project-id",
     storageBucket: "your-project.appspot.com",
     messagingSenderId: "123480809",
     appId: "1:123480809:web:abcdef"
   };
   ```

### 2d. Put the Firebase config in the app

**On Netlify:** add an environment variable named `FIREBASE_CONFIG` and paste the whole snippet from 2c as its value, `const firebaseConfig =` and all. Strict JSON works too. If the value can't be read, the deploy fails with a message saying why, rather than publishing a broken site.

Set **both** `GOOGLE_CLIENT_ID` and `FIREBASE_CONFIG`. If only one is set the deploy fails on purpose, because half a config would sign you in to one project and read data from another.

**Running locally:** copy the values into the `firebase` block in `config.js` instead.

### 2e. Turn on Google sign-in and lock the database to your family

The app signs everyone into Firebase with the same Google account they use for the calendar. Firestore only answers people on your list.

1. In the Firebase Console, go to **Authentication → Get started → Sign-in method**, enable **Google**, and save.
2. Go to **Authentication → Settings → Authorized domains** and add your Netlify domain (e.g. `family-hub-xyz.netlify.app`). `localhost` is there by default.
3. Open `firestore.rules` from your fork and replace the email list in `isAllowed()` with the Google accounts of everyone in your family.
4. Go to **Firestore Database → Rules**, paste the whole file in, and click **Publish**.

The email list only lives in the Firebase Console, not on Netlify, so editing `firestore.rules` in your fork is just for your own records. If someone can sign in but their lists stay empty and adding items does nothing, their email is missing from these rules or Google sign-in isn't enabled.

---

## Step 3 — Weather Widget (no setup needed!)

The weather widget is **keyless** — it uses [Open-Meteo](https://open-meteo.com/)
for the forecast, RainViewer for the radar, and the US National Weather Service
for severe-weather alerts. There's no account to create and no API key to paste.

Just add your locations:

1. Open Family Hub → click ⚙️ **Settings → 🌤 Weather**
2. Under **Locations**, type a city name (e.g. `Boston, US` or `London, GB`) and click **Add**
   - Or click the 📍 button in the widget to use your current location.
3. Add as many locations as you like — use the **‹** and **›** arrows in the widget to switch between them
4. Click **Save**

---

## Step 4 — Google AI Studio (Meal Planning AI, Assistant & Daily Briefing)

This powers the Meal Planning AI, the Family Assistant chat, and the daily briefing banner.

### 4a. Create an API key (free, no credit card required)

1. Go to [aistudio.google.com](https://aistudio.google.com)
2. Click your profile / account icon in the top-right corner → **Get API key**
3. Click **Create API key**
4. In the project dropdown, either:
   - Select **Create a new project** (recommended — keeps it on the free tier)
   - Or select an existing Google Cloud project that does **not** have billing enabled
5. Copy the API key — it looks like `AIzaSy_...`
6. When prompted, choose to mark it as a **Secret** (recommended — prevents it from showing in logs)

> ⚠️ **Important:** If the project you choose has Google Cloud billing enabled, the free tier is disabled and you'll get a quota error immediately. Use a project without billing, or be prepared to pay (costs are very small — roughly $0.001 per request with Gemini 2.5 Flash).

### 4b. Where to enter it depends on how you run Family Hub

**If using Netlify (recommended):**

The API key is stored as a server-side secret in Netlify — you never paste it into the app itself.

1. Go to [app.netlify.com](https://app.netlify.com) → select your Family Hub site
2. Click **Project Configuration** in the left sidebar
3. Click **Environment variables → Add a variable**
4. Add:
   - Key: `GEMINI_KEY` — Value: your Gemini API key — check **Secret**
   - *(`OWM_KEY` is only needed if you use the optional Event Discovery feature — the weather widget itself is keyless. Without it the 💡 Discover Events button simply doesn't appear. With it but no `TICKETMASTER_KEY`, everything except the Live Events tab works.)*
5. Click **Save**, then trigger a new deploy (Deploys → **Trigger deploy → Deploy site**)

After deploying, leave the **Gemini API key** field in ⚙️ Settings → 🤖 Assistant blank on every device, the wall panel included. The Assistant, meal planning and the daily briefing all go through the Netlify function, which holds the key. (Weather needs no key at all.)

The function only answers requests from your Family Hub site itself, so the URL can't casually be reused by another site to spend your Gemini quota.

**If running locally:**

With `netlify dev` (port 8888), the function runs locally and reads `GEMINI_KEY` from your Netlify site, so nothing else is needed. With plain `python3 -m http.server`, there's no function, so paste your key into ⚙️ **Settings → 🤖 Assistant → Gemini API key** and click **Save**. That key is stored on that device only.

---

## Netlify environment variables

All of these go in your Netlify site under **Project configuration → Environment variables**. Redeploy after changing any of them (**Deploys → Trigger deploy → Deploy site**).

| Variable | Needed for | Step |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Google sign-in, calendar, photos | 1e |
| `FIREBASE_CONFIG` | Shared lists, budget, meals, chores | 2d |
| `GEMINI_KEY` (secret) | Assistant, meal AI, daily briefing | 4b |
| `OWM_KEY`, `TICKETMASTER_KEY` (secret) | Discover Events only, optional | |

---

## Step 5 — First Launch Checklist

Once all the above is done, open the app (your Netlify URL or `http://localhost:8080/family-hub.html`) and verify:

- [ ] ⚙️ Settings → **Look & Feel**: Set your name and choose a theme (see Appearance Themes below)
- [ ] Click **Sign in with Google** → sign in with your Google account
- [ ] Calendars appear in the **Calendars** sidebar card — toggle each on/off with the checkboxes
- [ ] ⚙️ Settings → **🌤 Weather**: at least one location added (no key needed)
- [ ] AI works: `GEMINI_KEY` set on Netlify (Step 4b); click a day in Week or Day view → plan a meal → try ✨ Suggest
- [ ] **💰 Budget** sidebar card → **+ Add**: Add a recurring bill (e.g. Internet, $79.99, Monthly, day 1)
- [ ] Shopping List and To-Do List add items and persist on reload (if not, re-check Step 2e)

---

## Step 6 — Home Assistant (optional, smart home control)

Adds a 🏠 Home widget that shows and controls lights, switches, locks and sensors.
Skip this entirely if you don't run Home Assistant — every other feature works without it.

This guide covers the setup we chose: **Home Assistant on its own always-on machine**,
reached over **Tailscale HTTPS**. The wall panel stays a plain browser pointed at the
Netlify URL and runs nothing else.

> **Why not on the wall panel itself?** An earlier version of this guide put Home Assistant
> in Docker on the same Raspberry Pi as the panel. That needs a Pi with 4 GB of RAM or more,
> and it ties the two together: a browser crash or panel reboot takes the lights down with it,
> and a hung Home Assistant update takes the calendar down. Our panel is a 1 GB Raspberry Pi 3,
> which has no room for Home Assistant at all, so Home Assistant lives on separate hardware.

### Why not just use `http://homeassistant.local:8123`?

Because Family Hub is served over HTTPS from Netlify, and browsers refuse to let an HTTPS
page call a plain `http://` address. There is no setting that turns that off. Home Assistant
therefore needs a real HTTPS URL, which is what Tailscale gives you for free.

### What you need

- **An always-on machine for Home Assistant.** Any of these work:
  - **Home Assistant Green**, the official plug-in appliance. Least setup.
  - **A Raspberry Pi 4 or 5** (a second one, not the panel), ideally booting from a USB SSD
    rather than an SD card. Home Assistant writes to its database constantly, and SD cards die from it.
  - **A Mac mini, mini PC or other computer that stays on**, running Home Assistant OS in a
    virtual machine. Avoid Docker Desktop on a Mac: it can't pass USB radios through to
    containers, and auto-discovery of devices on your network is unreliable there.
- A free Tailscale account

Whichever machine you pick, install **Home Assistant OS** (not the Docker "Container" version).
It includes the app store (called add-ons in older versions) and built-in backups, both of
which the steps below rely on.

### 6a. Install Home Assistant

Follow Home Assistant's own installation page for your hardware:
[home-assistant.io/installation](https://www.home-assistant.io/installation/). Their steps
change with each release, so this guide doesn't copy them.

#### Our setup: a Mac mini (Apple Silicon)

We run Home Assistant OS in a virtual machine on an M4 Mac mini. Since December 2026 the
easiest way is the **Home Assistant Installer** app
([home-assistant.io/installer](https://www.home-assistant.io/installer/)), which creates a
UTM virtual machine with its own address on your network and takes you straight to
onboarding. That's what we use now. Home Assistant's announcement pitches the Mac version
for trying Home Assistant out, so do the "stays on" settings below if you keep it.

The older route, a **VirtualBox** virtual machine, is still on Home Assistant's
[macOS page](https://www.home-assistant.io/installation/macos). In outline:

1. Install VirtualBox, then download the **Apple Silicon** `.vdi.zip` image from that page and unzip it.
2. Create a new Linux VM (Oracle Linux, ARM 64-bit) with **Use EFI** checked. Give it
   **4 GB of memory and 2 CPUs**. A 16 GB Mac has room for that and Home Assistant
   won't need more for a house like ours.
3. Under **Storage**, remove the empty placeholder disk and attach the `.vdi` file.
4. Under **Network**, set **Attached to** to **Bridged Adapter** on the Mac's wired or wifi
   connection. This gives Home Assistant its own address on your home network, which is what
   lets it auto-discover devices. The default NAT mode hides it from them.

A Mac only works as a Home Assistant host if it really stays on, so also do this:

- **System Settings → Energy**: turn on **Prevent automatic sleeping when the display is off**
  and **Start up automatically after a power failure**.
- **System Settings → Users & Groups**: set **Automatically log in as** to your user. macOS
  hides this option while **FileVault** is on, and with FileVault on, a Mac that restarts after
  a power cut waits at the unlock screen with Home Assistant stopped. Decide which matters more
  to you on this machine.
- **Start the VM at login** so it comes back by itself. For the Installer's UTM machine, use
  UTM's own settings for that; we haven't written those steps up yet. For VirtualBox, save this as
  `~/Library/LaunchAgents/io.home-assistant.vm.plist`:

  ```xml
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0">
  <dict>
    <key>Label</key><string>io.home-assistant.vm</string>
    <key>ProgramArguments</key>
    <array>
      <string>/usr/local/bin/VBoxManage</string>
      <string>startvm</string>
      <string>Home Assistant</string>
      <string>--type</string>
      <string>headless</string>
    </array>
    <key>RunAtLoad</key><true/>
  </dict>
  </plist>
  ```

  Then run `launchctl load ~/Library/LaunchAgents/io.home-assistant.vm.plist` once. The VM
  name must match what you called it in VirtualBox. `headless` runs it with no window.

macOS updates restart the Mac now and then. With the settings above, Home Assistant comes back
on its own a minute or two later.

When it's running, open `http://homeassistant.local` from a computer on your home network
and complete the onboarding wizard. Since 2026.8, Home Assistant OS answers on port 80; an
older install, or the Container version, answers on `:8123`. Finish the onboarding wizard (create your admin account, set your location). Home
Assistant will auto-discover a lot of your house on its own, WiZ bulbs and Nest thermostats included.

Install the **File editor** app (**Settings → Apps → App store**, or **Add-ons → Add-on store**
in older versions). Step 6b's YAML edit is made with it.

### 6b. Turn down the disk writes (SD cards only)

If Home Assistant is running from an SD card, add this to `configuration.yaml`:

```yaml
recorder:
  purge_keep_days: 3
  commit_interval: 30
```

This keeps three days of history and batches writes every 30 seconds instead of every second.
On an SD card it's the single biggest thing you can do to keep it alive. Skip it on an SSD,
on Home Assistant Green, or in a virtual machine.

### 6c. Get an HTTPS URL with Tailscale

There are two ways. If the Home Assistant machine has its own Tailscale app (it runs the
Tailscale add-on), use the steps right below. If Home Assistant runs in a virtual machine on a
Mac that's already on your tailnet, skip to **Our setup: Tailscale Serve on the Mac**.

1. In the [Tailscale admin console](https://login.tailscale.com/admin/dns), turn on
   **DNS → MagicDNS** and **DNS → HTTPS Certificates**.
2. In Home Assistant, install the **Tailscale** add-on from the add-on store, start it, and
   follow the login link in its log to add the machine to your tailnet.
3. In the add-on's **Configuration** tab, turn on the option that shares Home Assistant on
   your tailnet over HTTPS (Tailscale Serve). The option has been renamed between add-on
   versions, so check the add-on's **Documentation** tab for its current name.

Your Home Assistant URL is then something like `https://homeassistant.tail1234.ts.net/`.
That's the base URL Family Hub will use. Test it in a browser on any device that's signed
into your tailnet.

#### Our setup: Tailscale Serve on the Mac

Our Mac mini already shares other apps on our tailnet with `tailscale serve`, so it shares
Home Assistant the same way, on a port of its own. On the Mac, with Home Assistant's address
on your network in place of ours:

```bash
sudo tailscale serve --bg --https=8446 http://192.168.86.175:80
```

The base URL is then `https://<mac name>.<tailnet>.ts.net:8446`. If your Tailscale access
rules list the ports each device may reach, add `8446` to the Mac's rule. In this setup the
Mac is Home Assistant's proxy, so step 6d trusts the **Mac's** address on your home network.
Reserve that address in your router, or 6d breaks the day it changes.

Open the URL in a browser on a device on your tailnet. A **400 Bad Request** at this point is
expected: Home Assistant is refusing a proxy it hasn't been told to trust yet. Step 6d fixes it.

> ⚠️ **Do not use Tailscale Funnel.** Funnel publishes the URL to the open internet.
> Serve keeps it private to your own devices, which is the whole point.

**Every device that shows the widget needs Tailscale too**, including the wall panel. On the
panel's Raspberry Pi:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Follow the login link it prints. The panel only needs to join the tailnet, so there's no
`serve` step on it.

**Phones are optional.** We control lights from our phones with the WiZ and Google Home apps,
so in our setup only the panel and the Home Assistant machine are on the tailnet. If you do
want the widget on a phone, install the Tailscale app, sign into the same tailnet, and allow
the VPN configuration it asks for. Phones allow one VPN at a time, so a work or privacy VPN
disconnects Tailscale while it's on. A guest phone on your wifi will *not* be able to use the
widget. That's intentional.

### 6d. Let Family Hub talk to Home Assistant (proxy and CORS)

Home Assistant needs two things before the Hub can talk to it. It has to trust the Tailscale
proxy in front of it, and it has to accept requests from the Hub's website.

**Home Assistant 2026.8 and later** keep these settings in the UI. Go to **Settings → System →
Network**, then the **HTTP server** section:

1. Turn on **Trust X-Forwarded-For**.
2. Under **Trusted proxies**, add the proxy's address: `127.0.0.1` and `::1` for the Tailscale
   add-on, or the Mac's address on your home network for Tailscale Serve on the Mac (6c).
3. Under **CORS allowed origins**, add your Netlify URL, such as `https://your-site.netlify.app`,
   with **no trailing slash and no path**. Add `http://localhost:8080` too only if you also run
   Family Hub locally for development.
4. Save. Home Assistant restarts and then asks you to **confirm** the new settings. Confirm
   within 5 minutes, or it goes back to the old ones.

If an older version had an `http:` block in `configuration.yaml`, Home Assistant imported it
into this page on the upgrade and now **ignores** the block. A repair says so ("HTTP YAML
configuration is ignored after migration"). Editing that block does nothing anymore, so check
the values on the Network page, remove the block, and restart.

**Older versions** take the same settings as YAML in `configuration.yaml`, then a restart
(**Settings → System → ⏻ → Restart Home Assistant**):

```yaml
http:
  use_x_forwarded_for: true
  trusted_proxies:
    - 127.0.0.1
    - ::1
  cors_allowed_origins:
    - https://your-site.netlify.app
```

Trusting the proxy is required, not optional. Without it, Home Assistant answers every request
through Tailscale with a 400, and if it trusted the header without knowing the proxy, every
request would look like it came from the proxy and the brute-force protection would misbehave.

### 6e. Create a panel account and a token

Don't use your own admin account for this. A wall display hanging in the kitchen shouldn't be
holding admin credentials.

1. In Home Assistant: **Settings → People → Add Person**
2. Name it `Wall Panel`, turn on **Allow person to login**, set a username and password
3. Leave **Administrator** OFF
4. Leave **Can only log in from the local network** OFF (Tailscale doesn't count as local)
5. Open a private browser window, go to your `ts.net` URL, and sign in as `Wall Panel`
6. Click the user avatar (bottom left) → **Security** tab → **Long-lived access tokens** → **Create token**
7. Copy it now. Home Assistant shows it exactly once.

If you ever lose a device, revoke just that device's token from this same screen.

### 6f. Connect Family Hub

On the wall panel (and again on any phone you've put on the tailnet, since the token is stored per device):

1. ⚙️ Settings → **🧩 Widget Layout** → enable **Home Assistant**
2. ⚙️ Settings → **🏠 Home Assistant**
3. **Base URL**: your `https://….ts.net` address
4. **Token**: the long-lived token from step 6e
5. Click **Test connection**. On success it also loads the list of every entity in your house.
6. Add the entities you want on the panel: `light.kitchen`, `lock.front_door`, and so on.
   You can find any entity ID in Home Assistant under **Developer Tools → States**.
7. Save

Only the entities you list here ever appear in the widget. Lights, switches and fans get a
toggle, locks get lock/unlock, everything else displays read-only.

**The full-screen Home view.** The card is small, so Home Assistant also has a page of its
own. Open it with the **Home** button at the top of the calendar, the expand button on the
Home card, or by dragging the thin handle on the screen's right edge to the left (a tap on
the handle works too). Go back with **‹ Hub**, a swipe to the right, or Escape. It goes back
to the Hub by itself after five minutes with nobody touching the screen.

The view lists the house on its own, by kind: thermostats (−/+ and mode buttons), cameras
(tap one for a bigger picture), locks, lights and fans, TVs and speakers, shades and garage
doors. The entities you added above sit pinned at the top, and that's the only place
sensors show up, so pin things like the washer's time remaining there. Tap **Edit** in the
view to hide anything you don't want on the wall. Unlocking a door takes two taps, so a
stray hand can't open it.

Some Nest cameras and doorbells (the battery ones) only stream live video, and Home
Assistant has no still picture for them. Their tile says so instead of showing a snapshot.

> **The token is stored on that device only** and is never synced to Firebase. That means
> pasting it once per device, and it means a lost phone costs you one revocable token
> instead of access to your house.

**Voice control.** Once Home Assistant is connected, the Assistant's 🎤 (and typed chat)
can work the house: "turn off the kitchen lights", "set downstairs to 68", "is the porch
light on?". The words go to Home Assistant's own voice assistant (Assist), which acts on
whatever is exposed to it, so check that list once: in Home Assistant, **Settings → Voice
assistants → Expose**, and remove every lock, garage door, door, gate and alarm. Family Hub
also refuses commands about locks, doors, the garage and the alarm before Home Assistant
hears them, but Assist understands more wordings than any word list catches, so the exposed
list is the fence that counts. Device and room names are Home Assistant's, and its aliases
work too.

### 6g. Backups

Home Assistant OS has built-in backups under **Settings → System → Backups**. Turn on
automatic backups there, and take a manual one before any risky change. Keep a copy off the
machine (download it, or add a backup location such as a network share), because a backup
that only lives on a dead disk doesn't help.

### Home Assistant troubleshooting

| Problem | Fix |
|---|---|
| Widget says it can't reach Home Assistant | Two causes look identical to the browser. Check that both the Home Assistant machine and this device show as connected in the [Tailscale admin console](https://login.tailscale.com/admin/machines), then check that **CORS allowed origins** (step 6d) lists this exact origin (scheme + host, no trailing slash) and that you confirmed the change after Home Assistant restarted. |
| The ts.net address shows 400 Bad Request | Home Assistant doesn't trust the proxy yet. Check **Trust X-Forwarded-For** and **Trusted proxies** on the Network page (step 6d). On 2026.8 or later an `http:` block in `configuration.yaml` is ignored, so a change made there does nothing. If it still fails, **Settings → System → Logs** names the address the request came from; trust that one. |
| "Home Assistant rejected the token" | The token was revoked, or copied short. Generate a new one (step 6e); it's only displayed once. |
| "Entity not found" | The entity ID changed or has a typo. Look it up in **Developer Tools → States** and re-add it. |
| Works on the panel but not on a phone | The phone isn't signed into the tailnet, or the token wasn't entered on that device. Both are per-device. |
| Home Assistant won't start after editing YAML | Check **Settings → System → Logs**. Almost always indentation. |
| Home Assistant gets slow after a few weeks | The recorder database is growing. On an SD card, confirm step 6b is in place, and consider moving to an SSD. |
| Toggle flips back after a second | The device didn't actually change state. Some Z-Wave and Zigbee devices take several seconds; the widget re-checks twice before giving up. If it never takes, try the same control inside Home Assistant to see whether the problem is the hub or the device. |

---

## Wall Panel: Building the Pi

How the kitchen wall panel was built, step by step, so it can be rebuilt from a blank SD card.
Everything below was run over SSH from the Mac.

**Hardware:** Raspberry Pi 3B+ (1 GB), Samsung EVO Select microSD, uPerfect 21.5" touchscreen
(HDMI for picture, USB cable for touch), official 5V 2.5A Pi power supply.

> This Pi only runs the browser. Home Assistant lives on separate hardware (Step 6); a 1 GB
> Pi has no room for it.

### Quick reference

| What | How |
|---|---|
| SSH in | `ssh familyhub@family-hub.local` (user is **`familyhub`**, not `matt`) |
| VNC in | **RealVNC Viewer** (see Wall Panel — Remote Access) → `family-hub.local` at home, `family-hub` over Tailscale → log in as `familyhub` + the Pi password |
| Reload the hub page | From any signed-in device (a phone works): Settings → Look → Wall panel → **🔄 Update wall panel now**. Fallback when the hub itself is wedged: `ssh familyhub@family-hub.local sudo systemctl restart lightdm` (restarts the panel's whole session, ~1 min) |
| Reboot | `ssh familyhub@family-hub.local sudo reboot` |
| Kiosk launch line | `~/.config/labwc/autostart` |
| Restart speech-dispatcher (after a voice change) | `pkill -x speech-dispatch` (step 10c). Never `pkill -f speech-dispatcher`: it also kills the hub |
| Test the speakers | `spd-say "hello"`. Not `speaker-test`, which says "Device or resource busy" while the keep-awake hum runs (step 10c) |

### 1. Flash the card

In **Raspberry Pi Imager**: Raspberry Pi 3 → **Raspberry Pi OS (64-bit)** (the desktop one; this
build was Debian 13 "Trixie"). In **Edit settings**:

- Hostname `family-hub`, username `familyhub`, any password (only `sudo` asks for it)
- Wi-Fi, timezone, and **locale `en_US`**. Imager defaults to `en_GB`, and Chromium inherits
  it: the hub then shows 24-hour times and day-first dates ("Sunday 1 November · 13:00").
  To fix it after the fact: `sudo raspi-config nonint do_change_locale en_US.UTF-8`, then set
  Chromium's language list with Chromium stopped (step 5's Preferences edit, with
  `d.setdefault('intl', {})['selected_languages'] = 'en-US,en'`), then restart the session.
- **Services → Enable SSH → public-key authentication only**, with the Mac's
  `~/.ssh/id_ed25519.pub` pasted in

> Double-check the username field before writing. The first attempt assumed `matt` and the
> card said `familyhub`; with key-only SSH the only symptom is `Permission denied (publickey)`.

### 2. Power-on order

Card in → HDMI and the touch USB cable to the screen → turn the **screen on first** → Pi power
**last** (the Pi has no switch and checks for a display as it boots). Never power the Pi from the
monitor's USB port. First boot grows the filesystem and reboots once; allow 2–3 minutes.

After a reflash the Pi has a new host key, so clear the old one on the Mac first:

```bash
ssh-keygen -R family-hub.local
```

### 3. Passwordless sudo

Imager's user needs a password for `sudo`, which blocks scripted setup. Run once from a Mac
terminal (it asks for the Pi password):

```bash
ssh -t familyhub@family-hub.local 'echo "familyhub ALL=(ALL) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/011_familyhub-nopasswd && sudo chmod 440 /etc/sudoers.d/011_familyhub-nopasswd'
```

### 4. Update the OS

```bash
sudo apt-get update && sudo apt-get -y full-upgrade
sudo apt-get install -y fonts-noto-color-emoji   # the hub's icons are emoji; without this they're empty boxes
sudo apt-get install -y fonts-inter              # a clean UI font; see step 6
sudo reboot
```

Over Wi-Fi on a 3B+ this takes a while. Run it inside `sudo systemd-run --unit=upgrade sh -c '…'`
if you don't want a dropped SSH session to kill it halfway; follow it with `journalctl -fu upgrade`.

### 5. Chromium kiosk

The desktop already logs in automatically (`lightdm` → `familyhub` → the `labwc` session).

> **No Pi keyboard.** The hub brings its own compact on-screen keyboard (turned on in step 10).
> The Pi's squeekboard used to pop up instead, via `--enable-wayland-ime
> --wayland-text-input-version=3` on the launch line, but it took the bottom half of the screen
> and its size setting has no effect in landscape, so those flags were removed (2026-11-03).
> Removing them is not enough on its own: the Pi starts squeekboard by itself (via `sbtest`,
> whenever a touchscreen is found) and it kept popping up. Switch it off for good:
>
> ```bash
> sudo raspi-config nonint do_squeekboard S3 && sudo reboot
> ```
>
> (Interactively: `sudo raspi-config` → Display Options → D6 On-screen keyboard → S3 Always Off.)
> `pgrep -a squeekboard` should then print nothing.

> **Why not `chromium --kiosk`?** It was the first attempt, and the on-screen keyboard never
> appeared. labwc deliberately hides keyboards and panels (the "top" layer) underneath any
> full-screen window, and `--kiosk` is full screen. So instead Chromium runs as a normal
> **maximized window with no border**, which looks identical but lets the keyboard show.
>
> **Revisit on the next rebuild (untested).** With squeekboard off, that reason is gone. `--kiosk`
> would likely make the labwc window rule (step 5b) and the `custom_chrome_frame` Preferences edit
> unnecessary, since a full-screen window has no border, and it blocks leaving full screen. The
> look is the same and nothing is broken today, so it was left alone (2026-11-03). Worth trying
> when setting up a fresh card, not as a change to a working panel.

**a. Drop the desktop and taskbar.** Nothing should sit behind the hub. It also saves about
40 MB of RAM. (Auto-hiding the taskbar instead does *not* work: it pushed the hub window 34 px
off the top of the screen.) The Pi starts labwc with `-m`, which runs the system autostart *and*
ours, so comment the two lines out of the system file:

```bash
sudo sed -i -E 's@^(/usr/bin/lwrespawn /usr/bin/(pcmanfm-pi|wf-panel-pi) &)@# Family Hub kiosk: no desktop/taskbar behind Chromium. \1@' /etc/xdg/labwc/autostart
```

That file belongs to the `rpd-wayland-core` package. apt keeps local edits to it, but if an
upgrade ever asks whether to replace it, answer **keep your version**.

**b. Real touch, no window border.** Edit `~/.config/labwc/rc.xml`. The Pi already put a
`<touch …/>` line there: keep its `deviceName`, but change `mouseEmulation` to **`"no"`**, and
add the window rule:

```xml
<openbox_config xmlns="http://openbox.org/3.4/rc">
	<touch deviceName="…" mapToOutput="HDMI-A-1" mouseEmulation="no"/>
	<windowRules>
		<windowRule identifier="chrom*" serverDecoration="yes"><action name="SetDecorations" decorations="none"/><action name="Maximize"/></windowRule>
	</windowRules>
</openbox_config>
```

`mouseEmulation="no"` matters: with the Pi's default `"yes"`, every touch reaches Chromium as a
mouse drag, so swiping the calendar **selects text** instead of paging (the hub's swipe listens
for real touch events).

Then tell Chromium to use "system" window borders (so labwc's "none" applies, instead of
Chromium drawing its own title bar). Run this once, with Chromium **not** running:

```bash
python3 -c "
import json, pathlib
p = pathlib.Path.home()/'.config/chromium/Default/Preferences'
d = json.loads(p.read_text()); d.setdefault('browser', {})['custom_chrome_frame'] = False
p.write_text(json.dumps(d))"
```

(On a brand-new card the Preferences file doesn't exist until Chromium has run once. Boot, let
it open, `sudo systemctl stop lightdm`, run the above, `sudo systemctl start lightdm`.)

**c. The launch line.** Create `~/.config/labwc/autostart`:

```bash
cat > ~/.config/labwc/autostart <<'EOF'
# Family Hub kiosk. labwc-pi runs with -m, so this adds to /etc/xdg/labwc/autostart.
# lwrespawn relaunches Chromium if it crashes or gets OOM-killed.
# Maximized --app window, not --kiosk: labwc hides the on-screen keyboard under full-screen windows.
/usr/bin/lwrespawn chromium --app=https://familial.netlify.app/family-hub.html --start-maximized --no-first-run --hide-crash-restore-bubble --noerrdialogs --password-store=basic --disk-cache-dir=/tmp/chromium-cache --check-for-update-interval=31536000 --disable-features=Translate --overscroll-history-navigation=0 --disable-pinch --autoplay-policy=no-user-gesture-required --enable-speech-dispatcher &
EOF
```

To restart the hub after changing any of this, restart the whole session:
`sudo systemctl restart lightdm`. (Avoid `pkill -f chromium` over SSH: the pattern also matches
your own SSH command and kills it.)

What the less obvious flags are for:

| Flag | Why |
|---|---|
| `--password-store=basic` | Without it, an auto-logged-in session pops a "unlock your keyring" dialog over the kiosk |
| `--disk-cache-dir=/tmp/…` | HTTP cache goes to RAM (`/tmp` is tmpfs). The profile (Google sign-in, `fh_*` settings) stays on the card on purpose |
| `--overscroll-history-navigation=0` | A sideways swipe on the calendar must page the month, not navigate Back |
| `--disable-pinch` | No accidental zooming on the wall |
| `--app=…` | A window with no tabs or address bar, like `--kiosk` but not full screen |
| `--hide-crash-restore-bubble` | No "Restore pages?" bubble after a power cut |
| `--autoplay-policy=no-user-gesture-required` | Lets the hub play sound before anyone has touched the page. After a reboot nobody has, so the Pond Chimes screensaver started silent. See step 10c |
| `--enable-speech-dispatcher` | Lets the Assistant's spoken replies reach the Pi's text-to-speech (speech-dispatcher). Because the launch line now contains `speech-dispatcher`, `pkill -f speech-dispatcher` kills the hub too. See step 10c |

### 6. Mouse cursor, fonts and screen blanking

**Fonts:** the hub asks for the Mac/Windows system font, which the Pi doesn't have, so it falls
back to Chromium's own default sans-serif: "Arial", which the Pi maps to Liberation Sans. Make
Chromium's default Inter instead (installed in step 4). A fontconfig alias does **not** work
here: Chromium never asks fontconfig for the generic `sans-serif`. With Chromium **not** running:

```bash
python3 -c "
import json, pathlib
p = pathlib.Path.home()/'.config/chromium/Default/Preferences'
d = json.loads(p.read_text())
fonts = d.setdefault('webkit', {}).setdefault('webprefs', {}).setdefault('fonts', {})
for k in ('standard', 'sansserif'): fonts.setdefault(k, {})['Zyyy'] = 'Inter'
p.write_text(json.dumps(d))"
```

**Size:** don't zoom Chromium (`--force-device-scale-factor`). It was tried at 1.25 and made
event titles huge before the small text was readable. Turn on the hub's own **🖼 Wall display**
setting instead (step 10).


**Cursor:** a touch panel shouldn't show a pointer, and labwc has no "hide cursor" setting, so
we install a cursor theme where every cursor is a transparent pixel:

```bash
python3 - <<'EOF'
# Writes a transparent Xcursor theme ("blank") so no pointer shows on the touch panel.
import os, struct
src = '/usr/share/icons/PiXtrix/cursors'
dst = os.path.expanduser('~/.icons/blank/cursors')
os.makedirs(dst, exist_ok=True)
# Xcursor file: header, one TOC entry, one 1x1 fully transparent 24px-nominal image
img = struct.pack('<9I', 36, 0xfffd0002, 24, 1, 1, 1, 0, 0, 0) + struct.pack('<I', 0)
data = b'Xcur' + struct.pack('<3I', 16, 0x10000, 1) + struct.pack('<3I', 0xfffd0002, 24, 28) + img
with open(os.path.join(dst, 'default'), 'wb') as f:
    f.write(data)
for name in os.listdir(src):
    p = os.path.join(dst, name)
    if name != 'default' and not os.path.lexists(p):
        os.symlink('default', p)
with open(os.path.join(dst, '..', 'index.theme'), 'w') as f:
    f.write('[Icon Theme]\nName=blank\n')
EOF
echo XCURSOR_THEME=blank >> ~/.config/labwc/environment
```

To get the pointer back (say, while debugging over VNC), delete that last line from
`~/.config/labwc/environment` and reboot.

**Blanking:** the OS screen blanking stays **off**. The hub has its own screensaver, and the OS
blanking would turn the screen black over it.

```bash
sudo raspi-config nonint do_blanking 1   # 1 = disabled
```

### 7. Fewer SD card writes

A fresh Trixie install already avoids the worst of it: swap is compressed RAM (`zram`), `/tmp`
is a RAM disk, root is mounted `noatime`, and there's no `rsyslog`. The remaining steady writer
was the systemd journal, so keep it in RAM (logs are lost on reboot, which is fine for a panel):

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=volatile\nRuntimeMaxUse=32M\n' | sudo tee /etc/systemd/journald.conf.d/10-family-hub.conf
sudo systemctl restart systemd-journald
```

Chromium's HTTP cache is also in RAM (flag above). Its profile is deliberately left on the card.

### 8. VNC (see and drive the panel from the Mac)

The Pi ships `wayvnc`, a VNC server for the labwc desktop. Turn it on:

```bash
sudo raspi-config nonint do_vnc 0   # 0 = enabled; starts now and on every boot
```

**To connect:**

1. On the Mac, install **RealVNC Viewer** (free, realvnc.com → Download → Viewer). The Mac's
   built-in Screen Sharing is unreliable with wayvnc, which only offers encrypted logins
   (TLS and RSA-AES); see **Wall Panel — Remote Access** below.
2. In the address box type `family-hub.local` (at home) or `family-hub` (from anywhere, with
   Tailscale running on the Mac; see step 9).
3. Log in as **`familyhub`** with the **Pi's password** (the one set in Imager). VNC uses the
   Pi's own login, so there's no separate VNC password to forget.
4. The first time, the viewer asks you to trust the Pi's identity. Accept it.

You'll see the hub as it is on the wall. The panel's pointer is invisible by design (step 6);
RealVNC Viewer draws your own Mac pointer instead, so clicking still works. To get to a
terminal or the desktop behind the kiosk, SSH is quicker than VNC.

### 9. Tailscale (reach the panel from outside the house)

Same install as step 6c, minus `tailscale serve` (nothing on this Pi needs publishing):

```bash
curl -fsSL https://tailscale.com/install.sh | sudo sh
sudo tailscale up --hostname=family-hub
```

`tailscale up` prints a `login.tailscale.com/a/…` link. Open it on the Mac, sign into the
family tailnet, and click **Connect**. (The Pi only shows up under Machines *after* that link
is approved; it won't be waiting there beforehand.) Check from the Pi with `tailscale status`,
which also prints its tailnet IP and `family-hub.<tailnet>.ts.net` name. After that, `ssh familyhub@family-hub` and VNC to
`family-hub` work from anywhere the Mac has Tailscale on. It also puts the panel inside the
tailnet, which the Home Assistant widget needs (see step 6c: HA is only reachable over Tailscale).

> In the [Tailscale admin console](https://login.tailscale.com/admin/machines), open the
> `family-hub` machine's **⋯** menu → **Disable key expiry**. Otherwise the panel quietly drops
> off the tailnet after 180 days, and the HA widget with it.

### 10. In the hub itself (on the panel)

1. **Sign in with Google** on the panel (the Logitech keyboard is easiest for the password).
2. **Let it sign itself back in after a reboot.** On load the hub asks Google for a token
   quietly, but Google does that through a small pop-up window, and Chromium blocks pop-ups a
   page opens before anyone has tapped it. Without this, every reboot meant tapping Sign in and
   picking the account again. The same file pre-allows the microphone for step 10b:

   ```bash
   sudo mkdir -p /etc/chromium/policies/managed
   echo '{"AudioCaptureAllowedUrls": ["https://familial.netlify.app"], "PopupsAllowedForUrls": ["https://familial.netlify.app"]}' | sudo tee /etc/chromium/policies/managed/family-hub.json
   sudo reboot
   ```

   Confirmed 2026-10-29: after a reboot the hub came back signed in by itself. The hub's hourly
   quiet token refresh goes through the same pop-up, so this should keep that working too (not
   yet confirmed on the panel).
3. **Settings → Look & Feel → ⌨️ On-screen keyboard: on.** It's the panel's only keyboard (the
   launch line in step 5c no longer starts the Pi's squeekboard). It's per device, so phones keep
   their own keyboard.
4. **Settings → Look & Feel → 🖼 Wall display: on.** A flatter type scale for reading from
   across the room (small text grows the most, event titles a little), a wider sidebar, and
   event fills deepened a notch so event text is always white. Per device.
5. **Settings → Look & Feel → Motion & effects:** switch off the animations you can live
   without, and switch off **🧊 Frosted glass**. They're per device, so phones keep theirs. On
   this Pi the weather animations alone kept a CPU core busy (idle CPU ~33% with them running,
   ~7% paused), and the frosted-glass blur doubled the worst stutter of a calendar swipe
   (~1.1 s → ~0.5 s without it).

### 10b. Voice for the Assistant (needs a USB microphone)

The Pi 3B+ has **no microphone**, and neither does the uPerfect screen (`arecord -l` lists no
capture devices). Until one is plugged in, the Assistant's 🎙 shows Chrome's "allow the
microphone" steps, which can't be followed in a kiosk with no address bar. Typing still works.

1. Plug in any USB microphone (a cheap USB mic, a webcam with a mic, or a USB speakerphone).
   Check it shows up with `arecord -l`.
2. The hub needs to be pre-allowed to use it, since there's no address bar to click "Allow"
   in. The policy file from step 10 (item 2) already does that (`AudioCaptureAllowedUrls`). If you
   skipped it, create it now with that same command.

3. Tap 🎙 and speak. Chromium on the Pi can't reach Google's speech service, so the first try
   fails and the hub switches this device to recording + Gemini transcription from then on.

### 10c. Sound: monitor speakers and spoken Assistant replies

The uPerfect screen's speakers play over HDMI. Getting sound out of them took four separate
fixes (2026-10-28), and with any one missing the panel stayed silent. Do them in order.

**a. Send sound to the monitor, not the USB microphone.** The USB mic from step 10b (a
LavMicro-U) also registers as a speaker, and PipeWire made it the default output, so all sound
went to the mic's headphone socket. Find the HDMI output's number under **Audio → Sinks**:

```bash
wpctl status | grep -A4 'Sinks:'
wpctl set-default <number of "Built-in Audio Digital Stereo (HDMI)">
wpctl set-volume <same number> 1.0
```

The `*` should now sit on the HDMI line. The choice survives reboots, but the numbers change
every time PipeWire restarts, so always read them fresh from `wpctl status`.

**b. Keep the monitor's audio awake.** The uPerfect mutes its speakers whenever the HDMI
signal is silent and takes a second or two to unmute. Every sound that followed a pause lost its
start, and short sounds vanished entirely (a 1-second beep was silent while a 10-second one
played). The fix is to never let it hear silence: a user service loops a 25 Hz hum, far too
quiet and too low for the monitor's speakers to reproduce.

```bash
mkdir -p ~/.local/share ~/.config/systemd/user
python3 -c "
import wave, math, struct
w = wave.open('$HOME/.local/share/hum.wav', 'w'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000)
w.writeframes(b''.join(struct.pack('<hh', v, v) for v in (int(100 * math.sin(2 * math.pi * 25 * i / 48000)) for i in range(48000 * 60))))"

cat > ~/.config/systemd/user/hdmi-keepalive.service <<'EOF'
[Unit]
Description=Keep the monitor's audio awake with an inaudible hum
After=pipewire.service wireplumber.service

[Service]
ExecStart=/bin/sh -c 'while true; do pw-play %h/.local/share/hum.wav; done'
Restart=always

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now hdmi-keepalive
systemctl --user is-active hdmi-keepalive   # → active
```

A WirePlumber rule that stops PipeWire suspending the HDMI output when idle went in during the
same session. It wasn't enough on its own (the hum is what fixed the clipping), and nobody has
tested the hum without it, so keep both:

```bash
mkdir -p ~/.config/wireplumber/wireplumber.conf.d
cat > ~/.config/wireplumber/wireplumber.conf.d/51-hdmi-no-suspend.conf <<'EOF'
monitor.alsa.rules = [
  {
    matches = [ { node.name = "~alsa_output.*hdmi.*" } ]
    actions = { update-props = { session.suspend-timeout-seconds = 0 } }
  }
]
EOF
systemctl --user restart wireplumber
```

> Side effect: with the hum running, PipeWire holds the HDMI device open permanently. Anything
> that opens the sound hardware directly fails with **"Device or resource busy"**: `speaker-test`,
> and `aplay` to the default device. That's expected. Test with `pw-play` or `spd-say`, which go
> through PipeWire. To turn the hum off: `systemctl --user disable --now hdmi-keepalive`.

**c. Chromium flags.** `--autoplay-policy=no-user-gesture-required` and
`--enable-speech-dispatcher` are already in the launch line in step 5c. To add them to a card
set up before 2026-10-28:

```bash
sed -i 's|chromium --app=|chromium --enable-speech-dispatcher --autoplay-policy=no-user-gesture-required --app=|' ~/.config/labwc/autostart
sudo systemctl restart lightdm
```

**d. A backup voice for the Assistant (Piper, voice "Ryan").** The Assistant's replies are
spoken by Gemini (Charon by default, Algenib for Alfred, Iapetus for Jarvis; see FEATURES.md),
which needs nothing on the Pi beyond steps a to c. On this Pi 3, Gemini starts talking about 3.5
times sooner than Piper and sounds better (2026-10-29). This step sets up the voice the hub falls
back to when Gemini fails, runs out of quota or takes over 20 s, so the panel never goes silent.

Chromium on Linux doesn't speak by itself. It hands the text to speech-dispatcher, which plays
the audio on its own rather than through Chromium. The stock engine (espeak-ng) sounds very
robotic, so speech-dispatcher runs [Piper](https://github.com/rhasspy/piper) instead, an offline
neural voice.

```bash
sudo apt install -y speech-dispatcher espeak-ng

mkdir -p ~/piper && cd ~/piper
curl -L -o piper.tar.gz https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_aarch64.tar.gz
tar xzf piper.tar.gz
curl -L -o en_US-ryan-low.onnx      https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/low/en_US-ryan-low.onnx
curl -L -o en_US-ryan-low.onnx.json https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/low/en_US-ryan-low.onnx.json

sudo tee /etc/speech-dispatcher/modules/piper.conf >/dev/null <<'EOF'
GenericExecuteSynth "printf %s \'$DATA\' | /home/familyhub/piper/piper/piper --model /home/familyhub/piper/en_US-ryan-low.onnx --output_file /tmp/sd-piper.wav 2>/dev/null && pw-play /tmp/sd-piper.wav"
GenericLanguage "en" "en" "utf-8"
AddVoice "en" "MALE1" "ryan"
DefaultVoice "ryan"
GenericMaxChunkLength 5000
GenericDelimiters "|"
EOF

printf '\nAddModule "piper" "sd_generic" "piper.conf"\nDefaultModule piper\n' | sudo tee -a /etc/speech-dispatcher/speechd.conf >/dev/null

pkill -x speech-dispatch; sleep 1
spd-say -O                     # → only "piper"
spd-say "Hello from the family hub."
sudo systemctl restart lightdm
```

Then on the panel, turn on **🔊** in the Assistant card. Reading replies aloud is per device and
**off by default**.

Things that matter here, each learned the hard way:

- **Only Piper may be loaded.** If speech-dispatcher offers espeak-ng too, Chromium picks an
  espeak voice by itself. Keep `AddModule "piper"` as the only uncommented `AddModule` line in
  `/etc/speech-dispatcher/speechd.conf`. If *no* `AddModule` line is left, speech-dispatcher
  loads espeak-ng automatically, so `spd-say -O` listing only `espeak-ng` means the Piper line
  is missing.
- **Restarting speech-dispatcher:** `pkill -x speech-dispatch`. Linux cuts process names to 15
  characters, so plain `pkill speech-dispatcher` matches nothing and the old settings stay live.
  **Never `pkill -f speech-dispatcher`:** it matches Chromium's `--enable-speech-dispatcher` flag
  and kills the hub (`lwrespawn` brings it back after a moment).
- **After restarting speech-dispatcher, restart the hub too** (`sudo systemctl restart lightdm`,
  or just `sudo reboot`). Chromium doesn't reconnect to a speech-dispatcher that went away, so
  the Assistant goes silent until it's restarted.
- **Test in the hub, not with `spd-say`.** During setup, `spd-say` cut sentences short or played
  nothing while the hub spoke fine, and `spd-say -w` sometimes never returned (Ctrl+C gets the
  prompt back). It's fine for a first "does Piper load" check (`spd-say -O`), but judge the
  voice by asking the Assistant something.
- **Piper writes a file, then plays it.** Streaming (`--output_raw` piped to a player) lost the
  first few seconds of every reply: the Pi 3 needs ~2.6 s to load the voice, and the stream
  starved meanwhile. Piping into `aplay` also failed outright once the hum was running (see the
  busy note above). `pw-play` of a finished file is the only version that played every word.
- **One Piper run per reply** (`GenericMaxChunkLength 5000` and `GenericDelimiters "|"`). By
  default speech-dispatcher cuts a reply at every `.`, `,`, `!` and so on, and runs Piper once
  per piece. Each run reloads the voice, so Ryan paused for seconds between sentences. `|` is
  just a character the Assistant never says, so nothing gets cut. Confirmed 2026-10-29: no
  pauses between sentences after a reboot.
- **Speed is the limit on a Pi 3B+.** One sentence of ~4.4 s audio took ~7 s to make with the
  "low" voices (real-time factor ~0.9) and ~10 s with "medium" (~1.5), voice load included.
  Because the whole reply is made before any of it plays, there's a long pause before Ryan
  starts: roughly the voice load plus the length of the reply (~22 s for a 12.6 s reply). That's
  why Gemini is the main voice and Piper only the backup.
- **Other voices:** download a different voice's two files and change the model path in
  `piper.conf`. `en_US-lessac-low` (female) and `en_GB-alan-low` (British male) were tried and
  work. Piper has no Australian English voices. Medium/high quality voices sound better but are
  too slow here.

Files left from testing that are safe to delete: `~/pingtest.html`, and in `~/piper` the
`lessac`/`alan` voice files and `piper.tar.gz`.

### 11. Memory headroom (measured)

1 GB is tight but it holds. Four minutes after a session restart, signed in, with the month
view, weather and sidebar loaded (desktop and taskbar removed per step 5a):

| | |
|---|---|
| Available RAM | ~330 MB of 905 MB |
| Swapped out | ~185 MB, compressed by zram into ~37 MB of RAM (no SD writes) |
| Idle CPU | ~68% idle with all animations running |

Removing the desktop and taskbar bought back ~100 MB. If it ever gets tight (Chromium tabs
crashing, the hub reloading on its own), check with `free -m` and `vmstat 5`: steady non-zero
`si`/`so` columns mean it's thrashing. The real fix at that point is a Pi 4/5 with 2 GB+.

---

## Wall Panel — Remote Access

You can see and control the panel's screen from another computer (we use the Mac mini), which
saves walking to the kitchen to fix a frozen page or change a setting.

### On the Pi (one time)

1. Run `sudo raspi-config`
2. **Interface Options → VNC → Enable.** This turns on whichever VNC server your Raspberry Pi
   OS version uses: WayVNC on recent versions, RealVNC on older ones.
3. **Interface Options → SSH → Enable.** Useful for quick fixes that don't need the screen.

### From the Mac

- **See the screen:** install **RealVNC Viewer** (free) and connect to the Pi. macOS's built-in
  Screen Sharing (Finder → **Go → Connect to Server** → `vnc://<pi-address>`) may also work, but
  it doesn't always get along with WayVNC. If it refuses to connect, use RealVNC Viewer.
- **Command line:** `ssh <username>@<pi-address>` in Terminal. `sudo reboot` restarts the
  panel without touching it.

For `<pi-address>`, use the Pi's Tailscale name from the
[Tailscale admin console](https://login.tailscale.com/admin/machines) if it's on your tailnet
(step 6c). That works from anywhere. At home, the Pi's local IP address or
`<hostname>.local` works too.

> **Disconnect when you're done.** A Raspberry Pi 3 has 1 GB of RAM and is already busy running
> the hub. VNC adds load, so expect a laggy picture, and don't leave a session open.

---

## Feature Configuration Reference

### Appearance Themes

⚙️ **Settings → 🎨 Look & Feel** has two pickers. **Theme** sets the look:

| Theme | Description |
|---|---|
| ✦ Tactile | Hand-made paper cards with soft shadows, faint grain and a serif display font (default) |
| ◇ Glass | Clear glass panels floating over a soft colored scene (or your background photo) |
| ▤ Paper | A flat printed planner page: ruled days, no shadows, serif headings |

**Colors** picks light or dark, and works with any theme:

| Colors | Description |
|---|---|
| 🌓 Auto | Follows the device's light/dark setting and switches with it (default) |
| ☀️ Light | Light grey background, dark text |
| 🌙 Dark | Deep charcoal background, blue accents |
| 👁 Accessible | High-contrast dark theme with a colorblind-safe (Okabe-Ito) palette |

Tactile's grain is turned off under Accessible colors.

### Widget Placement

Every widget can be shown in the **right sidebar** or the **bottom strip** below the calendar. Configure this in ⚙️ **Settings → 🧩 Widget Layout**. Each widget has a radio button for Sidebar or Bottom placement, plus a checkbox to show/hide it entirely.

### Multi-Location Weather

The weather widget supports multiple cities:
1. ⚙️ **Settings → 🌤 Weather** → type a city in the **Locations** field → click **Add**
2. Repeat for each city
3. The widget shows **‹** and **›** navigation arrows and dot indicators when you have more than one location
4. Each dot is also clickable to jump directly to that city

### Google Photos Background

After signing in with Google:
1. Click ⚙️ **Settings → 🎨 Look & Feel**
2. Click **Choose from Google Photos**
3. A Google Photos picker opens — select photos or albums
4. Click **Import selected**

Photos are downloaded and stored locally in your browser (IndexedDB). They persist between sessions. The slideshow interval is configurable in Settings.

### Calendar Toggles

After signing in:
- Your calendars appear as toggle rows in the **Calendars** sidebar card
- Each row shows a coloured dot, the calendar name, and a checkbox
- Uncheck a calendar to hide its events from all views
- In ⚙️ **Settings → 📅 Calendar**, you can assign custom labels and colors to each calendar
- Toggle the **National Holidays** overlay on/off in calendar settings

### Recurring Items

Anything on a schedule that isn't in Google Calendar: medications, trash and recycling night, air filters, smoke alarm checks. They all show as one 🔁 Recurring calendar you can toggle like any other, and each item keeps its own color.

1. ⚙️ **Settings → 📅 Calendar → 🔁 Recurring** → **＋ Add recurring**
2. Tap the emoji to change it, type what repeats, and tap the color dot to pick its color
3. **Repeats**: every N days, weeks, months or years. For weekly items, tap the days it falls on (e.g. every 2 weeks on Tue for biweekly recycling)
4. **Starts** appears only when it changes the schedule: for monthly and yearly items it sets the day of the month, and for every-2+ items it sets which weeks or days count. Otherwise the item starts today
5. **Time**: leave **All day** ticked, or untick it to set a time (useful for medications)
6. Tap **Add**. To change an item later, tap ✎ beside it, edit, and tap **Save**. **Cancel** or **‹ Recurring** goes back without saving

Recurring items are shared through Firestore, so they show on every device. If you used the older separate Medications or Trash & Recycling lists, those were moved into Recurring automatically.

### School Day Cycle

Tracks a school's internal rotating day (e.g. a 4-day A/B/C/D schedule), shown as a small "Day N" badge in Week and Day calendar views only.

1. ⚙️ **Settings → 🏫 School → 🔁 School Day Cycle** → set the date Day 1 starts, the last day of the school year, and the cycle length (defaults to 4), then **Save**
2. Add any non-school days (holidays, breaks) so they're skipped rather than counted — the cycle only advances on weekdays that aren't marked off
3. Optionally add **Class Schedule by Day** entries: a subject, which day number(s) it falls on, and which family members have it — e.g. "Gym, Day 1 & 3, Kate" — these show as small chips under the Day N badge
4. The same panel also holds **🏫 Hourly Class Schedule**, a separate, older feature for weekly recurring class periods with specific times (e.g. "Math, 9:00–9:50, Mon/Wed/Fri") — unrelated to the day-rotation cycle, just grouped in the same Settings tab

### School Dates from Email (optional)

A small Google Apps Script reads your ParentSquare mail twice a day and puts school dates (no-school days, half days, early dismissals, conferences, one-off events) on a **From Email** calendar that the Hub shows. It runs in your own Google account; the Hub needs no changes. Sports schedules don't need it: subscribe to the team's calendar feed instead (LeagueApps: the app's **My Account**, your player, **Subscribe to Calendar**; other team apps usually have a Subscribe or Sync Calendar option on their schedule page) and add the link in the Hub as a calendar subscription.

1. Get a Gemini key from Google AI Studio (a billing-free project; see Troubleshooting if the free tier is disabled)
2. Go to script.google.com and create a new project. Name it "Family Hub email scan"
3. Paste `tools/email-scan/Code.gs` into `Code.gs`. Add script files named `dedupe` and `deliveries` and paste `tools/email-scan/dedupe.gs` and `tools/email-scan/deliveries.gs` into them
4. **Project Settings**: tick **Show "appsscript.json" manifest file in editor**, then paste `tools/email-scan/appsscript.json` over it. Under **Script Properties**, add `GEMINI_KEY` with your key
5. Select `setup` in the toolbar and click **Run**. Approve the consent screen; it asks to read Gmail, manage calendars, call Gemini and run on a schedule. The script never sends, deletes or labels mail
6. Optional: in Gmail, create a label named `Hub`. Anything you tag with it gets scanned too, whoever sent it
7. **First run.** In the Hub, hide the new **From Email** calendar. Run `backfill` in the editor; it covers the last 60 days and stops itself after about 4 minutes (roughly 15 emails, paced for the free tier), so run it again until the log says nothing is left. Progress is kept even if Google cuts a run off. The free tier also caps each model at roughly 25 calls a day: if every email fails with `HTTP 429 (GenerateRequestsPerDay…)`, the rest waits until the cap resets overnight (midnight Pacific). Check the calendar in Google Calendar: each date should be there once. Then unhide it in the Hub and give it its own color

**Deliveries.** The same scan also reads shipping emails (subjects like "shipped", "out for delivery", "delivered", "arriving"; not the Promotions or Social tabs) and puts each package on a **Deliveries** calendar on the day it's expected: "📦 Zappos arriving (running shoes)", with the tracking link when the email prints a UPS, USPS or FedEx number. Later emails about the same package move it or change it to "out for delivery" or "delivered ✓" rather than adding another. It looks back 7 days only, even in `backfill`. `setup` creates the calendar and adds `delivery` to `ADD_KINDS`; remove it to turn deliveries off. To read a different set of emails, set a `DELIVERY_QUERY` script property (a Gmail search). Each shipping email is one Gemini call, about 3–4 per order, and its text (which can include your address) goes to Gemini the same way school mail does.

Wrong or unwanted events: fix or delete them in the Hub like any other event. Once you've edited an event, the scan leaves it alone, and once you've deleted one, a later email about it won't add it back. To choose what gets added at all, edit the `ADD_KINDS` script property (Project Settings > Script Properties; `setup` creates it). It's a comma-separated list of `no-school`, `half-day`, `early-dismissal`, `conference` and `event` (one-off events like concerts and picture day); remove the ones you don't want. Events already on the calendar stay until you delete them. `resetSeen` forgets everything the scan remembers, deletions included, for redoing a backfill from scratch. To turn the scan off, run `teardown`. Deleting the calendar removes everything it added. If the scan stops working, Google emails you about a failed run; `status` in the editor shows the last result.

### Shopping List — Clear Options

The Shopping card header has two clear buttons:
- **✕ done** — removes only items you've checked off
- **✕ all** — removes every item (asks for confirmation first)

### To-Do List — Clear Options

Same two clear buttons as Shopping. To-Do items can also be assigned to a family member and given a due date — overdue items appear highlighted on calendar views.

### SMS Shopping List

1. ⚙️ **Settings → 🛒 Shopping** → add contacts with nickname and phone number
2. In the Shopping List card, click **📱 SMS ▾** to pick a recipient
3. Your device's SMS app opens with the list pre-filled

### Budget

1. In the **💰 Budget** sidebar card, click **+ Add**
2. Fill in name, amount, frequency, and which day it falls on
3. A **Budget Total** pill appears in the card showing the total for the current calendar period (month or week), and matching bills show up in Month/Week/Day calendar views too
4. The card is hidden when no bills exist at all; the total pill is hidden when none fall in the current period
5. Click the **👁** button in the card header to hide all dollar amounts (card, total pill, and every calendar view's bill pills) without removing anything — tap **🙈** to show them again. This is a per-device setting (not synced), meant for a public wall display: leave amounts visible on your phone/laptop and hide them just on the kiosk.

### Chore Chart

1. ⚙️ **Settings → ⭐ Chores** → configure a reward name and point threshold per family member
2. In the Chore Chart card, type a chore name, set its point value, choose who it's assigned to, and click **Add**
3. Each day, family members tap the checkbox next to their chore to mark it done — the progress bar fills as points accumulate
4. When a member hits their threshold, a pulsing **🎉 Redeem!** button appears — click it to reset their points and celebrate with confetti
5. Chores reset automatically each day (marking done is per-day, not permanent)
6. The Chore Chart can be placed in the sidebar or the bottom strip — in the bottom strip, each family member gets their own card displayed horizontally

> **Requires Firebase** — points and completion status sync across all devices in real time.

### Meal Planning Loading Messages

The funny loading messages shown while AI thinks are customizable:
1. ⚙️ **Settings → 🍽 Meals** → scroll to **Loading Messages**
2. Add, remove, or reset to defaults

---

## OAuth App — Stay in Testing Mode

When you try to publish the OAuth consent screen app, Google will say **"Your app requires verification."** This is expected — apps requesting Calendar and Photos scopes must go through a formal review (weeks-long, requires a privacy policy). **Don't submit for review.**

Instead, keep the app in **Testing** mode and add each family member as a test user:

1. Google Cloud Console → **APIs & Services → OAuth consent screen**
2. Scroll to **Test users → Add users**
3. Add every family member's Google email address
4. Click **Save**

Family members will see an "unverified app" warning the first time they sign in — click **Advanced → Go to Family Hub** to proceed. This only happens once per device.

> **Note on token expiry:** This app uses short-lived access tokens (1 hour) that Google silently refreshes in the background while users are signed in to Google. The 7-day refresh token limit that applies to testing mode does not affect this app's sign-in flow.

---

## Sharing with Family Members

Family Hub can be shared in two ways:

**Option A — Share via Netlify (easiest)**
1. Send family members the Netlify URL
2. Add each person's Google account as a Test User in Google Cloud Console (see above)
3. They open the URL, click **Sign in with Google**, and they're in
4. Shopping, To-Do, Budget, Meal Plans, Family Members, and Chore Chart sync automatically via Firebase

**Option B — Each person runs it locally**
1. Send each family member a copy of the whole folder: `family-hub.html`, `hub-theme.css`, `family-hub.css`, `family-hub.js`, `config.js` and the `fonts/` folder (without `hub-theme.css` the page loads with no colors)
2. They keep everything in the same folder and run `python3 -m http.server 8080`
3. Add their Google account as a Test User in Google Cloud Console (Step 1c)
4. They sign in with their own Google account
5. Shopping, To-Do, Budget, Meal Plans, Family Members, and Chore Chart sync automatically via Firebase

**What syncs across devices (Firebase):**
- Shopping List items ✅
- To-Do items ✅
- Budget items ✅
- Meal Plans ✅
- Family Members (names, colors, points) ✅
- Chore Chart (chores, completion status, rewards) ✅

**What is local per-device:**
- Settings (name, API keys)
- Appearance theme
- Weather locations
- Calendar view preferences
- Background photos
- Word of the Day / Dad Joke cache
- Widget placement preferences
- Budget privacy toggle (👁/🙈 — deliberately per-device so a wall display can hide amounts while other devices keep them visible)

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Google sign-in does nothing | Must be served over HTTP/HTTPS — not `file://`. Use the Netlify URL or `http://localhost:8080`. Also ensure the origin is in Authorized JavaScript Origins in Google Cloud Console. |
| "This app isn't verified" warning | Click **Advanced → Go to Family Hub (unsafe)** — this is normal for personal apps in test mode |
| Weather shows nothing | Check that a location is added in ⚙️ Settings → 🌤 Weather. The widget needs no key, so a blank widget usually means no location or a failed network request to Open-Meteo |
| Meal AI says "rate limited" | You've hit the free daily limit — it resets at midnight Pacific Time |
| Meal AI says "API not enabled" | Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and create a fresh key in a new project |
| Photos don't appear as background | Re-open the Photos Picker and re-import — Picker sessions expire |
| Calendar shows no events | Check that your Google account is a Test User in Cloud Console |
| Calendars card shows nothing | The card shows a placeholder until you sign in — click **Sign in with Google** |
| Lists don't sync | Check `FIREBASE_CONFIG` is set on Netlify and you redeployed, Google sign-in is enabled in Firebase Authentication, and the signed-in email is in your published Firestore rules (Step 2e) |
| AI or Event Discovery not working on Netlify | Go to **Project Configuration → Environment variables** and confirm `GEMINI_KEY` (AI) and `OWM_KEY` (Event Discovery only) are set, then trigger a new deploy |
| AI key not found on Netlify | Keys must be added before deploying — Netlify functions read env vars at runtime, but a fresh deploy is required after adding them |
| Word of the Day shows "Loading…" | The dictionary API may be temporarily unavailable — click the ↺ refresh button |
