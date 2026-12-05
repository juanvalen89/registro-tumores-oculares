# Registro de tumores oculares

Aplicación web para el registro de pacientes con melanoma y nevus de coroides, cuerpo ciliar e iris.
Reemplaza la base de Access. Uso interno del equipo médico.

## Cómo está armada

| Parte | Dónde vive | Costo |
|---|---|---|
| Aplicación (lo que se ve en el navegador) | Cloudflare Pages | gratis |
| Base de datos, usuarios y permisos | Supabase (São Paulo), plan gratuito | gratis |
| Imágenes y documentos | Dropbox de los médicos, por la API oficial | lo que ya pagan |
| Copia de seguridad cifrada, todas las noches | GitHub Actions → Dropbox | gratis |

- `src/`: la aplicación (JavaScript sin framework, empaquetada con Vite).
- `supabase/migrations/`: tablas, permisos (RLS), auditoría, control de versiones y revisiones de consultas.
- `supabase/functions/dropbox/`: único puente con Dropbox. La clave nunca llega al navegador; los archivos se abren con enlaces temporales y nunca se crean enlaces compartidos.
- `.github/workflows/backup.yml`: copia nocturna cifrada (AES-256) a Dropbox.
- `dev/`: herramientas para probar en una computadora con una base local y datos ficticios. No se usan en producción.

## Reglas que la base hace cumplir

- Nada se borra: los registros se anulan (solo el administrador) con motivo, usuario y fecha.
- Cada alta, edición y anulación queda en `auditoria` con usuario, hora, y el antes y el después.
- Cada registro tiene número de versión: si dos médicos editan lo mismo, el segundo ve las dos versiones antes de guardar.
- Las consultas guardan cada versión anterior completa (`consulta_revisiones`).
- Los textos originales de Access se conservan en columnas `*_orig` y `access_original`, de solo lectura.

## Probar en una computadora

```sh
npm install
./dev/reiniciar_local.sh        # base local con datos ficticios + servidor de pruebas
printf 'VITE_SUPABASE_URL=http://localhost:8787\nVITE_SUPABASE_ANON_KEY=local\n' > .env.local
npm run dev                     # usuario juan@prueba.test, clave prueba12345
psql -h /tmp -p 5433 -U postgres -d t1 -f dev/prueba_bd.sql   # pruebas de permisos (base vacía con el esquema)
```
