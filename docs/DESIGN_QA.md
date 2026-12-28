# Сверка интерфейса ServerBook

Ориентиры — [спецификация](../design/DESIGN_SPEC.md), [прототип](../design/prototype/), [эталонные PNG](../design/screens/) и [токены](../design/tokens.css). В приложении используются локальные Inter Variable и JetBrains Mono Variable, палитра двух тем и адаптивные правила прототипа. Пиктограммы действий заменены соответствующими Lucide. Логотип и установочные иконки взяты из архива. Размеры текста и переносы могут отличаться из-за локальных шрифтов и актуальных данных.

## Экраны

| Экран и снимок | Результат | Отличия и влияние |
|---|---|---|
| [S-01 · Вход](screenshots/dark/1440/01-login.png) | Совпадает по структуре | Форма и переключатель совпадают. Поля пустые для защиты данных. |
| [S-02 · Второй фактор](screenshots/dark/1440/02-2fa.png) | Есть отличия | Набор вкладок определяется настройками пользователя. В показанном сценарии включён только TOTP. |
| [S-03 · Настройка 2FA](screenshots/dark/1440/03-2fa-setup.png) | Есть отличия | Панель настройки открывается модальным диалогом в профиле. Снимок скрывает одноразовый ключ и QR. |
| [S-04 · Серверы](screenshots/dark/1440/04-dashboard.png) | Есть отличия | Сетка и правая колонка совпадают. В боковой панели добавлено меню переименования. Количество тегов, событий и карточек зависит от данных. |
| [S-05 · Карточка](screenshots/dark/1440/05-server-detail.png) | Есть отличия | Папка и теги собраны в одной строке. Есть ручное копирование URI после попытки открытия клиента. |
| [S-06 · Форма сервера](screenshots/dark/1440/06-server-form.png) | Есть отличия | Добавлен поиск по тегам, поэтому форма выше. Опции и названия получаются из БД. |
| [S-07 · Папки и теги](screenshots/dark/1440/07-folders-tags.png) | Есть отличия | Две панели и диалоги создания и редактирования. Удаление доступно из редактора названия. |
| [S-08 · Корзина](screenshots/dark/1440/08-trash.png) | Есть отличия | К каждой записи добавлено точное время автоудаления, если настроен срок. |
| [S-09 · Журнал](screenshots/dark/1440/09-audit.png) | Есть отличия | Добавлен фильтр конкретного действия. Полные сведения о событии открываются в диалоге. На телефоне строки превращаются в карточки. |
| [S-10 · Уведомления](screenshots/dark/1440/10-notifications.png) | Есть отличия | Колокольчик открывает панель поверх текущей страницы. Дополнительно есть /notifications. На снимке показана отдельная страница. |
| [S-11 · Пользователи](screenshots/dark/1440/11-users-invites.png) | Есть отличия | Меню действий открывается кнопкой с текстом для доступности. В приглашениях нет сохранённых URL. |
| [S-12 · Профиль](screenshots/dark/1440/12-profile-security.png) | Есть отличия | Список способов зависит от окружения. Кнопка установки может быть недоступна, если браузер не предоставил приглашение. |
| [S-13 · Приглашение](screenshots/dark/1440/13-invite-accept.png) | Совпадает по структуре | Структура формы совпадает. Перед вводом проверяется действительность одноразовой ссылки. |
| [S-14 · Смена по ссылке](screenshots/dark/1440/14-reset-password.png) | Совпадает по структуре | Форма совпадает. После успешной смены адрес очищается от токена. |
| [S-15 · Данные](screenshots/dark/1440/15-data-export-import.png) | Есть отличия | Поля экспорта и загрузки разделены. Предпросмотр виден только после проверки и расшифровки файла. |
| [S-16 · Системные состояния](screenshots/dark/1440/16-system-states.png) | Есть отличия | На снимке реальный офлайн-ответ. 404 и 500 разделены средствами App Router, галерея демонстрационных состояний исключена. |

## Сравнение размеров

