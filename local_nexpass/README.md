# NexPass (`local_nexpass`)

Razorpay checkout for **new self-registered** Moodle users: platform all-access packs, product subscriptions (NexCodeLab / NexPractice / NexInterview), and individual course purchases.

## Install

1. Copy this folder to `{moodle}/local/nexpass` (folder name must be `nexpass`).
2. Site administration → Notifications → upgrade.
3. Site administration → Plugins → Local plugins → **NexPass**:
   - Enable pass gate
   - Paste Razorpay Key ID, Key Secret, Webhook secret
   - Set **Platform** monthly / yearly prices
   - Set **CodeLab / Practice / Interview** monthly / yearly prices
   - Optional: `Sellable course IDs` + JSON `Course prices` (and default course price)
   - Reminder days (default `7,3,1`)
4. For sellable courses, ensure the **Manual enrol** plugin can enrol students (NexPass creates a manual instance if missing).
5. In Razorpay Dashboard → Webhooks, add:
   `https://YOUR-SITE/local/nexpass/webhook.php`
   Events: `payment.captured` (and optionally `order.paid`).

## Catalogue

| SKU | Grants |
|---|---|
| `platform_monthly` / `platform_yearly` | Platform (all products + site) |
| `codelab_*` / `practice_*` / `interview_*` | That product + **Contest, Portfolio, Resume** free for the same duration |
| `course_<id>` | Lifetime `course_<id>` entitlement + Moodle enrolment |

Legacy `monthly` / `yearly` payments migrate to `platform_*` on upgrade.

## Access gate (per product)

Self-registered gated users need **any** paid entitlement to leave the pricing page.

Path checks:

- `/local/nexcodelab/` → CodeLab or platform
- `/local/learnlogic/` → Practice or platform
- `/local/nexinterview/` → Interview or platform
- `/local/nexcontest|nexportfolio|nexresume/` → bundled entitlement or platform

Course pages rely on Moodle enrolment after purchase.

## Course enrol page

For courses listed in **Sellable course IDs**, `/enrol/index.php?id=…` shows a NexPass landing page (summary, price, Razorpay **Get started**). After payment the learner is manual-enrolled and sent to the course.

## Notes

- Charge amount = **discounted** price. Percent is display-only.
- Subscription renewals stack **per product**.
- Course purchases do not expire (`timeend = 0`).
- Admin-created / CSV / `local/nexpass:bypass` users are never gated.
