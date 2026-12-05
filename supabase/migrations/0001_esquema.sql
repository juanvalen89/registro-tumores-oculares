-- Registro de tumores oculares: esquema inicial
-- Principios: nada se borra (se anula), todo cambio queda auditado, las consultas guardan
-- cada versión anterior, y cada registro tiene un número de versión para no pisar cambios ajenos.

create extension if not exists pgcrypto;

-- ---------- usuarios ----------
create table perfiles (
  id uuid primary key references auth.users(id),
  nombre text not null,
  rol text not null default 'medico' check (rol in ('medico','admin')),
  activo boolean not null default true
);

create function es_usuario() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from perfiles where id = auth.uid() and activo) $$;

-- Admin: el perfil con rol admin. Las conexiones directas (importación, mantenimiento) no traen
-- rol de usuario y también cuentan como admin.
create function es_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth.role(), '') in ('', 'service_role')
       or exists (select 1 from perfiles where id = auth.uid() and activo and rol = 'admin') $$;

-- ---------- tablas clínicas ----------
create table lotes_importacion (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  archivo text,
  resumen jsonb,
  creado_en timestamptz not null default now()
);

create table pacientes (
  id uuid primary key default gen_random_uuid(),
  hc text not null,
  ape text not null,
  nom text not null,
  dni text,
  nac date,
  sexo text,
  iris text,
  mail text,
  cobertura text,
  estado text not null default 'Confirmada',
  obs text,
  hc_orig text,      -- H# C# tal como estaba en Access
  nom_orig text,     -- Nombre tal como estaba en Access
  iris_orig text     -- Color tal como estaba en Access
);

create table lesiones (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  ojo text, dx text, loc text, merid text, fdx date, medico text,
  merid_orig text, motivo_orig text,
  -- factores de riesgo (campos nuevos): 'Sin dato' | 'Sí' | 'No'
  fr_pn text, fr_lsr text, fr_grosor text, fr_sint text, fr_no text
);

create table tratamientos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  fecha date, tipo text, proc text, ojo text, ojo_orig text, deriv text,
  edad text, av_ini text, av_max text, ttt text, paaf text, paaf_tipo text,
  ind_enucl text, result text, complic text, observ text, id_access text,
  -- dosimetría de placa (campos nuevos)
  isotopo text, diam numeric, modelo text, d_apex numeric, d_esc numeric, horas numeric,
  f_retiro date, fisico text,
  access_original jsonb   -- fila completa de la tabla Cirugía, sin tocar
);

create table ecografias (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  fecha date, ojo text, ojo_orig text, dr text, cod_orig text,
  primera boolean not null default false,
  obs text, informe text, id_access text,
  -- hallazgos estructurados (campos nuevos; el informe original manda)
  hal_reflect text, hal_excav text, hal_dr text, hal_extra text, hal_forma text,
  access_original jsonb   -- fila completa de la tabla Ecografía, sin tocar
);

create table mediciones (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  eco_id uuid references ecografias(id),
  fecha date, alt numeric, bmay numeric, bmen numeric, dno numeric,
  fuente text, texto text,
  validada boolean not null default false,
  valid_por uuid, valid_en timestamptz,
  descartada boolean not null default false
);

create table consultas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  fecha date not null, medico text, ojo text,
  av_od text, av_oi text, pio_od text, pio_oi text,
  bio_od text, bio_oi text, fo_od text, fo_oi text,
  eco_od text, eco_oi text, oct_od text, oct_oi text,
  trat text, complic text, obs text, conducta text, prox date,
  hist boolean not null default false,   -- consulta histórica reconstruida desde Access
  -- agudeza visual normalizada (la calcula la base a partir del texto)
  av_od_dec numeric, av_od_letras int, av_od_logmar numeric,
  av_oi_dec numeric, av_oi_letras int, av_oi_logmar numeric
);

create table consulta_revisiones (
  id bigint generated always as identity primary key,
  consulta_id uuid not null references consultas(id),
  version int not null,
  snap jsonb not null,
  reemplazada_por uuid,
  reemplazada_en timestamptz not null default now()
);

create table eventos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  tipo text not null, val text, fecha date, detalle text, orig text
);

create table estudios_sistemicos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  fecha date, estudio text, resultado text, detalle text, prox date
);

create table imagenes (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  fecha date, tipo text, ojo text,
  vinc_tipo text check (vinc_tipo in ('cons','eco','trat')), vinc_id uuid,
  dropbox_id text not null,      -- identificador estable del archivo en Dropbox
  dropbox_path text,             -- última ruta conocida (informativa)
  content_hash text,             -- huella de contenido de Dropbox
  nombre text, tamano bigint
);

