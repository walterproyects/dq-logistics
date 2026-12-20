# DQ-Logistics

Aplicación web para cargar, consultar y analizar los pedidos de entrega de DQ-Logistics. El usuario sube el Excel de pedidos, el sistema lo valida y lo guarda en PostgreSQL, y desde ahí se consultan los pedidos, se exportan a Excel y se miran los indicadores de entrega en un dashboard.

---

## 1. Qué hace

| Pantalla | Ruta | Quién entra | Para qué sirve |
| --- | --- | --- | --- |
| Login | `/login` | Todos | Inicio de sesión con correo y contraseña |
| Proyecciones y analítica | `/dashboard` | `admin`, `employee` | Indicadores de entrega, filtros por clic y comparación con las metas |
| Cargar archivo | `/cargar` | `admin`, `employee` | Sube el Excel de pedidos, muestra el avance, los duplicados y el historial de cargas |
| Pedidos | `/pedidos` | `admin`, `employee` | Lista paginada con filtros y descarga a Excel |
| Usuarios | `/usuarios` | solo `admin` | Crear usuarios, activar o desactivar, restablecer contraseña y desbloquear |

Hay dos roles: `admin` (Administrador) y `employee` (Empleado). El menú lateral solo muestra lo que corresponde al rol, y el servidor vuelve a comprobarlo en cada pantalla y en cada API.

---

## 2. Tecnologías

| Parte | Tecnología |
| --- | --- |
| Aplicación | Next.js 16 (App Router, Turbopack), React 19, TypeScript |
| Interfaz | MUI 9, MUI X Charts y Data Grid |
| Base de datos | PostgreSQL 18 en Azure Database for PostgreSQL (servidor flexible) |
| Acceso a datos | Drizzle ORM y `pg` |
| Validación | Zod |
| Seguridad | `bcryptjs` (contraseñas) y `jose` (JWT) |
| Excel | Lectura propia con `yauzl` y `saxes`; exportación con `exceljs` |
| Despliegue | Docker (`output: "standalone"`) y GitHub Actions hacia GHCR |

---

## 3. Estructura del código

```
src/
├── app/                              # Rutas de Next.js
│   ├── (auth)/login/                 # Pantalla de login
│   ├── (dashboard)/                  # Pantallas con sesión: dashboard, cargar, pedidos, usuarios
│   └── api/                          # Endpoints HTTP (ver sección 8)
├── modules/
│   ├── auth/                         # Login, bloqueo por intentos, sesión
│   ├── dashboard/                    # Indicadores, gráficos y su consulta SQL
│   ├── orders/                       # Carga, consulta y exportación de pedidos
│   └── users/                        # Administración de usuarios
└── shared/
    ├── db/                           # Conexión, esquema, migraciones y seed
    ├── files/xlsx-reader.ts          # Lector de .xlsx por partes
    └── security/                     # Hash de contraseñas, JWT y sesión
```

Cada módulo sigue las mismas capas, de afuera hacia adentro:

| Capa | Responsabilidad |
| --- | --- |
| `app/api/` | Recibe la petición HTTP, valida la entrada y responde |
| `services/` | Ejecuta el flujo completo (por ejemplo, la importación) |
| `repositories/` | Único lugar con consultas SQL |
| `domain/` | Reglas puras y tipos, sin acceso a la base |
| `components/` | Pantallas y componentes de React |

---

## 4. Puesta en marcha

### 4.1 Requisitos

- Node.js 20 o superior y npm
- Acceso a una base PostgreSQL (la de Azure descrita en la sección 5)
- `psql` es opcional, pero útil para verificar la conexión

### 4.2 Variables de entorno

Se leen de archivos `.env*` en la raíz. Ninguno se sube a git (`.env*` está en `.gitignore`).

| Variable | Descripción |
| --- | --- |
| `DATABASE_URL` | Cadena de conexión: `postgresql://USUARIO:CLAVE@HOST:5432/dq_logistics?sslmode=verify-full` |
| `DATABASE_SSL` | `true` para exigir SSL con verificación de certificado (obligatorio en Azure). `false` solo en bases locales |
| `JWT_SECRET` | Secreto para firmar las sesiones. Debe ser largo y aleatorio |

Si la clave tiene caracteres especiales (`@`, `#`, `/`, `:`), hay que codificarlos en la URL (por ejemplo `@` pasa a `%40`).

Archivos que usa el proyecto:

| Archivo | Uso |
| --- | --- |
| `.env.prod` | Lo cargan `npm run dev`, `npm run db:seed` y `drizzle.config.ts` |
| `.env.local` | Lo lee Next.js al arrancar |
| `.env.test` | Reservado para pruebas |

