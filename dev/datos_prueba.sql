-- Datos FICTICIOS mínimos para la verificación técnica local. No se cargan en la base real.
insert into auth.users (id,email,clave) values
 ('00000000-0000-0000-0000-0000000000a1','juan@prueba.test','prueba12345'),
 ('00000000-0000-0000-0000-0000000000a2','arturo@prueba.test','prueba12345'),
 ('00000000-0000-0000-0000-0000000000a3','pablo@prueba.test','prueba12345'),
 ('00000000-0000-0000-0000-0000000000a4','ajeno@prueba.test','prueba12345');
insert into perfiles values
 ('00000000-0000-0000-0000-0000000000a1','Juan Valenzuela','admin',true),
 ('00000000-0000-0000-0000-0000000000a2','Arturo Irarrazaval','medico',true),
 ('00000000-0000-0000-0000-0000000000a3','Pablo Cazón','medico',true);
insert into pacientes (id,hc,ape,nom,dni,nac,sexo,iris,estado,obs,hc_orig,nom_orig,iris_orig) values
 ('a0000000-0000-0000-0000-000000000001','900112','FERREYRA','Marta Inés','99.412.305','1958-04-17','Femenino','Celeste','Confirmada','Hipertensa.','900112 ver eco','Ferreyra Marta','c'),
 ('a0000000-0000-0000-0000-000000000002','900127','QUIROGA','Héctor Daniel','99.087.661','1949-11-02','Masculino','Marrón','Confirmada',null,'900127','Quiroga Hector','m'),
 ('a0000000-0000-0000-0000-000000000003','900131','GÓMEZ','Ana María','99.230.118','1971-08-29','Femenino','Verde','Pendiente',null,'900131','Gomez Ana','v'),
 ('a0000000-0000-0000-0000-000000000004','900145','LUNA','Raúl','99.551.902','1955-01-11','Masculino','Marrón','Confirmada',null,'900145','Luna Raul','m');
insert into lesiones (paciente_id,ojo,dx,loc,merid,fdx,medico,merid_orig,motivo_orig,fr_pn,fr_lsr,fr_grosor,fr_sint,fr_no) values
 ('a0000000-0000-0000-0000-000000000001','OD','Melanoma','Coroides','T SUP','2023-03-02','Juan Valenzuela','t sup','Melanoma coroides','Sí','Sí','Sí','Sí','No'),
 ('a0000000-0000-0000-0000-000000000002','OI','Melanoma','Cuerpo ciliar','N INF','2021-05-04','Arturo Irarrazaval','n inf cc','Mel cuerpo ciliar',null,null,null,null,null),
 ('a0000000-0000-0000-0000-000000000003','OI','Nevus','Coroides','M','2022-02-14','Pablo Cazón','m','nevus','No','No','No','No','No'),
 ('a0000000-0000-0000-0000-000000000004','OD','Melanoma','Coroides','N','2019-06-03','Juan Valenzuela','n','melanoma',null,null,null,null,null);
insert into tratamientos (paciente_id,fecha,tipo,proc,ojo,ojo_orig,deriv,edad,av_ini,av_max,result,complic,observ,id_access,isotopo,diam,modelo,d_apex,d_esc,horas,f_retiro,fisico,ind_enucl) values
 ('a0000000-0000-0000-0000-000000000001','2023-03-14','Placa I125','Placa I125 + SA (RL)','OD','d','Dra. Benítez','64','0,6-1','0,8','regresión','Catarata subcapsular posterior (2025)','Placa 16 mm','4123','I-125',16,'COMS 16',85,312,96,'2023-03-18','Lic. P. Sosa',null),
 ('a0000000-0000-0000-0000-000000000002','2021-05-20','Placa I125','Placa I125','OI','i','Dr. Ocampo','71','0,5','0,6','recidiva',null,null,'3877','I-125',18,'COMS 18',85,null,null,null,null,null),
 ('a0000000-0000-0000-0000-000000000002','2024-09-03','Enucleación','Enucleación','OI','i',null,'74','cd',null,null,null,null,'4410',null,null,null,null,null,null,null,null,'recidiva marginal con crecimiento'),
 ('a0000000-0000-0000-0000-000000000004','2019-06-17','TTT','TTT','OD','d','Dr. Ocampo','64','0,9','1,0','cicatriz plana',null,null,'3302',null,null,null,null,null,null,null,null,null);
insert into ecografias (id,paciente_id,fecha,ojo,ojo_orig,dr,cod_orig,primera,informe,id_access,hal_reflect,hal_excav,hal_dr,hal_extra,hal_forma) values
 ('e0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','2023-03-02','OD','d','JV','ml mc',true,'Lesión sólida en domo en coroides temporal superior OD de 4,6 x 10,2 x 8,7 mm, reflectividad interna baja, excavación coroidea presente, DR seroso inferior.','7001','Baja','Sí','Sí','No','Domo'),
 ('e0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','2026-11-20','OD','d','JV','ml ctrl',false,'Lesión aplanada de 2,3 x 8,6 x 7,4 mm, reflectividad alta, sin cambios.','7002',null,null,null,null,null),
 ('e0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000002','2021-05-04','OI','i','AI','ml cc',true,'Masa de cuerpo ciliar nasal inferior OI, 6,8 x 13,5 x 11,0 mm, forma de hongo.','7003','Baja','Sí','Sí','No','Hongo');
