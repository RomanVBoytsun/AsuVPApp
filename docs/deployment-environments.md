# Окружения ASUVP

| Окружение | Платформа | Адрес портала |
|---|---|---|
| DEV-Home | Windows IIS | https://localhost:8444/ на сервере IIS |
| DEV-Work | Ubuntu Docker, сервер dhsasuvpklkt001 | https://localhost:18444/ через SSH-туннель |

## DEV-Home

Keycloak доступен на `https://localhost:8445/realms/asuvp`. Контейнеры Keycloak и его PostgreSQL используют `restart: unless-stopped`. Скрипты браузерных тестов по умолчанию обращаются к этому HTTPS-адресу и принимают параметр `-KeycloakUrl`.

| Приложение | Ключ конфигурации | Сервер | База | Аутентификация |
|---|---|---|---|---|
| Портал | `ConnectionStrings__Chat` | `localhost:5601` | `asuvpchat` | Роль `asuvpchat_app`, схема `chat` |
| API | `ConnectionStrings__Postgres` | `localhost:5601` | `asuvpapi` | Роль `postgres` |
| API | `ConnectionStrings__SLP` | `(local)` | `SLP` | Windows-аутентификация пула IIS |
| API | `ConnectionStrings__ASUVP_RAT` | `(local)` | `ASUVP_RAT` | Windows-аутентификация пула IIS |

Локальная конфигурация каждого приложения хранится в `appsettings.Local.json` в каталоге соответствующего сайта IIS. В действующих строках SQL Server заданы `Encrypt=True` и `TrustServerCertificate=True`. Перед изменением параметров TLS проверьте сертификат SQL Server и доверие к его центру сертификации.

## DEV-Work

| Приложение | Ключ конфигурации | Сервер | База | Учётная запись или статус |
|---|---|---|---|---|
| Портал | `ConnectionStrings__Chat` | `asuvp-postgres-pilot:5432` | `asuvpchat` | `asuvpchat_app`, для роли задан `search_path=chat` |
| API | `ConnectionStrings__Postgres` | `asuvp-postgres-pilot:5432` | `asuvpapi` | `asuvpapi_app` |
| Keycloak | `KC_DB_URL` | `db:5432` | `keycloak` | `keycloak` |
| API | `ConnectionStrings__SLP` | `MSKASUVPL.rusagrotrans.ru:1433` | `SLP` | Целевое подключение. Ожидается сетевой доступ и настройка аутентификации. |
| API | `ConnectionStrings__ASUVP_RAT` | `MSKASUVPL.rusagrotrans.ru:1433` | `ASUVP_RAT` | Целевое подключение. Ожидается сетевой доступ и настройка аутентификации. |

Портал и API используют сеть `asuvp-app` для доступа к PostgreSQL 18.7. Keycloak использует отдельный PostgreSQL 15 в проекте `asuvp-keycloak-pilot`. PostgreSQL остаётся внутри Docker-сети. Портал и Keycloak доступны через локальные привязки Ubuntu и SSH-туннель.

Примеры строк для DEV-Work

```dotenv
# Портал
ConnectionStrings__Chat=Host=asuvp-postgres-pilot;Port=5432;Database=asuvpchat;Username=asuvpchat_app;Password=<secret>;Search Path=chat
# API
ConnectionStrings__Postgres=Host=asuvp-postgres-pilot;Port=5432;Database=asuvpapi;Username=asuvpapi_app;Password=<secret>
# Keycloak
KC_DB_URL=jdbc:postgresql://db:5432/keycloak
KC_DB_USERNAME=keycloak
KC_DB_PASSWORD=<secret>
```

Фактические пароли, секрет клиента OIDC, закрытые ключи и дампы баз хранятся вне Git. Проверки готовности портала и API доступны на `/health/ready`.
