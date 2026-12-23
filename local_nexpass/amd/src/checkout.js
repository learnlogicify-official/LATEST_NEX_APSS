/**
 * Razorpay Checkout for NexPass.
 *
 * @module     local_nexpass/checkout
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {

    const loadRazorpay = () => {
        if (window.Razorpay) {
            return Promise.resolve(window.Razorpay);
        }
        return new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-nexpass-razorpay]');
            if (existing) {
                existing.addEventListener('load', () => resolve(window.Razorpay));
                existing.addEventListener('error', () => reject(new Error('Razorpay script failed')));
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.async = true;
            script.setAttribute('data-nexpass-razorpay', '1');
            script.onload = () => resolve(window.Razorpay);
            script.onerror = () => reject(new Error('Razorpay script failed'));
            document.head.appendChild(script);
        });
    };

    const setStatus = (root, text, isError) => {
        const el = root.querySelector('[data-region="status"]');
        if (!el) {
            return;
        }
        el.hidden = !text;
        el.textContent = text || '';
        el.classList.toggle('is-error', !!isError);
    };

    const setBusy = (root, busy) => {
        root.querySelectorAll('[data-action="buy"]').forEach((btn) => {
            btn.disabled = !!busy || btn.hasAttribute('data-was-disabled');
        });
        if (!busy) {
            root.querySelectorAll('[data-action="buy"]').forEach((btn) => {
                if (btn.getAttribute('data-force-disabled') === '1') {
                    btn.disabled = true;
                }
            });
        }
    };

    const setPeriod = (root, period) => {
        root.querySelectorAll('[data-action="period"]').forEach((btn) => {
            const active = btn.getAttribute('data-period') === period;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        root.querySelectorAll('[data-region="plan-card"]').forEach((card) => {
            const cardPeriod = card.getAttribute('data-period') || '';
            // Course / one-time cards stay visible and featured.
            if (cardPeriod === 'onetime' || cardPeriod === '') {
                return;
            }
            const featured = cardPeriod === period;
            card.classList.toggle('is-featured', featured);
            card.classList.toggle('is-dimmed', !featured);
            card.hidden = !featured;
        });
    };

    const createOrder = (plan) => {
        return Ajax.call([{
            methodname: 'local_nexpass_create_order',
            args: {plan: plan},
        }])[0];
    };

    const verifyPayment = (payload) => {
        return Ajax.call([{
            methodname: 'local_nexpass_verify_payment',
            args: {
                razorpay_order_id: payload.razorpay_order_id,
                razorpay_payment_id: payload.razorpay_payment_id,
                razorpay_signature: payload.razorpay_signature,
            },
        }])[0];
    };

    const openCheckout = (Razorpay, order, strings) => {
        return new Promise((resolve, reject) => {
            const options = {
                key: order.key_id,
                amount: order.amount,
                currency: order.currency,
                name: order.name,
                description: order.description,
                order_id: order.order_id,
                prefill: {
                    name: order.prefill_name || '',
                    email: order.prefill_email || '',
                },
                handler: function(response) {
                    resolve(response);
                },
                modal: {
                    ondismiss: function() {
                        reject(new Error('dismissed'));
                    },
                },
                theme: {
                    color: '#2563eb',
                },
            };
            const rzp = new Razorpay(options);
            rzp.on('payment.failed', function() {
                reject(new Error(strings.paymentfailed || 'Payment failed'));
            });
            rzp.open();
        });
    };

    const buy = async (root, plan, cfg) => {
        const strings = cfg.strings || {};
        if (!cfg.configured) {
            setStatus(root, strings.razorpaynotconfigured || 'Not configured', true);
            return;
        }
        setBusy(root, true);
        setStatus(root, strings.processing || 'Processing…', false);
        try {
            const order = await createOrder(plan);
            const Razorpay = await loadRazorpay();
            const response = await openCheckout(Razorpay, order, strings);
            const verified = await verifyPayment({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
            });
            if (verified && verified.redirecturl) {
                window.location.href = verified.redirecturl;
                return;
            }
            window.location.href = order.success_url;
        } catch (err) {
            if (err && err.message === 'dismissed') {
                setStatus(root, '', false);
            } else {
                let msg = strings.paymentfailed || 'Payment failed';
                if (err && err.message && err.message !== 'error') {
                    msg = err.message;
                } else if (err && err.error && err.error.message) {
                    msg = err.error.message;
                }
                setStatus(root, msg, true);
                Notification.addNotification({
                    message: msg,
                    type: 'error',
                });
            }
        } finally {
            setBusy(root, false);
        }
    };

    const mountEnrolPanel = () => {
        const panel = document.querySelector('[data-region="nexpass-enrol"]');
        const main = document.getElementById('region-main')
            || document.querySelector('[role="main"]')
            || document.querySelector('#page-content');
        if (!panel || !main) {
            return panel;
        }
        document.body.classList.add('nxp-enrol-on');
        Array.from(main.children).forEach((child) => {
            if (child === panel || child.getAttribute('data-region') === 'nexpass-enrol') {
                return;
            }
            child.setAttribute('hidden', 'hidden');
            child.style.display = 'none';
        });
        if (panel.parentElement !== main) {
            main.insertBefore(panel, main.firstChild);
        }
        return panel;
    };

    const setSectionOpen = (section, open) => {
        if (!section) {
            return;
        }
        section.classList.toggle('is-open', open);
        const toggle = section.querySelector('[data-action="toggle-section"]');
        const body = section.querySelector('.nxp-enrol__section-body');
        if (toggle) {
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        if (body) {
            body.hidden = !open;
        }
    };

    const bindEnrolUi = (root) => {
        if (!root || root.getAttribute('data-nexpass-ui') === '1') {
            return;
        }
        root.setAttribute('data-nexpass-ui', '1');

        root.addEventListener('click', (e) => {
            const sectionBtn = e.target.closest('[data-action="toggle-section"]');
            if (sectionBtn) {
                e.preventDefault();
                const section = sectionBtn.closest('.nxp-enrol__section');
                setSectionOpen(section, !section.classList.contains('is-open'));
                return;
            }

            const expandAll = e.target.closest('[data-action="expand-all"]');
            if (expandAll) {
                e.preventDefault();
                const open = expandAll.getAttribute('data-expanded') !== '1';
                root.querySelectorAll('.nxp-enrol__section').forEach((section) => {
                    setSectionOpen(section, open);
                });
                expandAll.setAttribute('data-expanded', open ? '1' : '0');
                expandAll.textContent = open
                    ? (expandAll.getAttribute('data-collapse-label') || 'Collapse all sections')
                    : (expandAll.getAttribute('data-expand-label') || 'Expand all sections');
                return;
            }

            const moreSections = e.target.closest('[data-action="show-more-sections"]');
            if (moreSections) {
                e.preventDefault();
                const wrap = root.querySelector('[data-region="more-sections"]');
                if (!wrap) {
                    return;
                }
                const showing = !wrap.hidden;
                wrap.hidden = showing;
                moreSections.textContent = showing
                    ? (moreSections.getAttribute('data-more-label') || 'Show more')
                    : (moreSections.getAttribute('data-less-label') || 'Show less');
                return;
            }

            const descBtn = e.target.closest('[data-action="toggle-description"]');
            if (descBtn) {
                e.preventDefault();
                const body = root.querySelector('[data-region="description-body"]');
                if (!body) {
                    return;
                }
                const expanded = !body.classList.contains('is-clamped');
                body.classList.toggle('is-clamped', expanded);
                descBtn.textContent = expanded
                    ? (descBtn.getAttribute('data-more-label') || 'Show more')
                    : (descBtn.getAttribute('data-less-label') || 'Show less');
            }
        });
    };

    const bindRoot = (root, cfg) => {
        if (!root || root.getAttribute('data-nexpass-bound') === '1') {
            return;
        }
        root.setAttribute('data-nexpass-bound', '1');

        root.querySelectorAll('[data-action="buy"][disabled]').forEach((btn) => {
            btn.setAttribute('data-force-disabled', '1');
        });

        if (root.querySelector('[data-action="period"]')) {
            setPeriod(root, 'monthly');
        }

        if (root.matches('[data-region="nexpass-enrol"]')
            || root.querySelector('[data-region="curriculum"]')) {
            bindEnrolUi(root.closest('[data-region="nexpass-enrol"]') || root);
        }

        root.addEventListener('click', (e) => {
            const periodBtn = e.target.closest('[data-action="period"]');
            if (periodBtn) {
                e.preventDefault();
                setPeriod(root, periodBtn.getAttribute('data-period') || 'monthly');
                return;
            }

            const buyBtn = e.target.closest('[data-action="buy"]');
            if (!buyBtn) {
                return;
            }
            e.preventDefault();
            const plan = buyBtn.getAttribute('data-plan');
            if (!plan) {
                return;
            }
            const enrolRoot = buyBtn.closest('[data-region="nexpass-enrol"]') || root;
            buy(enrolRoot, plan, cfg);
        });
    };

    /**
     * Align body/html classes with Edwiser RemUI light/dark preference.
     */
    const syncRemuiTheme = () => {
        const body = document.body;
        const html = document.documentElement;
        let dark = false;
        try {
            dark = body.classList.contains('theme-dark')
                || body.classList.contains('dark-mode')
                || body.classList.contains('darkmode')
                || html.classList.contains('theme-dark')
                || html.getAttribute('data-bs-theme') === 'dark';
            if (!dark) {
                const stored = window.localStorage.getItem('remui_darkmode')
                    || window.localStorage.getItem('darkMode');
                dark = stored === '1' || stored === 'true' || stored === 'dark';
            }
        } catch (e) {
            dark = false;
        }
        body.classList.toggle('theme-dark', dark);
        body.classList.toggle('dark-mode', dark);
        body.classList.toggle('darkmode', dark);
        html.classList.toggle('theme-dark', dark);
        html.setAttribute('data-bs-theme', dark ? 'dark' : 'light');
    };

    const init = (cfg) => {
        cfg = cfg || {};

        syncRemuiTheme();
        window.addEventListener('storage', (ev) => {
            if (ev.key === 'remui_darkmode' || ev.key === 'darkMode') {
                syncRemuiTheme();
            }
        });

        if (cfg.mountEnrol) {
            mountEnrolPanel();
        }

        const roots = document.querySelectorAll(
            '[data-region="nexpass-pricing"], [data-region="nexpass-enrol"]'
        );
        if (!roots.length) {
            return;
        }
        roots.forEach((root) => bindRoot(root, cfg));
    };

    return {init: init};
});
