# Waiter's Assistant POS (Multi-Tenant SaaS) 🍽️

[![CI](https://github.com/Koxnuk/waiter-pos-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Koxnuk/waiter-pos-app/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B%20SQLite%20%2B%20Socket.IO-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![PWA](https://img.shields.io/badge/PWA-iOS%20%2F%20Android%20%2F%20Desktop-5A0FC8?style=flat-square)](https://web.dev/progressive-web-apps/)

> **English** | [Русский](#-русская-версия)

A **multi-tenant SaaS Point of Sale (POS)** web application and **PWA** for cafes and restaurants. Sell subscriptions to multiple venues from one platform: each venue gets an isolated workspace (`/?venue=<slug>`), custom menu, currency, real-time Socket.IO room, and role-based Waiter & Manager interfaces that install natively on iPhone, iPad, Android, and desktop.

---

## ✨ Key Features

- **Multi-Tenant Isolation** — every venue has its own isolated SQLite state (menu, tables, shifts, orders, waiters, currency) and dedicated Socket.IO room (`venue:<slug>`).
- **Super-Admin SaaS Dashboard** — create new venues in 1 click, generate & rotate manager keys, extend subscriptions (`+30 days`), pause/reactivate unpaid accounts, and monitor active shifts & revenue across all clients.
- **Self-Serve 7-Day Free Trial** — restaurant owners can spin up a 7-day trial workspace directly from the landing page.
- **Subscription Enforcement** — expired (`402`) or suspended (`403`) venues are automatically blocked until renewed.
- **PWA & Mobile-First UI** — installable on iOS/iPadOS via Safari ("Add to Home Screen"), responsive bottom navigation on phones, sidebar on tablets/desktops, menu search, and cash/card payment tracking.
- **Zero-Cost SQLite Persistence** — uses Node.js built-in `node:sqlite` (WAL mode) with bcrypt-hashed manager keys and JWT authentication.

## 🚀 Quick Start

```bash
git clone https://github.com/Koxnuk/waiter-pos-app.git
cd waiter-pos-app
npm install
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Backend:** `http://localhost:5000`
- **Demo Venue:** `http://localhost:3000/?venue=demo` (manager key: `demo-manager`)
- **Super-Admin Key:** `admin-master-key` (configure via `SUPER_ADMIN_KEY` in `.env`)

> Requires **Node.js 22.5+** (for built-in `node:sqlite`).

## 🧪 Scripts & Testing

```bash
npm run dev        # Run client and server concurrently
npm run typecheck  # TypeScript strict type-checking for client
npm run build      # Production build for client
npm test           # Run multi-tenant unit & API integration tests
```

---

## 🇷🇺 Русская версия

**Multi-Tenant SaaS POS-система и PWA** для кафе, баров и ресторанов. Позволяет продавать доступ по подписке множеству заведений с одной платформы: каждое заведение получает изолированное пространство (`/?venue=<slug>`), своё меню, валюту, комнату WebSockets и адаптивный интерфейс для iPhone, iPad, Android и ПК.

### ✨ Возможности платформы

- **Изоляция заведений (Multi-Tenant)** — у каждого клиента своё меню, столы, смены, официанты, история заказов, валюта (`₽`, `BYN`, `AED`, `$`, `€`, `₸`) и отдельная комната Socket.IO.
- **Панель Супер-Админа (для владельца SaaS)** — выдача доступа новым заведениям за 10 секунд, копирование ссылки и ключа менеджера в 1 клик, продление подписки (`+30 дн.`), блокировка/разблокировка и сброс ключа.
- **Самостоятельный 7-дневный триал** — владелец заведения может сам создать тестовое пространство на 7 дней прямо со стартовой страницы.
- **Надёжное хранение в SQLite** — встроенная БД (`node:sqlite`, режим WAL) сохраняет все смены, столы, заказы и меню на диске; ключи менеджеров хэшируются через `bcryptjs`.
- **PWA + мобильная адаптация** — устанавливается на iPhone/iPad через Safari («На экран „Домой“») как полноценное приложение, имеет нижнюю навигацию на телефонах, поиск по меню и выбор способа оплаты (Наличные / Карта).

### 🚀 Быстрый запуск

```bash
git clone https://github.com/Koxnuk/waiter-pos-app.git
cd waiter-pos-app
npm install
npm run dev
```

- **Приложение:** `http://localhost:3000`
- **Демо-заведение:** код `demo` (ключ менеджера: `demo-manager`)
- **Панель владельца (Super Admin):** ключ `admin-master-key` (в продакшне задайте свой в `SUPER_ADMIN_KEY`)
