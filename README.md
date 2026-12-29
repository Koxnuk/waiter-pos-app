# Waiter's Assistant POS 🍽️

[![CI](https://github.com/Koxnuk/waiter-pos-app/actions/workflows/ci.yml/badge.svg)](https://github.com/Koxnuk/waiter-pos-app/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-Express%20%2B%20Socket.IO-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Firestore](https://img.shields.io/badge/Firebase-Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)

> **English** | [Русский](#-русская-версия)

A real-time full-stack Point of Sale (POS) web application for restaurants. Built to synchronize tables, orders, discounts, shifts, and menu updates instantly across waiters and managers via WebSockets.

---

## ✨ Key Features

- **Real-Time Multi-Client Sync** — instant state updates across all connected terminals using Socket.IO.
- **Role-Based Workflows** — dedicated interfaces for **Waiters** (tables, orders, discounts, order completion) and **Managers** (shift lifecycle, live waiter statistics, full menu CRUD, shift & order history).
- **JWT-Protected Manager Operations** — manager access keys issue signed JWTs (`Authorization: Bearer <token>`) required for menu modifications and shift history deletion.
- **Zero-Config Local Demo Mode** — runs out of the box with an in-memory store and preloaded menu when Firebase credentials are not configured; seamlessly switches to **Firebase Firestore** in production.
- **Monorepo Architecture** — clean `client` (React + TypeScript + Vite + Tailwind CSS) and `server` (Node.js + Express + Socket.IO) workspaces with automated API tests and GitHub Actions CI.

## 🧰 Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Socket.IO Client |
| **Backend** | Node.js, Express, Socket.IO, JWT (`jsonwebtoken`) |
| **Database** | Firebase Firestore (with automatic local in-memory fallback) |
| **Testing & CI** | Node.js Test Runner (`node:test`), TypeScript strict check, GitHub Actions |

## 🚀 Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/Koxnuk/waiter-pos-app.git
cd waiter-pos-app
npm install
```

### 2. Run Locally (Zero-Config Demo Mode)

No database setup is required to try the app locally:

```bash
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Backend:** `http://localhost:5000`
- **Default Demo Manager Key:** `demo-manager` (configurable via `DEMO_MANAGER_KEY`)

### 3. Production Setup with Firebase Firestore

1. Copy `.env.example` to `.env` and set `JWT_SECRET` and `CORS_ORIGIN`.
2. Place your Firebase Admin credentials at `server/serviceAccountKey.json` (or provide the JSON via the `FIREBASE_SERVICE_ACCOUNT` environment variable).
3. Initialize Firestore data:

```bash
npm run seed:menu -w server
npm run generate:key -w server
```

4. Build and start:

```bash
npm run build
NODE_ENV=production npm start
```

## 🧪 Scripts & Testing

```bash
npm run dev        # Run client and server concurrently
npm run typecheck  # TypeScript strict type-checking for client
npm run build      # Production build for client
npm test           # Run backend unit & API integration tests
```

## 📑 REST API Overview

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check & storage mode (`memory` / `firestore`) |
| `GET` | `/api/state` | Public | Full current shift, tables, menu, and history state |
| `POST` | `/api/auth/manager` | Key | Authenticate manager and return JWT |
| `POST` | `/api/waiter/login` | Public | Register active waiter for the current shift |
| `POST` | `/api/shift/start` | Public | Start a new shift |
| `POST` | `/api/shift/end` | Key | End active shift and archive revenue & orders |
| `DELETE` | `/api/shift/:id` | Manager JWT | Delete an archived shift from history |
| `POST` | `/api/tables` | Public | Open a new table |
| `PUT` | `/api/tables/:id/order` | Public | Update table order items |
| `PUT` | `/api/tables/:id/discount` | Public | Apply percentage or fixed discount |
| `DELETE` | `/api/tables/:id/discount` | Public | Remove discount from table |
| `POST` | `/api/orders/complete` | Public | Close table order and record it in shift history |
| `POST` | `/api/menu` | Manager JWT | Add category, subcategory, or product |
| `DELETE` | `/api/menu/:type/:id` | Manager JWT | Delete category, subcategory, or product |

## 📁 Project Structure

```text
waiter-pos-app/
├── .github/workflows/ci.yml   # GitHub Actions CI (typecheck, build, test)
├── client/                    # React + TypeScript + Vite + Tailwind CSS
│   ├── src/
│   │   ├── assets/            # Static assets (logo)
│   │   ├── components/        # Reusable UI components (Modal, icons)
│   │   ├── App.tsx            # Main POS application
│   │   ├── main.tsx           # React entry point
│   │   └── types.ts           # Shared TypeScript interfaces
│   ├── tsconfig.json
│   └── vite.config.ts
├── server/                    # Express + Socket.IO + Firestore
│   ├── server.js              # API routes, WebSocket sync, storage abstraction
│   ├── server.test.js         # Automated unit & integration tests
│   ├── seedMenu.js            # Seed default menu into Firestore
│   ├── generate-key.js        # Generate manager access key
│   └── seed.js                # Bulk seed manager keys from env
├── Tests/                     # Manual QA documentation (test plan & cases)
├── diagrams/                  # System architecture & UML diagrams
├── mokups/                    # UI mockups
├── .env.example               # Environment variables template
└── package.json               # NPM Workspaces root scripts
```

---

## 🇷🇺 Русская версия

Полноценное веб-приложение (POS-система) для ресторанов и кафе. Позволяет официантам и менеджерам управлять столами, заказами, скидками, меню и сменами с мгновенной синхронизацией между всеми устройствами через WebSockets.

### ✨ Основные возможности

- **Синхронизация в реальном времени** — все изменения столов, заказов и меню мгновенно передаются подключённым клиентам через Socket.IO.
- **Разделение ролей** — отдельные рабочие пространства для **Официанта** (столы, заказы, скидки, закрытие чеков) и **Менеджера** (управление сменами, статистика официантов, CRUD-редактор меню, история заказов и смен).
- **JWT-авторизация менеджера** — критические операции (редактирование меню, удаление истории смен) защищены JWT-токеном (`Authorization: Bearer <token>`).
- **Локальный demo-режим без настройки БД** — если ключи Firebase не заданы, сервер автоматически запускается с хранилищем в памяти и предзаполненным меню; при наличии `serviceAccountKey.json` или `FIREBASE_SERVICE_ACCOUNT` работает с **Firebase Firestore**.
- **Автотесты и CI** — интеграционные и юнит-тесты API на встроенном `node:test`, строгая проверка типов TypeScript и пайплайн GitHub Actions.

### 🚀 Быстрый запуск

```bash
git clone https://github.com/Koxnuk/waiter-pos-app.git
cd waiter-pos-app
npm install
npm run dev
```

- **Frontend:** `http://localhost:3000`
- **Backend:** `http://localhost:5000`
- **Ключ менеджера в локальном режиме:** `demo-manager` (можно изменить через `DEMO_MANAGER_KEY`)

### 🔧 Подключение Firebase Firestore (Production)

1. Скопируйте `.env.example` в `.env` и задайте `JWT_SECRET` и `CORS_ORIGIN`.
2. Поместите файл ключа в `server/serviceAccountKey.json` (или передайте JSON в переменную окружения `FIREBASE_SERVICE_ACCOUNT`).
3. Инициализируйте меню и ключ менеджера:

```bash
npm run seed:menu -w server
npm run generate:key -w server
```

4. Соберите клиент и запустите сервер:

```bash
npm run build
NODE_ENV=production npm start
```

### 🧪 Проверка и тесты

```bash
npm run typecheck  # Проверка типов TypeScript
npm run build      # Сборка production-бандла клиента
npm test           # Запуск автотестов сервера
```