create table documentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references pacientes(id),
  nombre text, tipo text, fecha date,
  dropbox_id text not null, dropbox_path text, content_hash text, tamano bigint
);

create table revision_padron (
  id uuid primary key default gen_random_uuid(),
  txt text not null, a text, b text, datos jsonb,
  resuelto text, resuelto_por uuid, resuelto_en timestamptz
);

-- ---------- auditoría y accesos ----------
create table auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id uuid not null,
  paciente_id uuid,
  accion text not null,           -- alta | edición | anulación
  usuario_id uuid,
  usuario_nombre text,
  cuando timestamptz not null default now(),
  campos text[],
  antes jsonb,
  despues jsonb
);
create index on auditoria (paciente_id, cuando desc);

create table accesos (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid(),
  paciente_id uuid not null references pacientes(id),
  cuando timestamptz not null default now()
);
create index on accesos (usuario_id, cuando desc);

create table config (
  clave text primary key,
  valor text
);
insert into config values
  ('carpeta_imagenes', '/AI/Graficos/Tumores fotos'),
  ('carpeta_oct', '/AI/Graficos/oct ai'),
  ('carpeta_documentos', '/AI/Graficos/Tumores fotos'),
  ('carpetas_busqueda', '/AI/Graficos');

-- ---------- funciones de disparadores ----------
create function tg_meta() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.creado_por := auth.uid();
    new.creado_en := now();
    new.modificado_por := null; new.modificado_en := null;
    new.anulado_por := null; new.anulado_en := null; new.anulado_motivo := null;
    return new;
  end if;
  if old.anulado_en is not null then
    raise exception 'REGISTRO_ANULADO: un registro anulado no se puede modificar';
  end if;
  if new.version is distinct from old.version then
    raise exception 'CONFLICTO_VERSION: otro usuario modificó el registro';
  end if;
  if new.anulado_motivo is not null then
    if not es_admin() then
      raise exception 'SOLO_ADMIN: solo el administrador puede anular';
    end if;
    if btrim(new.anulado_motivo) = '' then
      raise exception 'FALTA_MOTIVO: la anulación necesita un motivo';
    end if;
    new.anulado_por := auth.uid();
    new.anulado_en := now();
  else
    new.anulado_por := null; new.anulado_en := null;
  end if;
  new.id := old.id;
  new.creado_por := old.creado_por;
  new.creado_en := old.creado_en;
  new.lote_id := old.lote_id;
  new.version := old.version + 1;
  new.modificado_por := auth.uid();
  new.modificado_en := now();
  return new;
end $$;

create function tg_auditoria() returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta text[] := array['version','creado_por','creado_en','modificado_por','modificado_en','anulado_por','anulado_en','anulado_motivo','lote_id',
                       'av_od_dec','av_od_letras','av_od_logmar','av_oi_dec','av_oi_letras','av_oi_logmar'];
  a jsonb; d jsonb; ks text[]; pid uuid; acc text;
begin
  d := to_jsonb(new);
  if tg_table_name = 'pacientes' then pid := new.id; else pid := nullif(d->>'paciente_id','')::uuid; end if;
  if tg_op = 'INSERT' then
    acc := 'alta';
  else
    a := to_jsonb(old);
    if new.anulado_en is not null then acc := 'anulación';
    else
      acc := 'edición';
      select array_agg(k order by k) into ks from jsonb_object_keys(d) k
        where not (k = any(meta)) and (a->k) is distinct from (d->k);
      if ks is null then return new; end if;
    end if;
  end if;
  insert into auditoria (tabla, registro_id, paciente_id, accion, usuario_id, usuario_nombre, campos, antes, despues)
  values (tg_table_name, new.id, pid, acc, auth.uid(),
          coalesce((select nombre from perfiles where id = auth.uid()), 'Importación o mantenimiento'),
          ks, a, d);
  return new;
end $$;

-- Las consultas no se pisan: cada edición guarda la versión anterior completa.
create function tg_consulta_revision() returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta text[] := array['version','modificado_por','modificado_en','anulado_por','anulado_en','anulado_motivo',
                       'av_od_dec','av_od_letras','av_od_logmar','av_oi_dec','av_oi_letras','av_oi_logmar'];
begin
  if (to_jsonb(new) - meta) is distinct from (to_jsonb(old) - meta) then
    insert into consulta_revisiones (consulta_id, version, snap, reemplazada_por)
    values (old.id, old.version, to_jsonb(old), auth.uid());
  end if;
  return new;
end $$;

