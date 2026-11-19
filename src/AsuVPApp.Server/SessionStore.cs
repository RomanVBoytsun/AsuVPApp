using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;
using System.Globalization;

namespace AsuVPApp.Server;

// The browser stores only an opaque session handle. Tokens stay on the server.
public sealed class SessionStore(IMemoryCache cache) : ITicketStore
{
    private const string TokenGeneration = ".asuvp-token-generation";
    private sealed class SessionEntry(AuthenticationTicket ticket)
    {
        public AuthenticationTicket Ticket = ticket;
        public SemaphoreSlim RefreshGate { get; } = new(1);
    }

    public Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = "session:" + Guid.NewGuid().ToString("N");
        var properties = ticket.Properties.Clone();
        properties.Items[TokenGeneration] = Guid.NewGuid().ToString("N");
        cache.Set(key, new SessionEntry(new(ticket.Principal, properties, ticket.AuthenticationScheme)),
            properties.ExpiresUtc ?? DateTimeOffset.UtcNow.AddHours(8));
        return Task.FromResult(key);
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket)
    {
        if (cache.Get<SessionEntry>(key) is { } entry)
        {
            lock (entry)
            {
                if (cache.Get<SessionEntry>(key) != entry) return Task.CompletedTask;
                var properties = ticket.Properties.Clone();
                if (!properties.Items.TryGetValue(TokenGeneration, out var generation))
                {
                    // An interactive sign-in can reuse an existing cookie's session key.
                    properties.Items[TokenGeneration] = Guid.NewGuid().ToString("N");
                }
                else if (generation != entry.Ticket.Properties.Items[TokenGeneration])
                {
                    return Task.CompletedTask;
                }
                entry.Ticket = new AuthenticationTicket(ticket.Principal, properties, ticket.AuthenticationScheme);
                cache.Set(key, entry, properties.ExpiresUtc ?? DateTimeOffset.UtcNow.AddHours(8));
            }
        }
        return Task.CompletedTask;
    }

    public Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        if (cache.Get<SessionEntry>(key) is not { } entry) return Task.FromResult<AuthenticationTicket?>(null);
        lock (entry)
        {
            var ticket = entry.Ticket;
            return Task.FromResult<AuthenticationTicket?>(new(ticket.Principal, ticket.Properties.Clone(), ticket.AuthenticationScheme));
        }
    }

    public Task<AuthenticationTicket?> RetrieveAsync(string key, HttpContext context, CancellationToken cancellationToken)
    {
        context.Items[typeof(SessionStore)] = key;
        return RetrieveAsync(key);
    }

    public Task RemoveAsync(string key)
    {
        if (cache.Get<SessionEntry>(key) is { } entry)
        {
            lock (entry) cache.Remove(key);
        }
        return Task.CompletedTask;
    }

    internal async Task<DateTimeOffset?> RefreshAsync(HttpContext context, KeycloakTokenRefresh refresh)
    {
        if (context.Items[typeof(SessionStore)] is not string key || cache.Get<SessionEntry>(key) is not { } entry)
            return null;
        await entry.RefreshGate.WaitAsync(context.RequestAborted);
        try
        {
            if (cache.Get<SessionEntry>(key) != entry) return null;
            AuthenticationProperties properties;
            lock (entry) properties = entry.Ticket.Properties;
            var expires = AccessTokenExpiry(properties);
            if (expires > DateTimeOffset.UtcNow.AddSeconds(15)) return expires;
            if (properties.GetTokenValue("refresh_token") is not { Length: > 0 } refreshToken) return null;

            var renewed = await refresh.ExchangeAsync(refreshToken);
            if (renewed is null) return null;
            lock (entry)
            {
                if (cache.Get<SessionEntry>(key) != entry) return null;
                var ticket = entry.Ticket;
                var updated = ticket.Properties.Clone();
                updated.Items[TokenGeneration] = Guid.NewGuid().ToString("N");
                updated.UpdateTokenValue("access_token", renewed.AccessToken);
                updated.UpdateTokenValue("expires_at", renewed.ExpiresAt.ToString("o", CultureInfo.InvariantCulture));
                if (renewed.RefreshToken is { Length: > 0 } rotatedToken)
                    updated.UpdateTokenValue("refresh_token", rotatedToken);
                if (renewed.IdToken is { Length: > 0 } idToken)
                    updated.UpdateTokenValue("id_token", idToken);
                entry.Ticket = new AuthenticationTicket(ticket.Principal, updated, ticket.AuthenticationScheme);
                return renewed.ExpiresAt;
            }
        }
        finally { entry.RefreshGate.Release(); }
    }

    internal static DateTimeOffset? AccessTokenExpiry(AuthenticationProperties? properties)
        => DateTimeOffset.TryParse(properties?.GetTokenValue("expires_at"), CultureInfo.InvariantCulture,
            DateTimeStyles.RoundtripKind, out var expires) ? expires : null;

    internal static async Task<string?> ReadAccessTokenAsync(HttpContext context)
    {
        var result = await context.AuthenticateAsync();
        return AccessTokenExpiry(result.Properties) <= DateTimeOffset.UtcNow
            ? null : result.Properties?.GetTokenValue("access_token");
    }
}
