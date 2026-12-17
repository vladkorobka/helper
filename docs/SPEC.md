# Специфікація додатку «Helper»

Внутрішня система обліку сервісних робіт (zleceń) компанії **Lider IT Sp. z o.o**: реєстрація тікетів, облік клієнтів/програм/працівників, фактурування та автоматичні email-протоколи клієнтам.

> Це продуктова специфікація (домен + бізнес-правила). Технічний огляд стеку та архітектури — у [`../CLAUDE.md`](../CLAUDE.md). Робочий процес команди агентів і UI-стиль — у [`../context.md`](../context.md).

---

## 1. Доменні сутності

### Ticket (Zlecenie) — `models/Ticket.js`
Запис про виконану сервісну роботу.

| Поле | Тип | Правило |
|------|-----|---------|
| `date` | Date | Дата виконання, обов'язкове |
| `client` | ref Client | Обов'язкове |
| `email`, `orderedBy` | String | Email отримувача протоколу (перекриває email клієнта), хто замовив |
| `duration` | Number (хв) | Обов'язкове, ≥ 0 |
| `description` | String | Обов'язкове — «Wykonane prace» |
| `note` | String | «Uwagi», потрапляє в email клієнту |
| `internalNote` | String | Внутрішня нотатка, **не** йде клієнту |
| `service_type` | String | Обов'язкове, зі `Settings.serviceTypes` |
| `priceType` | Number | Ставка за годину/шт, зі `Settings.priceTypes` |
| `category` | String | Обов'язкове |
| `commute` | Boolean | Dojazd (виїзд) |
| `needsInvoice` | Boolean | «Do fakturowania» — чи треба виставляти фактуру |
| `reportSent` | Boolean | **Незворотне** — протокол надіслано клієнту |
| `invoiced` | Boolean | **Незворотне** — фактуру виставлено («Zafakturowane») |
| `status` | enum | **Обчислюване**, не встановлюється вручну |
| `executor` | ref Employee | Опікун/виконавець |
| `createdBy` | ref Employee | Хто створив запис |

