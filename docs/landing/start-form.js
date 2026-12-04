// Tentai project intake (/start), 2026-12-04. The page the owner's business
// card and tap-to-share point to. Built on /order's pattern (order-form.js):
// the whole intake goes as ONE lead to vi-api's POST /frontdesk/lead, so it
// lands in Postgres and on the owner's email lane with no vi-api change. The
// intake rides in `note` as structured text the owner can quote from.
//
// What the endpoint does with it (read from vi-api routes/frontdesk.ts):
// · `note` is cut at 2,000 characters, silently, so the page counts the whole
//   intake against NOTE_LIMIT and will not send one that is longer.
// · It needs a valid `email` OR a US `phone` (10 digits, or 11 starting with
//   1), else 400. The form asks for one of the two and checks it the same way.
// · `source` is cut at 200 characters. It carries ?ref= (card, tap, ...) so
//   the owner can see where the lead came from.
// · A filled `company` field is the honeypot: the lead is dropped and the
//   reply still says ok. The visible input is named tt_hp, because autofill
//   puts a real company name into a field called "company".
(() => {
    const script = document.currentScript;
    if (!script) return;
    const apiBase = script.dataset.apiBase || 'https://vi-api-zr7hl3nzja-uc.a.run.app';
    const apiKey = script.dataset.apiKey || '';

    const NOTE_LIMIT = 2000;
    const MAIL = 'shykem.middleton@tentaitech.com';
    // The server's own checks (routes/frontdesk.ts).
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const usPhone = v => {
        const d = String(v || '').replace(/\D/g, '');
        return d.length === 10 || (d.length === 11 && d.startsWith('1'));
    };

    // Where the visitor came from: /start?ref=card, /start?ref=tap. Letters,
    // digits and dashes only, so it can never put anything odd in the source.
    const ref = (new URLSearchParams(location.search).get('ref') || '')
        .toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
    const SOURCE = `tentaitech.com · start${ref ? ` · ref=${ref}` : ''}`;

    const form = document.getElementById('startForm');
    if (!form) return;
    const errBox = document.getElementById('st-err');
    const copyBox = document.getElementById('st-copy');
    const room = document.getElementById('st-room');
    const submitBtn = form.querySelector('.of-submit');
    const siteSecs = [...form.querySelectorAll('.st-site')];
    const store = document.getElementById('st-store');
    const productsField = document.getElementById('st-products-f');

    const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
    const val = name => one(form.elements[name]?.value);
    const multi = name => String(form.elements[name]?.value ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    const kind = () => form.querySelector('input[name="kind"]:checked')?.value || '';
    const isSite = () => kind() !== 'Something else';

    // ── "Something else" hides the two website sections. Disabled fields are
    // not required and are left out of the lead.
    const syncKind = () => {
        const site = isSite();
        siteSecs.forEach(sec => {
            sec.hidden = !site;
            sec.querySelectorAll('input, select, textarea').forEach(c => {
                if (c.name === 'products') return; // follows the store box below
                c.disabled = !site;
            });
        });
        syncStore();
    };
    // ── The product count only shows when "Online store" is ticked.
    const syncStore = () => {
        const on = isSite() && store.checked;
        productsField.hidden = !on;
        form.elements.products.disabled = !on;
    };
    form.querySelectorAll('input[name="kind"]').forEach(r => r.addEventListener('change', syncKind));
    store.addEventListener('change', syncStore);
    syncKind();

    // ── The intake as text ──
    function buildNote() {
        const L = [];
        const add = (label, v) => { v = one(v); if (v) L.push(`${label}: ${v}`); };
        const join = (sep, ...parts) => parts.filter(Boolean).join(sep);

        // The project type is in the first line, so every alert shows it at once.
        L.push(`PROJECT INTAKE · ${kind() || 'type not chosen'} · tentaitech.com/start${ref ? ` (ref=${ref})` : ''}`);

        L.push('', '1 WHAT THEY NEED');
        add('Business', val('business'));
        add('Current site', val('current'));
        const about = multi('about');
        if (about) L.push(about);

        if (isSite()) {
            L.push('', '2 THE WEBSITE');
            add('Main job', val('goal'));
            const pages = [...form.querySelectorAll('input[name="pages"]:checked')].map(c => c.value);
            add('Wants', join(', ', ...pages));
            if (store.checked) add('Products', val('products') || 'count not given');
            add('Also', val('other'));
            add('Sites they like', multi('likes').replace(/\n+/g, ' · '));

            const have = [
                val('logo') && `Logo: ${val('logo')}`,
                val('photos') && `Photos: ${val('photos')}`,
                val('words') && `Words: ${val('words')}`,
                val('domain') && `Domain: ${val('domain')}`,
                val('bizmail') && `Domain email: ${val('bizmail')}`,
                val('upkeep') && `Updates: ${val('upkeep')}`,
            ].filter(Boolean);
            if (have.length) L.push('', '3 WHAT THEY HAVE', ...have);
        }

        const when = [val('when') && `Live: ${val('when')}`, val('deadline') && `Hard date: ${val('deadline')}`, val('budget') && `Budget: ${val('budget')}`].filter(Boolean);
        if (when.length) L.push('', '4 TIMING AND BUDGET', ...when);

        L.push('', '5 CONTACT');
        add('Name', val('name'));
        add('Email', val('email'));
        add('Phone', val('phone'));
        add('Best way', val('prefer'));

        // Notes go last: an alert that gets cut loses the end of the notes.
        const notes = multi('notes');
        if (notes) L.push('', '6 NOTES', notes);

        return L.join('\n');
    }

    const showRoom = () => {
        const left = NOTE_LIMIT - buildNote().length;
        room.textContent = left >= 0
            ? `${left.toLocaleString()} characters left for the whole form.`
            : `${(-left).toLocaleString()} characters too long. Please shorten your answers.`;
        room.classList.toggle('over', left < 0);
    };
    form.addEventListener('input', showRoom);
    form.addEventListener('change', showRoom);
    showRoom();

    // ── Checks beyond the browser's own ──
    function setChecks() {
        form.querySelectorAll('input, select, textarea').forEach(el => el.setCustomValidity(''));
        const email = form.elements.email;
        const phone = form.elements.phone;
        const e = email.value.trim();
        const p = phone.value.trim();
        if (e && !EMAIL_RE.test(e)) {
            email.setCustomValidity('Please enter a full email address, like name@business.com.');
        } else if (!e && !p) {
            email.setCustomValidity('Add an email or a phone number so we can reach you.');
        } else if (!e && !usPhone(p)) {
            phone.setCustomValidity('Please enter a 10-digit US number, or add an email instead.');
        }
    }

    const showError = (msg, withCopy) => {
        errBox.textContent = msg;
        errBox.hidden = false;
        if (withCopy) {
            document.getElementById('st-copy-text').textContent = buildNote();
            copyBox.hidden = false;
        }
    };

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        errBox.hidden = true;
        setChecks();
        if (!form.checkValidity()) {
            form.classList.add('of-tried');
            form.reportValidity();
            return;
        }
        const note = buildNote();
        if (note.length > NOTE_LIMIT) {
            showError(`This is ${(note.length - NOTE_LIMIT).toLocaleString()} characters longer than the form can send. Please shorten your answers, and email anything else to ${MAIL}.`, false);
            return;
        }
        const payload = {
            name: val('name'),
            email: val('email'),
            phone: val('phone'),
            note,
            company: one(form.elements.tt_hp?.value),
            source: SOURCE,
        };
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending…';
        try {
            const res = await fetch(`${apiBase}/frontdesk/lead`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
            const done = document.getElementById('st-done');
            document.getElementById('st-done-contact').textContent = payload.email || payload.phone;
            document.getElementById('st-done-text').textContent = note;
            form.hidden = true;
            done.hidden = false;
            done.scrollIntoView({ block: 'start' });
            done.focus({ preventScroll: true });
        } catch (err) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send';
            showError(err && err.status === 429
                ? `Too many sends from this connection. Your answers are still here: try again in a while, or copy them below and email them to ${MAIL}.`
                : `Could not send. Your answers are still here: try again, or copy them below and email them to ${MAIL}.`, true);
        }
    });

    // ── Copy buttons ──
    document.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-copy]');
        if (!btn) return;
        const text = document.getElementById(btn.dataset.copy)?.textContent || '';
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(document.getElementById(btn.dataset.copy));
            sel.removeAllRanges();
            sel.addRange(range);
            try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        }
        btn.textContent = ok ? 'Copied' : 'Select the text and copy it';
    });
})();
