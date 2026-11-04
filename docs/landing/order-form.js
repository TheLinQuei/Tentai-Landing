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
//
// Country-agnostic (owner, 2026-11-04: "if I ever branch out I don't want to
// have to redo everything"). The buyer picks a country; every country-specific
// word on the page is a <span data-m="key"> filled from MARKETS below. A new
// market with its own paperwork words is one entry there; any other country
// already works with GENERIC's words and its own name; the US has its own
// entry for buyers at home. /order?country=ZM opens with a country chosen,
// for links sent to one market's buyers.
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

    // ── Markets ──
    // The words a country's paperwork uses, one per <span data-m="key">. A
    // function gets (place, market); `place` is the country's name ("the
    // United Kingdom") and is never set here. The *Short keys label the order
    // text the owner gets. `domestic` hides the .of-export forwarder boxes.
    const GENERIC = {
        domestic: false,
        docs: 'your invoice, the shipping label and the US export papers',
        records: 'company registration and tax records',
        companyWhy: 'The invoice is made out to this company, and the US export filing names it as the buyer.',
        taxId: 'Tax ID / VAT no.', taxShort: 'Tax ID',
        regNo: 'Company registration no.', regShort: 'Reg. no.',
        address: 'Physical address (street, area)',
        region: 'Province / state / region',
        postal: 'Postal code',
        dial: 'country code',
        shipWhy: 'We deliver to your forwarder in the US. You pay the forwarder for freight.',
        receiver: place => `Who collects in ${place}, if not you (name, phone)`,
        vat: place => `import taxes and duty in ${place}`,
        term2: (place, m) => `Prices are for delivery to our forwarder in the US. Freight, the forwarder’s insurance (optional), and ${m.vat(place)} are ours to pay, to the forwarder or at clearance.`,
        risk: 'Once our forwarder receives the goods, they are ours and at our risk.',
        riskRest: 'From then on, Tentai Technology is not responsible for loss, damage, delay or customs holds; any claim is made with the forwarder or its insurer.',
        ours: 'From us: our invoice and the US export papers always show the real price you paid.',
        forwarder: '',
    };
    const MARKETS = {
        // The PDF form's own words (make_orderform.cjs), so a Zambian buyer
        // reads the same form online as on paper.
        ZM: {
            records: 'PACRA and ZRA records',
            taxId: 'TPIN (ZRA)', taxShort: 'TPIN',
            regNo: 'PACRA registration no.', regShort: 'PACRA no.',
            address: 'Physical address (plot, street, area)',
            region: 'Province',
            dial: '+260',
            vat: () => 'Zambian VAT and duty',
            forwarder: 'Zam Express',
        },
        // Buyers inside the US (owner, 2026-11-04: "why wouldn't Americans be
        // able to use the form"). No export: delivery to their own address,
        // sales tax instead of import taxes, risk passing on delivery. Terms
        // 2 and 3 here are new wording for the owner to approve.
        US: {
            domestic: true,
            docs: 'your invoice and the shipping label',
            records: 'state business registration and IRS records',
            companyWhy: 'The invoice is made out to this company.',
            taxId: 'EIN (federal tax ID)', taxShort: 'EIN',
            regNo: 'Sales tax permit / resale certificate no.', regShort: 'Resale cert. no.',
            address: 'Street address',
            region: 'State',
            postal: 'ZIP code',
            dial: '+1',
            shipWhy: 'We ship to your address in the US.',
            receiver: () => 'Ship somewhere else? (name, address, phone)',
            term2: () => 'Prices include delivery to our address in the US. Any sales tax that applies is shown on the invoice, and we pay it unless we give Tentai Technology a valid resale or exemption certificate.',
            risk: 'Once the goods are delivered to us, they are ours and at our risk.',
            riskRest: 'From then on, Tentai Technology is not responsible for loss, damage or delay.',
            ours: 'From us: our invoice always shows the real price you paid.',
        },
    };
    const market = code => ({ ...GENERIC, ...(MARKETS[code] || {}) });

    // ISO 3166-1 codes of the places this form ships to (uninhabited
    // territories left out). Names come from the browser, in English.
    const CODES = ('AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT ' +
        'BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI ' +
        'FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR ' +
        'IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ' +
        'ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM ' +
        'PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG ' +
        'TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
    // Never offered: destinations under broad US sanctions or export bans on
    // this kind of goods. The owner decides this list; every order is still
    // screened before it ships.
    const NOT_OFFERED = new Set(['CU', 'IR', 'KP', 'SY', 'RU', 'BY']);
    const NAME_FIX = { CD: 'Congo (DRC)', CG: 'Congo (Republic)', HK: 'Hong Kong', MO: 'Macao' };
    // Said with "the": "resell in the United Kingdom".
    const WITH_THE = new Set(['AE', 'AX', 'BS', 'CC', 'CF', 'CK', 'DO', 'FK', 'FO', 'GB', 'GM', 'KM', 'KY', 'MH', 'MP', 'MV', 'NL', 'PH', 'SB', 'TC', 'US', 'VG', 'VI']);
    let regionNames = null;
    try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (_) { /* codes shown instead */ }
    const countryName = code => NAME_FIX[code] || regionNames?.of(code) || code;
    const placeName = code => (WITH_THE.has(code) ? 'the ' : '') + countryName(code);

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

    // ── Country: fills the list, then the page's country words ──
    const countrySel = form.elements.country;
    CODES.filter(c => !NOT_OFFERED.has(c))
        .map(c => [c, countryName(c)])
        .sort((a, b) => a[1].localeCompare(b[1], 'en'))
        .forEach(([c, name]) => countrySel.add(new Option(name, c)));
    const wanted = (new URLSearchParams(location.search).get('country') || '').toUpperCase();
    if (wanted && [...countrySel.options].some(o => o.value === wanted)) countrySel.value = wanted;

    const words = [...document.querySelectorAll('[data-m]')];
    words.forEach(s => { s.dataset.unset = s.textContent; });
    const exportOnly = [...form.querySelectorAll('.of-export')];
    let lastForwarder = '';
    const applyMarket = () => {
        const code = countrySel.value;
        const m = market(code);
        const place = code ? placeName(code) : '';
        words.forEach(s => {
            const key = s.dataset.m;
            const v = key === 'place' ? place : m[key];
            s.textContent = !code ? s.dataset.unset : typeof v === 'function' ? v(place, m) : v;
        });
        form.elements.phone.placeholder = code && m.dial.startsWith('+') ? m.dial : '+';
        // Forwarder boxes: off for a buyer in the US. Disabled boxes are not
        // required and are left out of the order.
        exportOnly.forEach(el => {
            el.hidden = m.domestic;
            el.querySelectorAll('input, select').forEach(c => { c.disabled = m.domestic; });
        });
        // A market's usual forwarder, unless the buyer typed their own.
        const fwd = form.elements.forwarder;
        if (!m.domestic) {
            if (!fwd.value.trim() || fwd.value === lastForwarder) fwd.value = code ? m.forwarder : '';
            lastForwarder = code ? m.forwarder : '';
        }
    };
    countrySel.addEventListener('change', applyMarket);
    applyMarket();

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
        const code = countrySel.value;
        const m = market(code);
        const country = code ? countryName(code) : '';

        // The country is in the first line, so every alert shows it at once.
        L.push(`HARDWARE ORDER · ${country || 'country not chosen'} · tentaitech.com/order`);
        add('Price list', val('price_list'));

        L.push('', '1 COMPANY');
        add('Registered name', val('company_name'));
        add('Trading name', val('trading_name'));
        add(m.taxShort, val('tax_id'));
        add(m.regShort, val('reg_no'));
        add('Owner/director', val('director'));
        add('Address', join(', ', val('address'), val('city'), val('province'), val('postal_code'), country));

        L.push('', '2 CONTACT');
        add('Contact', join(', ', val('contact_name'), val('contact_role')));
        add('Email', val('email'));
        add('Phone/WhatsApp', val('phone'));

        L.push('', '3 SHIPPING');
        if (m.domestic) {
            add('Ship to', val('receiver') || 'the address above');
        } else {
            add('Forwarder', val('forwarder'));
            add('Air or sea', val('mode'));
            add('Name/account at forwarder', val('forwarder_ref'));
            add(`Collects in ${code ? placeName(code) : 'their country'}`, val('receiver'));
        }

        L.push('', '4 ITEMS (item | storage/colour | new/refurb | qty | list price)');
        filledRows().forEach((v, i) => {
            L.push(`${i + 1}. ${join(' | ', v.item, v.options, v.cond, v.qty && `qty ${v.qty}`, v.price && `$${v.price}`)}`);
        });

        L.push('', '5 PAYMENT');
        add('Payer', val('payer'));
        add('Method', val('pay_method'));

        // Sending needs all three boxes ticked, so this line is always true.
        // The country names the wording they ticked (terms 1 and 2 carry it).
        L.push('', `7 CONFIRMED terms 1, 2 and 3 for resale in ${code ? placeName(code) : 'their country'} (form wording of ${TERMS_VERSION})`);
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
        if (email.value.trim() && !EMAIL_RE.test(email.value.trim())) email.setCustomValidity('Please enter a full email address, like name@company.com.');
        const phone = form.elements.phone;
        const dial = market(countrySel.value).dial;
        if (phone.value.trim() && phone.value.replace(/\D/g, '').length < 8) {
            phone.setCustomValidity(`Please enter the full number, with ${dial.startsWith('+') ? dial : 'the country code'}.`);
        }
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
