using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authentication;

namespace AsuVPApp.Server;

// The browser never receives the access token or a SQL connection string.
public static class ApiProxy
{
    public static async Task<IResult> SendAsync(HttpContext context, IHttpClientFactory clients, HttpMethod method, string path, TimeSpan? timeout = null)
    {
        var token = await context.GetTokenAsync("access_token");
        if (string.IsNullOrEmpty(token)) return Results.Unauthorized();
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (method == HttpMethod.Post)
        {
            request.Content = new StreamContent(context.Request.Body);
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        }
        try
        {
            using var client = clients.CreateClient("api");
            if (timeout.HasValue) client.Timeout = timeout.Value;
            using var response = await client.SendAsync(request, context.RequestAborted);
            var content = await response.Content.ReadAsStringAsync(context.RequestAborted);
            if (response.Headers.TryGetValues("Server-Timing", out var timings))
                context.Response.Headers["Server-Timing"] = string.Join(", ", timings);
            return Results.Content(content, response.Content.Headers.ContentType?.ToString() ?? "application/json", statusCode: (int)response.StatusCode);
        }
        catch (HttpRequestException) { return Results.Problem("Не удалось подключиться к API.", statusCode: 502); }
        catch (OperationCanceledException) when (!context.RequestAborted.IsCancellationRequested)
        { return Results.Problem("API не ответил вовремя.", statusCode: 504); }
    }
}
