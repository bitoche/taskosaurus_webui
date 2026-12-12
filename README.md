# Taskosaurus WebUI

React и TypeScript-интерфейс календаря задач. Включает настольный и мобильный календарь, таблицу задач, редактирование тегов и приоритетов, SQL-выборки и управление учётными записями. Данные и сессии обслуживает [taskosaurus_taskmanager](https://github.com/bitoche/taskosaurus_taskmanager).

## Быстрый старт

1. Запустите [API и PostgreSQL](https://github.com/bitoche/taskosaurus_taskmanager/tree/dev#быстрый-старт) и создайте первую учётную запись.
2. Установите Node.js 20 или новее. Контейнерная сборка использует Node.js 20.
3. Из корня WebUI выполните:

   ```sh
   npm ci
   npm run dev -- --strictPort
   ```

4. Откройте [localhost:5001](http://localhost:5001) и войдите. Vite проксирует `/api` на `http://127.0.0.1:8000` по правилам [vite.config.ts](vite.config.ts). Проверить прокси можно по адресу [localhost:5001/api/health](http://localhost:5001/api/health).

При ошибке подключения сначала проверьте, что отвечает `http://127.0.0.1:8000/api/health`. Ответ `401` от `/api/auth/me` до входа ожидаем. Для локального HTTP у API должен быть выключен `APP_AUTH_COOKIE_SECURE`.

## Где вносить изменения

| Задача | Файлы |
|---|---|
| Сессия, загрузка задач, переключение представлений и тема | [App.tsx](src/App.tsx), [App.css](src/App.css) |
| Запросы к серверу и типы данных | [api.ts](src/api.ts), [types.ts](src/types.ts) |
| Календарь, карточки и даты | [CalendarStrip.tsx](src/components/CalendarStrip.tsx), [DayCard.tsx](src/components/DayCard.tsx), [MobileCalendarView.tsx](src/components/MobileCalendarView.tsx), [taskDate.ts](src/utils/taskDate.ts) |
| Таблица, задачи без срока и редактор | [TaskList.tsx](src/components/TaskList.tsx), [UndatedTasksPanel.tsx](src/components/UndatedTasksPanel.tsx), [TaskModal.tsx](src/components/TaskModal.tsx) |
| Вход, администрирование и перенос данных | [AuthScreen.tsx](src/components/AuthScreen.tsx), [AdminUsersModal.tsx](src/components/AdminUsersModal.tsx), [DataBackupModal.tsx](src/components/DataBackupModal.tsx) |
| Праздники и выходные | [holidays.ts](src/holidays.ts) |

## Проверка и сборка

Значок Redmine основан на логотипе © 2009 Martin Herr, [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/). [Источник значка](https://github.com/edavis10/redmine_logo/blob/master/favicon.ico).

```sh
npm run build
```

Команда проверяет типы и собирает статику в `dist/`. `npm run preview` позволяет посмотреть сборку локально. Для интеграционной проверки с API используйте dev-сервер или Nginx с настроенным прокси.

При изменениях в календаре проверьте обе раскладки, перенос задачи между датами, закрытие задачи и попадание в список без срока. Правила работы с контрактом API и датами собраны в [AGENTS.md](AGENTS.md).

Контейнер собирает статику и обслуживает её через [Nginx](nginx.conf). Конфигурация ожидает TLS-сертификаты и доступ к `taskservice:8000`. Порядок запуска полного стека описан в [руководстве по развёртыванию](https://github.com/bitoche/taskosaurus_taskmanager/blob/dev/DEPLOY.md).
