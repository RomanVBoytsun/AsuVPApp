using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Options;

namespace AsuVPApp.Server;

public sealed class KeycloakTokenRefresh(IOptionsMonitor<OpenIdConnectOptions> options, IHttpClientFactory clients)
{
    internal sealed record RenewedTokens(string AccessToken, string? RefreshToken, string? IdToken, DateTimeOffset ExpiresAt);

    internal async Task<RenewedTokens?> ExchangeAsync(string refreshToken)
    {
        // Complete a started exchange even if the browser disconnects, since Keycloak can rotate the refresh token.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var ct = timeout.Token;
        var settings = options.Get(OpenIdConnectDefaults.AuthenticationScheme);
        var configuration = settings.ConfigurationManager is { } manager
            ? await manager.GetConfigurationAsync(ct).WaitAsync(ct) : settings.Configuration;
        if (!Uri.TryCreate(configuration?.TokenEndpoint, UriKind.Absolute, out var endpoint)
            || (endpoint.Scheme != "https" && (settings.RequireHttpsMetadata || endpoint.Scheme != "http")))
            throw new InvalidOperationException("Keycloak token endpoint is unavailable.");
        if (settings.ClientId is not { Length: > 0 } clientId)
            throw new InvalidOperationException("Keycloak client is not configured.");

        using var client = clients.CreateClient("keycloak-refresh");
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = clientId,
            ["client_secret"] = settings.ClientSecret ?? "",
            ["refresh_token"] = refreshToken,
        });
        var requestedAt = DateTimeOffset.UtcNow;
        using var response = await client.PostAsync(endpoint, content, ct);
        if (response.StatusCode == HttpStatusCode.BadRequest)
        {
            using var error = JsonDocument.Parse(await response.Content.ReadAsStreamAsync(ct));
            if (error.RootElement.TryGetProperty("error", out var code) && code.GetString() == "invalid_grant")
                return null;
        }
        response.EnsureSuccessStatusCode();
        using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        var body = json.RootElement;
        string? ReadToken(string name) => body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString() : null;
        if (ReadToken("access_token") is not { Length: > 0 } accessToken
            || !body.TryGetProperty("expires_in", out var lifetime) || !lifetime.TryGetInt32(out var seconds)
            || seconds <= 0)
            throw new InvalidOperationException("Keycloak did not return a usable access token.");
        return new(accessToken, ReadToken("refresh_token"), ReadToken("id_token"), requestedAt.AddSeconds(seconds));
    }
}
