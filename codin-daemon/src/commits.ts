import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs'
import * as path from 'node:path'
import { DIR } from './store.js'
import { Config, loadConfig } from './config.js';

const exec = promisify(execFile);

const EVERY_MS = 10 * 60 * 1000;
const FIRST_SCAN_S = 7 * 24 * 60 * 60;
const OVERLAP_S = 10 * 60
const BATCH = 500;
const MAX_LINES = 1_000_000
const STATE_FILE = path.join(DIR, 'commit-state.json');

export interface Commit {
    project: string;
    sha: string;
    time: number;
    files: number;
    added: number;
    removed: number;
}

type State = Record<string, number>;

function readState(): State {
    try {
        return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
    } catch {
        return {};
    }
}

function saveState(s: State): void {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(s));
    fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
}

const repos = new Set<string>(Object.keys(readState()));

export function addRepo(repo: string): void {
    if (!path.isAbsolute(repo) || repos.has(repo)) return;
    repos.add(repo);
    console.log(`   commits: watching ${repo}`);
}

async function git(repo: string, args: string[]): Promise<string> {
    const { stdout } = await exec('git', ['-C', repo, '-c', 'core.fsmonitor=false', ...args], {
        maxBuffer: 20 * 1024 * 1024,
    });
    return stdout;
}

export async function readCommits(repo: string, sinceS: number): Promise<Commit[]> {
    const email = (await git(repo, ['config', 'user.email'])).trim();
    const out = await git(repo, [
        'log', '--no-merges', '--fixed-strings', `--author=${email}`,
        `--since=${new Date(sinceS * 1000).toISOString()}`,
        '--format=%x1e%H %ct', '--numstat',
    ])

    const project = path.basename(repo);
    const commits: Commit[] = []
    for (const block of out.split('\x1e')) {
        const [head, ...lines] = block.trim().split('\n');
        if (!head) continue;
        const [sha, time] = head.split(' ')
        let files = 0;
        let added = 0;
        let removed = 0;
        for (const line of lines) {
            const [a, r] = line.split('\t');
            if ( r === undefined) continue;
            files++;
            added += Number(a) || 0;
            removed += Number(r) || 0;
        }
        commits.push({
            project, sha, time: Number(time),
            files: Math.min(files, MAX_LINES),
            added: Math.min(added, MAX_LINES),
            removed: Math.min(removed, MAX_LINES),
        })
    }
    return commits;
}

async function uploadCommits(config: Config, commits: Commit[]): Promise<number> {
    let accepted = 0;
    for (let i = 0; i < commits.length; i += BATCH) {
        const res = await fetch(new URL('/api/commits', config.server), {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}`},
            body: JSON.stringify({ commits: commits.slice(i, i + BATCH) }),
            signal: AbortSignal.timeout(30_000),
        });
        const body = await res.json().catch(() => ({})) as {
            accepted?: number; error?: string}
        if (!res.ok) throw new Error(`server said ${res.status}: ${body.error ?? 'no message'}`);
        accepted += body.accepted ?? 0;
    }
    return accepted;
}
export function startCommitUploader(): void {
    const config = loadConfig();
    if (!config) return

    const tick = async () => {
        const state = readState();
        const now = Math.floor(Date.now() / 1000);
        const found: Commit[] = []
        const scanned: string[] = []

        for (const repo of repos) {
            try {
                found.push(...await readCommits(repo, state[repo] ?? now - FIRST_SCAN_S));
                scanned.push(repo)
            } catch (err) {
                console.error(`commits: ${repo}: ${(err as Error).message.split('\n')[0]}`);
            }
        }

        try {
            if (found.length) {
                const n = await uploadCommits(config, found);
                console.log(`   commits ${n} new, ${found.length - n} already on the server`);
            }
            for (const repo of scanned) state[repo] = now - OVERLAP_S;
            saveState(state);   
        } catch (err) {
            console.error(`commit upload failed: ${(err as Error).message}`);
        }
        setTimeout(tick, EVERY_MS);
    }
    setTimeout(tick, 30_000)
}