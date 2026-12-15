const $ = (id) => document.getElementById(id);

function showError(message) {
    $('error').textContent = message;
    $('error').hidden = false;
}

async function api(method, path, body, headers = {}) {
    const res = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json', ...headers},
        body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `error ${res.status}`);
    return data;
}

function showKey(apiKey) {
    $('command').textContent = `npm run login -- ${apiKey} ${location.origin}`;
    $('copy').textContent = 'Copy'
    $('keyBox').hidden = false;
}

$('copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('command').textContent);
    $('copy').textContent = 'Copied'
})

async function load(params) {
    const me = await api('GET', '/api/me');
    $('out').hidden = me.loggedIn;
    $('new').hidden = !me.loggedIn || me.name !== null;
    $('in').hidden = !me.loggedIn || me.name === null;
    if (me.name) {
        $('profileLink').textContent = me.name;
        $('profileLink').href = `/u/${encodeURIComponent(me.name)}`;
        $('status').textContent = me.hcStatus;
    }
}

function on(id, event, handler) {
    $(id).addEventListener(event, async (e) => {
        e.preventDefault();
        $('error').hidden = true
        try {
            await handler();
            await load();
        } catch (err) {
            showError(err.message);
        }
    });
}

on('create', 'submit', async () => {
    const data = await api('POST', '/api/me/create', { name: $('newName').value });
    showKey(data.apiKey)
});

on('link', 'submit', async () => {
    const key = $('oldKey').value.trim();
    await api('POST', '/api/me/link', undefined, {authorization: `Bearer ${key}`});
})

on('newKey', 'click', async () => {
    if (!confirm('The old key stops working. Continue?')) return;
    const data = await api('POST', '/api/me/key');
    showKey(data.apiKey);
});

on('logout', 'click', async () => {
    await api('POST', '/auth/logout');
    $('keyBox').hidden = true;
})

load().catch((err) => showError(`could not load: ${err.message}`));


