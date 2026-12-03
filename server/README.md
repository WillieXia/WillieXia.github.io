# Games server

One small Node program holds every room and every game's full state, runs the rules engines in
`../games/*/engine.js`, and sends each player only what that player may see. The website on
GitHub Pages connects to it over `wss://`. It has **no npm dependencies**, so there is nothing to
install besides Node.

- WebSocket endpoint: `/ws`
- Health check: `GET /healthz` returns `{"ok":true,"uptimeSec":…,"connections":…,"rooms":…,"players":…}`
- Settings (environment variables): `PORT` (default `8787`), `HOST` (default `0.0.0.0`; use
  `127.0.0.1` when only a tunnel connects), `ALLOWED_ORIGINS` (comma-separated extra site
  origins; `https://williexia.github.io` and localhost are always allowed)
- Built-in limits: 200 rooms, 500 connections, 8 KB messages, about 10 messages/second per
  connection, empty rooms deleted after 10 minutes, rooms deleted after 24 hours, a host who is
  gone for a minute hands the host role to another player. One heartbeat timer and one sweep
  timer run for the whole server; an idle server does nothing else.

The rest of this page sets it up on an always-on **Windows** laptop. Run the PowerShell
commands in an elevated ("Run as administrator") PowerShell window.

## 1. Install Node and get the code

```powershell
winget install OpenJS.NodeJS.LTS
# open a new PowerShell window so `node` is on PATH, then:
git clone https://github.com/WillieXia/WillieXia.github.io.git C:\games
cd C:\games\server
npm start
```

(No git? Download the repository ZIP from GitHub and unzip it to `C:\games`.)

Check it from another window:

```powershell
Invoke-RestMethod http://localhost:8787/healthz
```

Stop it with **Ctrl+C**. To update later: `cd C:\games; git pull`, then restart the task
(step 2).

## 2. Keep it running (recommended: Task Scheduler)

Task Scheduler is built into Windows, starts the server at boot (before anyone logs in), and
restarts it if it crashes. The server only needs to listen on `127.0.0.1`, because the tunnel
(step 4) connects from the same machine.

```powershell
[Environment]::SetEnvironmentVariable('HOST', '127.0.0.1', 'Machine')
[Environment]::SetEnvironmentVariable('PORT', '8787', 'Machine')

$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute 'cmd.exe' `
  -Argument "/c `"`"$node`" index.js >> C:\games\server.log 2>&1`"" `
  -WorkingDirectory 'C:\games\server'
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount
Register-ScheduledTask -TaskName 'GamesServer' -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal
Start-ScheduledTask -TaskName 'GamesServer'
```

Useful commands:

```powershell
Get-ScheduledTask -TaskName 'GamesServer' | Get-ScheduledTaskInfo   # last run / result
Stop-ScheduledTask -TaskName 'GamesServer'; Start-ScheduledTask -TaskName 'GamesServer'  # restart
Get-Content C:\games\server.log -Tail 20 -Wait                      # watch the log
Unregister-ScheduledTask -TaskName 'GamesServer'                     # remove
```

Alternative: [NSSM](https://nssm.cc/) wraps it as a real Windows service
(`nssm install GamesServer "C:\Program Files\nodejs\node.exe" index.js`, then set the startup
directory to `C:\games\server` and `nssm start GamesServer`). Task Scheduler needs no extra
software, so it is the default here.

## 3. Firewall and power

- **Firewall:** nothing to open. The tunnel makes an outbound connection, and with
  `HOST=127.0.0.1` the server is not reachable from the network directly. If Windows ever asks
  whether to allow Node.js on networks, you can decline.
- **Do not sleep** while plugged in, including with the lid closed:

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
powercfg /setactive SCHEME_CURRENT
```

Windows Update restarts are fine: the task starts again at boot.

## 4. Expose it over HTTPS (TLS tunnel)

GitHub Pages is served over HTTPS, so browsers will only connect to a `wss://` address with a
valid certificate. A tunnel gives you that without opening ports or touching the router.

### Recommended: Tailscale Funnel (free, no domain needed)

Funnel gives a stable `https://<laptop-name>.<tailnet>.ts.net` address with a certificate, and
Tailscale runs as a Windows service, so it survives reboots.

```powershell
winget install Tailscale.Tailscale
tailscale up                      # sign in in the browser window that opens
tailscale funnel --bg 8787        # first time: follow the link it prints to enable HTTPS + Funnel
tailscale funnel status           # shows the public https:// URL
```

Then visit `https://<laptop-name>.<tailnet>.ts.net/healthz` from your phone to confirm.

### Alternative: Cloudflare Tunnel (needs a domain on Cloudflare)

In the Cloudflare dashboard, go to Zero Trust, then Networks, then Tunnels, and create a
tunnel; add a public hostname such as `games.example.com` pointing to `http://localhost:8787`.
The dashboard shows an install command with a token; run it on the laptop:

```powershell
winget install Cloudflare.cloudflared
cloudflared.exe service install <TOKEN-FROM-THE-DASHBOARD>
```

That installs `cloudflared` as a Windows service that starts at boot. (Cloudflare's "quick
tunnels" change address every restart, so they are not suitable here.)

## 5. Point the website at it

Edit `games/config.js` in the repository and set:

```js
export const SERVER_URL = 'wss://<laptop-name>.<tailnet>.ts.net/ws';   // or wss://games.example.com/ws
```

Commit and push; GitHub Pages republishes the site. For testing without changing the file, add
`?server=wss://…/ws` to the site URL. If the site ever moves to a custom domain, add it to
`ALLOWED_ORIGINS` (machine environment variable, then restart the task).

## macOS / Linux (short version)

`cd server && HOST=127.0.0.1 npm start` works the same. To keep it running, use a systemd unit
on Linux:

```ini
# /etc/systemd/system/games.service
[Unit]
Description=Games server
After=network-online.target
[Service]
WorkingDirectory=/opt/games/server
Environment=HOST=127.0.0.1 PORT=8787
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
```

(`sudo systemctl enable --now games`), or a launchd agent on macOS with `KeepAlive` set to
true and `ProgramArguments` of `node index.js`. The tunnel steps are the same
(`tailscale funnel --bg 8787` or `cloudflared service install <token>`).

## Development

```bash
npm test                         # from the repository root: engines + server integration tests
node server/index.js             # local server on :8787
python3 -m http.server 8000      # serve the site; open http://localhost:8000/#games
```

On `localhost` the site talks to `ws://localhost:8787/ws` automatically.