-- "0,4-2" = 4/10 con 2 letras menos; "4/10" = 0,4; cd, mm, pl, etc. no tienen valor numérico.
create function av_parse(t text, out valor numeric, out letras int, out logmar numeric) language plpgsql immutable as $$
declare m text[];
begin
  if t is null then return; end if;
  m := regexp_match(t, '^\s*(\d+)\s*/\s*(\d+)\s*([+-]\s*\d+)?');
  if m is not null and m[2]::numeric > 0 then
    valor := round(m[1]::numeric / m[2]::numeric, 3);
  else
    m := regexp_match(t, '^\s*(\d+(?:[.,]\d+)?)()\s*([+-]\s*\d+)?');
    if m is not null then valor := replace(m[1], ',', '.')::numeric; end if;
  end if;
  if valor is null or valor > 2 then valor := null; return; end if;
  if m[3] is not null then letras := replace(m[3], ' ', '')::int; end if;
  if valor > 0 then logmar := round(-log(valor), 2); end if;
end $$;

create function tg_consulta_av() returns trigger language plpgsql as $$
begin
  select p.valor, p.letras, p.logmar into new.av_od_dec, new.av_od_letras, new.av_od_logmar from av_parse(new.av_od) p;
  select p.valor, p.letras, p.logmar into new.av_oi_dec, new.av_oi_letras, new.av_oi_logmar from av_parse(new.av_oi) p;
  return new;
end $$;

create function tg_medicion_valid() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.validada and (tg_op = 'INSERT' or not old.validada) then
    -- en la importación se respeta quién y cuándo validó, si viene informado
    if auth.uid() is not null or new.valid_en is null then
      new.valid_por := auth.uid(); new.valid_en := now();
    end if;
  elsif new.validada then
    new.valid_por := old.valid_por; new.valid_en := old.valid_en;
  else
    new.valid_por := null; new.valid_en := null;
  end if;
  return new;
end $$;

-- ---------- columnas comunes, disparadores y permisos ----------
do $$
declare t text;
begin
  foreach t in array array['pacientes','lesiones','tratamientos','ecografias','mediciones','consultas',
                           'eventos','estudios_sistemicos','imagenes','documentos','revision_padron'] loop
    execute format('alter table %I
      add column version int not null default 1,
      add column creado_por uuid, add column creado_en timestamptz not null default now(),
      add column modificado_por uuid, add column modificado_en timestamptz,
      add column anulado_por uuid, add column anulado_en timestamptz, add column anulado_motivo text,
      add column lote_id uuid references lotes_importacion(id)', t);
    execute format('create trigger a_meta before insert or update on %I for each row execute function tg_meta()', t);
    execute format('create trigger z_auditoria after insert or update on %I for each row execute function tg_auditoria()', t);
    execute format('alter table %I enable row level security', t);
    execute format('create policy leer on %I for select to authenticated using (es_usuario())', t);
    execute format('create policy crear on %I for insert to authenticated with check (es_usuario())', t);
    execute format('create policy editar on %I for update to authenticated using (es_usuario()) with check (es_usuario())', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    if t <> 'pacientes' and t <> 'revision_padron' then
      execute format('create index on %I (paciente_id)', t);
    end if;
  end loop;
end $$;

create trigger b_revision before update on consultas for each row execute function tg_consulta_revision();
create trigger c_av before insert or update on consultas for each row execute function tg_consulta_av();
create trigger b_valid before insert or update on mediciones for each row execute function tg_medicion_valid();

-- Sin duplicados
create unique index pacientes_hc_unica on pacientes (hc) where anulado_en is null;
create unique index eventos_uno_por_tipo on eventos (paciente_id, tipo) where anulado_en is null;
create unique index imagenes_archivo_unico on imagenes (dropbox_id) where anulado_en is null;
create unique index imagenes_huella_unica on imagenes (paciente_id, content_hash) where anulado_en is null and content_hash is not null;
create unique index documentos_archivo_unico on documentos (dropbox_id) where anulado_en is null;

-- Tablas de solo lectura para los usuarios (las escribe la base)
do $$
declare t text;
begin
  foreach t in array array['perfiles','auditoria','consulta_revisiones','config','lotes_importacion','accesos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy leer on %I for select to authenticated using (es_usuario())', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;

grant insert on accesos to authenticated;
create policy crear on accesos for insert to authenticated with check (es_usuario() and usuario_id = auth.uid());

grant update on config to authenticated;
create policy editar on config for update to authenticated using (es_admin()) with check (es_admin());

revoke execute on function es_usuario(), es_admin() from public, anon;
grant execute on function es_usuario(), es_admin() to authenticated;
