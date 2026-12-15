import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const node = process.execPath;
const script = path.join(import.meta.dirname, 'index.js');
const off = process.argv[2] === 'off';
const home = os.homedir();

function write(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    console.log(`wrote ${file}`);
}

function remove(file: string): void {
    fs.rmSync(file, { force: true });
    console.log(`removed ${file}`)
}

function startNow(): void {
    spawn(node, [script, '--background'], { detached: true, stdio: 'ignore' }).unref();
}

if (process.platform === 'darwin') {
    const file = path.join(home, 'Library', 'LaunchAgents', 'app.codin.deamon.plist');
    const target = `gui/${os.userInfo().uid}`;
    try {
        execFileSync('launchctl', ['bootout', target, file], { stdio: 'ignore'});
    } catch {

    }
    if (off) {
        remove(file);
    } else {
        write(file, `<?xml version="1.0" encoding="UTF-8"?>
                    <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
                    <plist version="1.0">
                    <dict>
                    <key>Label</key><string>app.codin.daemon</string>
                    <key>ProgramArguments</key>
                    <array>
                    <string>${node}</string>
                    <string>${script}</string>
                    <string>--background</string>
                    </array>
                    <key>RunAtLoad</key><true/>
                    <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
                    </dict>
                    </plist>
`);
            execFileSync('launchctl', ['bootstrap', target, file]);
    }
} else if (process.platform === 'win32') {
    const file = path.join(process.env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'codin-daemon.vbs');
    if (off) {
        remove(file);
    } else {
        write(file, `CreateObject("WScript.Shell").Run """${node}"" ""${script}"" --background", 0, False\r\n`);
        startNow();
    }
} else {
    const file = path.join(home,'.config', 'autostart', 'codin-daemon.desktop');
    if (off) {
        remove(file);
    } else {
        write(file, `[Desktop Entry]
        Type=Application
        Name=codin daemon
        Exec="${node}" "${script}" --background
        X-GNOME-Autostart-enabled=true
        `)
            startNow();
            console.log(`Hyprland ignores this file. Add to hyprland.conf instead:\n    exec-once = "${node}" "${script}" --background`);
    }
}

console.log(off ? 'autostart is off. A daemon that is running now keeps running.' : 'autostart is on, the log is in ~/.codin/daemon.log');