namespace AsuVPApp.Server;

public static class ContractEndpoints
{
    public static void MapContractEndpoints(this WebApplication app)
    {
        app.MapGet("/bff/counterparties", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/counterparties")).RequireAuthorization();
        app.MapGet("/bff/contracts", (string? type, Guid? companyId, HttpContext context, IHttpClientFactory clients) =>
        {
            if (type is not ("client" or "partner")) return Task.FromResult<IResult>(Results.BadRequest());
            return ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/contracts?type=" + type + (companyId.HasValue ? "&companyId=" + companyId.Value.ToString("D") : ""));
        }).RequireAuthorization();
    }
}
