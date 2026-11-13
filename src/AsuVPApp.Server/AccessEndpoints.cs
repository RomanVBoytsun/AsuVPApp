using Microsoft.AspNetCore.Antiforgery;

namespace AsuVPApp.Server;

public static class AccessEndpoints
{
    public static void MapAccessEndpoints(this WebApplication app)
    {
        app.MapGet("/bff/access/me", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/access/me")).RequireAuthorization();
        var group = app.MapGroup("/bff/admin/access").RequireAuthorization();
        group.MapGet("/", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/admin/access/"));
        group.MapPost("/{userId}", async (string userId, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
        {
            try { await antiforgery.ValidateRequestAsync(context); }
            catch (AntiforgeryValidationException) { return Results.BadRequest(); }
            if (context.Request.ContentLength > 16 * 1024) return Results.StatusCode(413);
            return await ApiProxy.SendAsync(context, clients, HttpMethod.Post, "/api/v1/admin/access/" + Uri.EscapeDataString(userId));
        });
    }
}
