import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function daemonLabel(manifest) {
  const safeId = String(manifest?.workspaceId || 'default').replace(/[^A-Za-z0-9_-]/g, '');
  return 'com.staffmor.office.' + safeId;
}

export function daemonDescriptor({ dir, manifest, homeDir = os.homedir(), platform = process.platform }) {
  const label = daemonLabel(manifest);
  const absDir = path.resolve(dir);
  const logDir = path.join(absDir, 'data', 'logs');
  if (platform === 'darwin') {
    return {
      platform,
      label,
      kind: 'launchd',
      unitPath: path.join(homeDir, 'Library', 'LaunchAgents', label + '.plist'),
      logDir,
      outLog: path.join(logDir, 'office.log'),
      errLog: path.join(logDir, 'office.err.log'),
    };
  }
  if (platform === 'linux') {
    const unitName = label.replace(/\./g, '-') + '.service';
    return {
      platform,
      label,
      unitName,
      kind: 'systemd-user',
      unitPath: path.join(homeDir, '.config', 'systemd', 'user', unitName),
      logDir,
      outLog: path.join(logDir, 'office.log'),
      errLog: path.join(logDir, 'office.err.log'),
    };
  }
  return {
    platform,
    label,
    kind: 'windows-startup',
    unitPath: path.join(homeDir, 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', label + '.cmd'),
    logDir,
    outLog: path.join(logDir, 'office.log'),
    errLog: path.join(logDir, 'office.err.log'),
  };
}

export function renderDaemonUnit({ dir, manifest, execPath = process.execPath, homeDir = os.homedir(), platform = process.platform }) {
  const desc = daemonDescriptor({ dir, manifest, homeDir, platform });
  const absDir = path.resolve(dir);
  const setupScript = path.join(absDir, 'app', 'setup.mjs');
  if (platform === 'darwin') {
    const pathEnv = ['/opt/homebrew/bin', '/usr/local/bin', path.dirname(execPath), '/usr/bin', '/bin'].filter(Boolean).join(':');
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      '  <key>Label</key>',
      `  <string>${xmlEscape(desc.label)}</string>`,
      '  <key>ProgramArguments</key>',
      '  <array>',
      `    <string>${xmlEscape(execPath)}</string>`,
      `    <string>${xmlEscape(setupScript)}</string>`,
      `    <string>${xmlEscape(absDir)}</string>`,
      '    <string>--no-open</string>',
      '  </array>',
      '  <key>WorkingDirectory</key>',
      `  <string>${xmlEscape(absDir)}</string>`,
      '  <key>EnvironmentVariables</key>',
      '  <dict>',
      '    <key>PATH</key>',
      `    <string>${xmlEscape(pathEnv)}</string>`,
      '    <key>STAFFMOR_NO_OPEN</key>',
      '    <string>1</string>',
      '  </dict>',
      '  <key>RunAtLoad</key>',
      '  <true/>',
      '  <key>KeepAlive</key>',
      '  <true/>',
      '  <key>ProcessType</key>',
      '  <string>Interactive</string>',
      '  <key>StandardOutPath</key>',
      `  <string>${xmlEscape(desc.outLog)}</string>`,
      '  <key>StandardErrorPath</key>',
      `  <string>${xmlEscape(desc.errLog)}</string>`,
      '</dict>',
      '</plist>',
      '',
    ].join('\n');
  }
  if (platform === 'linux') {
    const q = (s) => '"' + String(s).replace(/(["\\])/g, '\\$1') + '"';
    return [
      '[Unit]',
      `Description=Staffmor Office (${manifest?.orgId || desc.label})`,
      'After=network-online.target',
      '',
      '[Service]',
      'Type=simple',
      `WorkingDirectory=${q(absDir)}`,
      `ExecStart=${q(execPath)} ${q(setupScript)} ${q(absDir)} --no-open`,
      'Environment=STAFFMOR_NO_OPEN=1',
      'Restart=on-failure',
      'RestartSec=3',
      '',
      '[Install]',
      'WantedBy=default.target',
      '',
    ].join('\n');
  }
  return `@echo off\r\nset STAFFMOR_NO_OPEN=1\r\nstart "" /B "${execPath}" "${setupScript}" "${absDir}" --no-open\r\n`;
}

export function installDaemon({ dir, manifest, execPath = process.execPath, homeDir = os.homedir(), platform = process.platform, run = spawnSync, dryRun = false }) {
  const desc = daemonDescriptor({ dir, manifest, homeDir, platform });
  const content = renderDaemonUnit({ dir, manifest, execPath, homeDir, platform });
  fs.mkdirSync(desc.logDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.dirname(desc.unitPath), { recursive: true });
  fs.writeFileSync(desc.unitPath, content, { mode: 0o644 });
  let loaded = false;
  let note = 'Background service file written.';
  if (!dryRun) {
    if (platform === 'darwin') {
      const uid = typeof process.getuid === 'function' ? process.getuid() : '';
      const domain = 'gui/' + uid;
      run('launchctl', ['bootout', domain, desc.unitPath], { encoding: 'utf8' });
      const b = run('launchctl', ['bootstrap', domain, desc.unitPath], { encoding: 'utf8' });
      loaded = b.status === 0;
      note = loaded ? 'Installed and started macOS LaunchAgent (' + desc.label + ').' : 'Wrote LaunchAgent plist (' + desc.unitPath + '); run launchctl bootstrap gui/$(id -u) to start.';
    } else if (platform === 'linux') {
      run('systemctl', ['--user', 'daemon-reload'], { encoding: 'utf8' });
      const e = run('systemctl', ['--user', 'enable', '--now', desc.unitName], { encoding: 'utf8' });
      loaded = e.status === 0;
      note = loaded ? 'Installed and started systemd user service (' + desc.unitName + ').' : 'Wrote systemd user unit (' + desc.unitPath + '); enable with systemctl --user enable --now.';
    } else {
      loaded = true;
      note = 'Wrote Windows Startup launcher (' + desc.unitPath + '). Staffmor will start automatically at sign-in.';
    }
  }
  return { installed: true, loaded, ...desc, note };
}

export function uninstallDaemon({ dir, manifest, homeDir = os.homedir(), platform = process.platform, run = spawnSync, dryRun = false }) {
  const desc = daemonDescriptor({ dir, manifest, homeDir, platform });
  const existed = fs.existsSync(desc.unitPath);
  if (!dryRun && existed) {
    if (platform === 'darwin') {
      const uid = typeof process.getuid === 'function' ? process.getuid() : '';
      run('launchctl', ['bootout', 'gui/' + uid, desc.unitPath], { encoding: 'utf8' });
    } else if (platform === 'linux') {
      run('systemctl', ['--user', 'disable', '--now', desc.unitName], { encoding: 'utf8' });
    }
  }
  if (existed) fs.rmSync(desc.unitPath, { force: true });
  return { installed: false, removed: existed, ...desc };
}

export function daemonStatus({ dir, manifest, homeDir = os.homedir(), platform = process.platform, run = spawnSync, dryRun = false }) {
  const desc = daemonDescriptor({ dir, manifest, homeDir, platform });
  const installed = fs.existsSync(desc.unitPath);
  let running = false;
  if (installed && !dryRun) {
    if (platform === 'darwin') {
      const uid = typeof process.getuid === 'function' ? process.getuid() : '';
      const r = run('launchctl', ['print', 'gui/' + uid + '/' + desc.label], { encoding: 'utf8' });
      running = r.status === 0 && /state = running/i.test(String(r.stdout || ''));
    } else if (platform === 'linux') {
      const r = run('systemctl', ['--user', 'is-active', desc.unitName], { encoding: 'utf8' });
      running = r.status === 0 && String(r.stdout || '').trim() === 'active';
    }
  }
  return { installed, running, ...desc };
}
