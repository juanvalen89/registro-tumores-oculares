-- Alta de un paciente con su lesión, medición inicial, tratamiento y ecografía inicial en un solo paso:
-- o se guarda todo o no se guarda nada. Corre con los permisos del usuario que la llama.
create function alta_paciente(pac jsonb, les jsonb, med jsonb default null, trat jsonb default null, eco jsonb default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  pid uuid := gen_random_uuid();
  eid uuid;
  base jsonb := jsonb_build_object('version', 1, 'creado_en', now(), 'paciente_id', pid);
begin
  insert into pacientes select * from jsonb_populate_record(null::pacientes,
    jsonb_build_object('estado', 'Confirmada') || jsonb_strip_nulls(pac) || base || jsonb_build_object('id', pid));
  if les is not null then
    insert into lesiones select * from jsonb_populate_record(null::lesiones, les || base || jsonb_build_object('id', gen_random_uuid()));
  end if;
  if eco is not null then
    eid := gen_random_uuid();
    insert into ecografias select * from jsonb_populate_record(null::ecografias,
      jsonb_build_object('primera', true) || eco || base || jsonb_build_object('id', eid));
  end if;
  if med is not null then
    insert into mediciones select * from jsonb_populate_record(null::mediciones,
      jsonb_build_object('validada', true, 'descartada', false) || med || base || jsonb_build_object('id', gen_random_uuid(), 'eco_id', eid));
  end if;
  if trat is not null then
    insert into tratamientos select * from jsonb_populate_record(null::tratamientos, trat || base || jsonb_build_object('id', gen_random_uuid()));
  end if;
  return pid;
end $$;
revoke execute on function alta_paciente(jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function alta_paciente(jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
