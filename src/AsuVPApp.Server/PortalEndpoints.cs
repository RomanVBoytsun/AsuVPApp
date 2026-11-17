using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;

namespace AsuVPApp.Server;

public static class PortalEndpoints
{
    public static void MapPortalEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/bff/portal").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            if (string.IsNullOrWhiteSpace(context.HttpContext.User.FindFirstValue("sub"))) return Results.Unauthorized();
            if (!HttpMethods.IsGet(context.HttpContext.Request.Method))
            {
                try { await context.HttpContext.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context.HttpContext); }
                catch (AntiforgeryValidationException) { return Results.BadRequest(); }
            }
            return await next(context);
        });
        group.MapGet("/snapshot", async (HttpContext context, PortalStore store, IConfiguration config) =>
        {
            var result = await store.SnapshotAsync(context.User.FindFirstValue("sub")!, context.RequestAborted);
            return Results.Ok(new { result.Notices, result.UnreadChat, result.UnreadNotifications, feedbackEmail = config["Feedback:Email"] ?? "" });
        });
        group.MapGet("/chat", async (HttpContext context, PortalStore store) =>
        {
            await store.EnrollAsync(context.User.FindFirstValue("sub")!, context.RequestAborted);
            return Results.Ok(await store.MessagesAsync(context.RequestAborted));
        });
        group.MapPost("/chat", async (ChatDraft draft, HttpContext context, PortalStore store) =>
        {
            var text = draft.Text?.Trim();
            if (draft.Id == Guid.Empty || string.IsNullOrWhiteSpace(text) || text.Length > 2000) return Results.BadRequest(new { error = "Сообщение должно содержать от 1 до 2000 символов." });
            var user = context.User.FindFirstValue("sub")!;
            var name = context.User.FindFirstValue("name") ?? context.User.Identity?.Name ?? "Пользователь";
            try
            {
                var result = await store.SendAsync(draft.Id.ToString(), user, name, text, context.RequestAborted);
                return Results.Json(result.Message, statusCode: result.Created ? 201 : 200);
            }
            catch (InvalidOperationException) { return Results.Conflict(new { error = "Идентификатор сообщения уже использован." }); }
        }).RequireRateLimiting("portal-write");
        group.MapPost("/chat/read", async (ReadThrough request, HttpContext context, PortalStore store) =>
        {
            await store.ReadChatAsync(context.User.FindFirstValue("sub")!, request.Through, context.RequestAborted);
            return Results.Ok(new { success = true });
        });
        group.MapPost("/notifications/{id:long}/read", async (long id, HttpContext context, PortalStore store) =>
        {
            if (id < 0) return Results.BadRequest();
            await store.ReadNoticeAsync(context.User.FindFirstValue("sub")!, id, context.RequestAborted);
            return Results.Ok(new { success = true });
        });
    }
    public record ChatDraft(Guid Id, string? Text);
    public record ReadThrough(long Through);
}
