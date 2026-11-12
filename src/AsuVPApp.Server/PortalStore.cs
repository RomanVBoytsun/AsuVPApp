using Microsoft.Data.Sqlite;

namespace AsuVPApp.Server;

public record ChatMessage(long Sequence, string Id, string AuthorId, string AuthorName, string Text, DateTimeOffset CreatedAt);
public record PortalNotice(long Id, string Title, string Text, string Link, bool Read, DateTimeOffset CreatedAt);

public sealed class PortalStore
{
    private readonly string connectionString;
    public PortalStore(string directory)
    {
        Directory.CreateDirectory(directory);
        connectionString = new SqliteConnectionStringBuilder { DataSource = Path.Combine(directory, "portal.db"), DefaultTimeout = 10 }.ToString();
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS Users (Id TEXT PRIMARY KEY, ChatReadThrough INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS Messages (
                Sequence INTEGER PRIMARY KEY AUTOINCREMENT, Id TEXT NOT NULL UNIQUE,
                AuthorId TEXT NOT NULL, AuthorName TEXT NOT NULL, Text TEXT NOT NULL, CreatedAt INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS Notices (
                Id INTEGER PRIMARY KEY AUTOINCREMENT, UserId TEXT NOT NULL, Title TEXT NOT NULL,
                Text TEXT NOT NULL, Link TEXT NOT NULL, IsRead INTEGER NOT NULL DEFAULT 0, CreatedAt INTEGER NOT NULL, SourceMessageId TEXT);
            CREATE INDEX IF NOT EXISTS IX_Notices_UserId_Id ON Notices(UserId, Id);
            """;
        command.ExecuteNonQuery();
    }

    private SqliteConnection Open() { var c = new SqliteConnection(connectionString); c.Open(); return c; }
    private static SqliteCommand Command(SqliteConnection c, string sql, params (string Name, object Value)[] args)
    {
        var command = c.CreateCommand(); command.CommandText = sql;
        foreach (var (name, value) in args) command.Parameters.AddWithValue(name, value);
        return command;
    }
    public void Enroll(string userId)
    {
        using var c = Open(); using var command = Command(c, "INSERT OR IGNORE INTO Users(Id) VALUES($user)", ("$user", userId));
        command.ExecuteNonQuery();
    }
    public (List<PortalNotice> Notices, long UnreadChat, long UnreadNotifications) Snapshot(string userId)
    {
        Enroll(userId);
        using var c = Open();
        using var chatCount = Command(c, "SELECT COUNT(*) FROM Messages WHERE AuthorId<>$user AND Sequence>(SELECT ChatReadThrough FROM Users WHERE Id=$user)", ("$user", userId));
        var unreadChat = (long)chatCount.ExecuteScalar()!;
        using var noticeCount = Command(c, "SELECT COUNT(*) FROM Notices WHERE UserId=$user AND IsRead=0", ("$user", userId));
        var unread = (long)noticeCount.ExecuteScalar()!;
        using var query = Command(c, "SELECT Id,Title,Text,Link,IsRead,CreatedAt FROM Notices WHERE UserId=$user ORDER BY Id DESC LIMIT 100", ("$user", userId));
        using var reader = query.ExecuteReader();
        var notices = new List<PortalNotice>();
        while (reader.Read()) notices.Add(new(reader.GetInt64(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetInt64(4) != 0, DateTimeOffset.FromUnixTimeMilliseconds(reader.GetInt64(5))));
        return (notices, unreadChat, unread);
    }
    public List<ChatMessage> Messages()
    {
        using var c = Open(); using var query = Command(c, "SELECT Sequence,Id,AuthorId,AuthorName,Text,CreatedAt FROM Messages ORDER BY Sequence DESC LIMIT 100");
        using var reader = query.ExecuteReader(); var messages = new List<ChatMessage>();
        while (reader.Read()) messages.Add(ReadMessage(reader));
        messages.Reverse(); return messages;
    }
    private static ChatMessage ReadMessage(SqliteDataReader reader) => new(reader.GetInt64(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetString(4), DateTimeOffset.FromUnixTimeMilliseconds(reader.GetInt64(5)));

    public (ChatMessage Message, bool Created) Send(string id, string userId, string name, string text)
    {
        using var c = Open(); using var tx = c.BeginTransaction();
        using var existingQuery = Command(c, "SELECT Sequence,Id,AuthorId,AuthorName,Text,CreatedAt FROM Messages WHERE Id=$id", ("$id", id));
        existingQuery.Transaction = tx;
        using (var reader = existingQuery.ExecuteReader())
        {
            if (reader.Read())
            {
                var existing = ReadMessage(reader);
                if (existing.AuthorId != userId || existing.Text != text) throw new InvalidOperationException("Message id conflict");
                return (existing, false);
            }
        }
        var now = DateTimeOffset.UtcNow;
        using var add = Command(c, "INSERT INTO Messages(Id,AuthorId,AuthorName,Text,CreatedAt) VALUES($id,$user,$name,$text,$now) RETURNING Sequence", ("$id", id), ("$user", userId), ("$name", name), ("$text", text), ("$now", now.ToUnixTimeMilliseconds()));
        add.Transaction = tx; var sequence = (long)add.ExecuteScalar()!;
        using var notify = Command(c, "INSERT INTO Notices(UserId,Title,Text,Link,CreatedAt,SourceMessageId) SELECT Id,'Новое сообщение в чате',$text,'/?panel=chat',$now,$id FROM Users WHERE Id<>$user", ("$text", name + ": " + (text.Length > 160 ? text[..160] + "…" : text)), ("$now", now.ToUnixTimeMilliseconds()), ("$user", userId), ("$id", id));
        notify.Transaction = tx; notify.ExecuteNonQuery(); tx.Commit();
        return (new(sequence, id, userId, name, text, now), true);
    }
    public void ReadChat(string userId, long through)
    {
        Enroll(userId);
        using var c = Open(); using var command = Command(c, "UPDATE Users SET ChatReadThrough=MAX(ChatReadThrough,MIN($through,COALESCE((SELECT MAX(Sequence) FROM Messages),0))) WHERE Id=$user", ("$user", userId), ("$through", Math.Max(0, through)));
        command.ExecuteNonQuery();
    }
    public void ReadNotice(string userId, long id)
    {
        using var c = Open(); using var command = Command(c, "UPDATE Notices SET IsRead=1 WHERE UserId=$user AND ($id=0 OR Id=$id)", ("$user", userId), ("$id", id)); command.ExecuteNonQuery();
    }
    public void Notify(string userId, string title, string text, string link)
    {
        using var c = Open(); using var command = Command(c, "INSERT INTO Notices(UserId,Title,Text,Link,CreatedAt) VALUES($user,$title,$text,$link,$now)", ("$user", userId), ("$title", title), ("$text", text), ("$link", link), ("$now", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds())); command.ExecuteNonQuery();
    }
}
