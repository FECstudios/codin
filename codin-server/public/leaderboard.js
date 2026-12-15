const $ = (id) => document.getElementById(id);

function duration(seconds) {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60);
    if (h === 0) return `${m} min`
    return `${h} h ${m} min`;
}

function addRow(table, u) {
    const tr = table.insertRow();
    const rank = tr.insertCell();
    rank.className = 'rank';
    rank.textContent = `#${u.rank}`;

    const name = tr.insertCell();
    const link = document.createElement('a');
    link.href = `/u/${encodeURIComponent(u.name)}`;
    link.textContent = u.name;
    name.append(link);
    if (u.verified) {
        const badge = document.createElement('span');
        badge.className = 'badge'
        badge.textContent = 'verified';
        name.append(' ', badge);
    }

    const ai = u.seconds ? Math.round((u.aiSeconds / u.seconds) * 100) : 0;
    tr.insertCell().textContent = `${ai} % AI`;
    tr.insertCell().textContent = duration(u.seconds);
}

async function main(params) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await fetch(`/api/leaderboard?tz=${encodeURIComponent(tz)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `error ${res.status}`);

    $('since').textContent = `since ${data.since}`;
    const table = $('board');
    if (data.users.length === 0) table.insertRow().insertCell().textContent = 'nobody yet'
    for (const u of data.users) addRow(table, u)
}

main().catch((err) => {
    $('error').textContent = `could not load: ${err.message}`
    $('error').hidden = false
})