using Microsoft.Data.Sqlite;
if (args.Length < 2 || !File.Exists(args[0])) return;
using var c = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = args[0], DefaultTimeout = 10 }.ToString());
c.Open();
foreach(var value in args.Skip(1))
{
    var user = Guid.Parse(value).ToString();
    using var tx = c.BeginTransaction();
    using var command = c.CreateCommand();
    command.Transaction = tx;
    command.CommandText = "DELETE FROM Notices WHERE UserId=$user OR SourceMessageId IN (SELECT Id FROM Messages WHERE AuthorId=$user); DELETE FROM Messages WHERE AuthorId=$user; DELETE FROM Users WHERE Id=$user;";
    command.Parameters.AddWithValue("$user", user);
    command.ExecuteNonQuery();
    tx.Commit();
}
Console.WriteLine("Temporary portal data removed.");