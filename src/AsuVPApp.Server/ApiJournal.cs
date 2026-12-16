using Npgsql;

namespace AsuVPApp.Server;

internal sealed record ApiJournalEvent(long Id, DateTime StartedAt, long DurationMs, string Method,
    string? Route, int? StatusCode, string? RequestId);

internal sealed class ApiJournal(IConfiguration configuration) : IDisposable
{
    private readonly NpgsqlDataSource? dataSource =
        configuration.GetConnectionString("ApiJournal") is { Length: > 0 } connectionString
            ? NpgsqlDataSource.Create(connectionString)
            : null;

    public bool IsConfigured => dataSource is not null;

    public async Task<IReadOnlyList<ApiJournalEvent>> ReadAsync(bool startup, CancellationToken cancellationToken)
    {
        await using var command = dataSource!.CreateCommand("""
            SELECT id, started_at, duration_ms, method, route, status_code, request_id
            FROM api_journal.events
            WHERE (status_code IS NULL) = $1 AND started_at >= now() - interval '7 days'
            ORDER BY started_at DESC, id DESC
            LIMIT 50
            """);
        command.Parameters.Add(new NpgsqlParameter<bool> { TypedValue = startup });
        command.CommandTimeout = 5;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var entries = new List<ApiJournalEvent>();
        while (await reader.ReadAsync(cancellationToken))
            entries.Add(new(reader.GetInt64(0), reader.GetDateTime(1), reader.GetInt64(2),
                reader.GetString(3), reader.IsDBNull(4) ? null : reader.GetString(4),
                reader.IsDBNull(5) ? null : reader.GetInt32(5), reader.IsDBNull(6) ? null : reader.GetString(6)));
        return entries;
    }

    public void Dispose() => dataSource?.Dispose();
}
