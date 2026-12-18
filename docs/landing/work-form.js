// Work with us form (2026-12-17). Sends ONE lead to vi-api's POST
// /frontdesk/lead, the same route and headers the old /start intake used, so
// it lands in Postgres and on Shykem's email with no vi-api change.
// Server rules (vi-api routes/frontdesk.ts): `note` is cut at 2,000 characters,
// a valid email or US phone is required, `source` is cut at 200, and a filled
// `company` field is the honeypot (dropped, reply still ok). The visible
// honeypot input is named tt_hp because autofill fills "company".
(() => {
    const script = document.currentScript;
    const form = document.getElementById('work-form');
    if (!script || !form) return;
    const apiBase = script.dataset.apiBase || 'https://vi-api-zr7hl3nzja-uc.a.run.app';
    const apiKey = script.dataset.apiKey || '';
    const MAIL = 'shykem.middleton@tentaitech.com';
    const NOTE_LIMIT = 2000;
    const errEl = document.getElementById('wf-err');
    const done = document.getElementById('wf-done');
    const submit = form.querySelector('button[type="submit"]');
    const val = (n) => (form.elements[n]?.value || '').trim();
    const ref = new URLSearchParams(location.search).get('ref');
    const SOURCE = ('work-with-us' + (ref ? ` ref=${ref}` : '')).slice(0, 200);

    const showError = (msg) => { errEl.textContent = msg; errEl.hidden = false; };

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.hidden = true;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        const org = val('org');
        const note = [
            'Work with us form',
            `About: ${val('topic')}`,
            org ? `Organization: ${org}` : null,
            '',
            val('message'),
        ].filter((l) => l !== null).join('\n');
        if (note.length > NOTE_LIMIT) {
            showError(`Your message is ${note.length - NOTE_LIMIT} characters too long. Please shorten it, or email ${MAIL}.`);
            return;
        }
        const payload = {
            name: val('name'),
            email: val('email'),
            note,
            company: val('tt_hp'),
            source: SOURCE,
        };
        submit.disabled = true;
        submit.textContent = 'Sending...';
        try {
            const res = await fetch(`${apiBase}/frontdesk/lead`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
            form.hidden = true;
            done.hidden = false;
            done.focus({ preventScroll: true });
            done.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch (err) {
            submit.disabled = false;
            submit.textContent = 'Send';
            showError(err && err.status === 429
                ? `Too many messages from this connection. Try again later, or email ${MAIL}.`
                : `It didn't send. Your message is still here. Try again, or email ${MAIL}.`);
        }
    });
})();