| Экран | Тёмная | Тёмная | Тёмная | Светлая | Светлая | Светлая |
|---|---|---|---|---|---|---|
| Вход | [1440](screenshots/dark/1440/01-login.png) | [1024](screenshots/dark/1024/01-login.png) | [390](screenshots/dark/390/01-login.png) | [1440](screenshots/light/1440/01-login.png) | [1024](screenshots/light/1024/01-login.png) | [390](screenshots/light/390/01-login.png) |
| Второй фактор | [1440](screenshots/dark/1440/02-2fa.png) | [1024](screenshots/dark/1024/02-2fa.png) | [390](screenshots/dark/390/02-2fa.png) | [1440](screenshots/light/1440/02-2fa.png) | [1024](screenshots/light/1024/02-2fa.png) | [390](screenshots/light/390/02-2fa.png) |
| Серверы | [1440](screenshots/dark/1440/04-dashboard.png) | [1024](screenshots/dark/1024/04-dashboard.png) | [390](screenshots/dark/390/04-dashboard.png) | [1440](screenshots/light/1440/04-dashboard.png) | [1024](screenshots/light/1024/04-dashboard.png) | [390](screenshots/light/390/04-dashboard.png) |
| Карточка | [1440](screenshots/dark/1440/05-server-detail.png) | [1024](screenshots/dark/1024/05-server-detail.png) | [390](screenshots/dark/390/05-server-detail.png) | [1440](screenshots/light/1440/05-server-detail.png) | [1024](screenshots/light/1024/05-server-detail.png) | [390](screenshots/light/390/05-server-detail.png) |
| Форма сервера | [1440](screenshots/dark/1440/06-server-form.png) | [1024](screenshots/dark/1024/06-server-form.png) | [390](screenshots/dark/390/06-server-form.png) | [1440](screenshots/light/1440/06-server-form.png) | [1024](screenshots/light/1024/06-server-form.png) | [390](screenshots/light/390/06-server-form.png) |
| Журнал | [1440](screenshots/dark/1440/09-audit.png) | [1024](screenshots/dark/1024/09-audit.png) | [390](screenshots/dark/390/09-audit.png) | [1440](screenshots/light/1440/09-audit.png) | [1024](screenshots/light/1024/09-audit.png) | [390](screenshots/light/390/09-audit.png) |
| Пользователи | [1440](screenshots/dark/1440/11-users-invites.png) | [1024](screenshots/dark/1024/11-users-invites.png) | [390](screenshots/dark/390/11-users-invites.png) | [1440](screenshots/light/1440/11-users-invites.png) | [1024](screenshots/light/1024/11-users-invites.png) | [390](screenshots/light/390/11-users-invites.png) |
| Профиль | [1440](screenshots/dark/1440/12-profile-security.png) | [1024](screenshots/dark/1024/12-profile-security.png) | [390](screenshots/dark/390/12-profile-security.png) | [1440](screenshots/light/1440/12-profile-security.png) | [1024](screenshots/light/1024/12-profile-security.png) | [390](screenshots/light/390/12-profile-security.png) |

## Что проверялось

Playwright в Chromium снимает полную высоту страницы при ширине 1440, 1024 и 390 px. Проверка сравнивает scrollWidth документа с шириной viewport. На дашборде есть дополнительная проверка при 360 px и проверка открытия мобильного меню, Escape и возврата фокуса. Изменение темы проверяется после перезагрузки. Доступность офлайн-экрана проверяется при отключении сети, содержимое Cache Storage проверяется на отсутствие путей API. Снимки используют синтетические учётные записи. Поля ввода, одноразовые ссылки и пароли на снимках не заполнены, область секрета и QR закрыта маской.

Проверка дизайна визуальная, без автоматического пиксельного порога. Нет независимого подтверждения WCAG AA, полной клавиатурной проверки каждого диалога, ручного прогона всех сочетаний состояний, проверки Safari, Firefox, Edge и физических мобильных устройств. В APK или нативное приложение интерфейс не упаковывался.
