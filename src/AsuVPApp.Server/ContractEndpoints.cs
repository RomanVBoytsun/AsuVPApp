namespace AsuVPApp.Server;

public static class ContractEndpoints
{
    public static void MapContractEndpoints(this WebApplication app)
    {
        app.MapGet("/bff/countries", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/countries")).RequireAuthorization();
        app.MapGet("/bff/stations", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/stations")).RequireAuthorization();
        app.MapGet("/bff/etsng", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/etsng")).RequireAuthorization();
        app.MapGet("/bff/gng", (string? etsngPrefix, HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get,
                "/api/v1/gng?etsngPrefix=" + Uri.EscapeDataString(etsngPrefix ?? ""))).RequireAuthorization();
        app.MapGet("/bff/car-kinds", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/car-kinds")).RequireAuthorization();
        app.MapGet("/bff/shipment-types", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/shipment-types")).RequireAuthorization();
        app.MapGet("/bff/settlements/monthly-balances",(Guid companyId,Guid? contractId,string? type,HttpContext context,IHttpClientFactory clients)=>
            ApiProxy.SendAsync(context,clients,HttpMethod.Get,$"/api/v1/settlements/monthly-balances?companyId={companyId:D}"+
                (contractId.HasValue?$"&contractId={contractId.Value:D}":"")+(type is not null?"&type="+Uri.EscapeDataString(type):""),TimeSpan.FromSeconds(100))).RequireAuthorization();
        app.MapGet("/bff/agreements/operational-balances", (string? type,string? ids,HttpContext context,IHttpClientFactory clients)=>
            ApiProxy.SendAsync(context,clients,HttpMethod.Get,"/api/v1/agreements/operational-balances?type="+Uri.EscapeDataString(type??"")+"&ids="+Uri.EscapeDataString(ids??""),TimeSpan.FromSeconds(100))).RequireAuthorization();
        app.MapGet("/bff/precalculations", (int? page, int? pageSize, string? search, string? sort,
            DateOnly? from, DateOnly? to, string? stationFrom, string? stationTo, string? agreement, string? agreementStatus,
            Guid? companyId, HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get,
                $"/api/v1/precalculations?page={page ?? 1}&pageSize={pageSize ?? 20}" +
                "&search=" + Uri.EscapeDataString(search ?? "") + "&sort=" + Uri.EscapeDataString(sort ?? "newest") +
                (from.HasValue ? $"&from={from:yyyy-MM-dd}" : "") +
                (to.HasValue ? $"&to={to:yyyy-MM-dd}" : "") +
                (stationFrom is not null ? "&stationFrom=" + Uri.EscapeDataString(stationFrom) : "") +
                (stationTo is not null ? "&stationTo=" + Uri.EscapeDataString(stationTo) : "") +
                (agreement is not null ? "&agreement=" + Uri.EscapeDataString(agreement) : "") +
                (agreementStatus is not null ? "&agreementStatus=" + Uri.EscapeDataString(agreementStatus) : "") +
                (companyId.HasValue ? "&companyId=" + companyId.Value.ToString("D") : ""), TimeSpan.FromSeconds(90))).RequireAuthorization();
        app.MapGet("/bff/settlements/opening-balance",(Guid companyId,Guid? contractId,DateOnly before,DateOnly? through,string? type,
            HttpContext context,IHttpClientFactory clients)=>ApiProxy.SendAsync(context,clients,HttpMethod.Get,
                $"/api/v1/settlements/opening-balance?companyId={companyId:D}&before={before:yyyy-MM-dd}"+
                (contractId.HasValue?$"&contractId={contractId.Value:D}":"")+
                (through.HasValue?$"&through={through.Value:yyyy-MM-dd}":"")+
                (type is not null?"&type="+Uri.EscapeDataString(type):""))).RequireAuthorization();
        app.MapGet("/bff/agreements/{contractId:guid}/transactions", (Guid contractId, DateOnly from,
            DateOnly to, int? page, int? pageSize, HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get,
                $"/api/v1/agreements/{contractId:D}/transactions?from={from:yyyy-MM-dd}&to={to:yyyy-MM-dd}&page={page ?? 1}&pageSize={pageSize ?? 50}"))
            .RequireAuthorization();
        app.MapGet("/bff/counterparties", (HttpContext context, IHttpClientFactory clients) =>
            ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/counterparties")).RequireAuthorization();
        app.MapGet("/bff/agreements", (string? type, Guid? companyId, HttpContext context, IHttpClientFactory clients) =>
        {
            if (type is not ("client" or "partner")) return Task.FromResult<IResult>(Results.BadRequest());
            return ApiProxy.SendAsync(context, clients, HttpMethod.Get, "/api/v1/agreements?type=" + type + (companyId.HasValue ? "&companyId=" + companyId.Value.ToString("D") : ""));
        }).RequireAuthorization();
    }
}
