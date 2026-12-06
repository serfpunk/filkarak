# CreatorHub: Telegram Mini App + PostgreSQL

Бот с каталогом услуг, заказами, идеями и админкой. **Оплата выключена**: заказы создаются без списания денег и без пометки «оплачено». Подключение Lava.ru здесь ещё не реализовано. Пока вы разрабатываете бота, не рекламируйте его как готовый к продажам.

Данные приложения хранятся в PostgreSQL — отдельные таблицы `ch_services`, `ch_orders`, `ch_ideas`, `ch_messages`, `ch_broadcasts`, `ch_telegram_users`, `ch_crm_logs` и `ch_settings`. Схема создаётся при первом запуске. Новая база начинается без демозаказов, демопользователей и услуг. Картинки проекта — примеры, замените их и заполните профиль креатора. Результаты заказов сейчас передаются ссылкой и комментарием, загрузки файлов в проекте нет.

## Что нужно

- Компьютер с терминалом или VPS под Ubuntu 24.04, SSH-доступ с правами sudo.
- Node.js 24 LTS, PostgreSQL, npm; на сервере также Nginx, домен и HTTPS.
- Токен бота от @BotFather. Если токен из прежнего архива увидели посторонние, перевыпустите его.
- На сервере откройте порты 22, 80 и 443. **Не открывайте в интернет порты 3000 и 5432**.

## 1. Установка PostgreSQL и Node.js на Ubuntu

На машине, где будет работать приложение, выполните:

```bash
sudo apt update
sudo apt install -y postgresql postgresql-client nginx certbot python3-certbot-nginx curl xz-utils unzip
sudo systemctl enable --now postgresql
```

Установите Node.js 24 LTS с официального сайта nodejs.org либо через менеджер пакетов, поддерживающий эту версию. Пример для Ubuntu Linux **x86-64** (проверка SHA256 по официальному списку перед установкой):

```bash
cd /tmp
curl -fsSLO https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt
NODE_TAR=$(awk '/  node-v.*-linux-x64.tar.xz$/ {print $2; exit}' SHASUMS256.txt)
test -n "$NODE_TAR"
curl -fsSLO "https://nodejs.org/dist/latest-v24.x/$NODE_TAR"
grep "  $NODE_TAR\$" SHASUMS256.txt | sha256sum -c - || { echo "Ошибка проверки архива Node.js"; exit 1; }
sudo mkdir -p /opt/node24
sudo tar -xJf "$NODE_TAR" -C /opt/node24 --strip-components=1
sudo ln -sfn /opt/node24/bin/node /usr/local/bin/node
sudo ln -sfn /opt/node24/bin/npm /usr/local/bin/npm
node -v
npm -v
```

Для ARM-сервера вместо `linux-x64` нужен дистрибутив `linux-arm64`. Если Node.js 24 уже установлен другим способом, пропустите этот блок, а в systemd ниже укажите его фактический путь.

## 2. Создайте отдельную базу и пользователя

```bash
sudo -u postgres psql
```

В открывшейся консоли PostgreSQL выполните:

```sql
CREATE ROLE creatorhub LOGIN;
\password creatorhub
CREATE DATABASE creatorhub OWNER creatorhub;
\q
```

Команда `\password` попросит ввести новый пароль дважды. Придумайте длинный пароль; для простоты подключения можно использовать случайную строку из шестнадцатеричных символов. Сохраните его в менеджере паролей. Это отдельный пароль базы, **не** пароль админки. Оставьте PostgreSQL доступной только локально. Приложение создаст таблицы само, когда впервые подключится.

## 3. Подготовьте файлы

Распакуйте архив. Для серверного запуска перенесите его на VPS, например с собственного компьютера:

```bash
scp creatorhub-postgresql.zip YOUR_USER@YOUR_SERVER_IP:~/
```

Затем подключитесь `ssh YOUR_USER@YOUR_SERVER_IP` и выполните:

```bash
sudo useradd --system --create-home --home-dir /var/lib/creatorhub --shell /usr/sbin/nologin creatorhub
sudo unzip ~/creatorhub-postgresql.zip -d /opt/
sudo chown -R creatorhub:creatorhub /opt/creatorhub
cd /opt/creatorhub
sudo -u creatorhub -H /usr/local/bin/npm ci
sudo -u creatorhub -H /usr/local/bin/npm run build
sudo cp .env.example .env
sudo chown creatorhub:creatorhub .env
sudo chmod 600 .env
sudo nano .env
```

Если пользователь или каталог уже существуют, не создавайте их повторно и не перезаписывайте работающий проект без резервной копии. Измените путь к `npm`, если Node установлен не как в примере.

## 4. Настройте `.env`

Пример значений — замените все заглушки своими:

```dotenv
DATABASE_URL=postgresql://creatorhub:DB_PASSWORD@127.0.0.1:5432/creatorhub
DATABASE_SSL=false
TELEGRAM_BOT_TOKEN=BOT_TOKEN_FROM_BOTFATHER
APP_URL=https://bot.example.com
ADMIN_PASSWORD=LONG_UNIQUE_ADMIN_PASSWORD
SESSION_SECRET=SEPARATE_RANDOM_SECRET
TELEGRAM_WEBHOOK_SECRET=ANOTHER_RANDOM_SECRET
TELEGRAM_SETUP=true
DEV_PREVIEW=false
HOST=127.0.0.1
PORT=3000
```

