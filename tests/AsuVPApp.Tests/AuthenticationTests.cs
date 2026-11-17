using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Xunit;

namespace AsuVPApp.Tests;

public class AuthenticationTests
{
    [Fact]
    public async Task ReadinessFailsClosedWhenChatConnectionIsMissing()
    {
        using var factory = Factory();
        using var configured = factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:Chat"] = "" })));
        using var client = Client(configured);
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Unhealthy", body.GetProperty("checks").GetProperty("Chat_DB").GetString());
    }
    [Theory]
    [InlineData("GET", "/bff/telemetry")]
    [InlineData("POST", "/bff/telemetry")]
    [InlineData("GET", "/bff/health")]
    [InlineData("GET", "/bff/agreements?type=client")]
    [InlineData("GET", "/bff/counterparties")]
    [InlineData("GET", "/bff/precalculations")]
    [InlineData("GET", "/bff/settlements/monthly-balances?companyId=11111111-1111-1111-1111-111111111111")]
    [InlineData("GET", "/bff/agreements/operational-balances?type=client&ids=11111111-1111-1111-1111-111111111111")]
    [InlineData("GET", "/bff/access/me")]
    [InlineData("GET", "/bff/admin/access/")]
    [InlineData("POST", "/bff/admin/access/u1")]
    [InlineData("POST", "/auth/logout")]
    public async Task AnonymousBffCalls_Return401WithoutRedirect(string method, string path)
    {
        using var factory = Factory();
        using var client = Client(factory);
        using var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(response.Headers.Location);
    }

    [Fact]
    public async Task Session_DoesNotExposeTokens()
    {
        using var factory = Factory();
        using var client = Client(factory);
        var anonymous = await client.GetFromJsonAsync<JsonElement>("/auth/session");
        Assert.False(anonymous.GetProperty("authenticated").GetBoolean());
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        var session = await client.GetFromJsonAsync<JsonElement>("/auth/session");
        Assert.True(session.GetProperty("authenticated").GetBoolean());
        Assert.Equal("Тестовый пользователь", session.GetProperty("name").GetString());
        Assert.NotEmpty(session.GetProperty("csrfToken").GetString()!);
        Assert.DoesNotContain("server-only-token", session.ToString());
    }

    [Fact]
    public async Task Login_UsesKeycloakCodeFlowWithPkce()
    {
        using var factory = Factory();
        using var client = Client(factory);
        using var response = await client.GetAsync("/auth/login");
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var location = response.Headers.Location!.ToString();
        Assert.StartsWith("https://keycloak.test/authorize?", location);
        Assert.Contains("response_type=code", location);
        Assert.Contains("code_challenge_method=S256", location);
        Assert.Contains("code_challenge=", location);
        Assert.Contains("nonce=", location);
    }

