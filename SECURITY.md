# Security Policy

## SQL Security

All SQL queries are validated before execution:

| Operation | Status |
|-----------|--------|
| SELECT | ✅ Allowed |
| DROP | ❌ Blocked |
| DELETE | ❌ Blocked |
| INSERT | ❌ Blocked |
| UPDATE | ❌ Blocked |
| ALTER | ❌ Blocked |
| PRAGMA | ❌ Blocked |

Queries on imported data also run on a read-only SQLite connection, so SQLite refuses any write that gets past the validator.

## MySQL Connection Security

- Passwords are encrypted using **Fernet symmetric encryption**
- Encryption key stored in `database/prism.key` (never committed to Git)
- Read-only session enforced: `SET SESSION TRANSACTION READ ONLY`
- TLS required for any server not on this machine; Prism refuses the connection before logging in if the server doesn't offer TLS
- The server's certificate is only checked when `PRISM_MYSQL_SSL_CA` points to a CA file; without it the connection is encrypted, but the server's identity isn't verified
- Connections to `localhost` use TLS if the server offers it
- 30-second query timeout
- 10,000 row result limit

## Browser Access

Prism only accepts browser requests from its own UI (`localhost` or `127.0.0.1` on ports 8000 and 5173). To host it anywhere else, set `PRISM_ALLOWED_ORIGINS` to a comma-separated list of origins, such as `https://prism.example.com`.

Prism has no user login yet, so this doesn't replace authentication. Don't expose it to a network you don't trust. Docker Compose publishes Prism on `127.0.0.1` only and doesn't publish Ollama at all.

## Credential Protection

Files protected by `.gitignore` — never committed to GitHub:
```
credentials/          ← Google service account keys
database/prism.key    ← Encryption key
database/prism.db     ← Local database
.env                  ← Environment variables
```

## Reporting Vulnerabilities

If you discover a security vulnerability, please do not open a public GitHub issue.
Contact the maintainers directly.
