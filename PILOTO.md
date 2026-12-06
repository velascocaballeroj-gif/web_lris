# Piloto de esquí — guía de puesta en marcha

En el piloto, la web guarda los datos en una base de datos compartida (Supabase, servidores en Fráncfort). Así lo que registra el entrenador lo ves tú al momento. Cada persona entra con su email y su contraseña.

**Usad solo nombres ficticios mientras dure el piloto.**

La demo con datos inventados sigue disponible añadiendo `?demo` a la dirección: `https://velascocaballeroj-gif.github.io/web_lris/?demo`

---

## 1. Crear el proyecto en Supabase (unos 5 minutos)

1. Entra en <https://supabase.com> y crea una cuenta. El plan **Free** es suficiente.
2. Pulsa **New project**:
   - **Name:** `le-regent-sports-hub`
   - **Database password:** una contraseña larga. Guárdala, aunque la web no la necesita.
   - **Region:** **Central EU (Frankfurt)**
3. Espera 1–2 minutos a que el proyecto esté listo.

## 2. Crear la base de datos

1. En el menú de la izquierda, abre **SQL Editor** y pulsa **New query**.
2. Abre el archivo [`supabase/schema.sql`](supabase/schema.sql) de este repositorio, copia todo su contenido y pégalo en el editor.
3. Al final del texto, sustituye `ADMIN_EMAIL_HERE` por **tu email**.
4. Pulsa **Run**. Debe aparecer *Success*.

## 3. Ajustar la seguridad del acceso

En **Authentication**:

1. En **Sign In / Providers** (o **Settings**, según la versión), **desactiva "Allow new users to sign up"**. Así solo pueden entrar las cuentas que crees tú.
2. En **URL Configuration**:
   - **Site URL:** `https://velascocaballeroj-gif.github.io/web_lris/`
   - Añade esa misma dirección en **Redirect URLs**. Se usa para el enlace de "¿Olvidaste tu contraseña?".

## 4. Crear las tres cuentas

En **Authentication → Users → Add user → Create new user**, crea:

| Cuenta | Email | Contraseña |
|---|---|---|
| Tú (administrador) | el mismo email del paso 2 | la que quieras |
| Entrenador | su email | una provisional |
| Alumno piloto | un email | una provisional |

Marca **"Auto Confirm User"** en las tres.

> Si usas Gmail, no hace falta tener tres buzones. Puedes usar alias como `tuemail+entrenador@gmail.com` y `tuemail+alumno@gmail.com`: todo llega a tu bandeja.

## 5. Conectar la web con Supabase

1. En **Project Settings → API Keys** (o **API**), copia:
   - la **Project URL**, que tiene esta forma: `https://xxxx.supabase.co`
   - la clave **anon / public** (o *publishable*).

   Estas dos claves pueden ser públicas: los datos los protegen las reglas del paso 2 y el inicio de sesión. **No copies nunca la clave `service_role` / *secret*.**
2. Pásale ambas a Claude, o edita tú [`js/config.js`](js/config.js) en GitHub (icono del lápiz) y rellena:
   ```js
   export const SUPABASE_URL = 'https://xxxx.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJ...';
   ```
   Guarda con **Commit changes**. La web se actualiza en 1–2 minutos.

## 6. Primer inicio de sesión (tú)

1. Abre `https://velascocaballeroj-gif.github.io/web_lris/` y entra con tu email.
2. Aparece el **asistente de configuración**. Rellena:
   - las fechas de la temporada;
   - los clubes de esquí que quieres crear;
   - el entrenador y el alumno piloto, con nombres ficticios y **los mismos emails del paso 4**.
3. Pulsa **Create pilot**.

## 7. Entrenador y alumno

Pásales la dirección de la web, su email y su contraseña provisional. En el móvil pueden usar "Añadir a pantalla de inicio" para abrirla como una app.

## 8. Durante el piloto

- **Más esquiadores (ficticios):** en *Students → Import CSV* hay una plantilla. La columna `clubs` los inscribe directamente en el club (por ejemplo `Ski Racing Squad`). Si les pones `email` y les creas cuenta en el paso 4, también pueden entrar.
- **Horarios reales:** en *Sports Clubs → (club) → Edit*. Para un solo día, abre la sesión y usa *Change / cancel*.
- **Competiciones:** en *Competitions → New competition*. Después, en *Selection & roster*, se convoca a los alumnos.
- **Copia de seguridad:** una vez por semana, *Settings → Data & privacy → Download backup*. El plan gratuito no guarda copias automáticas.
- **Pausa del plan gratuito:** si el proyecto pasa una semana sin usarse, Supabase lo pausa. Se reactiva desde su panel con **Restore**.

## Quién ve qué

| | Ve | Puede modificar |
|---|---|---|
| Administrador | Todo | Todo, incluidas las cuentas |
| Entrenador | Todo el programa | Listas, convocatorias, resultados, clubes |
| Alumno | Sus clubes, horarios, competiciones, asistencia y avisos | Solo sus avisos de ausencia |

Estos permisos se aplican en el servidor (reglas de `schema.sql`), no solo en la pantalla.