    [Fact]
    public async Task Write_RequiresAntiforgeryAndForwardsServerToken()
    {
        using var factory = Factory();
        using var client = Client(factory);
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        using var rejected = await client.PostAsJsonAsync("/bff/telemetry", new { value = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        var session = await client.GetFromJsonAsync<JsonElement>("/auth/session");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", session.GetProperty("csrfToken").GetString());
        using var accepted = await client.PostAsJsonAsync("/bff/telemetry", new { value = 1 });
        Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
    }

    [Fact]
    public async Task ApiForbidden_IsPreserved()
    {
        using var factory = Factory(HttpStatusCode.Forbidden);
        using var client = Client(factory);
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        using var response = await client.GetAsync("/bff/telemetry");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData("/bff/agreements?type=client", "/api/v1/agreements?type=client")]
    [InlineData("/bff/counterparties", "/api/v1/counterparties")]
    [InlineData("/bff/precalculations?page=2&pageSize=20&search=A%26B&sort=amountAsc&from=2026-11-01&to=2026-11-16&stationFrom=A%26B&stationTo=C%2BD&agreement=D%26E&agreementStatus=with", "/api/v1/precalculations?page=2&pageSize=20&search=A%26B&sort=amountAsc&from=2026-11-01&to=2026-11-16&stationFrom=A%26B&stationTo=C%2BD&agreement=D%26E&agreementStatus=with")]
    [InlineData("/bff/agreements?type=partner", "/api/v1/agreements?type=partner")]
    [InlineData("/bff/settlements/monthly-balances?companyId=11111111-1111-1111-1111-111111111111&type=client", "/api/v1/settlements/monthly-balances?companyId=11111111-1111-1111-1111-111111111111&type=client")]
    [InlineData("/bff/agreements/operational-balances?type=client&ids=11111111-1111-1111-1111-111111111111", "/api/v1/agreements/operational-balances?type=client&ids=11111111-1111-1111-1111-111111111111")]
    [InlineData("/bff/precalculations?companyId=11111111-1111-1111-1111-111111111111", "/api/v1/precalculations?page=1&pageSize=20&search=&sort=newest&companyId=11111111-1111-1111-1111-111111111111")]
    [InlineData("/bff/access/me", "/api/v1/access/me")]
    [InlineData("/bff/admin/access/", "/api/v1/admin/access/")]
    public async Task BusinessEndpointsForwardServerToken(string path, string upstream)
    {
        using var factory = Factory(); using var client = Client(factory);
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        using var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(upstream, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("path").GetString());
        Assert.Equal("db;dur=12.50", response.Headers.GetValues("Server-Timing").Single());
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task ContractsPreserveApiStatus(HttpStatusCode status)
    {
        using var factory = Factory(status); using var client = Client(factory);
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        using var response = await client.GetAsync("/bff/agreements?type=client");
        Assert.Equal(status, response.StatusCode);
    }

    [Fact]
    public async Task AccessWritesStillRequireCsrfBeforeCallingApi()
    {
        using var factory = Factory(); using var client = Client(factory);
        client.DefaultRequestHeaders.Add("X-Test-User", "1");
        using var rejected = await client.PostAsJsonAsync("/bff/admin/access/u1", new { version = 0 });
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        var session = await client.GetFromJsonAsync<JsonElement>("/auth/session");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", session.GetProperty("csrfToken").GetString());
        using var response = await client.PostAsJsonAsync("/bff/admin/access/u1", new { version = 0 });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static HttpClient Client(WebApplicationFactory<Program> factory)
        => factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });

    private static WebApplicationFactory<Program> Factory(HttpStatusCode? apiStatus = null)
        => new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureLogging(l => l.ClearProviders());
            builder.ConfigureServices(services =>
            {
                services.AddAuthentication(o => { o.DefaultAuthenticateScheme = "Test"; o.DefaultChallengeScheme = "Test"; })
                    .AddScheme<AuthenticationSchemeOptions, TestAuth>("Test", _ => { });
                services.PostConfigure<OpenIdConnectOptions>(OpenIdConnectDefaults.AuthenticationScheme, o =>
                {
                    o.ClientId = "asuvp-app";
                    o.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(new()
                    {
                        Issuer = "https://keycloak.test", AuthorizationEndpoint = "https://keycloak.test/authorize",
                        TokenEndpoint = "https://keycloak.test/token"
                    });
                });
                services.AddHttpClient("api").ConfigurePrimaryHttpMessageHandler(() => new ApiTransport(apiStatus));
            });
        });

    private sealed class ApiTransport(HttpStatusCode? status) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
            Assert.Equal("server-only-token", request.Headers.Authorization?.Parameter);
            return Task.FromResult(new HttpResponseMessage(status ?? (request.Method == HttpMethod.Post ? HttpStatusCode.Created : HttpStatusCode.OK))
            { Content = new StringContent(JsonSerializer.Serialize(new { path = request.RequestUri!.PathAndQuery }), System.Text.Encoding.UTF8, "application/json"),
                Headers = { { "Server-Timing", "db;dur=12.50" } } });
        }
    }

    private sealed class TestAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.ContainsKey("X-Test-User")) return Task.FromResult(AuthenticateResult.NoResult());
            var principal = new ClaimsPrincipal(new ClaimsIdentity([
                new Claim("name", "Тестовый пользователь"), new Claim("role", "asu_telemetry_reader")
            ], "Test"));
            var properties = new AuthenticationProperties();
            properties.StoreTokens([new AuthenticationToken { Name = "access_token", Value = "server-only-token" }]);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, properties, "Test")));
        }
    }
}
