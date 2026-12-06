#!/bin/sh
# Recrea la base local de pruebas con datos ficticios y arranca el servidor de pruebas.
PSQL="psql -h /tmp -p 5433 -U postgres -q -v ON_ERROR_STOP=1"
pkill -f dev/servidor.mjs
$PSQL -c "drop database if exists registro" -c "create database registro" 2>/dev/null
$PSQL -d registro -f dev/auth_local.sql -f supabase/migrations/0001_esquema.sql -f supabase/migrations/0002_alta_paciente.sql -f supabase/migrations/0003_importacion.sql -f supabase/migrations/0004_dropbox_conexion.sql -f supabase/migrations/0005_proteger_originales.sql -f dev/datos_prueba.sql 2>&1 | grep ERROR
rm -rf dev/dropbox_falso
(nohup node dev/servidor.mjs > /tmp/srv.log 2>&1 &)
sleep 1.5
