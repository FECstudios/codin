const $ = (id) => document.getElementById(id);

function duration(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60)
    if (h === 0) return `${m} min`;
    return `${h} h ${m} min`;
}

function fillTable(table, totals) {
    table.replaceChildren();
    const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    if (rows.length === 0) rows.push(['nothing yet', 0]);
    for (const [name, secs] of rows) {
        const tr = table.insertRow();
        tr.insertCell().textContent = name;
        tr.insertCell().textContent = duration(secs);
    }
}

function fillCommits(table, byProject) {
    table.replaceChildren();
    const rows = Object.entries(byProject).sort((a, b) => b[1].commits - a[1].commits);
    if (rows.length === 0) {
        table.insertRow().insertCell().textContent = 'no commits yet';
        return;
    }
    for (const [name, c] of rows) {
        const tr = table.insertRow();
        tr.insertCell().textContent = name;
        tr.insertCell().textContent = `${c.commits} commit${c.commits === 1 ? '' : 's'}`;
        const lines = tr.insertCell();
        lines.className = 'lines';
        lines.textContent = `+${c.added} -${c.removed}`;
    }
}


function drawChart(days) {
    const chart = $('chart');
    chart.replaceChildren();
    const max = Math.max(3600, ...days.map((d) => d.seconds));
    for (const d of days) {
        const day = document.createElement('div');
        day.className = 'day';
        day.title = `${d.date}: ${duration(d.seconds)} (AI ${duration(d.aiSeconds)})` + `, ${d.commits ?? 0} commits`;

        const bar = document.createElement('div')
        bar.className = 'bar';

        const ai = document.createElement('div');
        ai.className = 'ai';
        ai.style.height = `${(d.aiSeconds / max) * 100}%`
        const human = document.createElement('div');
        human.className = 'human';
        human.style.height = `${((d.seconds - d.aiSeconds) / max) * 100}%`
        bar.append(ai, human);

        const label = document.createElement('span');
        label.textContent = d.date.slice(5);
        day.append(bar,label);
        chart.append(day);
    }
}

async function main(params) {
    const name = location.pathname.split('/').filter(Boolean)[1];
    document.title = `${name} - codin`;

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await fetch(`/api/users/${encodeURIComponent(name)}?tz=${encodeURIComponent(tz)}`)
    const data = await res.json();
    if (!res.ok) {
        $('name').textContent = name;
        $('error').textContent = data.error ?? `error ${res.status}`;
        $('error').hidden = false;
        return
    }
    $('name').textContent = data.name;
    $('since').textContent = `tracking since ${data.since}`;
    $('badge').hidden = !data.verified;
    $('today').textContent = duration(data.today.totalSeconds);
    $('week').textContent = duration(data.last7days.totalSeconds);
    const week = data.last7days;
    const aiShare = week.totalSeconds ? (week.byCategory.ai ?? 0) / week.totalSeconds : 0;
    $('ai').textContent = `${Math.round(aiShare * 100)} %`;

    drawChart(data.days);
    fillTable($('categories'), week.byCategory);
    fillTable($('projects'), week.byProject);
    const commits = data.commits ?? { total: 0, byProject: {} };
    $('commits').textContent = String(commits.total);
    fillCommits($('commit-table'), commits.byProject);
    $('stats').hidden = false;
}

main().catch((err) => {
    $('error').textContent = ` could not load: ${err.message}`;
    $('error').hidden = false;
})