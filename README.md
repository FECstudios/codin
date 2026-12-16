# codin
A self-hosted coding time tracker, a Hackatime alternative.
Works on macOS, Windows and Linux.

**Demo video:** https://cdn.hackclub.com/01a27fd0-6f3b-721a-8e37-6f01146bdb4c/codinvideo.mp4

## How it works

- **codin-daemon** runs on your computer, looks at the active window every 5 s
  and writes hash-chained spans to `~/.codin`. It uploads them to your server.
- **vscode-codin** and **codin-browser** tell the daemon what you are doing.
- **codin-server** stores everything and shows your profile at `/u/<name>`.

## Install on your computer

You need Node 24 or newer and git.

```
git clone https://github.com/FECstudios/codin
cd codin/codin-daemon
npm ci
```

1. Open your server's `/me` page, log in with Hack Club and copy the login command.
2. Run it in `codin-daemon`: `npm run login -- codin_... https://your-server`
3. Start the daemon when you log in: `npm run autostart`
4. Check it: `npm run status`

Platform notes:

- **macOS**: allow node in System Settings > Privacy & Security > Screen Recording,
  otherwise window titles are empty.
- **Windows**: nothing extra.
- **Linux**: Hyprland needs `hyprctl`, KDE Wayland needs `kdotool`, X11 works as is.
  On Hyprland add the `exec-once` line that `npm run autostart` prints.

Turn autostart off with `npm run autostart -- off`. The log is in `~/.codin/daemon.log`.

## Run your own server

See `codin-server/deploy/` (a normal Linux server) or `codin-server/deploy/nest/`
(Hack Club Nest).

## License

[GNU AGPLv3](LICENSE)
