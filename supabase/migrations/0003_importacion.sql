-- Importación de la base Access.
-- Cada carga es un "lote". Las filas llegan ya armadas (con sus identificadores) desde el
-- programa de importación; acá solo se insertan, sin auditar fila por fila: el lote mismo
-- queda registrado con su resumen. Un lote puede deshacerse solo si nadie tocó todavía nada
-- de lo que trajo.

-- Cirugías que no son del tumor (cataratas, vitrectomías...) de los pacientes del registro:
-- se muestran como antecedentes, de solo lectura.
alter table tratamientos add column tumoral boolean not null default true;

create or replace function importando() returns boolean language sql stable as
$$ select coalesce(current_setting('app.importando', true), '') = 'si' $$;

-- La auditoría no registra fila por fila lo que trae una importación.
create or replace function tg_auditoria() returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta text[] := array['version','creado_por','creado_en','modificado_por','modificado_en','anulado_por','anulado_en','anulado_motivo','lote_id',
                       'av_od_dec','av_od_letras','av_od_logmar','av_oi_dec','av_oi_letras','av_oi_logmar'];
  a jsonb; d jsonb; ks text[]; pid uuid; acc text;
begin
  if importando() then return new; end if;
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

-- En la importación, una medición validada conserva lo que trae (validada desde los campos
-- numéricos de Access: sin usuario, con la fecha de la importación).
create or replace function tg_medicion_valid() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if importando() then
    if new.validada and new.valid_en is null then new.valid_en := now(); end if;
    return new;
  end if;
  if new.validada and (tg_op = 'INSERT' or not old.validada) then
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

create or replace function crear_lote(p_nombre text, p_archivo text, p_resumen jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare lid uuid;
begin
  if not es_admin() then raise exception 'SOLO_ADMIN: solo el administrador puede importar'; end if;
  insert into lotes_importacion (nombre, archivo, resumen) values (p_nombre, p_archivo, p_resumen) returning id into lid;
  return lid;
end $$;

-- Inserta un grupo de filas de una tabla. Todas las filas traen las mismas columnas.
create or replace function importar_filas(p_lote uuid, p_tabla text, p_filas jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare cols text; n int;
begin
  if not es_admin() then raise exception 'SOLO_ADMIN: solo el administrador puede importar'; end if;
  if p_tabla not in ('pacientes','lesiones','tratamientos','ecografias','mediciones','consultas','eventos','revision_padron') then
    raise exception 'TABLA_INVALIDA: %', p_tabla;
  end if;
  if not exists (select 1 from lotes_importacion where id = p_lote) then raise exception 'LOTE_INEXISTENTE'; end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then return 0; end if;
  select string_agg(quote_ident(k), ', ') into cols
    from jsonb_object_keys(p_filas->0) k
    where k not in ('lote_id','version','creado_por','creado_en','modificado_por','modificado_en','anulado_por','anulado_en','anulado_motivo')
      and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = p_tabla and c.column_name = k);
  perform set_config('app.importando', 'si', true);
  execute format('insert into %I (%s, lote_id) select %s, $2 from jsonb_populate_recordset(null::%I, $1)', p_tabla, cols, cols, p_tabla)
    using p_filas, p_lote;
  get diagnostics n = row_count;
  perform set_config('app.importando', '', true);
  return n;
end $$;

-- Deshace un lote completo, solo si ninguna de sus filas fue modificada, anulada o tiene
-- registros nuevos colgando (consultas, imágenes, etc. cargadas después).
create or replace function eliminar_lote(p_lote uuid)
returns text language plpgsql security definer set search_path = public as $$
declare t text; n int;
begin
  if not es_admin() then raise exception 'SOLO_ADMIN: solo el administrador puede deshacer una importación'; end if;
  foreach t in array array['pacientes','lesiones','tratamientos','ecografias','mediciones','consultas','eventos','revision_padron'] loop
    execute format('select count(*) from %I where lote_id = $1 and (version > 1 or anulado_en is not null)', t) into n using p_lote;
    if n > 0 then raise exception 'LOTE_EN_USO: hay registros de este lote que ya fueron modificados (%)', t; end if;
  end loop;
  foreach t in array array['lesiones','tratamientos','ecografias','mediciones','consultas','eventos','estudios_sistemicos','imagenes','documentos'] loop
    execute format('select count(*) from %I x join pacientes p on p.id = x.paciente_id
                    where p.lote_id = $1 and x.lote_id is distinct from $1', t) into n using p_lote;
    if n > 0 then raise exception 'LOTE_EN_USO: ya se cargaron datos nuevos en pacientes de este lote (%)', t; end if;
  end loop;
  delete from mediciones where lote_id = p_lote;
  delete from consultas where lote_id = p_lote;
  delete from eventos where lote_id = p_lote;
  delete from ecografias where lote_id = p_lote;
  delete from tratamientos where lote_id = p_lote;
  delete from lesiones where lote_id = p_lote;
  delete from revision_padron where lote_id = p_lote;
  delete from accesos where paciente_id in (select id from pacientes where lote_id = p_lote);
  delete from auditoria where paciente_id in (select id from pacientes where lote_id = p_lote);
  delete from pacientes where lote_id = p_lote;
  update lotes_importacion set resumen = coalesce(resumen, '{}'::jsonb) || jsonb_build_object('deshecho_en', now()) where id = p_lote;
  return 'ok';
end $$;

revoke execute on function crear_lote(text, text, jsonb), importar_filas(uuid, text, jsonb), eliminar_lote(uuid) from public, anon;
grant execute on function crear_lote(text, text, jsonb), importar_filas(uuid, text, jsonb), eliminar_lote(uuid) to authenticated;