> **Atención:** `npm run dev` carga `.env.prod`. Si ese archivo apunta a la base de producción, el desarrollo local escribe en producción. Para trabajar con datos de prueba conviene una base aparte.

### 4.3 Comandos

```bash
npm install
npx drizzle-kit generate     # genera SQL si cambió el esquema (src/shared/db/schema)
npx drizzle-kit migrate      # aplica las migraciones a la base
npm run db:seed              # crea los roles y el usuario administrador inicial
npm run dev                  # http://localhost:3000
npm run build && npm start   # modo producción
npm run lint
```

---

## 5. Base de datos

Servidor: `dbdqlogisticsprd` (Azure Database for PostgreSQL, servidor flexible, Canadá Central, PostgreSQL 18, B2s con 2 núcleos virtuales, 4 GiB de RAM y 32 GiB de almacenamiento). Base de datos: `dq_logistics`.

### 5.1 Acceso desde el exterior

Azure bloquea el puerto 5432 salvo para las IP permitidas. Si una conexión da `Connection timed out`:

1. En el portal, abrir el servidor y entrar a **Redes**.
2. Verificar que **Acceso público** esté habilitado.
3. Pulsar **Agregar dirección IP del cliente actual** y guardar. Esperar uno o dos minutos.

No usar el rango `0.0.0.0 - 255.255.255.255`. Si la IP del equipo cambia, hay que actualizar la regla. Un servicio de hosting externo necesita que se permitan sus IP de salida.

Para probar la conexión:

```bash
psql "postgresql://USUARIO:CLAVE@dbdqlogisticsprd.postgres.database.azure.com:5432/dq_logistics?sslmode=require" -c "\dt"
```

### 5.2 Tablas

| Tabla | Contenido |
| --- | --- |
| `roles` | Catálogo de roles (`admin`, `employee`) |
| `users` | Usuarios, hash bcrypt, rol, intentos fallidos y bloqueo |
| `orders` | Un pedido por fila. Clave primaria: `id_paquete`. Índices por `fecha_filtro` y GIN sobre `observaciones` |
| `import_batches` | Historial de cargas: archivo, usuario, estado (`processing`, `completed`, `failed`), filas leídas, inicio y fin |

El esquema está en `src/shared/db/schema/` y las migraciones generadas en `src/shared/db/migrations/`. `drizzle.config.ts` apunta a `.env.prod`.

### 5.3 Seed

`npm run db:seed` crea los roles `admin` y `employee` y un usuario administrador. Sus datos están en `src/shared/db/seed.ts`. **Hay que cambiar esa contraseña antes de producción.** El seed se puede repetir sin duplicar datos, pero no actualiza un usuario que ya existe.

### 5.4 Vaciar los pedidos (solo pruebas)

```sql
TRUNCATE TABLE orders, import_batches RESTART IDENTITY;
```

No toca `users` ni `roles`. No se puede deshacer.

---

## 6. Autenticación y usuarios

### 6.1 Login

```
LoginForm → POST /api/auth/login { email, password }
  1. Valida el cuerpo con Zod
  2. Busca el usuario por correo (con su rol)
  3. Si no existe, compara contra un hash falso para tardar igual y responde 401
  4. Si está inactivo, responde 401
  5. Si está bloqueado, responde 423
  6. Compara la contraseña con bcrypt
  7. Si falla, suma un intento; al quinto bloquea la cuenta 15 minutos
  8. Si acierta, limpia los intentos, guarda last_login_at y firma el JWT
→ 200 con { user } y la cookie dq_session; el formulario redirige a /dashboard
```

| Código | Cuándo |
| --- | --- |
| 200 | Login correcto |
| 400 | Datos inválidos |
| 401 | Correo o contraseña incorrectos, o usuario inactivo (mismo mensaje en ambos casos para no revelar qué correos existen) |
| 423 | Cuenta bloqueada temporalmente |
| 500 | Error inesperado |

### 6.2 Sesión

Cookie `dq_session`: `httpOnly`, `sameSite=lax`, `secure` en producción, duración de 8 horas. El JWT lleva `sub` (id del usuario) y `role`. `POST /api/auth/logout` borra la cookie. Las pantallas del dashboard redirigen a `/login` sin sesión válida, y cada API protegida llama a `getSession()`.

### 6.3 Administración de usuarios (`/usuarios`, solo `admin`)

| Acción | Endpoint |
| --- | --- |
| Listar usuarios | `GET /api/users` |
| Crear usuario | `POST /api/users` (nombre, correo, contraseña de 8 a 72 caracteres, rol) |
| Activar o desactivar | `PATCH /api/users/[id]` con `{ "action": "setActive" }` |
| Restablecer contraseña | `PATCH /api/users/[id]` con `{ "action": "resetPassword" }` (también quita el bloqueo) |
| Desbloquear | `PATCH /api/users/[id]` con `{ "action": "unlock" }` |

