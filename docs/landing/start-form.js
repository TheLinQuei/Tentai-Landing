// Tentai project intake (/start), 2026-12-04. The intake for everything Tentai
// sells, and the page the owner's business card and tap-to-share point to.
// The first question is what they need (any mix); each pick shows only its
// own short section (<section data-for="key">), so nobody wades through
// questions about things they did not ask for.
//
// Built on /order's pattern (order-form.js): the whole intake goes as ONE
// lead to vi-api's POST /frontdesk/lead, so it lands in Postgres and on the
// owner's email lane with no vi-api change. It rides in `note` as structured
// text the owner can quote from.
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
//
// URL options: ?ref=card|tap|... (where the visitor came from) and
// ?need=website,booking,ai,software,hardware,unsure (opens with those picked).
//
// "Not sure yet" (owner: "how do we make some things mandatory if they don't
// know") stands alone: picking it clears the services and the reverse. Its
// section asks about the business, not the tech, so anyone can answer and
// both questions are required. Each answer names the service it points to,
// in the lead (PAINS). Every opened section has a Remove button, and a pick
// shows a check mark: a link can arrive with picks already made.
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
    // The picks, in the order the owner reads them, with the words the lead uses.
    const NEEDS = {
        website: 'Website',
        booking: 'Online booking',
        ai: 'AI for the business',
        software: 'Custom software',
        hardware: 'Hardware & IT',
        unsure: 'Not sure yet',
    };
    // "Not sure yet" answers: what the visitor ticked, and where it points.
    const PAINS = {
        findme: ["People can't find me online", 'website'],
        booking: ['Booking and scheduling', 'online booking'],
        questions: ['Answering the same questions', 'AI assistant'],
        paperwork: ['Invoices, follow-ups, paperwork', 'automation or custom software'],
        tracking: ['Keeping track of jobs or orders', 'custom software'],
        equipment: ['Computers or equipment', 'hardware & IT'],
        other: ['Something else', 'see their description'],
    };

    const params = new URLSearchParams(location.search);
    // Letters, digits and dashes only, so it can never put anything odd in the source.
    const ref = (params.get('ref') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
    const SOURCE = `tentaitech.com · start${ref ? ` · ref=${ref}` : ''}`;

    const form = document.getElementById('startForm');
    if (!form) return;
    const errBox = document.getElementById('st-err');
    const copyBox = document.getElementById('st-copy');
    const room = document.getElementById('st-room');
    const submitBtn = form.querySelector('.of-submit');
    const needBoxes = [...form.querySelectorAll('input[name="need"]')];
    const sections = [...form.querySelectorAll('section[data-for]')];
    const store = document.getElementById('st-store');
    const productsRow = document.getElementById('st-products-f');

    const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
    const val = name => one(form.elements[name]?.value);
    const multi = name => String(form.elements[name]?.value ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
    const ticked = name => [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(c => c.value);
    const picked = () => new Set(ticked('need'));

    // ── Show only the sections for what was picked. Fields in a hidden
    // section are disabled: not required, and left out of the lead.
    const sync = () => {
        const need = picked();
        sections.forEach(sec => {
            const on = need.has(sec.dataset.for);
            sec.hidden = !on;
            sec.querySelectorAll('input, select, textarea').forEach(c => {
                if (c.name !== 'products') c.disabled = !on; // products follows the store box
            });
        });
        const storeOn = need.has('website') && store.checked;
        productsRow.hidden = !storeOn;
        form.elements.products.disabled = !storeOn;
    };
    // "Not sure yet" and the services exclude each other.
    needBoxes.forEach(b => b.addEventListener('change', () => {
        if (b.checked) {
            needBoxes.forEach(o => {
                if (o !== b && (b.value === 'unsure' || o.value === 'unsure')) o.checked = false;
            });
        }
        sync();
    }));
    store.addEventListener('change', sync);

    // Remove: unpick that service from its own section header.
    form.querySelectorAll('.st-drop').forEach(btn => btn.addEventListener('click', () => {
        const box = needBoxes.find(b => b.value === btn.dataset.drop);
        if (!box) return;
        box.checked = false;
        sync();
        showRoom();
        box.focus({ preventScroll: true });
        box.closest('.of-sec')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));

    // ?need=hardware,ai opens with those picked (links from the rest of the site).
    const fromLink = (params.get('need') || '').toLowerCase().split(',').map(s => s.trim());
    const linkUnsure = fromLink.includes('unsure') && fromLink.length === 1;
    fromLink.forEach(k => {
        const box = needBoxes.find(b => b.value === k);
        if (box && (k !== 'unsure' || linkUnsure)) box.checked = true;
    });
    sync();

    // ── The intake as text ──
    function buildNote() {
        const need = picked();
        const L = [];
        const add = (label, v) => { v = one(v); if (v) L.push(`${label}: ${v}`); };
        const list = name => ticked(name).join(', ');
        const head = Object.keys(NEEDS).filter(k => need.has(k)).map(k => NEEDS[k]).join(' + ');

        // What they need is in the first line, so every alert shows it at once.
        L.push(`PROJECT INTAKE · ${head || 'nothing picked'} · tentaitech.com/start${ref ? ` (ref=${ref})` : ''}`);

        L.push('', 'BUSINESS');
        add('Name', val('business'));
        add('Current site', val('current'));
        const about = multi('about');
        if (about) L.push(about);

        if (need.has('unsure')) {
            L.push('', 'NOT SURE YET');
            ticked('pain').forEach(k => { if (PAINS[k]) L.push(`- ${PAINS[k][0]} (→ ${PAINS[k][1]})`); });
            add('Customers find them by', val('found'));
        }

        if (need.has('website')) {
            L.push('', 'WEBSITE');
            add('Type', val('web_new'));
            add('Main job', val('goal'));
            add('Wants', list('pages'));
            if (store.checked) add('Products', val('products') || 'count not given');
            add('Has', list('have') || 'none ticked');
            add('Changes after launch', val('upkeep'));
            add('Likes', val('likes'));
        }
        if (need.has('booking')) {
            L.push('', 'ONLINE BOOKING');
            add('Books', val('book_what'));
            add('Books now by', val('book_now'));
            add('Who takes bookings', val('book_staff'));
            add('Payment up front', val('book_pay'));
        }
        if (need.has('ai')) {
            L.push('', 'AI');
            add('Should', list('ai_do'));
            add('Tools now', val('ai_tools'));
        }
        if (need.has('software')) {
            L.push('', 'CUSTOM SOFTWARE');
            const what = multi('sw_what');
            if (what) L.push(what);
            add('Used by', val('sw_who'));
            add('Where', val('sw_where'));
            add('Works with', val('sw_connect'));
        }
        if (need.has('hardware')) {
            L.push('', 'HARDWARE & IT');
            const what = multi('hw_what');
            if (what) L.push(what);
            add('Ships to', val('hw_where'));
            add('Setup', val('hw_setup'));
        }

        const when = [val('when') && `When: ${val('when')}`, val('deadline') && `Hard date: ${val('deadline')}`, val('budget') && `Budget: ${val('budget')}`].filter(Boolean);
        if (when.length) L.push('', 'TIMING AND BUDGET', ...when);

        L.push('', 'CONTACT');
        add('Name', val('name'));
        add('Email', val('email'));
        add('Phone', val('phone'));
        add('Best way', val('prefer'));

        // Notes go last: an alert that gets cut loses the end of the notes.
        const notes = multi('notes');
        if (notes) L.push('', 'NOTES', notes);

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
        const need = picked();
        if (need.size === 0) needBoxes[0].setCustomValidity('Pick at least one, or "Not sure yet".');
        if (need.has('unsure') && ticked('pain').length === 0) {
            form.querySelector('input[name="pain"]').setCustomValidity('Tick at least one. "Something else" is fine.');
        }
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
