// Tentai hardware order form (/order) — the online copy of the PDF order form
// (Tentai Business\Clients\Zambia Hardware\_workshop\make_orderform.cjs).
// Sends the whole order as ONE lead to the same vi-api endpoint the contact
// modal uses (POST /frontdesk/lead), so it lands in Postgres and on the
// owner's push/email lanes with no vi-api change. The order rides in `note`
// as structured text, built so it can be typed into Wave line by line.
//
// What the endpoint does with it (read from vi-api, 2026-11-04):
// · `note` is cut at 2,000 characters, silently. So the page counts the whole
//   order against NOTE_LIMIT and will not send one that is longer.
// · `phone` is kept only if it is a US number (10 digits, or 11 starting
//   with 1); a +260 number is dropped. So the phone is in the note too.
// · `email` must be valid or the lead is refused (400); it is ★ here anyway.
// · A filled `company` field is the honeypot: the lead is dropped and the
//   reply still says ok. The form's own honeypot input is named tt_hp, because
//   autofill puts the buyer's company name into a field called "company".
(() => {
    const script = document.currentScript;
    if (!script) return;
    const apiBase = script.dataset.apiBase || 'https://vi-api-zr7hl3nzja-uc.a.run.app';
    const apiKey = script.dataset.apiKey || '';

    const NOTE_LIMIT = 2000;
    // The date the three confirmations were last worded (on the PDF and here).
    const TERMS_VERSION = '2026-11-04';
    const SOURCE = 'tentaitech.com · order form';
    const MAIL = 'shykem.middleton@tentaitech.com';
    // The server's own check (routes/frontdesk.ts EMAIL_RE).
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    const form = document.getElementById('orderForm');
    if (!form) return;
    const rows = [...form.querySelectorAll('.of-trow')];
    const addBtn = document.getElementById('of-add');
    const room = document.getElementById('of-room');
    const errBox = document.getElementById('of-err');
    const copyBox = document.getElementById('of-copy');
    const submitBtn = form.querySelector('.of-submit');

    // Today's date, in the buyer's own time zone.
    const dateInput = form.elements.sign_date;
    if (dateInput && !dateInput.value) {
        const d = new Date();
        dateInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    // ── Item rows: 8, as on the PDF; the hidden ones open one at a time ──
    const syncAdd = () => { addBtn.hidden = !rows.some(r => r.hidden); };
    addBtn.addEventListener('click', () => {
        const next = rows.find(r => r.hidden);
        if (!next) return;
        next.hidden = false;
        next.querySelector('input').focus();
        syncAdd();
    });
    syncAdd();

    // ── The order as text ──
    const one = v => String(v ?? '').replace(/\s+/g, ' ').trim();
    const val = name => one(form.elements[name]?.value);
    const rowVals = r => {
        const n = r.dataset.row;
        return {
            item: val(`item_${n}`),
            options: val(`options_${n}`),
            cond: val(`cond_${n}`),
            qty: val(`qty_${n}`),
            price: val(`price_${n}`).replace(/^(US)?\s*\$\s*/i, ''),
        };
    };
    const filledRows = () => rows.filter(r => !r.hidden).map(rowVals)
        .filter(v => v.item || v.options || v.cond || v.qty || v.price);

    function buildNote() {
        const L = [];
        const add = (label, v) => { v = one(v); if (v) L.push(`${label}: ${v}`); };
        const join = (sep, ...parts) => parts.filter(Boolean).join(sep);

        L.push('HARDWARE ORDER · tentaitech.com/order');
        add('Price list', val('price_list'));

        L.push('', '1 COMPANY');
        add('Registered name', val('company_name'));
        add('Trading name', val('trading_name'));
        add('TPIN', val('tpin'));
        add('PACRA no.', val('pacra_no'));
        add('Owner/director', val('director'));
        add('Address', join(', ', val('address'), val('city'), val('province'), val('postal_code')));

        L.push('', '2 CONTACT');
        add('Contact', join(', ', val('contact_name'), val('contact_role')));
        add('Email', val('email'));
        add('Phone/WhatsApp', val('phone'));

        L.push('', '3 SHIPPING');
        add('Forwarder', val('forwarder'));
        add('Air or sea', val('mode'));
        add('Name/account at forwarder', val('forwarder_ref'));
        add('Collects in Zambia', val('receiver'));

        L.push('', '4 ITEMS (item | storage/colour | new/refurb | qty | list price)');
        filledRows().forEach((v, i) => {
            L.push(`${i + 1}. ${join(' | ', v.item, v.options, v.cond, v.qty && `qty ${v.qty}`, v.price && `$${v.price}`)}`);
        });

        L.push('', '5 PAYMENT');
        add('Payer', val('payer'));
        add('Method', val('pay_method'));

        // Sending needs all three boxes ticked, so this line is always true.
        L.push('', `7 CONFIRMED terms 1, 2 and 3 (form wording of ${TERMS_VERSION})`);
        add('Name', join(', ', val('sign_name'), val('sign_role')));
        add('Signature', val('signature'));
        add('Date', val('sign_date'));

        // Notes go last: a Discord alert is cut at 2,000 characters including
        // its own header, so anything it loses is the end of the notes.
        const notes = String(form.elements.notes_ml?.value ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
        if (notes) L.push('', '6 ANYTHING ELSE', notes);

        return L.join('\n');
    }

    const showRoom = () => {
        const left = NOTE_LIMIT - buildNote().length;
        room.textContent = left >= 0
            ? `${left.toLocaleString()} characters left for the whole order.`
            : `${(-left).toLocaleString()} characters too long. Please shorten the notes.`;
        room.classList.toggle('over', left < 0);
    };
    form.addEventListener('input', showRoom);
    form.addEventListener('change', showRoom);
    showRoom();

    // ── Checks beyond the browser's own (required, type=email, min/max) ──
    function setChecks() {
        form.querySelectorAll('input, select, textarea').forEach(el => el.setCustomValidity(''));
        const email = form.elements.email;
        if (email.value.trim() && !EMAIL_RE.test(email.value.trim())) email.setCustomValidity('Please enter a full email address, like name@company.co.zm.');
        const phone = form.elements.phone;
        if (phone.value.trim() && phone.value.replace(/\D/g, '').length < 9) phone.setCustomValidity('Please enter the full number, with +260.');
        // Section 4 is ★: at least one item, and every row that is started
        // needs its item and quantity.
        let any = false;
        rows.filter(r => !r.hidden).forEach(r => {
            const v = rowVals(r);
            if (!(v.item || v.options || v.cond || v.qty || v.price)) return;
            any = true;
            const n = r.dataset.row;
            if (!v.item) form.elements[`item_${n}`].setCustomValidity('Which item? Use the name on the price list.');
            if (!v.qty) form.elements[`qty_${n}`].setCustomValidity('How many?');
        });
        if (!any) form.elements.item_1.setCustomValidity('Add at least one item.');
    }

    const showError = (msg, withCopy) => {
        errBox.textContent = msg;
        errBox.hidden = false;
        if (withCopy) {
            document.getElementById('of-copy-text').textContent = buildNote();
            copyBox.hidden = false;
        }
    };

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox.hidden = true;
        setChecks();
        if (!form.checkValidity()) {
            form.classList.add('of-tried');
            form.reportValidity();
            return;
        }
        const note = buildNote();
        if (note.length > NOTE_LIMIT) {
            showError(`This order is ${(note.length - NOTE_LIMIT).toLocaleString()} characters longer than the form can send. Please shorten the notes in section 6, and email anything else to ${MAIL}.`, false);
            form.elements.notes_ml.focus();
            return;
        }
        const payload = {
            name: val('contact_name'),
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
            const done = document.getElementById('of-done');
            document.getElementById('of-done-email').textContent = payload.email;
            document.getElementById('of-done-text').textContent = note;
            form.hidden = true;
            done.hidden = false;
            done.scrollIntoView({ block: 'start' });
            done.focus({ preventScroll: true });
        } catch (err) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Send order';
            showError(err && err.status === 429
                ? `Too many sends from this connection. Your answers are still here: try again in a while, or copy the order below and email it to ${MAIL}.`
                : `Could not send. Your answers are still here: try again, or copy the order below and email it to ${MAIL}.`, true);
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
