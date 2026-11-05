// Tentai Technology · site.js (redesign, 2026-11-04)
// Only the phone menu. No title effects, no scroll-triggered motion: the old
// landing.js dealt a random title animation per visit, which left headings
// blurred or half-typed on load. Forms and the Vi front desk are wired by
// contact-modal.js and frontdesk-panel.js through data-contact /
// data-open-frontdesk, exactly as before.
(function () {
    const nav = document.querySelector('.nav');
    const burger = nav && nav.querySelector('.burger');
    const menu = nav && nav.querySelector('.mnav');
    if (!burger || !menu) return;

    const setOpen = open => {
        nav.classList.toggle('open', open);
        burger.setAttribute('aria-expanded', String(open));
        burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    burger.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    // capture phase: close before the entry's own handler opens a form or scrolls
    menu.addEventListener('click', e => { if (e.target.closest('a, button')) setOpen(false); }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); burger.focus(); } });
    document.addEventListener('click', e => { if (nav.classList.contains('open') && !nav.contains(e.target)) setOpen(false); });
    window.addEventListener('resize', () => { if (window.innerWidth > 860 && nav.classList.contains('open')) setOpen(false); }, { passive: true });
})();
