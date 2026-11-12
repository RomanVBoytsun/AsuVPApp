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
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Xunit;

namespace AsuVPApp.Tests;

public class AuthenticationTests
{
    [Theory]
    [InlineData("GET", "/bff/telemetry")]
    [InlineData("POST", "/bff/telemetry")]
    [InlineData("GET", "/bff/health")]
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
            { Content = new StringContent("{}", System.Text.Encoding.UTF8, "application/json") });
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
