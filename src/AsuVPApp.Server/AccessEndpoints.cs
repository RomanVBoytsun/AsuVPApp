using Microsoft.AspNetCore.Antiforgery;

namespace AsuVPApp.Server;

public static class AccessEndpoints
{
    public static void MapAccessEndpoints(this WebApplication app)
    {
        var approvals = app.MapGroup("/bff/rate-approvals").RequireAuthorization();
        approvals.MapGet("/register", (Guid? companyId, HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/rate-approvals/register" +
                (companyId is null ? "" : $"?companyId={companyId}")));
        approvals.MapGet("/statuses", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/rate-approvals/statuses"));
        approvals.MapGet("/notices", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/rate-approvals/notices"));
        approvals.MapGet("/{id:guid}", (Guid id, HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, $"/api/v1/rate-approvals/{id}"));
        approvals.MapPost("/{id:guid}", (Guid id, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
            PostApproval(context, antiforgery, clients, $"/{id}"));
        approvals.MapPost("/{id:guid}/draft", (Guid id, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
            PostApproval(context, antiforgery, clients, $"/{id}/draft"));
        approvals.MapPost("/{id:guid}/decision", (Guid id, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
            PostApproval(context, antiforgery, clients, $"/{id}/decision"));
        approvals.MapPost("/{id:guid}/withdraw", (Guid id, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
            PostApproval(context, antiforgery, clients, $"/{id}/withdraw"));
        approvals.MapPost("/notices/{id:guid}", (Guid id, HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients) =>
            PostApproval(context, antiforgery, clients, $"/notices/{id}"));
        app.MapGet("/bff/access/me", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/access/me")).RequireAuthorization();
        var group = app.MapGroup("/bff/admin/access").RequireAuthorization();
        group.MapGet("/approvers", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/admin/access/approvers"));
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

    private static async Task<IResult> PostApproval(HttpContext context, IAntiforgery antiforgery, IHttpClientFactory clients, string path)
    {
        try { await antiforgery.ValidateRequestAsync(context); }
        catch (AntiforgeryValidationException) { return Results.BadRequest(); }
        if (context.Request.ContentLength is not > 0 or > 16 * 1024) return Results.BadRequest();
        return await ApiProxy.SendAsync(context, clients, HttpMethod.Post, "/api/v1/rate-approvals" + path);
    }
}
