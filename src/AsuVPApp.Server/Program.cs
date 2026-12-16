using System.Globalization;
using Npgsql;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using AsuVPApp.Server;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false)
    .AddEnvironmentVariables();
builder.Services.AddMemoryCache();

builder.Services.AddSingleton<SessionStore>();
builder.Services.AddSingleton<KeycloakTokenRefresh>();
builder.Services.AddHttpClient("keycloak-refresh").ConfigurePrimaryHttpMessageHandler(() =>
    new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });

builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(
    builder.Configuration.GetConnectionString("Chat") ?? throw new InvalidOperationException("ConnectionStrings:Chat is required.")));
builder.Services.AddSingleton<PortalStore>();
builder.Services.AddSingleton<ApiJournal>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddPolicy("portal-write", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? "anonymous", _ => new FixedWindowRateLimiterOptions
        { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
builder.Services.AddAntiforgery(o =>
{
    o.HeaderName = "X-CSRF-TOKEN";
    o.Cookie.Name = "__Host-AsuVPApp.Antiforgery";
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
});
builder.Services.AddProblemDetails();
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = CookieAuthenticationDefaults.AuthenticationScheme;
})
.AddCookie(o =>
{
    o.Cookie.Name = "__Host-AsuVPApp.Session";
    o.Cookie.HttpOnly = true;
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.ExpireTimeSpan = TimeSpan.FromHours(8);
    o.Events.OnRedirectToLogin = context => { context.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = context => { context.Response.StatusCode = 403; return Task.CompletedTask; };
})
.AddOpenIdConnect(o =>
{
    o.Authority = builder.Configuration["Keycloak:Authority"];
    o.ClientId = builder.Configuration["Keycloak:ClientId"];
    o.ClientSecret = builder.Configuration["Keycloak:ClientSecret"];
    o.RequireHttpsMetadata = builder.Configuration.GetValue("Keycloak:RequireHttpsMetadata", true);
    o.ResponseType = OpenIdConnectResponseType.Code;
    o.UsePkce = true;
    o.SaveTokens = true;
    o.MapInboundClaims = false;
    o.Scope.Clear();
    o.Scope.Add("openid");
    o.Scope.Add("profile");
    o.Scope.Add("email");
    o.TokenValidationParameters.NameClaimType = "preferred_username";
    o.TokenValidationParameters.RoleClaimType = "role";
    o.Events.OnTokenValidated = context =>
    {
        if (context.Principal?.Identity is ClaimsIdentity identity)
        {
            var realm = identity.FindFirst("realm_access")?.Value;
            if (realm is not null)
            {
                using var json = JsonDocument.Parse(realm);
                if (json.RootElement.TryGetProperty("roles", out var roles))
                    foreach (var role in roles.EnumerateArray())
                        if (role.GetString() is { } name) identity.AddClaim(new Claim("role", name));
            }
        }
        return Task.CompletedTask;
    };
    o.Events.OnRedirectToIdentityProvider = context =>
    {
        if (context.Properties.Items.TryGetValue("kc_action", out var action) && action == "UPDATE_PASSWORD")
            context.ProtocolMessage.SetParameter("kc_action", "UPDATE_PASSWORD");
        return Task.CompletedTask;
    };
    o.Events.OnRemoteFailure = context =>
    {
        context.HandleResponse();
        context.Response.Redirect(context.Properties?.Items.ContainsKey("kc_action") == true ? "/access" : "/auth-error");
        return Task.CompletedTask;
    };
    o.Events.OnTicketReceived = context =>
    {
        // Keycloak normally puts realm roles in the access token, not in the ID token.
        // This token comes directly from the authenticated code exchange; the API validates it again.
        var token = context.Properties?.GetTokenValue("access_token");
        if (token is not null && context.Principal?.Identity is ClaimsIdentity identity)
        {
            var jwt = new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler().ReadJwtToken(token);
            var realm = jwt.Claims.FirstOrDefault(c => c.Type == "realm_access")?.Value;
            if (realm is not null)
            {
                using var json = JsonDocument.Parse(realm);
                if (json.RootElement.TryGetProperty("roles", out var roles))
                    foreach (var role in roles.EnumerateArray())
                        if (role.GetString() is { } name && !identity.HasClaim("role", name))
                            identity.AddClaim(new Claim("role", name));
            }
        }
        return Task.CompletedTask;
    };
});
builder.Services.AddOptions<CookieAuthenticationOptions>(CookieAuthenticationDefaults.AuthenticationScheme)
    .Configure<SessionStore>((options, store) => options.SessionStore = store);
builder.Services.AddAuthorization();
builder.Services.AddHttpClient("api", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["Api:BaseAddress"]!);
    client.Timeout = TimeSpan.FromSeconds(20);
});
var app = builder.Build();
var startupJournalAdmins = app.Configuration.GetSection("StartupJournal:AdministratorUserIds")
    .Get<string[]>()?.ToHashSet(StringComparer.Ordinal) ?? [];
