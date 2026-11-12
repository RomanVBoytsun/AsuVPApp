# Тема входа AsuVPApp

`themes/asuvp-portal` — тема для установленного Keycloak 24.0.1. Наследует стандартную тему `keycloak`. Стандартные формы логина, OTP, восстановления пароля и проверка CSRF остаются штатными. `template.ftl` основан на шаблоне Keycloak 24.0.1 (Apache-2.0); изменения: оформление шапки, информационный блок и нижние карточки.

Тема установлена в контейнер `keycloak` в `/opt/keycloak/themes/asuvp-portal`. В полном представлении клиента `asuvp-app` установлено `attributes.login_theme=asuvp-portal`. Общая тема realm и остальные клиенты не изменены.

После пересоздания контейнера скопируйте тему повторно:

```powershell
docker cp .\keycloak\themes\asuvp-portal keycloak:/opt/keycloak/themes/asuvp-portal
```

Либо подключите папку тем как Docker volume при создании контейнера. Исходники темы хранятся в проекте, не в папке артефактов. При обновлении основной версии Keycloak сравните `template.ftl` с его новым базовым шаблоном.

Визуальный образец: https://online.rusagrotrans.ru/. Геометрическая графика и логотип АСУ ВП созданы для приложения; фирменные изображения и логотип Русагротранса не используются.

Upstream Keycloak: https://github.com/keycloak/keycloak/tree/24.0.1/themes/src/main/resources/theme/base/login
License: Apache License, Version 2.0 — https://www.apache.org/licenses/LICENSE-2.0