Reglas: nadie puede desactivar su propia cuenta, siempre debe quedar al menos un administrador activo, y no puede haber dos usuarios con el mismo correo (sin distinguir mayúsculas).

---

## 7. Carga de pedidos

### 7.1 Qué ve el usuario

Sube un `.xlsx` (hasta 500 MB) en `/cargar`. La pantalla muestra el avance y, al terminar, un resumen: filas leídas, pedidos nuevos, actualizados, repetidos en el archivo, rechazados, teléfonos observados y meses encontrados. Si un pedido ya existe, se actualiza. Debajo queda el historial de cargas.

### 7.2 Qué pasa por dentro

1. **Recepción** (`POST /api/orders/import`): comprueba la sesión y el formato, reserva el único turno de carga y guarda el archivo en una carpeta temporal por partes, sin cargarlo en memoria. Si ya hay una carga en curso, responde 409.
2. **Registro:** crea una fila en `import_batches` y responde `202`. El procesamiento sigue en segundo plano y la pantalla consulta el avance con `GET /api/orders/import`.
3. **Lectura** (`shared/files/xlsx-reader.ts`): abre el ZIP del `.xlsx` y recorre la primera hoja con un parser SAX, una fila a la vez.
4. **Validación** (`domain/order-row.ts`): exige las 15 columnas `ID_PAQUETE, COD_PAQUETE, CLIENTE, FECHA_FILTRO, ESTADO_ACTUAL, DIFERENCIA_DIAS, N_INTENTOS_ENTREGA, MOTIVO_FALLIDO1, MOTIVO_FALLIDO2, DEPARTAMENTO, PROVINCIA, DISTRITO, TIPO_UBIGEO, COMPRADOR, TELEFONO_COMPRADOR`. Solo se rechaza una fila sin `ID_PAQUETE`. Lo demás se guarda y se marca en `observaciones` (sin cliente, teléfono vacío o inválido, sin ubicación, sin fecha, sin estado, sin intentos, texto recortado). Un celular válido tiene 9 dígitos y empieza con 9; se acepta el prefijo 51.
5. **Duplicados:** si un `id_paquete` se repite dentro del archivo gana la última fila, salvo que llegue sin cliente y la anterior sí lo tuviera. Las filas sin cliente esperan al final por si llega una completa.
6. **Escritura:** se agrupan 2.000 filas y cada grupo se guarda con un único `INSERT ... ON CONFLICT DO UPDATE`. Hasta 3 grupos se escriben a la vez (`CONCURRENCY` en `import.service.ts`), y un `id_paquete` nunca va en dos escrituras simultáneas.
7. **Cierre:** se marca la carga como completada o fallida, se borra el archivo temporal y se libera el turno. Si falla, se puede volver a subir el archivo sin duplicar pedidos.

### 7.3 Cómo se guarda cada grupo

El grupo viaja como **un solo JSON** y PostgreSQL lo convierte en filas con `jsonb_to_recordset` (`orders.repository.ts`). Armar el `INSERT` con Drizzle para 2.000 filas son 34.000 parámetros y consumía ~164 ms de CPU por grupo en Node, el mismo hilo que lee el Excel. Con el JSON baja a ~4 ms. Las columnas se toman del esquema, así que no se desincronizan si se agregan columnas.

### 7.4 Rendimiento medido

Archivo de 1.000.000 de filas (265 MB), con la base en Azure B2s y la app en un equipo local:

| Versión | Tiempo de procesamiento |
| --- | --- |
| Lectura y escritura en serie | ~7 min |
| Escrituras en paralelo | ~3 min 25 s |
| Escrituras en paralelo y bloque en JSON | **~2 min 43 s** |

Con esa carga la CPU de Azure quedó en ~13 % y los IOPS del disco en ~7 %, así que la base va holgada. Lo que más pesa ahora es leer y validar el Excel en Node. La consola del servidor imprime al terminar una línea con las filas, los bloques y los tiempos, útil para comparar cargas:

```
Carga terminada: 1000000 filas, 501 bloques, 163.1 s en total, 170.2 s acumulados en la base (concurrencia 3)
```

### 7.5 Límites conocidos

- El estado de la carga vive en memoria: solo sirve con una instancia de la aplicación y se pierde al reiniciar. Una carga que quedó "processing" tras un reinicio aparece como interrumpida en el historial.
- Solo se lee la primera hoja del libro.
- Subir otra carga mientras hay una en curso devuelve 409.

---

## 8. Consulta y exportación de pedidos

