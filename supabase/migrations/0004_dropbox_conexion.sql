-- Conexión con Dropbox hecha desde la app (botón "Conectar Dropbox" del administrador).
-- La credencial queda acá y solo la lee la función del servidor: ningún usuario puede verla.
create table dropbox_conexion (
  id int primary key default 1 check (id = 1),
  app_key text not null,
  refresh_token text not null,
  cuenta text,
  conectado_por uuid,
  conectado_en timestamptz not null default now()
);
alter table dropbox_conexion enable row level security;
revoke all on dropbox_conexion from anon, authenticated;
