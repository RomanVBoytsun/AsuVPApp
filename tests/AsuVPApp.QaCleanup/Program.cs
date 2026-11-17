using Npgsql;
using System.Text.Json.Nodes;

if (args.Length < 2) throw new ArgumentException("Usage: <local-config-path> <temporary-user-id> ...");
var json = JsonNode.Parse(File.ReadAllText(args[0]));
var settings = new NpgsqlConnectionStringBuilder(json?["ConnectionStrings"]?["Chat"]?.GetValue<string>()
    ?? throw new InvalidOperationException("Chat connection is not configured."));
if (settings.Database != "asuvpchat") throw new InvalidOperationException("Unexpected chat database.");
await using var c = new NpgsqlConnection(settings.ConnectionString); await c.OpenAsync();
foreach (var value in args.Skip(1))
{
    var user = Guid.Parse(value).ToString();
    await using var tx = await c.BeginTransactionAsync();
    await using var command = new NpgsqlCommand("""
        DELETE FROM notices WHERE user_id=@user OR source_message_id IN (SELECT id FROM messages WHERE author_id=@user);
        DELETE FROM messages WHERE author_id=@user;
        DELETE FROM users WHERE id=@user;
        """, c, tx);
    command.Parameters.AddWithValue("user", user);
    await command.ExecuteNonQueryAsync(); await tx.CommitAsync();
}
Console.WriteLine("Temporary PostgreSQL portal data removed.");
