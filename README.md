Конечно! Вот README.md для вашего проекта, полностью адаптированный под стиль и структуру Habit Tracker.

Я заменил все содержимое, чтобы оно точно соответствовало вашему приложению "Waiter's Assistant POS".

code
Markdown
download
content_copy
expand_less
# Waiter's Assistant POS 🍽️

[![GitHub](https://img.shields.io/badge/GitHub-Koxnuk%2Fwaiter--pos--app-blue?style=flat-square&logo=github)](https://github.com/Koxnuk/waiter-pos-app)

Веб-приложение для официантов и менеджеров, предназначенное для управления заказами, столами и сменами в ресторане в режиме реального времени.

## 🔍 Общее описание

- **Следи за активными столами и заказами**
- **Управляй сменами и просматривай статистику**
- **Мгновенно получай обновления о действиях коллег**
- **Используй раздельные интерфейсы для Официанта и Менеджера**
- **Удобный интерфейс с быстрой навигацией и адаптивным дизайном**

## 🧰 Технологический стек

| Слой | Технологии |
|------|------------|
| **Backend** | Node.js, Express, Socket.IO |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **База данных** | Firestore |
| **Инфраструктура** | Render (CI/CD), REST API, WebSockets |

## 📁 Структура проекта

waiter-pos-app/
├── client/ # Клиентская часть (React + Vite)
│ ├── src/
│ │ ├── components/ # UI компоненты (Modal, icons)
│ │ ├── assets/ # Статические ассеты (логотип)
│ │ ├── App.tsx # Главный компонент приложения
│ │ ├── main.tsx # Точка входа
│ │ ├── index.css # Глобальные стили
│ │ └── types.ts # TypeScript типы и интерфейсы
│ ├── package.json # Зависимости клиента
│ ├── vite.config.ts # Конфигурация Vite
│ └── tailwind.config.js # Конфигурация Tailwind
├── server/ # Серверная часть (Node.js + Express)
│ ├── server.js # Основной файл Express и Socket.IO
│ ├── seed.js # Скрипты для наполнения БД
│ ├── generate-key.js # Скрипт генерации ключа менеджера
│ ├── package.json # Зависимости сервера
│ └── serviceAccountKey.json # Ключ доступа к Firebase (локально)
├── package.json # Корневые скрипты и воркспейсы
└── README.md

code
Code
download
content_copy
expand_less
## 📦 Как запустить проект

### 1. Клонировать репозиторий
```bash
git clone https://github.com/Koxnuk/waiter-pos-app.git
cd waiter-pos-app
2. Установить все зависимости
code
Bash
download
content_copy
expand_less
npm run install:all
3. Настроить Firebase

Создайте файл server/serviceAccountKey.json с вашими сервисными ключами от Firebase.

4. Сгенерировать ключ менеджера
code
Bash
download
content_copy
expand_less
npm run generate:key -w server

Сохраните ключ, который появится в консоли.

5. Запустить проект
code
Bash
download
content_copy
expand_less
npm run dev

Frontend будет доступен по http://localhost:3000

Backend — по http://localhost:5000

🛠 Основные функциональные модули

Shifts — начало, завершение смены, отслеживание длительности и общей выручки.

Auth — аутентификация по ролям (менеджер по ключу, официант по имени).

Orders — создание, редактирование, применение скидок и закрытие заказов.

Tables — добавление столов и привязка к ним заказов.

Menu — CRUD-операции для категорий, подкатегорий и продуктов.

History — просмотр завершенных заказов и истории всех смен.

Real-time — синхронизация состояния между всеми клиентами через WebSockets.

📑 API Endpoints

GET /api/state — получить текущее состояние всего приложения.

POST /api/shift/start — начать новую смену.

POST /api/shift/end — завершить текущую смену.

POST /api/auth/manager — аутентификация менеджера по ключу.

POST /api/waiter/login — логин официанта по имени.

POST /api/tables — создать новый стол.

PUT /api/tables/:id/order — обновить состав заказа для стола.

PUT /api/tables/:id/discount — применить скидку к заказу.

POST /api/orders/complete — завершить заказ и перенести в историю.

🧩 Особенности архитектуры

Клиент-серверное разделение с монорепозиторием (NPM Workspaces).

Real-time архитектура на базе WebSockets (Socket.IO) для мгновенной синхронизации.

Состояние на сервере (Stateful): Сервер хранит текущее состояние смены, что упрощает синхронизацию.

Типизация на фронтенде (TypeScript) для надежности и удобства разработки.

Проксирование запросов на клиенте для удобства разработки.

CORS для безопасного взаимодействия между клиентом и сервером.

⚙️ Планы развития

Мобильная адаптация и улучшение UI/UX.

Расширенная аналитика (графики, популярные позиции).

Возможность разделения счета между гостями.

Интеграция с принтером для печати чеков.

Более гранулярное управление правами пользователей.

🚀 Быстрый старт
Доступные команды
code
Bash
download
content_copy
expand_less
# Запустить клиент и сервер в режиме разработки
npm run dev

# Установить все зависимости для клиента и сервера
npm run install:all

# Сгенерировать новый ключ менеджера
npm run generate:key -w server

# Наполнить БД тестовым меню
npm run seed:menu -w server
Структура данных
Стол (Table)
code
TypeScript
download
content_copy
expand_less
interface Table {
  id: string;
  name: string;
  orderItems: OrderItem[];
  discount: Discount | null;
  createdAt: number;
}
Позиция в заказе (OrderItem)
code
TypeScript
download
content_copy
expand_less
interface OrderItem {
  product: Product;
  quantity: number;
}
Завершенный заказ (CompletedOrder)
code
TypeScript
download
content_copy
expand_less
interface CompletedOrder {
  id: string;
  tableName: string;
  orderItems: OrderItem[];
  total: number;
  completedAt: number;
  waiterName: string;
}
🔧 Разработка
Backend (Express + Socket.IO)

Порт: 5000

Автоперезагрузка: включена (nodemon)

CORS: настроен для всех источников (*)

Real-time: Обновления отправляются по событию state_update

Frontend (React + Vite)

Порт: 3000

Hot Reload (HMR): включен

TypeScript: строгая типизация

Прокси: Настроен для перенаправления запросов с /api и /socket.io на backend

🔗 Полезные ссылки

React Documentation

Express Documentation

Socket.IO Documentation

Tailwind CSS

Render Documentation

Сделано с ❤️ для оптимизации работы ресторанов!

code
Code
download
content_copy
expand_less