### Client (Klient) — `models/Client.js`
`code` (унікальний), `nip`, `name`, ≥1 `contactPerson`, `emails[]` (≥1, обов'язкове), `phone`, `address`, `tags[]`, `isAccountingFirm`, `programs[]` (посилання на Program + version/employee/email). Клієнт може бути бухгалтерською фірмою, що обслуговує інших.

**`emails[]`** — список адрес клієнта; **`emails[0]` = головний** (підставляється в нове zlecenie). Схема нормалізує значення (trim + lowercase, без порожніх і дублікатів) і валідує формат кожної адреси. Віртуал `client.email` повертає `emails[0]` для зворотної сумісності — **не працює при `.lean()`**, там читати `emails[0]` явно.

Додавання однієї адреси: `POST /api/clients/:id/emails` `{ email }` → `{ emails, added }`. Атомарно (`$addToSet`), доступ для `clients` **або** `tickets` (щоб можна було дописати адресу прямо з форми Zlecenia). Якщо адреса вже є — `added: false`, БД не змінюється.

**`contracts`** (Umowy) — масив умов `[{ _id, name, hoursPerMonth, hourlyRate }]`, за замовчуванням порожній. `name` — «Nazwa umowy» (обов'язкове), `hoursPerMonth` — «Liczba godzin w umowie» (пул годин **на місяць**, > 0), `hourlyRate` — «Stawka za godzinę». У секції «Umowa» форми клієнта умови додаються кнопкою «Dodaj umowę», редагуються і видаляються. `_id` умови зберігається при редагуванні — на нього посилаються тікети. Клієнт «має умову», якщо `contracts.length > 0`. (Міграція зі старого одиночного `contract`: `scripts/migrate-client-contracts.mjs`, умова отримала назву «Umowa».)

**Тікет на умову**: `service_type === 'Umowa'` + `contract` = `_id` умови клієнта. Для інших типів `contract = null` (нормалізується в `ticket.service.js`).

**Звіт для тікета на умову**: якщо в тікета є `contract` і така умова існує в клієнта, у email-протоколі рядок «Cena usługi za h/szt» замінюється на «Wykorzystano: X min z Y min», де X = сума `duration` **усіх** тікетів **цієї умови** в місяці дати тікета (включно з поточним, незалежно від порядку дат), Y = `hoursPerMonth × 60` цієї умови. Логіка — `getContractUsage()` у `services/ticket.service.js`. Якщо умову видалено — звіт без змін.

**Rodzaj usługi у формі тікета**: для клієнта з умовами до вибору «Zlecenie» + назви всіх умов (значення в селекті `contract:<id>`); для клієнта без умов — типи з `Settings.serviceTypes`, як раніше. Автовибір у новому тікеті: перша умова клієнта, інакше «Zlecenie». При редагуванні тип не змінюється (лише при зміні клієнта умова попереднього клієнта скидається); значення, якого вже немає в списку, показується як є (умова — «Umowa (usunięta)»).

**Підказка у формі тікета**: при виборі умови під «Rodzaj usługi» показується «<Nazwa umowy>: wykorzystano X min (wyłącznie) z Y min», де X — хвилини **інших** тікетів цієї умови за місяць дати тікета. Дані з `GET /api/clients/:id/contract-usage?contract=<contractId>&date=YYYY-MM-DD&exclude=<ticketId>` → `{ usedMinutes }` (доступ `clients` або `tickets`).

### Program — `models/Program.js`
`code` (унікальний), `name`, `categories[]`. Довідник ПЗ, яке обслуговується (ERP, FK, kadrowe, magazynowe тощо).

### Employee (Pracownik) — `models/Employee.js`
Користувач системи. `login`+`password` (bcrypt, cost 12), `role` (`superadmin` | `employee`), `permissions[]` (`tickets`/`clients`/`programs`), `canExportCsv`, `active`, `preferredCategory`, аватар (Cloudinary). Онбординг через інвайт.

### Settings — `models/Settings.js`
Глобальні довідники (singleton): `priceTypes`, `serviceTypes`, `executionTypes`, `programTypes`, `categoryPriceDefaults` (Map категорія→ціна).

### Invite — `models/Invite.js`
Одноразове запрошення (`token`, TTL 7 днів, авто-видалення по `expiresAt`).

---

## 2. Ключові бізнес-правила

### 2.1 Статус тікета (незворотні прапорці)
`status` обчислюється в `computeStatus()` (`services/ticket.service.js`) і **ніколи** не задається вручну:

```
invoiced === true  → 'invoiced'   (Zafakturowane)
reportSent === true → 'sent'      (протокол надіслано)
інакше              → 'waiting'
```

`reportSent` та `invoiced` **незворотні**: в `update()` беруться як `existing.X || data.X` — раз увімкнені, вимкнути не можна.

### 2.2 Надсилання email-протоколу
- Протокол клієнту надсилається **лише** коли користувач натиснув «wyślij» → у запиті `sendEmail === true` **і** `reportSent === true`. Просте збереження вже надісланого тікета email **не** дублює (див. коміт `1b87a63`).
- Отримувач: `ticket.email || client.emails[0]` (головна адреса клієнта). BCC — `EMAIL_REPORT_BCC` (fallback `informatycy@lider-it.pl`), Reply-To — `EMAIL_REPLY_TO`.
- Лист містить брендований HTML-протокол з логотипом, застереження про рекламацію (7 днів) і поля: дата, час (год/хв), клієнт, хто замовив, опікун, виконані роботи, uwagi (лише якщо є), dojazd, ціна.
- Надсилання **асинхронне й не блокує** відповідь; помилка лише логується.

### 2.3 Фактурування — фільтр `needsInvoice` (сторінка Zlecenia)
| Значення | Умова | Ярлик |
|----------|-------|-------|
| `''` | — | Faktura: wszystkie |
| `'true'` | `needsInvoice = true` | Do fakturowania |
| `'true_uninvoiced'` | `needsInvoice = true` **та** `invoiced ≠ true` | Do fakturowania (bez faktury) |
| `'false'` | `needsInvoice ≠ true` | Bez fakturowania |

`'true_uninvoiced'` = потребує фактури, але ще не виставлена (робота «до виставлення»).

### 2.4 Список / фільтри тікетів
Фільтрація (`ticketService.list`): текстовий пошук (опис, код/назва/NIP/теги клієнта, ПІБ виконавця — regex escape-иться), клієнт, виконавець, статус, `needsInvoice`, місяць (`MM-YYYY`) або цілий рік (`year=YYYY`, чекбокс «Cały rok»; має пріоритет над місяцем, пікер показує лише роки від 2026). Ліміт списку — 200 записів (без пагінації), у режимі року — 10000. Сортування за date/status/client/description/executor/createdAt, tie-break по `createdAt`.

### 2.5 Експорт CSV
`exportCsv({from, to, clientIds})` — тікети за період `[from, to]` (YYYY-MM-DD, обидва дні включно; from ≤ to, інакше 400), опційно лише для вибраних клієнтів (порожньо = всі), за `status` і фільтром «Faktura» `needsInvoice` (ті самі значення, що й на сторінці Zlecenia; порожньо = всі). У модалці за замовчуванням поточний місяць; якщо `from` раніше за найстаріший тікет (`GET /api/tickets/export/oldest`) — показується попередження. CSV: роздільник `;`, UTF-8 BOM, поля польською (включно з «Wystawiona faktura» = `invoiced`). Доступ лише для `canExportCsv`.

### 2.6 Zestawienie програм (список клієнтів по програмах)
Звіт «хто з клієнтів має яку програму». Спільний формат: роздільник `;`, UTF-8 BOM, значення екрануються лапками за наявності `;` або `"`; `Biuro Rachunkowe` = `TRUE`/`FALSE`. Права — `programs`.

Два варіанти:

| Варіант | Де | Ендпоінт / метод | Файл |
|---------|-----|------------------|------|
| Одна програма | кнопка «Zestawienie» на сторінці програми | `GET /api/programs/:id/zestawienie` → `programService.zestawienieCsv(id)` | `zestawienie-<kod>.csv` |
| Кілька програм | кнопка «Zestawienie» у шапці списку Programy | `POST /api/programs/zestawienie` (body `{ ids: [] }`) → `programService.zestawienieCsvMulti(ids)` | `Zestawienie YYYY-MM-DD.csv` |

Стовпці:
- одна програма: `Kod;Nazwa;Wersja;Pracownik;Email klienta;Telefon;Biuro Rachunkowe`
- кілька програм: ті самі + `Kod programu;Nazwa programu` **перед** `Wersja`

`Kod`/`Nazwa` — це код і назва **клієнта**; `Wersja`/`Pracownik` беруться з запису `client.programs[]` для відповідної програми.

Зведений файл: програми сортуються за `code`, клієнти всередині кожної програми — теж за `code`; рядки груповані по програмах. Порожній `ids` → 400.

**Вибір програм** — модалка `components/shared/ProgramsZestawienieModal.jsx`: динамічний список усіх програм із БД, кожна з тоглом `Switch` (усі за замовчуванням вимкнені), плюс рядок «Wszystkie» для масового вибору. «OK» — завантажує файл і закриває, «Anuluj» — просто закриває.

---

## 3. Автентифікація та доступ

- **Логін**: `login`+`password`, JWT (`lib/jwt.js`), cookie-based. Неактивні (`active:false`) не входять.
- **Ролі**: `superadmin` — повний доступ; `employee` — обмежений `permissions[]` (`tickets`/`clients`/`programs`).
- **Інвайти**: superadmin запрошує email → лист із токеном (7 днів) → `accept-invite` створює `Employee` (isVerified, active). Дублікати email блокуються (409). Повторне запрошення — новий токен.
- **Скидання пароля**: `forgot-password` (токен 1 год) → лист → `reset-password`. Відповідь завжди «успіх» (захист від email-enumeration).

---

## 4. Мова та UI

- **Інтерфейс і всі повідомлення для клієнтів/користувачів — польською.**
- Спілкування асистента з розробником — **українською** (пам'ять `respond-in-ukrainian`).
- UI-стиль: iOS Liquid Glass (скло, blur, м'які тіні); використовувати наявні компоненти (`Switch` замість checkbox тощо) — деталі в [`../context.md`](../context.md).

---

## 5. Зовнішні залежності / ENV

- **MongoDB** (Mongoose) — `lib/db.js`.
- **SMTP** (nodemailer): `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`, `EMAIL_REPORT_BCC`, `EMAIL_REPLY_TO`.
- **Cloudinary** — аватари працівників.
- `NEXT_PUBLIC_APP_URL` — базовий URL для лінків у листах.
- Прод — PM2 (`ecosystem.config.js`).
