-- Pruebas de permisos, auditoría y versiones (base local). Cada bloque falla con ASSERT si algo no anda.
\set ON_ERROR_STOP on
insert into auth.users (id,email) values ('00000000-0000-0000-0000-000000000001','admin@test'),('00000000-0000-0000-0000-000000000002','med@test'),('00000000-0000-0000-0000-000000000003','ajeno@test');
insert into perfiles values ('00000000-0000-0000-0000-000000000001','Admin Prueba','admin',true),('00000000-0000-0000-0000-000000000002','Médico Prueba','medico',true);
set role authenticated;
-- médico
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}',false);
insert into pacientes (id,hc,ape,nom) values ('10000000-0000-0000-0000-000000000001','900001','PRUEBA','Uno');
insert into consultas (id,paciente_id,fecha,av_od,av_oi,conducta) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2026-01-01','0,4-2','4/10','Control');
do $$ declare r consultas; n int; begin
  select * into r from consultas; assert r.av_od_dec=0.4 and r.av_od_letras=-2 and r.av_od_logmar=0.40 and r.av_oi_dec=0.4, 'av';
  assert r.creado_por='00000000-0000-0000-0000-000000000002' and r.version=1,'meta';
  update consultas set conducta='Otra' where id=r.id and version=1; get diagnostics n=row_count; assert n=1;
  update consultas set conducta='Vieja' where id=r.id and version=1; get diagnostics n=row_count; assert n=0,'versión vieja no debe pisar';
  select count(*) into n from consulta_revisiones; assert n=1,'revisión';
  assert (select snap->>'conducta' from consulta_revisiones)='Control';
  assert (select version from consultas)=2;
  begin update consultas set anulado_motivo='x' where id=r.id; assert false,'médico no anula'; exception when raise_exception then null; end;
  begin delete from consultas; assert false,'no se borra'; exception when insufficient_privilege then null; end;
  begin insert into pacientes (hc,ape,nom) values ('900001','DUP','Dos'); assert false,'HC duplicada'; exception when unique_violation then null; end;
  begin update auditoria set accion='x'; assert false; exception when insufficient_privilege then null; end;
  select count(*) into n from auditoria; assert n=3, 'auditoría '||n;
  assert (select campos from auditoria where accion='edición')=array['conducta'];
  assert (select usuario_nombre from auditoria limit 1)='Médico Prueba';
  insert into mediciones (paciente_id,fecha,alt,validada) values (r.paciente_id,'2026-01-01',3.2,true);
  assert (select valid_por from mediciones)='00000000-0000-0000-0000-000000000002';
  insert into accesos (paciente_id) values (r.paciente_id);
end $$;
-- admin anula
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',false);
do $$ declare n int; begin
  begin update consultas set anulado_motivo=' '; assert false; exception when raise_exception then null; end;
  update consultas set anulado_motivo='paciente equivocado'; get diagnostics n=row_count; assert n=1;
  assert (select anulado_por from consultas)='00000000-0000-0000-0000-000000000001';
  begin update consultas set conducta='z'; assert false,'anulado no se edita'; exception when raise_exception then null; end;
  assert (select count(*) from auditoria where accion='anulación')=1;
end $$;
-- usuario sin perfil: no ve nada ni escribe
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","role":"authenticated"}',false);
do $$ begin
  assert (select count(*) from pacientes)=0,'ajeno no ve';
  assert (select count(*) from auditoria)=0;
  begin insert into pacientes (hc,ape,nom) values ('900002','X','Y'); assert false; exception when insufficient_privilege then null; end;
end $$;
-- anónimo
reset role; set role anon; select set_config('request.jwt.claims','{"role":"anon"}',false);
do $$ begin begin perform 1 from pacientes; assert false; exception when insufficient_privilege then null; end; end $$;
reset role;
select 'PRUEBAS OK' as resultado;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}',false);
do $$ declare pid uuid; begin
  pid := alta_paciente('{"hc":"900050","ape":"ALTA","nom":"Prueba","dni":null}','{"ojo":"OD","dx":"Melanoma","fdx":"2026-02-01"}','{"fecha":"2026-02-01","alt":3.5,"fuente":"Carga manual"}',null,'{"fecha":"2026-02-01","hal_forma":"Domo"}');
  assert (select estado from pacientes where id=pid)='Confirmada';
  assert (select validada and valid_por is not null and eco_id is not null from mediciones where paciente_id=pid);
  assert (select count(*) from auditoria where paciente_id=pid)=4;
  begin perform alta_paciente('{"hc":"900050","ape":"OTRA","nom":"Vez"}','{"ojo":"OD"}'); assert false; exception when unique_violation then null; end;
  assert (select count(*) from lesiones l join pacientes p on p.id=l.paciente_id where p.ape='OTRA')=0;
end $$;
reset role;
select 'ALTA OK' as resultado;
