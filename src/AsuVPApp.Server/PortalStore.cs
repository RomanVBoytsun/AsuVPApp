using System.Data;
using Npgsql;

namespace AsuVPApp.Server;

public record ChatMessage(long Sequence, string Id, string AuthorId, string AuthorName, string Text, DateTimeOffset CreatedAt);
public record PortalNotice(long Id, string Title, string Text, string Link, bool Read, DateTimeOffset CreatedAt);

public sealed class PortalStore(NpgsqlDataSource dataSource)
{
    private static NpgsqlCommand Command(NpgsqlConnection connection, string sql, NpgsqlTransaction? transaction = null,
        params (string Name, object Value)[] parameters)
    {
        var command = new NpgsqlCommand(sql, connection, transaction);
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
        return command;
    }

    private static async Task Enroll(NpgsqlConnection c, string userId, CancellationToken ct, NpgsqlTransaction? tx = null)
    {
        await using var command = Command(c, "INSERT INTO users(id) VALUES(@user) ON CONFLICT(id) DO NOTHING", tx, ("user", userId));
        await command.ExecuteNonQueryAsync(ct);
    }
    public async Task EnrollAsync(string userId, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await Enroll(c, userId, ct);
    }
    public async Task<(List<PortalNotice> Notices, long UnreadChat, long UnreadNotifications)> SnapshotAsync(string userId, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await Enroll(c, userId, ct);
        await using var tx = await c.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        await using var query = Command(c, """
            SELECT (SELECT COUNT(*) FROM messages WHERE author_id<>@user AND sequence>
                       (SELECT chat_read_through FROM users WHERE id=@user)),
                   (SELECT COUNT(*) FROM notices WHERE user_id=@user AND NOT is_read);
            SELECT id,title,text,link,is_read,created_at FROM notices WHERE user_id=@user ORDER BY id DESC LIMIT 100;
            """, tx, ("user", userId));
        long unreadChat, unread; var notices = new List<PortalNotice>();
        await using (var reader = await query.ExecuteReaderAsync(ct))
        {
            await reader.ReadAsync(ct); unreadChat = reader.GetInt64(0); unread = reader.GetInt64(1);
            await reader.NextResultAsync(ct);
            while (await reader.ReadAsync(ct)) notices.Add(new(reader.GetInt64(0), reader.GetString(1), reader.GetString(2),
                reader.GetString(3), reader.GetBoolean(4), reader.GetFieldValue<DateTimeOffset>(5)));
        }
        await tx.CommitAsync(ct); return (notices, unreadChat, unread);
    }
    public async Task<List<ChatMessage>> MessagesAsync(CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await using var query = Command(c, "SELECT sequence,id,author_id,author_name,text,created_at FROM messages ORDER BY sequence DESC LIMIT 100");
        await using var reader = await query.ExecuteReaderAsync(ct); var messages = new List<ChatMessage>();
        while (await reader.ReadAsync(ct)) messages.Add(ReadMessage(reader));
        messages.Reverse(); return messages;
    }
    private static ChatMessage ReadMessage(NpgsqlDataReader reader) => new(reader.GetInt64(0), reader.GetString(1),
        reader.GetString(2), reader.GetString(3), reader.GetString(4), reader.GetFieldValue<DateTimeOffset>(5));

    public async Task<(ChatMessage Message, bool Created)> SendAsync(string id, string userId, string name, string text, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await Enroll(c, userId, ct, tx);
        var now = DateTimeOffset.FromUnixTimeMilliseconds(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        await using var add = Command(c, """
            INSERT INTO messages(id,author_id,author_name,text,created_at) VALUES(@id,@user,@name,@text,@now)
            ON CONFLICT(id) DO NOTHING RETURNING sequence;
            """, tx, ("id", id), ("user", userId), ("name", name), ("text", text), ("now", now));
        var result = await add.ExecuteScalarAsync(ct);
        if (result is null)
        {
            await using var query = Command(c, "SELECT sequence,id,author_id,author_name,text,created_at FROM messages WHERE id=@id", tx, ("id", id));
            ChatMessage existing;
            await using (var reader = await query.ExecuteReaderAsync(ct))
            {
                if (!await reader.ReadAsync(ct)) throw new InvalidOperationException("Message id conflict");
                existing = ReadMessage(reader);
            }
            if (existing.AuthorId != userId || existing.Text != text) throw new InvalidOperationException("Message id conflict");
            await tx.CommitAsync(ct); return (existing, false);
        }
        var sequence = (long)result;
        await using var notify = Command(c, """
            INSERT INTO notices(user_id,title,text,link,created_at,source_message_id)
            SELECT id,'Новое сообщение в чате',@text,'/?panel=chat',@now,@id FROM users WHERE id<>@user;
            """, tx, ("text", name + ": " + (text.Length > 160 ? text[..160] + "…" : text)),
            ("now", now), ("id", id), ("user", userId));
        await notify.ExecuteNonQueryAsync(ct); await tx.CommitAsync(ct);
        return (new(sequence, id, userId, name, text, now), true);
    }
    public async Task ReadChatAsync(string userId, long through, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct); await Enroll(c, userId, ct);
        await using var command = Command(c, """
            UPDATE users SET chat_read_through=GREATEST(chat_read_through,
                LEAST(@through,COALESCE((SELECT MAX(sequence) FROM messages),0))) WHERE id=@user;
            """, null, ("user", userId), ("through", Math.Max(0, through)));
        await command.ExecuteNonQueryAsync(ct);
    }
    public async Task ReadNoticeAsync(string userId, long id, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await using var command = Command(c, "UPDATE notices SET is_read=true WHERE user_id=@user AND (@id=0 OR id=@id)", null,
            ("user", userId), ("id", id));
        await command.ExecuteNonQueryAsync(ct);
    }
    public async Task NotifyAsync(string userId, string title, string text, string link, CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct); await using var tx = await c.BeginTransactionAsync(ct);
        await Enroll(c, userId, ct, tx);
        await using var command = Command(c, "INSERT INTO notices(user_id,title,text,link,created_at) VALUES(@user,@title,@text,@link,@now)", tx,
            ("user", userId), ("title", title), ("text", text), ("link", link), ("now", DateTimeOffset.UtcNow));
        await command.ExecuteNonQueryAsync(ct); await tx.CommitAsync(ct);
    }
    public async Task CheckAsync(CancellationToken ct = default)
    {
        await using var c = await dataSource.OpenConnectionAsync(ct);
        await using var command = Command(c, "SELECT (SELECT COUNT(*) FROM users WHERE false), (SELECT COUNT(*) FROM messages WHERE false), (SELECT COUNT(*) FROM notices WHERE false)");
        await command.ExecuteNonQueryAsync(ct);
    }
}
