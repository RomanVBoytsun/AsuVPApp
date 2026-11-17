using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using AsuVPApp.Server;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Xunit;

namespace AsuVPApp.Tests;

public class PortalTests
{
    [Fact]
    public async Task ReadinessReportsThePostgresChatCheck()
    {
        using var factory = new PortalFactory(); using var client = factory.Client();
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Healthy", body.GetProperty("checks").GetProperty("Chat_DB").GetString());
    }
    [Fact]
    public async Task ConcurrentRetriesCreateOnlyOneMessageAndOneNotice()
    {
        using var database = new PostgresTestDatabase();
        var store = new PortalStore(database.DataSource);
        await store.EnrollAsync("alice"); await store.EnrollAsync("bob");
        var id = Guid.NewGuid().ToString();
        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => store.SendAsync(id, "alice", "Алиса", "Одно сообщение")));
        Assert.Single(results, result => result.Created);
        Assert.Single(results.Select(result => result.Message.Sequence).Distinct());
        Assert.Single(await store.MessagesAsync());
        var snapshot = await store.SnapshotAsync("bob");
        Assert.Equal(1, snapshot.UnreadChat); Assert.Equal(1, snapshot.UnreadNotifications);
        Assert.Single(snapshot.Notices);
    }

    [Fact]
    public async Task ReadMarkerCannotSkipFutureMessagesOrMoveBackwards()
    {
        using var database = new PostgresTestDatabase();
        var store = new PortalStore(database.DataSource);
        await store.EnrollAsync("bob");
        await store.SendAsync(Guid.NewGuid().ToString(), "alice", "Alice", "First");
        await store.ReadChatAsync("bob", long.MaxValue);
        await store.ReadChatAsync("bob", 0);
        await store.SendAsync(Guid.NewGuid().ToString(), "alice", "Alice", "Second");
        Assert.Equal(1, (await store.SnapshotAsync("bob")).UnreadChat);
    }
    [Theory]
    [InlineData("/bff/portal/chat")]
    [InlineData("/bff/portal/snapshot")]
    [InlineData("/auth/change-password")]
    public async Task PortalRequiresAuthentication(string path)
    {
        using var factory = new PortalFactory(); using var client = factory.Client();
        using var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
    [Fact]
    public async Task ChatWritesRequireCsrf()
    {
        using var factory = new PortalFactory(); using var client = factory.Client("alice");
        using var response = await client.PostAsJsonAsync("/bff/portal/chat", new { id = Guid.NewGuid(), text = "test" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await factory.Store.MessagesAsync());
    }
    [Fact]
    public async Task ChatIsSharedAndRetriesDoNotDuplicateMessagesOrNotices()
    {
        using var factory = new PortalFactory(); using var alice = factory.Client("alice"); using var bob = factory.Client("bob");
        await Csrf(alice); await Csrf(bob);
        await bob.GetAsync("/bff/portal/snapshot");
        var payload = new { id = Guid.NewGuid(), text = "Привет, общий чат!" };
        using var created = await alice.PostAsJsonAsync("/bff/portal/chat", payload);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var repeat = await alice.PostAsJsonAsync("/bff/portal/chat", payload);
        Assert.Equal(HttpStatusCode.OK, repeat.StatusCode);
        var messages = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/chat");
        Assert.Equal(1, messages.GetArrayLength());
        Assert.Equal("alice", messages[0].GetProperty("authorId").GetString());
        var state = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        Assert.Equal(1, state.GetProperty("unreadChat").GetInt64());
        Assert.Equal(1, state.GetProperty("unreadNotifications").GetInt64());
        Assert.Single(await new PortalStore(factory.Database.DataSource).MessagesAsync());
        await bob.PostAsJsonAsync("/bff/portal/chat/read", new { through = messages[0].GetProperty("sequence").GetInt64() });
        state = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        Assert.Equal(0, state.GetProperty("unreadChat").GetInt64());
        using var conflict = await alice.PostAsJsonAsync("/bff/portal/chat", new { payload.id, text = "другие данные" });
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
    }
    [Fact]
    public async Task UsersCannotReadOrMarkOtherUsersNotifications()
    {
        using var factory = new PortalFactory(); using var alice = factory.Client("alice"); using var bob = factory.Client("bob");
        await Csrf(alice); await Csrf(bob);
        await factory.Store.NotifyAsync("bob", "Личное уведомление", "Только для Bob", "/telemetry");
        var a = await alice.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        Assert.Empty(a.GetProperty("notices").EnumerateArray());
        var b = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        var id = b.GetProperty("notices")[0].GetProperty("id").GetInt64();
        await alice.PostAsJsonAsync($"/bff/portal/notifications/{id}/read", new { });
        b = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        Assert.Equal(1, b.GetProperty("unreadNotifications").GetInt64());
        await bob.PostAsJsonAsync($"/bff/portal/notifications/{id}/read", new { });
        b = await bob.GetFromJsonAsync<JsonElement>("/bff/portal/snapshot");
        Assert.Equal(0, b.GetProperty("unreadNotifications").GetInt64());
    }
    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    public async Task InvalidMessagesAreRejected(string text)
    {
        using var factory = new PortalFactory(); using var alice = factory.Client("alice"); await Csrf(alice);
        using var response = await alice.PostAsJsonAsync("/bff/portal/chat", new { id = Guid.NewGuid(), text });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
    [Fact]
    public async Task PasswordChangeUsesKeycloakActionAndPkce()
    {
        using var factory = new PortalFactory(); using var alice = factory.Client("alice");
        using var response = await alice.GetAsync("/auth/change-password");
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Contains("kc_action=UPDATE_PASSWORD", response.Headers.Location!.ToString());
        Assert.Contains("code_challenge_method=S256", response.Headers.Location.ToString());
    }
    private static async Task Csrf(HttpClient client)
    {
        var data = await client.GetFromJsonAsync<JsonElement>("/auth/session");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", data.GetProperty("csrfToken").GetString());
    }
    private sealed class PortalFactory : WebApplicationFactory<Program>
    {
        public PostgresTestDatabase Database { get; } = new();
        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) Database.Dispose();
        }
        public PortalStore Store => Services.GetRequiredService<PortalStore>();
        public HttpClient Client(string? user = null)
        {
            var client = CreateClient(new() { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
            if (user is not null) client.DefaultRequestHeaders.Add("X-Portal-User", user);
            return client;
        }
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing"); builder.ConfigureLogging(logging => logging.ClearProviders());
            builder.ConfigureServices(services =>
            {
                services.AddSingleton(new PortalStore(Database.DataSource));
                services.AddAuthentication(o => { o.DefaultAuthenticateScheme = "PortalTest"; o.DefaultChallengeScheme = "PortalTest"; })
                    .AddScheme<AuthenticationSchemeOptions, UserHandler>("PortalTest", _ => { });
                services.PostConfigure<OpenIdConnectOptions>(OpenIdConnectDefaults.AuthenticationScheme, o =>
                {
                    o.ClientId = "asuvp-app";
                    o.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(new()
                    { Issuer = "https://keycloak.test", AuthorizationEndpoint = "https://keycloak.test/authorize", TokenEndpoint = "https://keycloak.test/token" });
                });
            });
        }
    }
    private sealed class UserHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var user = Request.Headers["X-Portal-User"].ToString();
            if (string.IsNullOrEmpty(user)) return Task.FromResult(AuthenticateResult.NoResult());
            var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", user), new Claim("name", user), new Claim(ClaimTypes.NameIdentifier, user)], "PortalTest"));
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, "PortalTest")));
        }
    }
}
