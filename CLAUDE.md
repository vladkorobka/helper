# CLAUDE.md

Внутрішній додаток для обліку зleceń (тікетів), клієнтів, програм і працівників, з фактуруванням і email-звітами.

## Документація

- **`docs/SPEC.md`** — продуктова специфікація: домен, бізнес-правила (статуси, фактурування, email, auth). Читати перед зміною логіки.
- **`CLAUDE.md`** (цей файл) — коротка технічна довідка для агента: стек + архітектура.
- **`context.md`** — робочий процес команди агентів і UI-стиль (iOS Liquid Glass).

## Стек

- **Next.js 16** (App Router, `--webpack`), **React 19**
- **MongoDB** через **Mongoose 8**
- **Tailwind CSS 4** + shadcn / @base-ui/react, heroicons, lucide, sonner (toasts)
- Auth: JWT (`jose` / `jsonwebtoken`) + `bcryptjs`, cookie-based
- Email: `nodemailer`; зображення: `cloudinary` + `sharp`
- Прод: **PM2** (`ecosystem.config.js`), скрипти `run_helper` / `build_and_run`

## Архітектура (шари)

Потік даних: **model → repository → service → API route → page**

- `models/` — Mongoose-схеми: `Ticket`, `Client`, `Program`, `Employee`, `Settings`, `Invite`
- `repositories/` — доступ до БД (агрегації, CRUD): `ticket`, `client`, `program`, `employee`
- `services/` — бізнес-логіка: `ticket`, `client`, `program`, `employee`, `auth`, `settings`, `email`
- `app/api/**/route.js` — REST-ендпоінти, викликають services
- `app/(app)/**` — захищені сторінки UI; `app/(auth)/**` — логін/інвайти/reset
- `components/`, `context/`, `lib/` — спільні UI-компоненти, React-контексти, утиліти

## Ключові доменні поля тікета

- `needsInvoice` — чекбокс «Do fakturowania» (потребує фактури)
- `invoiced` — чекбокс «Zafakturowane» (фактура вже виставлена)
- `reportSent` — звіт надіслано клієнту
- `status` — обчислюється з незворотних прапорців у `ticket.service.js` (`computeStatus`): `invoiced` > `sent` > `waiting`
- Фільтр `needsInvoice` на сторінці Zlecenia (`app/(app)/tickets/page.jsx`) має значення:
  `''` (wszystkie), `'true'`, `'true_uninvoiced'` (потребує фактури, але ще не виставлено), `'false'`

## База даних

- Бекап: `node scripts/backup-db.mjs <етикетка>` → `backups/<timestamp>_<етикетка>/` (JSON на колекцію). **Робити перед кожною зміною БД.**
- Відновлення: `node scripts/restore-db.mjs backups/<каталог> --drop`
- ENV читається з `.env.local`.

## Мова

- UI польською; спілкування з користувачем — **українською** (див. пам'ять `respond-in-ukrainian`).