`/pedidos` muestra 50 pedidos por página con filtros combinables: mes, cliente, distrito (se compara `departamento|provincia|distrito`, porque hay distritos con el mismo nombre), motivo de fallo, observación y una búsqueda por ID o código de paquete. Las listas de opciones se recalculan con los demás filtros elegidos.

`GET /api/orders/export` genera un `.xlsx` con los pedidos filtrados. Lee la base con un cursor por bloques y escribe en un archivo temporal en streaming, sin cargar todo en memoria, y parte en varias hojas si pasa de 1.048.575 filas.

---

## 9. Dashboard

Los indicadores se calculan en SQL sobre `orders` y se filtran haciendo clic en los gráficos (periodo, cliente, distrito, motivo o categoría). Cada gráfico aplica todos los filtros menos el suyo, para poder cambiar de opción.

| Concepto | Definición |
| --- | --- |
| Entregado | Estado `Despacho/Entregado` |
| Con fallo | Más de 1 intento, o un motivo de fallo registrado |
| Observado | Pedido con datos incompletos o inválidos |
| Reintentos | Intentos adicionales al primero |
| Meta del contrato | 95 %: por debajo hay penalidades |
| Meta interna | 97 % |
| Costo por reintento | USD 3 de referencia (rango 2,5 a 3,5) |

Los motivos de fallo se agrupan en `Calidad de datos`, `Cliente` y `Operativo`; lo que no figura queda como `Sin clasificar`. El ranking de distritos por tasa de fallo y la comparación con el mes anterior solo consideran grupos con al menos 100 pedidos, porque con menos un porcentaje engaña. Las categorías y metas están en `modules/dashboard/domain/dashboard.ts`.

---

## 10. Endpoints

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `POST /api/auth/login` | Público | Inicia sesión |
| `POST /api/auth/logout` | Público | Cierra la sesión |
| `GET /api/dashboard` | Sesión | Indicadores según los filtros |
| `GET /api/orders` | Sesión | Pedidos paginados |
| `GET /api/orders/filters` | Sesión | Opciones disponibles para los filtros |
| `GET /api/orders/export` | Sesión | Excel de los pedidos filtrados |
| `POST /api/orders/import` | Sesión | Sube un Excel e inicia la carga |
| `GET /api/orders/import` | Sesión | Estado de la carga actual |
| `GET /api/orders/import/history` | Sesión | Historial de cargas |
| `GET /api/users`, `POST /api/users` | `admin` | Listar y crear usuarios |
| `PATCH /api/users/[id]` | `admin` | Activar, restablecer contraseña o desbloquear |

---

## 11. Despliegue

- **Docker:** el `Dockerfile` construye la aplicación en tres etapas (dependencias, build y runtime) con `output: "standalone"`, y corre como un usuario sin privilegios en el puerto 3000. Durante el build se usa un `DATABASE_URL` falso solo para que Next pueda importar los módulos. No llega a la imagen final.
- **CI:** `.github/workflows/docker.yml` construye y publica la imagen en `ghcr.io` en cada push a `main`, con las etiquetas `latest` y el SHA del commit.
- **En ejecución** hay que pasar `DATABASE_URL`, `DATABASE_SSL` y `JWT_SECRET` como variables de entorno del contenedor.
- Como el estado de la carga está en memoria, hay que ejecutar **una sola instancia** de la aplicación.

---

## 12. Problemas frecuentes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `Connection timed out` al conectar o migrar | La IP no está en el firewall de Azure | Agregarla en **Redes** del servidor (sección 5.1) |
| `password authentication failed` | Usuario o clave incorrectos en `DATABASE_URL` | Revisar el archivo `.env` que se esté usando |
| Aviso `SECURITY WARNING ... sslmode` | `sslmode=require` cambiará de significado en una versión futura de `pg` | Usar `sslmode=verify-full` |
| "Ya hay una carga en proceso" tras un reinicio | El turno quedó reservado en memoria | Reiniciar la aplicación |
| `drizzle-kit migrate` no hace nada | Las migraciones ya están aplicadas | Normal; solo `generate` crea migraciones nuevas |

---

## 13. Seguridad y pendientes

- Cambiar las contraseñas de la base de datos y del administrador inicial antes de salir a producción, y rotar `JWT_SECRET` si alguna vez se compartió.
- Cambiar `sslmode=require` por `sslmode=verify-full` en las cadenas de conexión.
- Separar la base de desarrollo de la de producción: hoy `npm run dev` usa `.env.prod`.
- No existe `middleware.ts`: la protección está en el layout del dashboard y en cada API.
- Una sola instancia de la aplicación por el estado de carga en memoria. Para escalar habría que guardarlo en la base o en un servicio externo.
- Si la lectura del Excel pasa a ser el límite de tiempo en archivos más grandes, el siguiente paso es un lector de XML más rápido para `xlsx-reader.ts`.
