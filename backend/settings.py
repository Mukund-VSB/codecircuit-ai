"""Validated deployment configuration. Local development remains the default."""
import os
from dataclasses import dataclass
from urllib.parse import urlsplit, parse_qs

@dataclass(frozen=True)
class Settings:
    production: bool
    origins: frozenset[str]
    serve_frontend: bool

def load_settings(environment=None):
    env = os.environ if environment is None else environment
    mode = env.get('CODECIRCUIT_ENV', 'local')
    if mode not in {'local', 'production'}: raise ValueError('CODECIRCUIT_ENV must be local or production.')
    production = mode == 'production'
    configured = env.get('CODECIRCUIT_ORIGINS', '').strip()
    if production and not configured:
        configured = env.get('RENDER_EXTERNAL_URL', '').strip().rstrip('/')
    origins = set(item.strip() for item in configured.split(',') if item.strip())
    for origin in origins:
        value = urlsplit(origin)
        if value.scheme not in {'http','https'} or not value.hostname or value.username or value.password or value.path or value.query or value.fragment:
            raise ValueError('Each CODECIRCUIT_ORIGINS entry must be an exact origin without a path or credentials.')
        if '*' in origin: raise ValueError('Wildcard origins are not supported.')
        if production and value.scheme != 'https': raise ValueError('Production origins must use HTTPS.')
    if production:
        if not origins: raise ValueError('Set CODECIRCUIT_ORIGINS to the public HTTPS website origin.')
        database_url = env.get('DATABASE_URL', '')
        parsed = urlsplit(database_url)
        if parsed.scheme not in {'postgres','postgresql'} or not parsed.hostname:
            raise ValueError('Production requires a PostgreSQL DATABASE_URL; ephemeral local storage is refused.')
        if parse_qs(parsed.query).get('sslmode', [''])[0] not in {'require','verify-ca','verify-full'}:
            raise ValueError('Production DATABASE_URL must require encrypted PostgreSQL connections using sslmode.')
    elif not origins:
        origins = {'http://127.0.0.1:5173','http://localhost:5173','http://127.0.0.1:8000','http://localhost:8000'}
    return Settings(production, frozenset(origins), env.get('CODECIRCUIT_SERVE_FRONTEND','0') == '1')

settings = load_settings()