- `DB_PASSWORD` — пароль, заданный через `\password`. Если в нём есть `@`, `:`, `/`, `#`, `%` и т. п., его нужно URL-кодировать внутри `DATABASE_URL`; проще использовать случайные hex-символы.
- `APP_URL` — публичный HTTPS-адрес **без завершающего `/`**. Он должен указывать на этот сервер через DNS. Локальный HTTP-адрес в Telegram не подойдёт.
- `ADMIN_PASSWORD` — не менее 16 символов, отдельный от пароля базы. `SESSION_SECRET` — отдельная случайная строка не менее 16 символов. `TELEGRAM_WEBHOOK_SECRET` — отдельная случайная строка 16–256 символов из латинских букв, цифр, `_`, `-`.
- Сгенерировать каждое случайное значение можно командой `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Не отправляйте получившиеся значения никому и не публикуйте `.env`.
- `DATABASE_SSL=false` подходит для локальной базы на том же сервере. Для удалённой базы используйте TLS и настройки провайдера с проверкой сертификата (`DATABASE_SSL=true`); не отключайте проверку сертификата ради подключения.
- `DEV_PREVIEW=false` обязателен для сервера. `HOST=127.0.0.1` не позволяет обращаться к Node напрямую из интернета.

## 5. Запустите приложение как сервис

Создайте `sudo nano /etc/systemd/system/creatorhub.service`:

```ini
[Unit]
Description=CreatorHub Telegram Mini App
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=creatorhub
WorkingDirectory=/opt/creatorhub
EnvironmentFile=/opt/creatorhub/.env
Environment=NODE_ENV=production
Environment=PATH=/opt/node24/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/opt/node24/bin/npm start
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Если Node установлен иначе, исправьте `PATH` и `ExecStart`. Затем:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now creatorhub
sudo systemctl status creatorhub --no-pager
sudo journalctl -u creatorhub -n 100 --no-pager
```

Если сервис не стартует, сначала проверьте, запущена ли PostgreSQL, правильны ли данные в `DATABASE_URL`, существует ли база и прошла ли сборка. Логи и `.env` могут содержать конфиденциальные сведения — не отправляйте их в общий чат целиком.

## 6. Подключите домен и HTTPS

Создайте DNS A-запись вашего домена на IP сервера. Убедитесь, что входящие порты 80 и 443 открыты. Создайте `sudo nano /etc/nginx/sites-available/creatorhub`; замените `bot.example.com` на ваш домен:

```nginx
server {
    listen 80;
    server_name bot.example.com;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/creatorhub /etc/nginx/sites-enabled/creatorhub
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d bot.example.com
sudo systemctl restart creatorhub
sudo journalctl -u creatorhub -n 50 --no-pager
```

Если такой сайт уже включён, повторно ссылку не создавайте; проверьте конфликтующие конфигурации Nginx. Certbot попросит контактный email и согласие с условиями. Проверьте автообновление сертификата `sudo certbot renew --dry-run`. После появления HTTPS перезапустите приложение: оно установит webhook и кнопку Mini App в Telegram. В журнале должна появиться информация об установке webhook.

## 7. Проверьте бота

1. В Telegram откройте своего бота, нажмите `/start`, затем «Открыть Mini App».
2. Перейдите в «Админ CRM» и войдите по `ADMIN_PASSWORD`. Через интерфейс заполните профиль, добавьте услуги и цены. Пароль админки нельзя создать через публичный сайт.
3. С тестового Telegram-аккаунта оформите заказ, проверьте срок и отображение в админке. Оплаты не будет. Проверьте идею, чат и выдачу результата.
4. Убедитесь, что `/start`, уведомления, HTTPS, перезапуск сервиса и резервное восстановление работают. Для уведомлений пользователь должен сначала начать диалог с ботом.

## Локальный просмотр без Telegram

На своём компьютере запустите PostgreSQL, создайте отдельную базу и пользователя по аналогии с разделом 2. Затем в распакованной папке:

```bash
npm ci
cp .env.example .env
```

В `.env` укажите корректный `DATABASE_URL` и длинный `ADMIN_PASSWORD`; установите `DEV_PREVIEW=true`, `TELEGRAM_SETUP=false`, `HOST=127.0.0.1`, `PORT=3000`. Запустите `npm run dev` и откройте `http://127.0.0.1:3000`. Для такого просмотра токен и публичный адрес не нужны. Все посетители в этом режиме считаются одним тестовым пользователем: **никогда не открывайте его через туннель, прокси или в интернет**. Выключение — Ctrl+C. На сервере верните `DEV_PREVIEW=false` и `TELEGRAM_SETUP=true`.

## Резервные копии PostgreSQL

Резервные копии **не создаются автоматически до настройки расписания**. `scripts/backup.sh` использует `pg_dump` в формате PostgreSQL custom и удаляет только копии CreatorHub старше семи дней после успешного создания новой. Держите ещё одну зашифрованную копию вне сервера: потеря сервера уничтожит и основную базу, и локальные копии.

1. На сервере установите `postgresql-client` версии не старее сервера PostgreSQL. Создайте защищённую папку:

```bash
sudo install -d -o creatorhub -g creatorhub -m 700 /var/backups/creatorhub
sudo -u creatorhub -H nano /var/lib/creatorhub/.pgpass
```

В `.pgpass` добавьте строку (пароль тот же, что у PostgreSQL; без URL-кодирования):

```text
127.0.0.1:5432:creatorhub:creatorhub:DB_PASSWORD
```

Замените `DB_PASSWORD` реальным значением. Для `:` или `\` в пароле используйте экранирование формата `.pgpass`; hex-пароль этого не требует. Затем:

```bash
sudo chmod 600 /var/lib/creatorhub/.pgpass
sudo -u creatorhub -H env PGPASSFILE=/var/lib/creatorhub/.pgpass BACKUP_DIR=/var/backups/creatorhub bash /opt/creatorhub/scripts/backup.sh
sudo -u creatorhub ls -lh /var/backups/creatorhub
```

2. Настройте ежедневный запуск от имени пользователя приложения: `sudo crontab -u creatorhub -e`. Добавьте строку:

```cron
0 3 * * * PGPASSFILE=/var/lib/creatorhub/.pgpass BACKUP_DIR=/var/backups/creatorhub /bin/bash /opt/creatorhub/scripts/backup.sh >> /var/lib/creatorhub/backup.log 2>&1
```

Убедитесь, что служба cron включена, и проверяйте `backup.log` и свежесть копий. Скрипт рассчитан на локальную базу `creatorhub`, пользователя `creatorhub`, `127.0.0.1:5432`. Для других параметров задайте дополнительно `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` и соответствующую строку `.pgpass`.

3. Проверка содержимого: `pg_restore --list /var/backups/creatorhub/ИМЯ_КОПИИ.dump`. Регулярно **пробуйте восстановление в отдельную пустую тестовую базу**, не поверх рабочей:

```bash
sudo -u postgres createdb -O creatorhub creatorhub_restore_test
sudo -u creatorhub -H env PGPASSFILE=/var/lib/creatorhub/.pgpass pg_restore --no-owner --no-privileges -h 127.0.0.1 -U creatorhub -d creatorhub_restore_test /var/backups/creatorhub/ИМЯ_КОПИИ.dump
```

Для `.pgpass` добавьте отдельную строку для `creatorhub_restore_test` или используйте `*` в поле базы, если это соответствует вашей политике доступа. Проверьте таблицы и записи, затем удалите только тестовую базу: `sudo -u postgres dropdb creatorhub_restore_test`. Для реального восстановления сначала остановите приложение и работайте с отдельной чистой базой, затем после проверки измените `DATABASE_URL` и перезапустите сервис. Не удаляйте исходную базу до проверки.

## Перенос данных из предыдущей версии SQLite

Новый архив не содержит прежнюю базу и не переносит данные автоматически. Если вы уже использовали предыдущую версию и в ней появились нужные данные, остановите её и сохраните копию `data/creatorhub.sqlite` отдельно. Подготовьте новую пустую PostgreSQL и правильный `DATABASE_URL` в `.env`, не открывайте приложение и не создавайте в базе никакие записи до импорта, затем из папки проекта:

```bash
npm run import:sqlite -- /полный/путь/к/creatorhub.sqlite --confirm
```

На сервере запустите команду от пользователя `creatorhub` (через `sudo -u creatorhub -H`); файл старой базы должен быть доступен ему на чтение. Импорт читает старый файл однократно и не изменяет его. Он откажется записывать в уже заполненную или настроенную базу; сохраняет записи и профиль, но не подключает платежи. После переноса проверьте заказы, статусы и суммы: в более старых демоверсиях могли быть тестовые записи или тестовые отметки об оплате. Обычная работа и новые резервные копии SQLite не используют.

## Технические ограничения и проверки

Запускайте одну копию приложения. Текущий сервер загружает данные для обработки запросов и последовательно выполняет транзакции PostgreSQL; для больших нагрузок и нескольких экземпляров нужна дальнейшая переработка. Меняйте рабочие данные через админку; для прямого SQL-редактирования предварительно остановите сервис и сделайте резервную копию. Автоматического механизма будущих изменений схемы пока нет: при обновлении приложения следуйте инструкции конкретной версии и создавайте резервную копию.

```bash
npm run lint
npm run build
npm test
# ВНИМАНИЕ: используйте отдельную тестовую базу с правом CREATE SCHEMA.
TEST_DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/TEST_DB' python3 tests/integration.py
TEST_DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/TEST_DB' node tests/import-integration.cjs
```

Тесты создают и удаляют временную схему, не обращаются к реальному Telegram и не создают платежи. Проверка автоматически настроенного cron, реального бота и восстановления копий выполняется отдельно в вашей среде. Перед публичным запуском проведите дополнительную проверку безопасности и обработки персональных данных.