bool CanReadStartupJournal(ClaimsPrincipal user) =>
    user.FindFirstValue("sub") is { } id && startupJournalAdmins.Contains(id);
app.UseExceptionHandler();
var keycloakFormOrigin = Uri.TryCreate(builder.Configuration["Keycloak:Authority"], UriKind.Absolute, out var keycloakAuthority)
    && keycloakAuthority.Scheme is "http" or "https"
    ? " " + keycloakAuthority.GetLeftPart(UriPartial.Authority)
    : "";
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" + keycloakFormOrigin;
    if (context.Request.Path.StartsWithSegments("/auth") || context.Request.Path.StartsWithSegments("/bff"))
        context.Response.Headers.CacheControl = "no-store";
    if ((context.Request.Path.StartsWithSegments("/bff/portal") || context.Request.Path.StartsWithSegments("/bff/admin")) &&
        context.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit)
        limit.MaxRequestBodySize = 16 * 1024;
    await next();
});
app.UseHttpsRedirection();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapGet("/auth/login", (string? returnUrl) =>
{
    var target = returnUrl is not null && returnUrl.StartsWith('/') && !returnUrl.StartsWith("//")
        && !returnUrl.Contains('\\') && !returnUrl.StartsWith("/auth", StringComparison.OrdinalIgnoreCase)
        ? returnUrl : "/";
    return Results.Challenge(new AuthenticationProperties { RedirectUri = target },
        [OpenIdConnectDefaults.AuthenticationScheme]);
});
var applicationVersion = typeof(Program).Assembly
    .GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
    .OfType<System.Reflection.AssemblyInformationalVersionAttribute>().Single().InformationalVersion;
app.MapGet("/auth/session", async (HttpContext context, IAntiforgery antiforgery) =>
{
    if (context.User.Identity?.IsAuthenticated != true)
        return Results.Json(new { authenticated = false });
    var tokens = antiforgery.GetAndStoreTokens(context);
    return Results.Json(new
    {
        authenticated = true,
        userId = context.User.FindFirstValue("sub"),
        name = context.User.FindFirst("name")?.Value ?? context.User.Identity.Name ?? "Пользователь",
        username = context.User.FindFirst("preferred_username")?.Value,
        roles = context.User.FindAll("role").Select(x => x.Value).Distinct(),
        canReadStartupJournal = CanReadStartupJournal(context.User),
        csrfToken = tokens.RequestToken,
        accessTokenExpiresAt = SessionStore.AccessTokenExpiry((await context.AuthenticateAsync()).Properties),
        applicationVersion
    });
});
app.MapPost("/auth/activity", async (HttpContext context, IAntiforgery antiforgery, SessionStore sessions, KeycloakTokenRefresh refresh) =>
{
    try { await antiforgery.ValidateRequestAsync(context); }
    catch (AntiforgeryValidationException) { return Results.BadRequest(); }
    try
    {
        var expires = await sessions.RefreshAsync(context, refresh);
        return expires is null ? Results.Unauthorized() : Results.Json(new { accessTokenExpiresAt = expires });
    }
    catch (Exception ex) when (ex is HttpRequestException or JsonException or InvalidOperationException
        || (ex is OperationCanceledException && !context.RequestAborted.IsCancellationRequested))
    {
        return Results.Problem("Не удалось обновить сессию Keycloak.", statusCode: 503);
    }
}).RequireAuthorization();
app.MapGet("/auth/change-password", () =>
{
    var properties = new AuthenticationProperties { RedirectUri = "/access" };
    properties.Items["kc_action"] = "UPDATE_PASSWORD";
    return Results.Challenge(properties, [OpenIdConnectDefaults.AuthenticationScheme]);
}).RequireAuthorization();
app.MapPortalEndpoints();
app.MapAccessEndpoints();
app.MapContractEndpoints();

