# Privacy

CodexBar Web connects to the CodexBar server that you configure. It sends the
dashboard token you enter to that server in the `Authorization` header, and
receives provider usage, account information, credits and cost history from it.
The server may be on your machine or another host you choose.

The extension stores the endpoint, token, preferences and a cached snapshot in
Firefox's local extension storage. They are not synced through Firefox Sync.
**Disconnect** in Settings removes the endpoint, token and cached snapshot;
removing the extension also removes its extension storage.

The extension sends no analytics or telemetry to its developer. It does not
read provider credentials or browser cookies. Provider icons included in the
extension are local files.

An HTTP connection sends the token and response data without transport
encryption. For a remote server, use an HTTPS reverse proxy. The operator of
your configured server controls its own logs and data handling.
