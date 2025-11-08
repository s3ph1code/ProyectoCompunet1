# Chat App (v2 – Cliente HTTP + Proxy)

- Proxy HTTP en Node/Express que traduce peticiones REST a comandos TCP existentes.
- Cliente web en HTML/CSS/JS con selector de usuario activo.
- Histórico extendido que muestra destinatarios (`to_user`, `to_group`).

## Integrantes

Kevin Cifuentes Q


## Requerimientos Implementados

### Back-End (Java Backend TCP)

1. **Creación de grupos de chat**
   - Permite crear grupos y añadir miembros
   - Los grupos se guardan en la base de datos SQLite

2. **Mensajes de texto**
   - Envío de mensajes a usuarios individuales o grupos
   - Historial de mensajes almacenado en base de datos

3. **Notas de voz**
   - Envío de archivos de audio a usuarios individuales o grupos
   - Almacenamiento y recuperación de notas de voz en disco

4. **Llamadas**
   - Llamadas entre usuarios individuales o grupos utilizando UDP relay

5. **Historial**
   - Almacenamiento de todos los mensajes enviados (texto y audio)
   - Recuperación de historial mediante comandos

### Cliente HTTP (Tarea 2)

1. **Registro de usuario vía HTTP**
2. **Creación de grupos mediante formulario web**
3. **Envío de mensajes de texto a usuarios o grupos**
4. **Consulta de historial (texto y registros de audio)**
5. **Proxy HTTP (Node/Express) que traduce solicitudes HTTP a comandos TCP existentes**

## Decisiones de Diseño

### Protocolos de Comunicación

- **TCP**: Utilizado para mensajes de texto, comandos del sistema, transferencia de archivos de audio (notas de voz) y señalización de llamadas. TCP garantiza la entrega confiable y ordenada de estos datos críticos.

- **UDP**: Utilizado para transmisión de audio en tiempo real durante llamadas. UDP se eligió por su baja latencia y porque la pérdida ocasional de paquetes de audio es preferible a la alta latencia que podría causar TCP.

### Arquitectura

- **Cliente CLI (Java)**: Interfaz original por consola basada en sockets TCP.
- **Cliente HTTP (HTML/CSS/JS)**: Interfaz web que interactúa mediante HTTP.
- **Proxy HTTP (Node/Express)**: Traductor entre el cliente web y el backend TCP. Mantiene conexiones persistentes a sockets del servidor Java y expone endpoints REST.
- **Servidor TCP Java**: Core del sistema, mantiene usuarios, grupos, mensajes, almacenamiento y llamadas.
- **Relay UDP**: Componente del servidor que facilita la comunicación UDP durante llamadas (no expuesto en el cliente web en esta etapa).
- **Base de Datos SQLite**: Persistencia de mensajes, grupos y metadatos.

## Cómo ejecutar la aplicación

### Requisitos previos

- Java JDK 17+ (sugerido)
- Gradle
- Node.js 18+

### 1. Backend Java (servidor TCP + UDP)

```bash
./gradlew :app:run
```

El servidor escucha por defecto en TCP `localhost:12345` y el relay UDP en `50000`.

### 2. Proxy HTTP (Node/Express)

```bash
cd proxy
npm install
npm start
```

El proxy expone por defecto `http://localhost:8080` y se comunica con el backend TCP.

### 3. Cliente Web

El cliente se encuentra en `web/`. Puedes servirlo con cualquier servidor estático, por ejemplo:

```bash
npx serve web
# o
npx http-server web
```

Luego abre `http://localhost:3000` (o el puerto que indique la herramienta) en tu navegador.



#### Flujo sugerido para pruebas

1. Abre el navegador en la URL indicada por el servidor estático.
2. Registra varios usuarios (por ejemplo `Kevin`, `Camila`).
3. Usa el selector **Usuario activo** para alternar quién envía las acciones.
4. Crea grupos indicando miembros separados por coma.
5. Envía mensajes a usuarios individuales y a grupos.
6. Consulta el historial; verás `sender`, `to_user`, `to_group` y contenido.
7. Opcional: borra usuarios con el botón para cerrar sus conexiones.

### 4. Cliente CLI (opcional)

Si deseas usar la interfaz de consola original:

```bash
./gradlew :app:runClient
```

### Reiniciar la demo (base de datos limpia)

Para comenzar desde cero sin usuarios, grupos ni notas de voz guardadas:

```bash
./gradlew :app:resetDatabase
# Para Windows también puedes usar
gradlew.bat :app:resetDatabase
```

El comando elimina el archivo `chatapp.db` y la carpeta `storage/` donde se guardan notas de voz.

## Endpoints del Proxy HTTP

- `POST /api/register` → `{ username }`
- `DELETE /api/register/:username`
- `POST /api/groups` → `{ username, groupId, members: [] }`
- `POST /api/messages` → `{ username, toType, to, message }`
- `GET /api/history?username=...&limit=...`

El proxy mantiene una conexión TCP por usuario y traduce los request/response a los comandos existentes del backend.

## Comandos disponibles en el cliente CLI

- `/register nombre`
- `/unregister [nombre]`
- `/creategroup grupo usuario1,usuario2`
- `/send usuario mensaje`
- `/sendgroup grupo mensaje`
- `/sendvoice usuario ruta/archivo.wav`
- `/sendvoicegroup grupo ruta/archivo.wav`
- `/startcall usuario`
- `/startcall grupo group`
- `/joincall idLlamada puertoUDP`
- `/history`
- `/help`
- `/quit`

## Notas técnicas

### Flujo de Comunicación Cliente Web → Proxy → Backend

1. El cliente web invoca un endpoint HTTP (`fetch` hacia `http://localhost:8080/api/...`).
2. El proxy Express recibe la petición y ubica (o crea) una conexión TCP asociada al usuario.
3. El proxy traduce la petición HTTP a un JSON compatible con el backend y lo envía por el socket.
4. El backend procesa el comando y devuelve una respuesta JSON.
5. El proxy responde al cliente web con el contenido recibido.

