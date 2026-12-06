-- Los datos tal como venían de Access no se pueden cambiar desde la app, ni siquiera por error
-- o desde otra herramienta con un usuario médico: antes solo los protegía la pantalla.
-- Tampoco se puede pasar un registro de un paciente a otro.
-- Las conexiones directas de mantenimiento (sin usuario de la app) y la importación no se ven afectadas.
create or replace function tg_proteger_originales() returns trigger language plpgsql as $$
declare c text; a jsonb := to_jsonb(old); d jsonb := to_jsonb(new);
begin
  if importando() or coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  foreach c in array tg_argv loop
    if (a -> c) is distinct from (d -> c) then
      if c = 'paciente_id' then raise exception 'ORIGINAL_PROTEGIDO: un registro no se puede pasar a otro paciente'; end if;
      raise exception 'ORIGINAL_PROTEGIDO: el campo % (%) es el dato original y no se puede modificar', c, tg_table_name;
    end if;
  end loop;
  return new;
end $$;

create trigger a0_originales before update on pacientes for each row
  execute function tg_proteger_originales('hc_orig', 'nom_orig', 'iris_orig');
create trigger a0_originales before update on lesiones for each row
  execute function tg_proteger_originales('paciente_id', 'merid_orig', 'motivo_orig');
create trigger a0_originales before update on tratamientos for each row
  execute function tg_proteger_originales('paciente_id', 'ojo_orig', 'id_access', 'access_original', 'tumoral');
create trigger a0_originales before update on ecografias for each row
  execute function tg_proteger_originales('paciente_id', 'ojo_orig', 'id_access', 'access_original');
create trigger a0_originales before update on mediciones for each row
  execute function tg_proteger_originales('paciente_id', 'texto', 'eco_id');
create trigger a0_originales before update on consultas for each row
  execute function tg_proteger_originales('paciente_id', 'hist');
create trigger a0_originales before update on eventos for each row
  execute function tg_proteger_originales('paciente_id', 'orig');
create trigger a0_originales before update on estudios_sistemicos for each row
  execute function tg_proteger_originales('paciente_id');
create trigger a0_originales before update on imagenes for each row
  execute function tg_proteger_originales('paciente_id');
create trigger a0_originales before update on documentos for each row
  execute function tg_proteger_originales('paciente_id');
