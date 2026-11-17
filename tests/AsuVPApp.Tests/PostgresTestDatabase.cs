using AsuVPApp.Server;
using Npgsql;

namespace AsuVPApp.Tests;

internal sealed class PostgresTestDatabase : IDisposable
{
    private readonly string admin;
    private readonly string schema = "test_" + Guid.NewGuid().ToString("N");
    private bool disposed;
    public NpgsqlDataSource DataSource { get; }
    public PostgresTestDatabase()
    {
        admin = Environment.GetEnvironmentVariable("ASUVP_CHAT_TEST_CONNECTION")
            ?? throw new InvalidOperationException("ASUVP_CHAT_TEST_CONNECTION must point to asuvptestlog or an isolated asuvpchat_test_* database.");
        var settings = new NpgsqlConnectionStringBuilder(admin);
        if (settings.Database != "asuvptestlog" &&
            settings.Database?.StartsWith("asuvpchat_test_", StringComparison.Ordinal) != true)
            throw new InvalidOperationException("Refusing to create a test schema in a non-test database.");
        using (var c = new NpgsqlConnection(admin))
        {
            c.Open(); using var command = new NpgsqlCommand("CREATE SCHEMA " + schema, c); command.ExecuteNonQuery();
        }
        settings.SearchPath = schema;
        DataSource = NpgsqlDataSource.Create(settings.ConnectionString);
        using var connection = DataSource.OpenConnection();
        PortalSchema.InitializeAsync(connection).GetAwaiter().GetResult();
    }
    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        DataSource.Dispose();
        using var c = new NpgsqlConnection(admin); c.Open();
        using var command = new NpgsqlCommand("DROP SCHEMA " + schema + " CASCADE", c); command.ExecuteNonQuery();
    }
}