app.MapPost("/auth/logout", async (HttpContext context, IAntiforgery antiforgery) =>
{
    try { await antiforgery.ValidateRequestAsync(context); }
    catch (AntiforgeryValidationException) { return Results.BadRequest(); }
    return Results.SignOut(new AuthenticationProperties { RedirectUri = "/" },
        [CookieAuthenticationDefaults.AuthenticationScheme, OpenIdConnectDefaults.AuthenticationScheme]);
}).RequireAuthorization();

app.MapGet("/bff/admin/api-startup", (HttpContext context, ApiJournal journal) =>
    ReadApiJournal(context, journal, startup: true)).RequireAuthorization();
app.MapGet("/bff/admin/api-failures", (HttpContext context, ApiJournal journal) =>
    ReadApiJournal(context, journal, startup: false)).RequireAuthorization();

async Task<IResult> ReadApiJournal(HttpContext context, ApiJournal journal, bool startup)
{
    if (!CanReadStartupJournal(context.User)) return Results.Forbid();
    if (!journal.IsConfigured) return Results.StatusCode(503);
    try { return Results.Ok(await journal.ReadAsync(startup, context.RequestAborted)); }
    catch (NpgsqlException ex)
    {
        app.Logger.LogWarning(ex, "Unable to read the API journal.");
        return Results.Problem("Журнал API недоступен.", statusCode: 503);
    }
}

app.MapGet("/bff/telemetry", (HttpContext context, IHttpClientFactory clients) =>
    Proxy(context, clients, HttpMethod.Get, "/api/v1/telemetry")).RequireAuthorization();
app.MapPost("/bff/telemetry", async (HttpContext context, IHttpClientFactory clients, IAntiforgery antiforgery) =>
{
    try { await antiforgery.ValidateRequestAsync(context); }
    catch (AntiforgeryValidationException) { return Results.BadRequest(); }
    if (context.Request.ContentLength > 16 * 1024) return Results.StatusCode(413);
    return await Proxy(context, clients, HttpMethod.Post, "/api/v1/telemetry");
}).RequireAuthorization();
app.MapGet("/bff/health", (HttpContext context, IHttpClientFactory clients) =>
    Proxy(context, clients, HttpMethod.Get, "/health/ready")).RequireAuthorization();
app.MapGet("/health/live", () => Results.Ok(new { status = "alive" }));
app.MapGet("/bff/api-version", (HttpContext context, IHttpClientFactory clients) =>
    ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/health/live", TimeSpan.FromSeconds(5)))
    .RequireAuthorization();
app.MapGet("/health/ready", async (IServiceProvider services, CancellationToken ct) =>
{
    try
    {
        await services.GetRequiredService<PortalStore>().CheckAsync(ct);
        return Results.Json(new { status = "Healthy", checks = new Dictionary<string, string> { ["Chat_DB"] = "Healthy" } });
    }
    catch (Exception ex) when (ex is NpgsqlException or InvalidOperationException or ArgumentException)
    {
        return Results.Json(new { status = "Unhealthy", checks = new Dictionary<string, string> { ["Chat_DB"] = "Unhealthy" } }, statusCode: 503);
    }
});
app.MapFallbackToFile("index.html");
app.Run();

static async Task<IResult> Proxy(HttpContext context, IHttpClientFactory clients, HttpMethod method, string path)
{
    var accessToken = await SessionStore.ReadAccessTokenAsync(context);
    if (string.IsNullOrEmpty(accessToken)) return Results.Unauthorized();
    using var request = new HttpRequestMessage(method, path);
    request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
    if (method == HttpMethod.Post)
    {
        request.Content = new StreamContent(context.Request.Body);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
    }
    try
    {
        using var response = await clients.CreateClient("api").SendAsync(request, context.RequestAborted);
        var content = await response.Content.ReadAsByteArrayAsync(context.RequestAborted);
        if (method == HttpMethod.Post && response.IsSuccessStatusCode && context.User.FindFirstValue("sub") is { } userId)
            await context.RequestServices.GetRequiredService<PortalStore>().NotifyAsync(userId, "Показание принято", "Сервер подтвердил сохранение показания телеметрии.", "/telemetry", context.RequestAborted);
        return Results.Content(System.Text.Encoding.UTF8.GetString(content), response.Content.Headers.ContentType?.ToString() ?? "application/json",
            statusCode: (int)response.StatusCode);
    }
    catch (HttpRequestException) { return Results.Problem("Не удалось подключиться к API.", statusCode: 502); }
    catch (OperationCanceledException) when (!context.RequestAborted.IsCancellationRequested)
    { return Results.Problem("API не ответил вовремя.", statusCode: 504); }
}

public partial class Program;