insert into mediciones (paciente_id,fecha,alt,bmay,bmen,dno,fuente,texto,validada,valid_por,valid_en) values
 ('a0000000-0000-0000-0000-000000000001','2023-03-02',4.6,10.2,8.7,3.1,'Tratamiento · inicial','Altura inic 4,6 · Base 10,2',true,'00000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000001','2023-07-10',4.1,10.0,8.5,3.1,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000001','2024-08-20',2.9,9.1,7.8,3.2,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a2','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000001','2026-06-03',2.4,8.7,7.4,3.3,'Tratamiento · último control',null,true,'00000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000001','2026-11-20',2.3,8.6,7.4,null,'Ecografía (extraída)','Lesión aplanada de 2,3 x 8,6 x 7,4 mm, reflectividad alta, sin cambios.',false,null,null),
 ('a0000000-0000-0000-0000-000000000002','2021-05-04',6.8,13.5,11.0,8.2,'Tratamiento · inicial',null,true,'00000000-0000-0000-0000-0000000000a2','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000002','2023-05-22',5.0,13.0,10.6,null,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a2','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000002','2024-08-12',7.1,14.6,12.0,null,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a2','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000003','2022-02-14',1.4,5.2,4.6,4.0,'Carga manual',null,true,'00000000-0000-0000-0000-0000000000a3','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000003','2025-03-10',1.5,5.4,4.7,3.9,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a3','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000004','2019-06-03',2.8,7.9,6.5,1.2,'Tratamiento · inicial',null,true,'00000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000004','2022-07-11',1.9,7.4,6.2,1.3,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('a0000000-0000-0000-0000-000000000004','2026-10-05',2.6,7.8,6.6,1.3,'Ecografía (extraída)',null,true,'00000000-0000-0000-0000-0000000000a1','2026-12-01');
insert into consultas (paciente_id,fecha,medico,ojo,av_od,av_oi,pio_od,pio_oi,fo_od,oct_od,conducta,prox,complic) values
 ('a0000000-0000-0000-0000-000000000001','2023-03-02','Juan Valenzuela','OD','0,6-1','1,0','15','14','Lesión pigmentada elevada temporal superior, pigmento naranja, DR seroso inferior','Líquido subretinal sobre la lesión','Placa I125. Pedir estadificación sistémica.','2023-03-14',null),
 ('a0000000-0000-0000-0000-000000000001','2025-05-12','Pablo Cazón','OD','0,4-2','1,0','17','16','Exudados duros y hemorragias','Edema macular leve','Anti-VEGF intravítreo','2025-08-12','Retinopatía por radiación grado 2'),
 ('a0000000-0000-0000-0000-000000000001','2026-11-20','Juan Valenzuela','OD','0,5','1,0','14','15','Lesión cicatrizal plana','Sin edema','Control en 6 meses','2027-05-20',null),
 ('a0000000-0000-0000-0000-000000000002','2024-08-12','Arturo Irarrazaval','OI','0,8','cd','15','24',null,null,'Enucleación','2024-09-03',null),
 ('a0000000-0000-0000-0000-000000000003','2025-03-10','Pablo Cazón','OI','1,0','1,0','14','13',null,null,'Estable. Control anual','2026-03-10',null),
 ('a0000000-0000-0000-0000-000000000004','2022-07-11','Juan Valenzuela','OD','0,8','1,0','15','16',null,null,'Control anual','2023-07-11',null);
insert into eventos (paciente_id,tipo,val,fecha,detalle,orig) values
 ('a0000000-0000-0000-0000-000000000001','Retinopatía por radiación','Sí','2025-05-12','Grado 2','si G2'),
 ('a0000000-0000-0000-0000-000000000001','Recidiva','No',null,null,'no'),
 ('a0000000-0000-0000-0000-000000000002','Recidiva','Sí','2024-08-12','Marginal','si 8/24'),
 ('a0000000-0000-0000-0000-000000000002','Enucleación','Sí','2024-09-03','Por recidiva','si rec 3/9/24');
insert into estudios_sistemicos (paciente_id,fecha,estudio,resultado,prox) values
 ('a0000000-0000-0000-0000-000000000001','2026-05-20','Ecografía hepática','Normal','2026-11-20');
insert into revision_padron (txt,a,b) values ('La HC 900131 aparece con dos nombres en Access','GÓMEZ, Ana María (Cirugía, Id 3990)','GOMEZ, Ana (Ecografía, Id 7412)');
